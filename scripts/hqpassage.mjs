// Skapar en bearbetad kopia av Project Phantom-modellen med två genomgående passager: de främre hangarernas bakvägg och byggnadens bakvägg
// öppnas (trianglarna klipps mot öppningens rektangel) och en tunnel (golv, tak, två väggar) läggs emellan. Originalfilen ändras inte.
// Användning: node scripts/hqpassage.mjs in.glb ut.glb
import fs from 'fs';
const [inp, outp] = process.argv.slice(2); const b = fs.readFileSync(inp); const jl = b.readUInt32LE(12); const j = JSON.parse(b.slice(20, 20 + jl).toString()); const bin = b.slice(20 + jl + 8);
const p = j.meshes[0].primitives[0]; const rd = (ai, n) => { const a = j.accessors[ai], v = j.bufferViews[a.bufferView], off = (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride || n * 4; return (i) => { const o = []; for (let k = 0; k < n; k++) o.push(bin.readFloatLE(off + i * st + k * 4)); return o; }; };
const P = rd(p.attributes.POSITION, 3), Nn = rd(p.attributes.NORMAL, 3), T = rd(p.attributes.TANGENT, 4), U = rd(p.attributes.TEXCOORD_0, 2); const ia = j.accessors[p.indices], iv = j.bufferViews[ia.bufferView], ioff = (iv.byteOffset || 0) + (ia.byteOffset || 0); const idx = (i) => ia.componentType === 5125 ? bin.readUInt32LE(ioff + i * 4) : bin.readUInt16LE(ioff + i * 2);
const vert = (i) => [...P(i), ...Nn(i), ...T(i), ...U(i)]; // 12 tal per hörn
const lerp = (a, c, t) => a.map((v, k) => v + (c[k] - v) * t);
// Öppningen (högra sidan; den vänstra speglas): samma bredd och höjd som de främre hangarernas inre. Bakväggen ligger i två plan (uppmätt):
// z −0,33 för |x| < 0,51 (utskjutande parti) och z −0,30 utanför; tunneln slutar i respektive plan så att porten ligger i fasaden.
const X0 = 0.42, X1 = 0.78, XS = 0.51, Y0 = -0.313, Y1 = -0.19; // X1 och Y1 ligger fria från modellens egna ytor (en vägg vid x 0,79–0,81 och hangartaket vid y −0,19…−0,17 gav annars z-fighting)
const ZA = -0.33, ZW = -0.30, ZF = -0.052, BZ0 = -0.42, BZ1 = -0.045;
const split = (poly, ax, val) => { const lo = [], hi = []; for (let i = 0; i < poly.length; i++) { const p0 = poly[i], p1 = poly[(i + 1) % poly.length], d0 = p0[ax] - val, d1 = p1[ax] - val; if (d0 <= 0) lo.push(p0); if (d0 >= 0) hi.push(p0); if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) { const m = lerp(p0, p1, d0 / (d0 - d1)); lo.push(m); hi.push(m); } } return [lo.length > 2 ? lo : null, hi.length > 2 ? hi : null]; };
const out = []; const push = (poly) => { for (let i = 1; i + 1 < poly.length; i++) out.push(poly[0], poly[i], poly[i + 1]); };
let cut = 0, wallUv = null;
for (let t = 0; t < ia.count; t += 3) { const tri = [vert(idx(t)), vert(idx(t + 1)), vert(idx(t + 2))]; const c = [0, 1, 2].map((k) => (tri[0][k] + tri[1][k] + tri[2][k]) / 3);
  const e1 = [0, 1, 2].map((k) => tri[1][k] - tri[0][k]), e2 = [0, 1, 2].map((k) => tri[2][k] - tri[0][k]), nz = e1[0] * e2[1] - e1[1] * e2[0], l = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], nz) || 1;
  if (!wallUv && nz / l > 0.9 && Math.abs(c[2] + 0.055) < 0.02 && c[0] > 0.5 && c[0] < 0.7 && c[1] < -0.22) wallUv = [0, 1].map((k) => (tri[0][10 + k] + tri[1][10 + k] + tri[2][10 + k]) / 3);
  const s = c[0] >= 0 ? 1 : -1, lo = s > 0 ? X0 : -X1, hi = s > 0 ? X1 : -X0; const mn = (k) => Math.min(tri[0][k], tri[1][k], tri[2][k]), mx = (k) => Math.max(tri[0][k], tri[1][k], tri[2][k]);
  if (mx(0) <= lo || mn(0) >= hi || mx(1) <= Y0 || mn(1) >= Y1 || mx(2) <= BZ0 || mn(2) >= BZ1) { out.push(...tri); continue; }
  let inside = tri; // allt som ligger i öppningens låda tas bort; resten av triangeln behålls
  for (const [ax, val, keepHi] of [[0, lo, 1], [0, hi, 0], [1, Y0, 1], [1, Y1, 0], [2, BZ0, 1], [2, BZ1, 0]]) { const [pl, ph] = split(inside, ax, val); const outside = keepHi ? pl : ph; if (outside) push(outside); inside = keepHi ? ph : pl; if (!inside) break; }
  cut++; }
