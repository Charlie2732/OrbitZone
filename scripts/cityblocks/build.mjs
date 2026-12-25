// Gör spelmodeller av kvartershusen i referens/ (originalen ändras inte). Användning: node scripts/cityblocks/build.mjs [namn ...]
// Per byggnad: tre detaljnivåer (meshoptimizer) i en GLB per texturnivå: 512 och 1024 (bara färg), 2048 (färg, normal, metall/råhet).
import fs from 'fs';
import { MeshoptSimplifier } from 'meshoptimizer';
import { chromium } from 'playwright';
const SRC = { office: 'neon_office_complex_01_remesh', residential: 'neon_residential_complex_01_remesh', shopping: 'neon_shopping_center_01_remesh', corporate: 'neon_corporate_building_01_original', corporate2: 'neon_corporate_complex_02_remesh', residential2: 'neon_residential_complex_02_remesh', office2: 'neon_office_complex_02_remesh' }; // corporate: remesh-filen saknar UV och texturer
const LODS = [10000, 5000, 2400]; // nivå 2 stannar där texturkanterna låser (ca 2 100–5 700): hellre fler trianglar än förvrängda texturer
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SRC);
await MeshoptSimplifier.ready;
const browser = await chromium.launch({ channel: 'chromium' }), page = await browser.newPage();
const CT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
for (const name of names) {
  const t0 = Date.now(), b = fs.readFileSync('referens/' + SRC[name] + '.glb'), jl = b.readUInt32LE(12), j = JSON.parse(b.toString('utf8', 20, 20 + jl)), bin0 = 20 + jl + 8;
  const view = (i) => { const v = j.bufferViews[i], s = bin0 + (v.byteOffset || 0); return b.subarray(s, s + v.byteLength); };
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = CT[a.componentType], n = NC[a.type], out = new T(a.count * n), st = v.byteStride || T.BYTES_PER_ELEMENT * n, base = bin0 + (v.byteOffset || 0) + (a.byteOffset || 0);
    const dv = new DataView(b.buffer, b.byteOffset); const get = T === Float32Array ? (o) => dv.getFloat32(o, true) : T === Uint32Array ? (o) => dv.getUint32(o, true) : T === Uint16Array ? (o) => dv.getUint16(o, true) : (o) => dv.getUint8(o);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = get(base + k * st + c * T.BYTES_PER_ELEMENT); return out; };
  const pr = j.meshes[0].primitives[0], pos = acc(pr.attributes.POSITION), nor = acc(pr.attributes.NORMAL), uv = acc(pr.attributes.TEXCOORD_0), nv = pos.length / 3;
  let idx = pr.indices !== undefined ? Uint32Array.from(acc(pr.indices)) : Uint32Array.from({ length: nv }, (_, i) => i);
  const attrs = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { attrs.set(nor.subarray(i * 3, i * 3 + 3), i * 5); attrs[i * 5 + 3] = uv[i * 2]; attrs[i * 5 + 4] = uv[i * 2 + 1]; }
  const lods = []; let cur = idx;
  for (const target of LODS) {
    if (cur.length / 3 > target) { let [r, err] = MeshoptSimplifier.simplifyWithAttributes(cur, pos, 3, attrs, 5, [0.5, 0.5, 0.5, 1.5, 1.5], null, target * 3, 0.05, []);
      if (r.length / 3 > target * 1.15) { [r, err] = MeshoptSimplifier.simplifyWithAttributes(cur, pos, 3, attrs, 5, [0.5, 0.5, 0.5, 1.5, 1.5], null, target * 3, 0.12, []); } // aldrig över texturkanterna (Permissive gav kraftigt förvrängda texturer, underkänt)
      console.log(name, 'mål', target, '->', r.length / 3, 'fel', err.toFixed(4)); cur = r; }
    lods.push(cur);
  }
  // texturer
  const mat = j.materials[0], img = (ti) => j.images[j.textures[ti].source], tex = { color: img(mat.pbrMetallicRoughness.baseColorTexture.index), normal: img(mat.normalTexture.index), mr: img(mat.pbrMetallicRoughness.metallicRoughnessTexture.index) };
  const scaled = {}; for (const [k, im] of Object.entries(tex)) { const b64 = view(im.bufferView).toString('base64'); scaled[k] = {};
    for (const size of k === 'color' ? [512, 1024, 2048] : [2048]) { const url = await page.evaluate(async ([b64, mime, size, q]) => { const bmp = await createImageBitmap(await (await fetch('data:' + mime + ';base64,' + b64)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, size, size); return c.toDataURL('image/jpeg', q); }, [b64, im.mimeType, size, k === 'normal' ? 0.93 : 0.9]); scaled[k][size] = Buffer.from(url.split(',')[1], 'base64'); } }
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], pos[i * 3 + c]); hi[c] = Math.max(hi[c], pos[i * 3 + c]); }
  for (const size of [512, 1024, 2048]) {
    const parts = [], views = [], accs = [], meshes = [], nodes = []; let off = 0;
    const push = (buf, target) => { const pad = (4 - (buf.length % 4)) % 4; views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) }); parts.push(buf, Buffer.alloc(pad)); off += buf.length + pad; return views.length - 1; };
    lods.forEach((ix, li) => { const map = new Map(), order = []; const ni = new Uint32Array(ix.length); for (let k = 0; k < ix.length; k++) { let m = map.get(ix[k]); if (m === undefined) { m = order.length; map.set(ix[k], m); order.push(ix[k]); } ni[k] = m; }
      const n = order.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); order.forEach((o, m) => { P.set(pos.subarray(o * 3, o * 3 + 3), m * 3); N.set(nor.subarray(o * 3, o * 3 + 3), m * 3); U.set(uv.subarray(o * 2, o * 2 + 2), m * 2); });
      const I = n < 65536 ? Uint16Array.from(ni) : ni; const B = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
      const a0 = accs.length; accs.push({ bufferView: push(B(P), 34962), componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi }, { bufferView: push(B(N), 34962), componentType: 5126, count: n, type: 'VEC3' }, { bufferView: push(B(U), 34962), componentType: 5126, count: n, type: 'VEC2' }, { bufferView: push(B(I), 34963), componentType: n < 65536 ? 5123 : 5125, count: I.length, type: 'SCALAR' });
      meshes.push({ name: 'lod' + li, primitives: [{ attributes: { POSITION: a0, NORMAL: a0 + 1, TEXCOORD_0: a0 + 2 }, indices: a0 + 3, material: 0 }] }); nodes.push({ name: 'lod' + li, mesh: li }); });
    const images = [{ mimeType: 'image/jpeg', bufferView: push(scaled.color[size]) }], textures = [{ source: 0, sampler: 0 }], m = { name, doubleSided: false, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 1, roughnessFactor: 1 } };
    if (size === 2048) { images.push({ mimeType: 'image/jpeg', bufferView: push(scaled.normal[2048]) }, { mimeType: 'image/jpeg', bufferView: push(scaled.mr[2048]) }); textures.push({ source: 1, sampler: 0 }, { source: 2, sampler: 0 }); m.normalTexture = { index: 1 }; m.pbrMetallicRoughness.metallicRoughnessTexture = { index: 2 }; }
    const out = { asset: { version: '2.0', generator: 'scripts/cityblocks/build.mjs' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials: [m], textures, images, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], accessors: accs, bufferViews: views, buffers: [{ byteLength: off }] };
    let js = Buffer.from(JSON.stringify(out)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]); const binb = Buffer.concat(parts);
    const head = Buffer.alloc(12); head.write('glTF', 0, 'ascii'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binb.length, 8); const ch = (t, d) => { const h = Buffer.alloc(8); h.writeUInt32LE(d.length, 0); h.write(t, 4, 'ascii'); return Buffer.concat([h, d]); };
    const f = 'public/models/city_blocks/' + name + '_' + size + '.glb'; fs.writeFileSync(f, Buffer.concat([head, ch('JSON', js), ch('BIN\0', binb)])); console.log(' skrev', f, (fs.statSync(f).size / 1e6).toFixed(2), 'MB');
  }
  console.log(name, 'bbox', lo.map((v) => +v.toFixed(3)), hi.map((v) => +v.toFixed(3)), 'trianglar', lods.map((l) => l.length / 3).join('/'), ((Date.now() - t0) / 1000).toFixed(0) + ' s');
}
await browser.close();
