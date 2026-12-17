// Bygger texturer och geometri för bana 1:s metropol (fyra Meshy-byggnader: public/models/city_skyscraper_01..04.glb). Modellerna läses bara, aldrig ändras;
// originaltexturerna (2048², inbakade fönster och neon) ligger kvar i GLB-filerna. Kör: node scripts/citytex/buildmetro.mjs   (inga beroenden utöver Node)
// Utdata i public/models/city_metro/:
//   albedo_r<R>.png  atlas 2R x 2R, RGB sRGB: fyra modeller (en per kvadrant), R = upplösning per modell (256, 512, 1024). Fönster och neon är övermålade (se build.mjs).
//   mask_r<R>.png    samma atlas, data: R, G = neon (två primärfärger, gemensamma för alla modeller), B = fönstertäckning. Neon och fönster är förtjockade (syns i spelets skala).
//   wid_r<R>.png     fönster-ID (R = låg byte, G = hög byte, B = klass 0 varm / 255 cyan), läses utan filtrering. R_wid = min(R, 512). ID:n är unika över alla modeller.
//   lod.bin + meta.json  geometri för tre detaljnivåer per modell (LOD0 = originalet, LOD1 och LOD2 förenklade med kvadratisk felmetrik och UV-/normalbevarande klustring).
//   UV-koordinaterna ligger redan i atlasen (samma för alla upplösningar: kantmarginalen är R/64 på varje sida).
import fs from 'fs';
import { decodePNG, encodePNG } from './png.mjs';

const DIR = 'public/models', OUT = 'public/models/city_metro';
const MODELS = [
  { file: 'city_skyscraper_01.glb', winLuma: 55, neonLuma: 85 },
  { file: 'city_skyscraper_02.glb', winLuma: 55, neonLuma: 85 },
  { file: 'city_skyscraper_03.glb', winLuma: 55, neonLuma: 85 },
  { file: 'city_skyscraper_04.glb', winLuma: 130, neonLuma: 130 }, // modell 04 har en mycket ljusare kropp: högre trösklar
];
const RES = [256, 512, 1024];
const THICK_NEON = 3, THICK_WIN = 2; // förtjockning i källpixlar (2048²), så att linjer och fönster överlever nedskalningen
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

// ---------- 1) läs modell: textur + geometri ----------
function readGlb(file) {
  const glb = fs.readFileSync(`${DIR}/${file}`); const jl = glb.readUInt32LE(12); const gj = JSON.parse(glb.toString('utf8', 20, 20 + jl)); const bin0 = 20 + jl + 8;
  const bv = gj.bufferViews[gj.images[0].bufferView]; const off = bin0 + (bv.byteOffset || 0);
  const tex = decodePNG(glb.subarray(off, off + bv.byteLength));
  const prim = gj.meshes[0].primitives[0];
  const at = (i) => { const a = gj.accessors[i], v = gj.bufferViews[a.bufferView]; return { a, off: bin0 + (v.byteOffset || 0) + (a.byteOffset || 0) }; };
  const P = at(prim.attributes.POSITION), Nn = at(prim.attributes.NORMAL), U = at(prim.attributes.TEXCOORD_0), I = at(prim.indices);
  const nv = P.a.count, ni = I.a.count;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  for (let k = 0; k < nv * 3; k++) { pos[k] = glb.readFloatLE(P.off + k * 4); nor[k] = glb.readFloatLE(Nn.off + k * 4); }
  for (let k = 0; k < nv * 2; k++) uv[k] = glb.readFloatLE(U.off + k * 4);
  for (let k = 0; k < ni; k++) idx[k] = I.a.componentType === 5125 ? glb.readUInt32LE(I.off + k * 4) : glb.readUInt16LE(I.off + k * 2);
  return { tex, pos, nor, uv, idx };
}