if (!wallUv) throw new Error('hittade ingen hangarvägg att hämta texturläge från');
for (const s of [1, -1]) { const quad = (pts, nrm) => { const v = (q, i) => [q[0] * s, q[1], q[2], nrm[0] * s, nrm[1], nrm[2], 1, 0, 0, 1, wallUv[0] + (i & 1) * 0.004, wallUv[1] + (i >> 1) * 0.004]; out.push(v(pts[0], 0), v(pts[1], 1), v(pts[2], 3), v(pts[0], 0), v(pts[2], 3), v(pts[3], 2)); };
  for (const [y, ny] of [[Y0, 1], [Y1, -1]]) { quad([[X0, y, ZF], [X1, y, ZF], [X1, y, ZW], [X0, y, ZW]], [0, ny, 0]); quad([[X0, y, ZW], [XS, y, ZW], [XS, y, ZA], [X0, y, ZA]], [0, ny, 0]); } // golv och tak, i två djup
  quad([[X0, Y0, ZA], [X0, Y0, ZF], [X0, Y1, ZF], [X0, Y1, ZA]], [1, 0, 0]); quad([[X1, Y0, ZF], [X1, Y0, ZW], [X1, Y1, ZW], [X1, Y1, ZF]], [-1, 0, 0]); } // väggarna
const gone = 0;
// ny fil: geometrin oindexerad, bilderna kopieras orörda
const nv = out.length, parts = [], views = [], accs = []; let off = 0; const add = (buf, target) => { const pad = (4 - (buf.length % 4)) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) }); parts.push(buf, Buffer.alloc(pad)); off += buf.length + pad; return views.length - 1; };
const col = (from, n, type) => { const f = Buffer.alloc(nv * n * 4); const mn = Array(n).fill(Infinity), mx = Array(n).fill(-Infinity); out.forEach((v, i) => { for (let k = 0; k < n; k++) { const x = v[from + k]; f.writeFloatLE(x, (i * n + k) * 4); mn[k] = Math.min(mn[k], x); mx[k] = Math.max(mx[k], x); } }); accs.push({ bufferView: add(f, 34962), componentType: 5126, count: nv, type, ...(from === 0 ? { min: mn, max: mx } : {}) }); return accs.length - 1; };
p.attributes = { POSITION: col(0, 3, 'VEC3'), NORMAL: col(3, 3, 'VEC3'), TANGENT: col(6, 4, 'VEC4'), TEXCOORD_0: col(10, 2, 'VEC2') }; delete p.indices;
for (const im of j.images) { const v = j.bufferViews[im.bufferView]; im.bufferView = add(bin.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)); }
j.bufferViews = views; j.accessors = accs; const body = Buffer.concat(parts); j.buffers = [{ byteLength: body.length }];
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + body.length, 8); const h1 = Buffer.alloc(8); h1.writeUInt32LE(js.length, 0); h1.writeUInt32LE(0x4e4f534a, 4); const h2 = Buffer.alloc(8); h2.writeUInt32LE(body.length, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(outp, Buffer.concat([head, h1, js, h2, body])); console.log(`skrev ${outp}: ${nv / 3} trianglar, ${cut} väggtrianglar klippta, ${gone} borttagna i passagen`);
