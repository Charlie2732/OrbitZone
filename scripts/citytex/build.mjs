// Bygger de packade texturerna för stadens skyskrapa (bana 1) ur public/models/city_skyscraper_01.glb. Rör inte modellen: den bara läses.
// Kör: node scripts/citytex/build.mjs        (inga beroenden utöver Node; utdata hamnar i public/models/city_skyscraper_01_tex/)
//
// Originaltexturen (2048², RGB) har fönster och neon inbakade. Här delas den i:
//   albedo_<N>.png  RGB: väggen utan tända fönster och utan neon (fönstren är övermålade med jämn mörk glasfärg, neonen med fyllning från kanterna). sRGB-färg.
//   mask_<N>.png    RGB, data (ingen färgprofil): R = neon, primärfärg 0 (violett/magenta), G = neon, primärfärg 1 (cyan/blå), B = fönstertäckning.
//                   Neonfärgen är R*P0 + G*P1 (P0/P1 i meta.json): helt linjär, så mip och bilinjär filtrering blandar färgerna rätt.
//   wid_<M>.png     RGB, data: fönster-ID (R = låg byte, G = hög byte) och klass (B: 0 varm, 255 cyan). Läses med texelFetch/NearestFilter, utan mip,
//                   så ID:n aldrig blandas. Täckningen (mask.B) filtreras som vanligt; ID:t väljer bara vilket fönster en bildpunkt tillhör.
// Sampler när de används (genomförs senare i spelkoden, inget av det är gjort än):
//   albedo: SRGBColorSpace, LinearMipmapLinear + anisotropi, flipY=false.  mask: NoColorSpace, samma filter (neonlinjerna förblir skarpa med anisotropi).
//   wid: NoColorSpace, NearestFilter, generateMipmaps=false, läs med texelFetch(ivec2(uv*storlek), 0). Aldrig linjär filtrering.
//   tower_geometry.bin  modellens geometri utan textur (liten): u32 antal hörn, u32 antal index, f32 position*3, f32 normal*3, f32 uv*2, u16 index. Spelet läser den i stället för hela GLB-filen.
// Nivåer: hög = albedo 2048 + mask 2048 + wid 1024; medel = 1024/1024/1024; låg = 512/512/512.
import fs from 'fs';
import { decodePNG, encodePNG } from './png.mjs';

const GLB = 'public/models/city_skyscraper_01.glb';
const OUT = 'public/models/city_skyscraper_01_tex';

// 1) Läs originaltexturen ur GLB-filen
const glb = fs.readFileSync(GLB); const jl = glb.readUInt32LE(12); const gj = JSON.parse(glb.toString('utf8', 20, 20 + jl));
const bv = gj.bufferViews[gj.images[0].bufferView]; const off = 20 + jl + 8 + (bv.byteOffset || 0);
const org = decodePNG(glb.subarray(off, off + bv.byteLength)); const { w, h, data: d } = org, N = w * h;
const L = (i) => 0.2126 * d[i * 3] + 0.7152 * d[i * 3 + 1] + 0.0722 * d[i * 3 + 2];