// ---------- 2) separera fönster och neon (samma metod som build.mjs, trösklar per modell) ----------
function separate(tex, cfg) {
  const { w, h, data: d } = tex, N = w * h;
  const L = (i) => 0.2126 * d[i*3] + 0.7152 * d[i*3+1] + 0.0722 * d[i*3+2];
  const kind = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const r = d[i*3], g = d[i*3+1], b = d[i*3+2]; const mag = r > 70 && b > 90 && g < 0.45 * Math.min(r, b) + 10 && (r + b) > 200; kind[i] = mag ? 2 : L(i) > cfg.winLuma ? 1 : 0; }
  const lab = new Int32Array(N).fill(-1), comps = [], stack = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (!kind[s] || lab[s] >= 0) continue; const k = kind[s]; let sp = 0; stack[sp++] = s; lab[s] = comps.length;
    let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0, sr = 0, sg = 0, sb = 0;
    while (sp) { const p = stack[--sp], x = p % w, y = (p / w) | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; sr += d[p*3]; sg += d[p*3+1]; sb += d[p*3+2];
      for (let q4 = 0; q4 < 4; q4++) { const xx = x + (q4 === 0) - (q4 === 1), yy = y + (q4 === 2) - (q4 === 3); if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (kind[q] === k && lab[q] < 0) { lab[q] = comps.length; stack[sp++] = q; } } }
    comps.push({ k, n, bw: x1 - x0 + 1, bh: y1 - y0 + 1, r: sr / n, g: sg / n, b: sb / n });
  }
  const isWin = (c) => c.k === 1 && c.n >= 12 && c.bw <= 40 && c.bh <= 40 && c.n / (c.bw * c.bh) >= 0.5 && !(c.r > c.g * 1.4 && c.b > c.g * 1.4);
  const isSkip = (c) => c.k === 1 && !isWin(c) && c.n < 30 && c.bw <= 40;
  const cls = new Uint8Array(N), widOf = new Int32Array(comps.length).fill(-1); let nWin = 0;
  comps.forEach((c, i) => { if (isWin(c)) widOf[i] = ++nWin; });
  const cyanOfWin = new Uint8Array(nWin + 1); comps.forEach((c, i) => { if (widOf[i] > 0) cyanOfWin[widOf[i]] = c.b > c.r * 1.15 ? 1 : 0; });
  for (let i = 0; i < N; i++) if (lab[i] >= 0) { const c = comps[lab[i]]; cls[i] = isWin(c) ? 1 : isSkip(c) ? 0 : 2; }
  for (let i = 0; i < N; i++) if (cls[i] === 2 && kind[i] === 1 && L(i) <= cfg.neonLuma) cls[i] = 0;
  const id = new Int32Array(N); for (let i = 0; i < N; i++) if (lab[i] >= 0 && cls[i] === 1) id[i] = widOf[lab[i]];
  // dilatera 1 px (kantutjämningen hör till masken)
  const orig = Uint8Array.from(cls), mask = Uint8Array.from(cls);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (orig[i]) continue; let best = 0, bid = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (orig[q] === 2) best = 2; else if (orig[q] === 1 && best !== 2) { best = 1; bid = id[q]; } }
    if (best) { mask[i] = best; id[i] = bid; } }
  // albedo: övermåla fönster (jämn mörk glasfärg) och neon (fyllning inifrån kanterna)
  const alb = Buffer.from(d), known = new Uint8Array(N); for (let i = 0; i < N; i++) known[i] = mask[i] ? 0 : 1;
  const bb = new Map();
  for (let i = 0; i < N; i++) if (mask[i] === 1) { const x = i % w, y = (i / w) | 0, k = id[i]; let b = bb.get(k); if (!b) bb.set(k, b = [x, x, y, y]); b[0] = Math.min(b[0], x); b[1] = Math.max(b[1], x); b[2] = Math.min(b[2], y); b[3] = Math.max(b[3], y); }
  for (const [k, b] of bb) {
    const ring = []; for (let y = Math.max(0, b[2] - 3); y <= Math.min(h - 1, b[3] + 3); y++) for (let x = Math.max(0, b[0] - 3); x <= Math.min(w - 1, b[1] + 3); x++) { const i = y * w + x; if (!mask[i]) ring.push([L(i), i]); }
    if (!ring.length) continue; ring.sort((p, q) => p[0] - q[0]); const use = ring.slice(0, Math.max(1, ring.length >> 1)); let r = 0, g = 0, bl = 0; for (const [, i] of use) { r += d[i*3]; g += d[i*3+1]; bl += d[i*3+2]; } r /= use.length; g /= use.length; bl /= use.length;
    for (let y = b[2]; y <= b[3]; y++) for (let x = b[0]; x <= b[1]; x++) { const i = y * w + x; if (mask[i] === 1 && id[i] === k) { alb[i*3] = r; alb[i*3+1] = g; alb[i*3+2] = bl; known[i] = 1; } }
  }
  let remaining = 0; for (let i = 0; i < N; i++) if (!known[i]) remaining++;
  for (let pass = 0; remaining > 0 && pass < 600; pass++) {
    const upd = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (known[i]) continue; let n = 0, r = 0, g = 0, b = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (known[q]) { n++; r += alb[q*3]; g += alb[q*3+1]; b += alb[q*3+2]; } }
      if (n) upd.push(i, r / n, g / n, b / n); }
    for (let k = 0; k < upd.length; k += 4) { const i = upd[k]; alb[i*3] = upd[k+1]; alb[i*3+1] = upd[k+2]; alb[i*3+2] = upd[k+3]; known[i] = 1; remaining--; }
  }
  return { w, h, orig: d, alb, mask, id, nWin, cyanOfWin };
}

// ---------- 3) gemensam neonpalett: två icke-negativa primärfärger över alla modellers neonpixlar ----------
function fitPalette(seps) {
  let n = 0; for (const s of seps) for (let i = 0; i < s.mask.length; i++) if (s.mask[i] === 2) n++;
  const X = new Float32Array(n * 3); let o = 0; for (const s of seps) for (let i = 0; i < s.mask.length; i++) if (s.mask[i] === 2) { X[o++] = s.orig[i*3]; X[o++] = s.orig[i*3+1]; X[o++] = s.orig[i*3+2]; }
  let P = [[200, 20, 230], [40, 160, 230]];
  const solve2 = (x0, x1, x2) => { const g00 = P[0][0]**2 + P[0][1]**2 + P[0][2]**2, g11 = P[1][0]**2 + P[1][1]**2 + P[1][2]**2, g01 = P[0][0]*P[1][0] + P[0][1]*P[1][1] + P[0][2]*P[1][2];
    const b0 = P[0][0]*x0 + P[0][1]*x1 + P[0][2]*x2, b1 = P[1][0]*x0 + P[1][1]*x1 + P[1][2]*x2, det = g00*g11 - g01*g01; let a = (b0*g11 - b1*g01) / det, b = (g00*b1 - g01*b0) / det;
    if (a < 0) { a = 0; b = Math.max(0, b1 / g11); } if (b < 0) { b = 0; a = Math.max(0, b0 / g00); } return [a, b]; };
  for (let it = 0; it < 40; it++) {
    let s00 = 0, s01 = 0, s11 = 0; const r = [[0, 0], [0, 0], [0, 0]];
    for (let i = 0; i < n; i++) { const [a, b] = solve2(X[i*3], X[i*3+1], X[i*3+2]); s00 += a*a; s01 += a*b; s11 += b*b; for (let c = 0; c < 3; c++) { r[c][0] += a * X[i*3+c]; r[c][1] += b * X[i*3+c]; } }
    const det = s00*s11 - s01*s01; for (let c = 0; c < 3; c++) { P[0][c] = Math.max(0, (r[c][0]*s11 - r[c][1]*s01) / det); P[1][c] = Math.max(0, (s00*r[c][1] - s01*r[c][0]) / det); }
  }
  let ma = 0, mb = 0; for (let i = 0; i < n; i++) { const [a, b] = solve2(X[i*3], X[i*3+1], X[i*3+2]); if (a > ma) ma = a; if (b > mb) mb = b; }
  for (let c = 0; c < 3; c++) { P[0][c] *= ma; P[1][c] *= mb; }
  const coef = (r, g, b) => { const [a, bb] = solve2(r, g, b); return [Math.min(1, a), Math.min(1, bb)]; }; // P är nu skalad, så koefficienterna ligger redan i 0..1
  let se = 0; for (let i = 0; i < n; i++) { const [a, b] = coef(X[i*3], X[i*3+1], X[i*3+2]); for (let c = 0; c < 3; c++) { const e = Math.min(255, Math.round(a * 255) / 255 * P[0][c] + Math.round(b * 255) / 255 * P[1][c]) - X[i*3+c]; se += e * e; } }
  return { P, coef, psnr: 10 * Math.log10(255 * 255 / (se / (n * 3))), n };
}