// 2) Klassa ljusa pixlar: 1 = ljus (fönsterkandidat), 2 = magenta (neon)
const kind = new Uint8Array(N);
for (let i = 0; i < N; i++) {
  const r = d[i * 3], g = d[i * 3 + 1], b = d[i * 3 + 2];
  const mag = r > 70 && b > 90 && g < 0.45 * Math.min(r, b) + 10 && (r + b) > 200;
  kind[i] = mag ? 2 : L(i) > 55 ? 1 : 0;
}
// sammanhängande komponenter, 4-grannskap (diagonalt rörande fönster ska inte slås ihop)
const lab = new Int32Array(N).fill(-1), comps = [], stack = new Int32Array(N);
for (let s = 0; s < N; s++) {
  if (!kind[s] || lab[s] >= 0) continue; const k = kind[s]; let sp = 0; stack[sp++] = s; lab[s] = comps.length;
  let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0, sr = 0, sg = 0, sb = 0;
  while (sp) {
    const p = stack[--sp], x = p % w, y = (p / w) | 0; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sr += d[p*3]; sg += d[p*3+1]; sb += d[p*3+2];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (kind[q] === k && lab[q] < 0) { lab[q] = comps.length; stack[sp++] = q; } }
  }
  comps.push({ k, n, bw: x1 - x0 + 1, bh: y1 - y0 + 1, r: sr / n, g: sg / n, b: sb / n });
}
const isWin = (c) => c.k === 1 && c.n >= 12 && c.bw <= 40 && c.bh <= 40 && c.n / (c.bw * c.bh) >= 0.5 && !(c.r > c.g * 1.4 && c.b > c.g * 1.4);
const isSkip = (c) => c.k === 1 && !isWin(c) && c.n < 30 && c.bw <= 40; // små lösa ljuspunkter: lämnas kvar i albedon
const cls = new Uint8Array(N); let wid = 0; const widOf = new Int32Array(comps.length).fill(-1);
comps.forEach((c, i) => { if (isWin(c)) widOf[i] = ++wid; });
for (let i = 0; i < N; i++) if (lab[i] >= 0) { const c = comps[lab[i]]; cls[i] = isWin(c) ? 1 : isSkip(c) ? 0 : 2; }
for (let i = 0; i < N; i++) if (cls[i] === 2 && kind[i] === 1 && L(i) <= 85) cls[i] = 0; // neon: strängare tröskel än fönster (släpper in inte ljusa lila ytor)
// dilatera 1 px (kantutjämningen hör till masken); fönsterpixlar får ID, neon går före
const mask = Uint8Array.from(cls), id2 = new Int32Array(N);
for (let i = 0; i < N; i++) if (lab[i] >= 0 && cls[i] === 1) id2[i] = widOf[lab[i]];
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = y * w + x; if (cls[i]) continue; let best = 0, bid = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (cls[q] === 2) best = 2; else if (cls[q] === 1 && best !== 2) { best = 1; bid = widOf[lab[q]]; } }
  if (best) { mask[i] = best; id2[i] = bid; }
}
let nW = 0, nN = 0; for (let i = 0; i < N; i++) { if (mask[i] === 1) nW++; else if (mask[i] === 2) nN++; }

// 3) Albedo: övermåla. Fönster: jämn mörk glasfärg (medel av de mörkaste 50 % i en 3 px ring). Neon: fyllning inifrån kanterna.
const alb = Buffer.from(d); const known = new Uint8Array(N); for (let i = 0; i < N; i++) known[i] = mask[i] ? 0 : 1;
{
  const bb = new Map();
  for (let i = 0; i < N; i++) if (mask[i] === 1) { const x = i % w, y = (i / w) | 0, id = id2[i]; let b = bb.get(id); if (!b) bb.set(id, b = [x, x, y, y]); b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); }
  for (const [id, b] of bb) {
    const ring = []; for (let y = Math.max(0, b[2] - 3); y <= Math.min(h - 1, b[3] + 3); y++) for (let x = Math.max(0, b[0] - 3); x <= Math.min(w - 1, b[1] + 3); x++) { const i = y * w + x; if (!mask[i]) ring.push([L(i), i]); }
    ring.sort((p, q) => p[0] - q[0]); const use = ring.slice(0, Math.max(1, ring.length >> 1)); let r = 0, g = 0, bl = 0; for (const [, i] of use) { r += d[i*3]; g += d[i*3+1]; bl += d[i*3+2]; } r /= use.length; g /= use.length; bl /= use.length;
    for (let y = b[2]; y <= b[3]; y++) for (let x = b[0]; x <= b[1]; x++) { const i = y * w + x; if (mask[i] === 1 && id2[i] === id) { alb[i*3] = r; alb[i*3+1] = g; alb[i*3+2] = bl; known[i] = 1; } }
  }
  let remaining = 0; for (let i = 0; i < N; i++) if (!known[i]) remaining++;
  for (let pass = 0; remaining > 0 && pass < 400; pass++) {
    const upd = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (known[i]) continue; let n = 0, r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (known[q]) { n++; r += alb[q*3]; g += alb[q*3+1]; b += alb[q*3+2]; } }
      if (n) upd.push(i, r / n, g / n, b / n); }
    for (let k = 0; k < upd.length; k += 4) { const i = upd[k]; alb[i*3] = upd[k+1]; alb[i*3+1] = upd[k+2]; alb[i*3+2] = upd[k+3]; known[i] = 1; remaining--; }
  }
}