// ---------- 4) mask (neon + fönstertäckning) med förtjockning ----------
function buildMask(s, pal, idOffset) {
  const { w, h } = s, N = w * h;
  const m = new Uint8Array(N * 3), wid = new Int32Array(N); // wid: globalt fönster-ID
  for (let i = 0; i < N; i++) { if (s.mask[i] === 2) { const [a, b] = pal.coef(s.orig[i*3], s.orig[i*3+1], s.orig[i*3+2]); m[i*3] = Math.round(a * 255); m[i*3+1] = Math.round(b * 255); } else if (s.mask[i] === 1) { m[i*3+2] = 255; wid[i] = idOffset + s.id[i]; } }
  const grow = (test, set, r) => { // förtjockning: kopiera närmaste granne r gånger (1 px per varv); rör bara tomma pixlar
    for (let it = 0; it < r; it++) { const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (m[i*3] || m[i*3+1] || m[i*3+2]) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (test(q)) { add.push(i, q); break; } } }
      for (let k = 0; k < add.length; k += 2) set(add[k], add[k + 1]); }
  };
  grow((q) => m[q*3] || m[q*3+1], (i, q) => { m[i*3] = m[q*3]; m[i*3+1] = m[q*3+1]; }, THICK_NEON);
  grow((q) => m[q*3+2], (i, q) => { m[i*3+2] = 255; wid[i] = wid[q]; }, THICK_WIN);
  return { m, wid };
}

// ---------- 5) resampling ----------
function areaResize(src, w, h, ch, W, H) { // medelvärde över källytan (bråkdelsvikter), separabelt
  const tmp = new Float32Array(W * h * ch), out = Buffer.alloc(W * H * ch);
  const wts = (n, N) => { const f = n / N, r = []; for (let i = 0; i < N; i++) { const a = i * f, b = (i + 1) * f, list = []; for (let k = Math.floor(a); k < Math.min(n, Math.ceil(b)); k++) list.push([k, Math.min(b, k + 1) - Math.max(a, k)]); r.push(list); } return r; };
  const wx = wts(w, W), wy = wts(h, H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) for (let c = 0; c < ch; c++) { let s = 0, ws = 0; for (const [k, wt] of wx[x]) { s += src[(y * w + k) * ch + c] * wt; ws += wt; } tmp[(y * W + x) * ch + c] = s / ws; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < ch; c++) { let s = 0, ws = 0; for (const [k, wt] of wy[y]) { s += tmp[(k * W + x) * ch + c] * wt; ws += wt; } out[(y * W + x) * ch + c] = Math.round(s / ws); }
  return out;
}
function majorityIds(wid, w, h, C) { // ID per texel: det fönster som har flest källpixlar (aldrig ett medelvärde)
  const out = new Int32Array(C * C), f = w / C;
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const cnt = new Map(); for (let yy = Math.floor(y * f); yy < Math.min(h, Math.ceil((y + 1) * f)); yy++) for (let xx = Math.floor(x * f); xx < Math.min(w, Math.ceil((x + 1) * f)); xx++) { const v = wid[yy * w + xx]; if (v) cnt.set(v, (cnt.get(v) || 0) + 1); } let b = 0, bc = 0; for (const [v, c] of cnt) if (c > bc) { bc = c; b = v; } out[y * C + x] = b; }
  return out;
}

// ---------- 6) geometri: LOD med kantkollapsning (QEM). Topologin räknas på hörn som sammanfogats på position; varje triangelhörn behåller sin ursprungliga normal och UV.
// En kollapsning släpps bara igenom om den inte vänder någon triangel och inte drar ihop hörn med olika UV-ö (kolliderande UV-koordinater skulle förstöra texturen).
function simplify(g, targets, uvGuard = 0.06) { // targets: fallande lista av trianglamål; returnerar en ögonblicksbild per mål som nåddes (en enda körning)
  const { pos, nor, uv, idx } = g, nv = pos.length / 3, nt = idx.length / 3;
  const wmap = new Map(), wid = new Int32Array(nv), P = []; // sammanfogade positioner
  for (let i = 0; i < nv; i++) { const k = [0, 1, 2].map((a) => Math.round(pos[i*3+a] * 1e5)).join(','); let w = wmap.get(k); if (w === undefined) { w = P.length; wmap.set(k, w); P.push([pos[i*3], pos[i*3+1], pos[i*3+2]]); } wid[i] = w; }
  const tri = [], alive = []; // tri[t] = { w:[3], a:[3] (ursprungshörn) }
  for (let t = 0; t < nt; t++) { const w = [0, 1, 2].map((k) => wid[idx[t*3+k]]); if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue; tri.push({ w, a: [idx[t*3], idx[t*3+1], idx[t*3+2]] }); alive.push(true); }
  const Q = P.map(() => new Float64Array(10)); // symmetrisk 4x4: a2,ab,ac,ad,b2,bc,bd,c2,cd,d2
  const planeOf = (t) => { const [p, q, r] = t.w.map((w) => P[w]); const e1 = [q[0]-p[0], q[1]-p[1], q[2]-p[2]], e2 = [r[0]-p[0], r[1]-p[1], r[2]-p[2]]; const n = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]]; const len = Math.hypot(...n); return { n: n.map((v) => v / (len || 1)), area: len / 2, d: -(n[0]*p[0]+n[1]*p[1]+n[2]*p[2]) / (len || 1) }; };
  const addPlane = (q, pl) => { const [a, b, c] = pl.n, d = pl.d, w = pl.area; q[0] += w*a*a; q[1] += w*a*b; q[2] += w*a*c; q[3] += w*a*d; q[4] += w*b*b; q[5] += w*b*c; q[6] += w*b*d; q[7] += w*c*c; q[8] += w*c*d; q[9] += w*d*d; };
  tri.forEach((t) => { const pl = planeOf(t); t.w.forEach((w) => addPlane(Q[w], pl)); });
  const evalQ = (q, p) => { const [x, y, z] = p; return q[0]*x*x + 2*q[1]*x*y + 2*q[2]*x*z + 2*q[3]*x + q[4]*y*y + 2*q[5]*y*z + 2*q[6]*y + q[7]*z*z + 2*q[8]*z + q[9]; };
  const uvOf = (a) => [uv[a*2], uv[a*2+1]];
  const vt = P.map(() => new Set()); tri.forEach((t, i) => t.w.forEach((w) => vt[w].add(i)));
  const cornerUV = (w, ti) => { const t = tri[ti], k = t.w.indexOf(w); return uvOf(t.a[k]); };
  const tryCollapse = (v, u) => { // v flyttas till u (positionen väljs bland u, v, mitt, optimum); returnerar { cost, p } eller null
    const q = Float64Array.from(Q[v]); for (let k = 0; k < 10; k++) q[k] += Q[u][k];
    const cands = [P[u], P[v], [0, 1, 2].map((k) => (P[u][k] + P[v][k]) / 2)];
    // UV-vakt: i trianglar som delar kanten måste v:s och u:s UV ligga nära varandra, annars slås två UV-öar ihop
    for (const ti of vt[v]) if (vt[u].has(ti)) { const a = cornerUV(v, ti), b = cornerUV(u, ti); if (Math.hypot(a[0]-b[0], a[1]-b[1]) > uvGuard) return null; }
    let best = null;
    for (const p of cands) {
      let ok = true;
      for (const set of [vt[v], vt[u]]) for (const ti of set) { const t = tri[ti]; if (t.w.includes(v) && t.w.includes(u)) continue; // försvinner
        const old = planeOf(t).n; const sw = t.w.map((w) => (w === v || w === u ? p : P[w])); const e1 = [0, 1, 2].map((k) => sw[1][k]-sw[0][k]), e2 = [0, 1, 2].map((k) => sw[2][k]-sw[0][k]); const n = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]]; const len = Math.hypot(...n);
        if (len < 1e-10 || (n[0]*old[0]+n[1]*old[1]+n[2]*old[2]) / len < 0.35) { ok = false; break; } }
      if (!ok) continue; const c = evalQ(q, p); if (!best || c < best.cost) best = { cost: c, p };
    }
    return best;
  };
  let live = tri.length; const snaps = []; let ti0 = 0;
  const emit = () => { const key = new Map(), op = [], on = [], ou = [], oi = []; tri.forEach((t, i) => { if (!alive[i]) return; for (let k = 0; k < 3; k++) { const kk = t.w[k] + '_' + t.a[k]; let id = key.get(kk); if (id === undefined) { id = op.length / 3; key.set(kk, id); op.push(...P[t.w[k]]); on.push(nor[t.a[k]*3], nor[t.a[k]*3+1], nor[t.a[k]*3+2]); ou.push(uv[t.a[k]*2], uv[t.a[k]*2+1]); } oi.push(id); } }); return { pos: Float32Array.from(op), nor: Float32Array.from(on), uv: Float32Array.from(ou), idx: Uint32Array.from(oi) }; };
  const edges = () => { const m = new Map(); tri.forEach((t, i) => { if (!alive[i]) return; for (let k = 0; k < 3; k++) { const a = t.w[k], b = t.w[(k+1)%3]; const key = a < b ? a + '_' + b : b + '_' + a; if (!m.has(key)) m.set(key, [a, b]); } }); return [...m.values()]; };
  const dead = new Uint8Array(P.length);
  const low = targets[targets.length - 1];
  while (live > low) {
    let best = null;
    for (const [a, b] of edges()) for (const [v, u] of [[a, b], [b, a]]) { const r = tryCollapse(v, u); if (r && (!best || r.cost < best.cost)) best = { v, u, ...r }; }
    if (!best) break;
    const { v, u, p } = best; P[u] = p; for (let k = 0; k < 10; k++) Q[u][k] += Q[v][k]; dead[v] = 1;
    for (const ti of [...vt[v]]) { const t = tri[ti]; if (!alive[ti]) continue; if (t.w.includes(u)) { alive[ti] = false; live--; vt[u].delete(ti); continue; } t.w = t.w.map((w) => (w === v ? u : w)); vt[u].add(ti); }
    vt[v].clear();
    while (ti0 < targets.length && live <= targets[ti0]) { snaps.push(emit()); ti0++; }
  }
  return snaps;
}

// ---------- färgmått för LOD: ljusstyrka, fönster- och neonandel i den textur en geometri faktiskt visar (läses ur de byggda atlasarna, 512-nivån) ----------
let ATL = null;
const atlasData = () => (ATL ??= { alb: decodePNG(fs.readFileSync(`${OUT}/albedo_r512.png`)), msk: decodePNG(fs.readFileSync(`${OUT}/mask_r512.png`)) });
const toAtlas = (u, q, ax) => 0.5 * ((q >> ax) & 1) + (1 / 64 + u * 31 / 32) / 2; // lokal UV (0..1) -> atlas-UV, som uvMap längre ner
function texStats(points, mi) { // points: lokala UV-punkter, lika vikt
  const { alb, msk } = atlasData(), A = alb.w; let l = 0, w = 0, n = 0;
  for (const [u, v] of points) { const x = Math.min(A - 1, Math.floor(toAtlas(u, mi, 0) * A)), y = Math.min(A - 1, Math.floor(toAtlas(v, mi, 1) * A)), q = y * A + x;
    l += 0.2126 * lin(alb.data[q*3]) + 0.7152 * lin(alb.data[q*3+1]) + 0.0722 * lin(alb.data[q*3+2]); w += msk.data[q*3+2] > 128 ? 1 : 0; n += msk.data[q*3] + msk.data[q*3+1] > 80 ? 1 : 0; }
  const c = points.length || 1; return { luma: l / c, win: w / c, neon: n / c };
}
function geoStats(g, mi) { // area-viktat över geometrins trianglar (9 provpunkter per triangel, fler i stora trianglar)
  const pts = [];
  for (let t = 0; t < g.idx.length; t += 3) { const [a, b, c] = [g.idx[t], g.idx[t+1], g.idx[t+2]]; const e1 = [0, 1, 2].map((k) => g.pos[b*3+k] - g.pos[a*3+k]), e2 = [0, 1, 2].map((k) => g.pos[c*3+k] - g.pos[a*3+k]); const n = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]]; const area = Math.hypot(...n) / 2; const reps = Math.max(1, Math.min(12, Math.round(area * 4000)));
    for (let r = 0; r < reps; r++) for (const [p, q] of [[1/3, 1/3], [.6, .2], [.2, .6], [.2, .2], [.5, .25], [.25, .5], [.1, .1], [.7, .15], [.15, .7]]) { const u = g.uv[a*2]*(1-p-q) + g.uv[b*2]*p + g.uv[c*2]*q, v = g.uv[a*2+1]*(1-p-q) + g.uv[b*2+1]*p + g.uv[c*2+1]*q; pts.push([u, v]); } }
  return texStats(pts, mi);
}