// 4) Neon: faktorisera originalets neonpixlar i två icke-negativa primärfärger (P0, P1) och två koefficienter per pixel
const X = [], Xi = []; for (let i = 0; i < N; i++) if (mask[i] === 2) { X.push([d[i*3], d[i*3+1], d[i*3+2]]); Xi.push(i); }
const nX = X.length; let P = [[200, 20, 230], [40, 160, 230]];
const solve2 = (x, P) => {
  const g00 = P[0][0]**2 + P[0][1]**2 + P[0][2]**2, g11 = P[1][0]**2 + P[1][1]**2 + P[1][2]**2, g01 = P[0][0]*P[1][0] + P[0][1]*P[1][1] + P[0][2]*P[1][2];
  const b0 = P[0][0]*x[0] + P[0][1]*x[1] + P[0][2]*x[2], b1 = P[1][0]*x[0] + P[1][1]*x[1] + P[1][2]*x[2], det = g00*g11 - g01*g01;
  let a = (b0*g11 - b1*g01) / det, b = (g00*b1 - g01*b0) / det;
  if (a < 0) { a = 0; b = Math.max(0, b1 / g11); } if (b < 0) { b = 0; a = Math.max(0, b0 / g00); } return [a, b];
};
let A = X.map(() => [0, 0]);
for (let it = 0; it < 60; it++) {
  for (let i = 0; i < nX; i++) A[i] = solve2(X[i], P);
  let s00 = 0, s01 = 0, s11 = 0; const r = [[0, 0], [0, 0], [0, 0]];
  for (let i = 0; i < nX; i++) { const [a, b] = A[i]; s00 += a*a; s01 += a*b; s11 += b*b; for (let c = 0; c < 3; c++) { r[c][0] += a*X[i][c]; r[c][1] += b*X[i][c]; } }
  const det = s00*s11 - s01*s01; for (let c = 0; c < 3; c++) { P[0][c] = Math.max(0, (r[c][0]*s11 - r[c][1]*s01) / det); P[1][c] = Math.max(0, (s00*r[c][1] - s01*r[c][0]) / det); }
}
for (let i = 0; i < nX; i++) A[i] = solve2(X[i], P);
let maxA = 0, maxB = 0; for (const a of A) { if (a[0] > maxA) maxA = a[0]; if (a[1] > maxB) maxB = a[1]; }
for (let c = 0; c < 3; c++) { P[0][c] *= maxA; P[1][c] *= maxB; } for (const a of A) { a[0] /= maxA; a[1] /= maxB; } // koefficienter inom 0..1, primärerna kan då överstiga 255
let se = 0; for (let i = 0; i < nX; i++) { const a = Math.round(A[i][0] * 255) / 255, b = Math.round(A[i][1] * 255) / 255; for (let c = 0; c < 3; c++) { const e = Math.min(255, a * P[0][c] + b * P[1][c]) - X[i][c]; se += e * e; } }
const neonPsnr = 10 * Math.log10(255 * 255 / (se / (nX * 3)));

// 5) Packa i full upplösning: mask RGB (neon0, neon1, fönstertäckning)
const maskFull = Buffer.alloc(N * 3);
for (let k = 0; k < nX; k++) { const i = Xi[k]; maskFull[i*3] = Math.round(A[k][0] * 255); maskFull[i*3+1] = Math.round(A[k][1] * 255); }
for (let i = 0; i < N; i++) if (mask[i] === 1) maskFull[i*3+2] = 255;
const cyanById = new Uint8Array(wid + 1); comps.forEach((c, i) => { if (widOf[i] > 0) cyanById[widOf[i]] = c.b > c.r * 1.15 ? 1 : 0; });