// ---------- nivå 3: staplade avsatser (för byggnader som är några pixlar stora) ----------
// Tvärsnittet (x- och z-utsträckning) mäts i 128 höjdskikt; skikt med nästan samma utsträckning slås ihop till en låda. Siluetten från sidan följer därmed modellens avsatser.
// UV: fasadens största plana yta (en riktig del av byggnadens egen textur) sträcks över varje lådsida, så fönster och neon finns kvar som mönster.
function slabLod(base, tol, mi, target) {
  const { pos, idx, uv, nor } = base, LAY = 128; let ymin = 1e9, ymax = -1e9; for (let i = 0; i < pos.length; i += 3) { ymin = Math.min(ymin, pos[i+1]); ymax = Math.max(ymax, pos[i+1]); }
  const H = ymax - ymin, ext = Array.from({ length: LAY }, () => [1e9, -1e9, 1e9, -1e9]);
  const add = (l, x, z) => { const e = ext[l]; if (x < e[0]) e[0] = x; if (x > e[1]) e[1] = x; if (z < e[2]) e[2] = z; if (z > e[3]) e[3] = z; };
  for (let t = 0; t < idx.length; t += 3) { const P = [0, 1, 2].map((k) => [pos[idx[t+k]*3], pos[idx[t+k]*3+1], pos[idx[t+k]*3+2]]);
    const l0 = Math.max(0, Math.floor(((Math.min(P[0][1], P[1][1], P[2][1]) - ymin) / H) * LAY)), l1 = Math.min(LAY - 1, Math.floor(((Math.max(P[0][1], P[1][1], P[2][1]) - ymin) / H) * LAY - 1e-9));
    for (let l = l0; l <= l1; l++) { const ya = ymin + (l / LAY) * H, yb = ymin + ((l + 1) / LAY) * H;
      for (let k = 0; k < 3; k++) { const a = P[k], b = P[(k+1)%3]; for (const y of [ya, yb]) if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const r = (y - a[1]) / (b[1] - a[1]); add(l, a[0] + r * (b[0] - a[0]), a[2] + r * (b[2] - a[2])); } }
      for (const p of P) if (p[1] >= ya && p[1] <= yb) add(l, p[0], p[2]); } }
  for (let l = 0; l < LAY; l++) if (ext[l][0] > ext[l][1]) { const o = ext[l > 0 ? l - 1 : l + 1]; ext[l] = [...o]; } // skikt utan data (platta ytor): grannens
  const foot = Math.max(...ext.map((e) => Math.max(e[1] - e[0], e[3] - e[2]))), slabs = [];
  for (let l = 0; l < LAY; l++) { const e = ext[l], cur = slabs[slabs.length - 1];
    if (cur && [0, 1, 2, 3].every((k) => Math.abs(e[k] - cur.first[k]) <= tol * foot)) { cur.last = l; for (let k = 0; k < 4; k++) cur.e[k] = k % 2 ? Math.max(cur.e[k], e[k]) : Math.min(cur.e[k], e[k]); }
    else slabs.push({ first: [...e], e: [...e], from: l, last: l }); }
  // UV-ruta: största plana fasadytan (normal längs x eller z), ur två största trianglarna med överlappande UV
  const tr = []; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t], idx[t+1], idx[t+2]]; const e1 = [0, 1, 2].map((k) => pos[b*3+k] - pos[a*3+k]), e2 = [0, 1, 2].map((k) => pos[c*3+k] - pos[a*3+k]); const n = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]]; const len = Math.hypot(...n); if (Math.abs(n[1]) / len > 0.2) continue; tr.push({ area: len / 2, t }); }
  tr.sort((p, q) => q.area - p.area); const box = (t) => { const us = [0, 1, 2].map((k) => uv[idx[t+k]*2]), vs = [0, 1, 2].map((k) => uv[idx[t+k]*2+1]); return [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]; };
  // kandidater: de största fasadytorna (ensamma och ihopslagna med en granne). Den ruta vars ljusstyrka, fönster- och neonandel ligger närmast modellens genomsnitt väljs, så att nivån inte blir mörkare eller fönsterlös.
  const cands = []; for (let k = 0; k < Math.min(60, tr.length); k++) { const b0 = box(tr[k].t); cands.push(b0); for (const c of tr.slice(0, 12)) { if (c === tr[k]) continue; const b1 = box(c.t); if (b1[0] <= b0[1] && b1[1] >= b0[0] && b1[2] <= b0[3] && b1[3] >= b0[2]) { cands.push([Math.min(b0[0], b1[0]), Math.max(b0[1], b1[1]), Math.min(b0[2], b1[2]), Math.max(b0[3], b1[3])]); break; } } }
  for (const w of [0.1, 0.15, 0.2, 0.25, 0.3, 0.4]) for (let u0 = 0; u0 + w <= 1.001; u0 += w / 4) for (let v0 = 0; v0 + w <= 1.001; v0 += w / 4) cands.push([u0, u0 + w, v0, v0 + w]); // glidande rutor över modellens egen textur
  let ub = cands[0], bestErr = Infinity;
  for (const c of cands) { if (c[1] - c[0] < 0.01 || c[3] - c[2] < 0.01) continue; const pts = []; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) pts.push([c[0] + (c[1] - c[0]) * (i + 0.5) / 12, c[2] + (c[3] - c[2]) * (j + 0.5) / 12]);
    const st = texStats(pts, mi), err = 4 * Math.abs(Math.log((st.luma + 1e-5) / (target.luma + 1e-5))) + 20 * Math.abs(st.win - target.win) + 40 * Math.abs(st.neon - target.neon); if (err < bestErr) { bestErr = err; ub = c; } }
  const sh = 0.04; const pu = (u) => ub[0] + (ub[1] - ub[0]) * (sh + u * (1 - 2 * sh)), pv = (v) => ub[2] + (ub[3] - ub[2]) * (sh + v * (1 - 2 * sh));
  const P = [], N = [], U = [], I = [];
  const quad = (p0, p1, p2, p3, n, uvs) => { const b = P.length / 3; for (const [p, q] of [[p0, uvs[0]], [p1, uvs[1]], [p2, uvs[2]], [p3, uvs[3]]]) { P.push(...p); N.push(...n); U.push(pu(q[0]), pv(q[1])); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (const sl of slabs) { const [x0, x1, z0, z1] = sl.e, y0 = ymin + (sl.from / LAY) * H, y1 = ymin + ((sl.last + 1) / LAY) * H, hv = (y1 - y0) / H; // v-sträckning proportionell mot höjden
    const u = (a, b) => [a, b];
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);   // +z
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[0, 0], [1, 0], [1, 1], [0, 1]]);  // -z
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);   // +x
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);  // -x
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); // tak (samma ruta)
  }
  return { pos: Float32Array.from(P), nor: Float32Array.from(N), uv: Float32Array.from(U), idx: Uint32Array.from(I), slabs: slabs.length };
}

// ---------- kvalitetsmått för LOD: silhuett (IoU i tre riktningar), volym, mått och UV-sträckning ----------
function lodQuality(a, b) {
  const R = 160, bbox = (g) => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], g.pos[i+k]); mx[k] = Math.max(mx[k], g.pos[i+k]); } return { mn, mx }; };
  const A = bbox(a), B = bbox(b); const sz = [0, 1, 2].map((k) => A.mx[k] - A.mn[k]);
  const raster = (g, ax) => { const [u, v] = [[0, 1], [1, 2], [0, 2]][ax]; const m = new Uint8Array(R * R); const px = (i, k) => ((g.pos[i*3+k] - A.mn[k]) / sz[k]) * (R - 1);
    for (let t = 0; t < g.idx.length; t += 3) { const p = [0, 1, 2].map((q) => [px(g.idx[t+q], u), px(g.idx[t+q], v)]); const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0]))), x1 = Math.min(R - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0]))), y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1]))), y1 = Math.min(R - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
      const d = (p[1][1] - p[2][1]) * (p[0][0] - p[2][0]) + (p[2][0] - p[1][0]) * (p[0][1] - p[2][1]); if (Math.abs(d) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const l1 = ((p[1][1] - p[2][1]) * (x - p[2][0]) + (p[2][0] - p[1][0]) * (y - p[2][1])) / d, l2 = ((p[2][1] - p[0][1]) * (x - p[2][0]) + (p[0][0] - p[2][0]) * (y - p[2][1])) / d, l3 = 1 - l1 - l2; if (l1 >= -0.05 && l2 >= -0.05 && l3 >= -0.05) m[y * R + x] = 1; } }
    return m; };
  const iou = [0, 1, 2].map((ax) => { const m1 = raster(a, ax), m2 = raster(b, ax); let i = 0, u = 0; for (let k = 0; k < R * R; k++) { if (m1[k] && m2[k]) i++; if (m1[k] || m2[k]) u++; } return i / u; });
  const vol = (g) => { let s = 0; for (let t = 0; t < g.idx.length; t += 3) { const [p, q, r] = [0, 1, 2].map((k) => [g.pos[g.idx[t+k]*3], g.pos[g.idx[t+k]*3+1], g.pos[g.idx[t+k]*3+2]]); s += (p[0]*(q[1]*r[2] - q[2]*r[1]) - p[1]*(q[0]*r[2] - q[2]*r[0]) + p[2]*(q[0]*r[1] - q[1]*r[0])) / 6; } return s; };
  const bboxErr = Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(A.mn[k] - B.mn[k]), Math.abs(A.mx[k] - B.mx[k])]).map((e, i) => e / sz[(i >> 1)]));
  const uvEdge = (g) => { let n = 0, big = 0; for (let t = 0; t < g.idx.length; t += 3) for (let k = 0; k < 3; k++) { const i = g.idx[t+k], j = g.idx[t+(k+1)%3]; const l = Math.hypot(g.uv[i*2] - g.uv[j*2], g.uv[i*2+1] - g.uv[j*2+1]); n++; if (l > 0.15) big++; } return big / n; };
  return { silhouetteIoU: iou.map((v) => +v.toFixed(3)), volumeRatio: +(vol(b) / vol(a)).toFixed(3), maxBBoxErrorShare: +bboxErr.toFixed(4), uvLongEdgesOrig: +uvEdge(a).toFixed(3), uvLongEdgesLod: +uvEdge(b).toFixed(3) };
}