// 6) Nedskalning
const box = (img, f) => { const W = img.w / f, H = img.h / f, o = Buffer.alloc(W * H * 3), n = f * f; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) s += img.data[((y*f + dy) * img.w + x*f + dx) * 3 + c]; o[(y*W + x)*3 + c] = Math.round(s / n); } return { w: W, h: H, ch: 3, data: o }; };
const widMap = (f) => { // fönster-ID per bildpunkt: det fönster som har flest av källpixlarna (aldrig ett medelvärde)
  const W = w / f, H = h / f, o = Buffer.alloc(W * H * 3); let wrong = 0, total = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const cnt = new Map(); for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) { const i = (y*f + dy) * w + x*f + dx; if (mask[i] === 1) { const id = id2[i]; cnt.set(id, (cnt.get(id) || 0) + 1); } }
    let bid = 0, bc = 0, kinds = 0; for (const [id, c] of cnt) { kinds++; if (c > bc) { bc = c; bid = id; } }
    if (kinds) for (const [id, c] of cnt) { total += c; if (id !== bid) wrong += c; }
    const q = (y*W + x) * 3; o[q] = bid & 255; o[q+1] = bid >> 8; o[q+2] = bid && cyanById[bid] ? 255 : 0;
  }
  return { img: { w: W, h: H, ch: 3, data: o }, wrongShare: total ? wrong / total : 0 };
};
let geoInfo = null;
fs.mkdirSync(OUT, { recursive: true });
{ // geometrin: läs ur GLB (glTF: hörn, normaler, UV, index) och skriv en kompakt binärfil
  const bin0 = 20 + jl + 8, prim = gj.meshes[0].primitives[0];
  const at = (i) => { const a = gj.accessors[i], v = gj.bufferViews[a.bufferView]; return { a, off: bin0 + (v.byteOffset || 0) + (a.byteOffset || 0) }; };
  const P = at(prim.attributes.POSITION), Nn = at(prim.attributes.NORMAL), U = at(prim.attributes.TEXCOORD_0), I = at(prim.indices);
  const nv = P.a.count, ni = I.a.count; if (nv > 65535) throw new Error('för många hörn för 16-bitars index');
  const outG = Buffer.alloc(8 + nv * 32 + ni * 2); outG.writeUInt32LE(nv, 0); outG.writeUInt32LE(ni, 4);
  let o = 8; for (const [src, n] of [[P, 3], [Nn, 3], [U, 2]]) for (let k = 0; k < nv * n; k++, o += 4) outG.writeFloatLE(glb.readFloatLE(src.off + k * 4), o);
  for (let k = 0; k < ni; k++, o += 2) outG.writeUInt16LE(I.a.componentType === 5125 ? glb.readUInt32LE(I.off + k * 4) : glb.readUInt16LE(I.off + k * 2), o);
  fs.writeFileSync(OUT + '/tower_geometry.bin', outG);
  // utåtvända trianglar? (signerad volym > 0 = moturs, dvs utåt)
  let vol = 0; const pp = (i) => [0, 4, 8].map((q) => glb.readFloatLE(P.off + i * 12 + q));
  for (let k = 0; k < ni; k += 3) { const ix = [0, 1, 2].map((q) => I.a.componentType === 5125 ? glb.readUInt32LE(I.off + (k + q) * 4) : glb.readUInt16LE(I.off + (k + q) * 2)); const [a, b, c] = ix.map(pp); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; }
  geoInfo = { vertices: nv, indices: ni, triangles: ni / 3, signedVolume: vol, bytes: outG.length };
}
const stats = { source: GLB, sourceSize: [w, h], windows: wid, warmWindows: [...cyanById].slice(1).filter((v) => !v).length, cyanWindows: [...cyanById].slice(1).filter((v) => v).length, windowPixelsShare: nW / N, neonPixelsShare: nN / N, neonFitPSNR_dB: neonPsnr, files: {} };
stats.geometry = geoInfo;
const save = (name, img) => { const b = encodePNG(img); fs.writeFileSync(`${OUT}/${name}`, b); stats.files[name] = { size: [img.w, img.h], bytes: b.length, gpuMB_rgba8_mips: +(img.w * img.h * 4 * (name.startsWith('wid') ? 1 : 4 / 3) / 1048576).toFixed(1) }; };
const albImg = { w, h, ch: 3, data: alb }, maskImg = { w, h, ch: 3, data: maskFull };
save('albedo_2048.png', albImg); save('mask_2048.png', maskImg);
const a2 = box(albImg, 2), m2 = box(maskImg, 2); save('albedo_1024.png', a2); save('mask_1024.png', m2);
save('albedo_512.png', box(a2, 2)); save('mask_512.png', box(m2, 2));
stats.idMismatch = {};
for (const f of [2, 4]) { const r = widMap(f); save(`wid_${w / f}.png`, r.img); stats.idMismatch[w / f] = r.wrongShare; }
// kontroll: albedon är oförändrad överallt utom i masken
let changed = 0; for (let i = 0; i < N; i++) if (!mask[i]) for (let c = 0; c < 3; c++) if (alb[i*3+c] !== d[i*3+c]) changed++;
stats.albedoChangedOutsideMask = changed;
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ neonPrimaries: { P0: P[0].map((v) => +(v / 255).toFixed(4)), P1: P[1].map((v) => +(v / 255).toFixed(4)), note: 'sRGB-värden 0..1 (kan överstiga 1); neon = mask.R*P0 + mask.G*P1' }, windowIdEncoding: 'id = wid.R + 256*wid.G (0 = inget fönster); klass = wid.B (0 varm, 255 cyan)', stats }, null, 1));
console.log(JSON.stringify(stats, null, 1));