// ---------- huvudflöde ----------
fs.mkdirSync(OUT, { recursive: true });
const loaded = MODELS.map((m) => readGlb(m.file));
const LODONLY = process.argv.includes('--lod'); // --lod: bygg bara geometrin (LOD) och behåll texturer och masker som redan finns
let seps, pal, idOff = 0, albMedian, files = {}, save, oldMeta = null;
if (LODONLY) { oldMeta = JSON.parse(fs.readFileSync(`${OUT}/meta.json`, 'utf8')); idOff = oldMeta.totalWindows; albMedian = oldMeta.models.map((m) => m.albedoMedianLinear); files = oldMeta.files; pal = { P: [oldMeta.neonPrimaries.P0.map((v) => v * 255), oldMeta.neonPrimaries.P1.map((v) => v * 255)], psnr: oldMeta.neonFitPSNR_dB }; seps = oldMeta.models.map((m) => ({ nWin: m.windows })); }
else {
console.log('separerar...'); seps = loaded.map((l, i) => { const s = separate(l.tex, MODELS[i]); console.log(' ', MODELS[i].file, 'fönster', s.nWin); return s; });
pal = fitPalette(seps); console.log('neonpalett', pal.P.map((p) => p.map((v) => v.toFixed(0)).join(',')), 'PSNR', pal.psnr.toFixed(1), 'dB över', pal.n, 'pixlar');
idOff = 0; const masks = seps.map((s) => { const r = buildMask(s, pal, idOff); idOff += s.nWin; return r; });
const cyanById = new Uint8Array(idOff + 1); { let o = 0; seps.forEach((s) => { for (let k = 1; k <= s.nWin; k++) cyanById[o + k] = s.cyanOfWin[k]; o += s.nWin; }); }
// albedonivå per modell (medianen av väggens linjära luma), för att jämna ut de mörka modellerna mot den ljusa
albMedian = seps.map((s) => { const v = []; for (let i = 0; i < s.w * s.h; i += 13) if (!s.mask[i]) v.push(0.2126 * lin(s.alb[i*3]) + 0.7152 * lin(s.alb[i*3+1]) + 0.0722 * lin(s.alb[i*3+2])); v.sort((a, b) => a - b); return v[v.length >> 1]; });


save = (name, w, h, ch, data) => { const b = encodePNG({ w, h, ch, data }); fs.writeFileSync(`${OUT}/${name}`, b); files[name] = { size: [w, h], bytes: b.length, gpuMB: +(w * h * 4 * (name.startsWith('wid') ? 1 : 4 / 3) / 1048576).toFixed(1) }; };
for (const R of RES) {
  const g = R / 64, C = R - 2 * g, A = 2 * R, atl = Buffer.alloc(A * A * 3), atm = Buffer.alloc(A * A * 3);
  const res = seps.map((s, i) => ({ alb: areaResize(s.alb, s.w, s.h, 3, C, C), m: areaResize(masks[i].m, s.w, s.h, 3, C, C) }));
  for (let q = 0; q < 4; q++) { const qx = q & 1, qy = q >> 1; for (let Y = 0; Y < R; Y++) for (let X = 0; X < R; X++) { const lx = Math.max(0, Math.min(C - 1, X - g)), ly = Math.max(0, Math.min(C - 1, Y - g)), o = ((qy * R + Y) * A + qx * R + X) * 3, s = (ly * C + lx) * 3; for (let c = 0; c < 3; c++) { atl[o+c] = res[q].alb[s+c]; atm[o+c] = res[q].m[s+c]; } } }
  save(`albedo_r${R}.png`, A, A, 3, atl); save(`mask_r${R}.png`, A, A, 3, atm);
  if (R <= 512) { // fönster-ID-atlas (nearest): upplösning per modell = R, men aldrig mer än 512
    const Rw = R, gw = Rw / 64, Cw = Rw - 2 * gw, Aw = 2 * Rw, atw = Buffer.alloc(Aw * Aw * 3);
    const ids = seps.map((s, i) => majorityIds(masks[i].wid, s.w, s.h, Cw));
    for (let q = 0; q < 4; q++) { const qx = q & 1, qy = q >> 1; for (let Y = 0; Y < Rw; Y++) for (let X = 0; X < Rw; X++) { const lx = Math.max(0, Math.min(Cw - 1, X - gw)), ly = Math.max(0, Math.min(Cw - 1, Y - gw)), id = ids[q][ly * Cw + lx], o = ((qy * Rw + Y) * Aw + qx * Rw + X) * 3; atw[o] = id & 255; atw[o+1] = id >> 8; atw[o+2] = id && cyanById[id] ? 255 : 0; } }
    save(`wid_r${Rw}.png`, Aw, Aw, 3, atw);
  }
}

}
// geometri: LOD0 = original, LOD1/LOD2 förenklade; foten på y=0, centrerad; UV in i atlasen (samma för alla upplösningar)
// LOD väljs efter kvalitet, inte efter ett fast antal: den enklaste nivå som klarar kraven (siluett-IoU i tre riktningar, volym, måttavvikelse) blir vald.
const CRIT = [null, { iou: 0.97, vol: 0.05, bbox: 0.02, uv: 0.03 }, { iou: 0.95, vol: 0.06, bbox: 0.02, uv: 0.04 }, { iou: 0.96, vol: 0.06, bbox: 0.02, uv: 1 }]; // nivå 3: bara för byggnader några pixlar stora (bortre sidan), UV-sträckning får förekomma // uv: tillåten ökning av andelen långa UV-kanter (sträckt textur)
const passes = (q, c) => Math.min(...q.silhouetteIoU) >= c.iou && Math.abs(q.volumeRatio - 1) <= c.vol && q.maxBBoxErrorShare <= c.bbox && q.uvLongEdgesLod - q.uvLongEdgesOrig <= c.uv;
let SNAPS = null; // ögonblicksbilder för modellen som bearbetas (en QEM-körning)
function pickLod(base, c, maxTris) { // enklaste ögonblicksbild som klarar kraven och är enklare än maxTris
  let best = null;
  for (const g of SNAPS) { const n = g.idx.length / 3; if (n >= maxTris) continue; const q = lodQuality(base, g); if (passes(q, c)) { if (!best || n < best.g.idx.length / 3) best = { g, q, ok: true }; } else if (!best) best = best; }
  if (!best) { const g = SNAPS.find((x) => x.idx.length / 3 < maxTris); if (g) best = { g, q: lodQuality(base, g), ok: false }; }
  return best;
}
const blobs = [], models = [];
const uvMap = (u, q, ax) => 0.5 * (q >> ax & 1) + (1 / 64 + u * 31 / 32) / 2; // g/R = 1/64, C/R = 31/32
loaded.forEach((l, mi) => {
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < l.pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], l.pos[i+k]); mx[k] = Math.max(mx[k], l.pos[i+k]); }
  const off = [-(mn[0] + mx[0]) / 2, -mn[1], -(mn[2] + mx[2]) / 2];
  const base = { pos: Float32Array.from(l.pos), nor: l.nor, uv: l.uv, idx: l.idx };
  { const nt0 = base.idx.length / 3; SNAPS = simplify(base, [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3].map((f) => Math.round(nt0 * f))); }
  const p1 = pickLod(base, CRIT[1], base.idx.length / 3); const p2 = pickLod(base, CRIT[2], p1 ? p1.g.idx.length / 3 : base.idx.length / 3);
  const target0 = geoStats(base, mi);
  let p3 = null, bestTry = null; for (const tol of [0.08, 0.05, 0.035, 0.025, 0.015, 0.008, 0.005, 0.003]) { const g = slabLod(base, tol, mi, target0), q = lodQuality(base, g), m = Math.min(q.silhouetteIoU[0], q.silhouetteIoU[1]); if (!bestTry || m > bestTry.m) bestTry = { m, tol, tris: g.idx.length / 3 }; if (m >= 0.95) { p3 = { g, q, ok: true, tol }; break; } }
  if (!p3) { // reserv: aggressiv kantkollapsning (UV-vakten av) om den klarar siluetten
    const nt0 = base.idx.length / 3; SNAPS = simplify(base, [0.5, 0.4, 0.3, 0.22, 0.16].map((f) => Math.round(nt0 * f)), Infinity);
    for (const g of [...SNAPS].reverse()) { const q = lodQuality(base, g); if (Math.min(q.silhouetteIoU[0], q.silhouetteIoU[1]) >= 0.96 && Math.abs(q.volumeRatio - 1) <= 0.06 && q.maxBBoxErrorShare <= 0.02) { p3 = { g, q, ok: true, tol: 'qem' }; break; } }
  }
  console.log(MODELS[mi].file, 'bästa avsatsförsök', JSON.stringify(bestTry));
  const lods = [base, p1 ? p1.g : base, p2 ? p2.g : (p1 ? p1.g : base), p3 ? p3.g : (p2 ? p2.g : base)]; // nivå 3 = avsatser (bara om siluetten klarar IoU 0,95 från sidan), annars nivå 2
  console.log(MODELS[mi].file, 'LOD3 (avsatser)', p3 ? p3.g.idx.length / 3 + ' tri, ' + p3.g.slabs + ' avsatser, tol ' + p3.tol + ', IoU ' + p3.q.silhouetteIoU.join('/') + ' vol ' + p3.q.volumeRatio : 'saknas');
  console.log(MODELS[mi].file, 'LOD1', p1 && p1.g.idx.length / 3, p1 && p1.ok, 'LOD2', p2 && p2.g.idx.length / 3, p2 && p2.ok);
  const entry = { file: MODELS[mi].file, foot: [mx[0] - mn[0], mx[2] - mn[2]], height: mx[1] - mn[1], windows: seps[mi].nWin, albedoMedianLinear: +albMedian[mi].toFixed(4), lods: [], quality: [] };
  lods.forEach((g, li) => {
    const pos = Float32Array.from(g.pos, (v, i) => v + off[i % 3]), uv = Float32Array.from(g.uv, (v, i) => uvMap(v, mi, i & 1)); // x-axel (u): bit 0 av kvadranten, y-axel (v): bit 1
    const nv = pos.length / 3, ni = g.idx.length; const buf = Buffer.alloc(nv * 32 + ni * 2); let o = 0;
    for (const arr of [pos, g.nor, uv]) for (const v of arr) { buf.writeFloatLE(v, o); o += 4; } for (const v of g.idx) { buf.writeUInt16LE(v, o); o += 2; }
    entry.lods.push({ vertices: nv, indices: ni, triangles: ni / 3, offset: blobs.reduce((a, b) => a + b.length, 0), bytes: buf.length }); blobs.push(buf);
    if (li > 0) entry.quality.push({ lod: li, meetsCriteria: li === 3 ? !!(p3 && p3.ok) : !!([null, p1, p2][li] && [null, p1, p2][li].ok), ...lodQuality(base, g) });
  });
  entry.lodStats = lods.map((g) => { const st = geoStats(g, mi); const t0 = geoStats(base, mi); return { luma: +st.luma.toExponential(3), lumaRatio: +(st.luma / t0.luma).toFixed(3), windowShare: +st.win.toFixed(4), neonShare: +st.neon.toFixed(4) }; });
  models.push(entry);
});
fs.writeFileSync(`${OUT}/lod.bin`, Buffer.concat(blobs));
const meta = { neonPrimaries: { P0: pal.P[0].map((v) => +(v / 255).toFixed(4)), P1: pal.P[1].map((v) => +(v / 255).toFixed(4)), note: 'sRGB 0..1 (kan överstiga 1); neon = mask.R*P0 + mask.G*P1' },
  windowIdEncoding: 'id = wid.R + 256*wid.G (0 = inget fönster), globalt unika; klass = wid.B (0 varm, 255 cyan)', atlas: 'kvadrant q: x = q&1, y = q>>1; kantmarginal R/64', thick: { neonPx: THICK_NEON, windowPx: THICK_WIN },
  totalWindows: idOff, neonFitPSNR_dB: pal.psnr, models, files };
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta, null, 1));
for (const m of models) console.log(m.file, 'foot', m.foot.map((v) => v.toFixed(3)).join('x'), 'h', m.height.toFixed(3), 'LOD tris', m.lods.map((l) => l.triangles).join('/'), '\n   kvalitet', JSON.stringify(m.quality));
console.log('filer', Object.entries(files).map(([k, v]) => `${k} ${(v.bytes / 1048576).toFixed(2)}MB(GPU ${v.gpuMB})`).join('; '));
