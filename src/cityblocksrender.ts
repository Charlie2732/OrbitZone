// Neon City – Metropolitan Core (dev-provläge ?kvarter): ritar kvartershusen. Ett material per byggnadsfamilj; per familj en InstancedMesh per detaljnivå (högst 12 ritanrop).
// Detaljnivån följer avståndet till kameran: de närmaste husen får flest trianglar, enligt en fast kvot per grafiknivå (så triangelantalet är känt och begränsat).
// Inga egna ljuskällor: gyllene fönster och neon tas ur färgtexturen som egenljus (några rader i den befintliga materialshadern, ingen pow()).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METRO_BASE_Y, type MetroTier } from './citymetro';
import { BLOCK_MODELS as BLOCK_MODELS_OLD, BLOCK_MODELS_V2, blockModelIndex, planProps, LAMP_OUT, type Block } from './cityblocks';
const BLOCK_MODELS = [...BLOCK_MODELS_OLD, ...BLOCK_MODELS_V2]; // V2-modellerna laddas bara när planen använder dem (provläget &husv2=1)
import { buildUrban, planUrban } from './cityurban';
import { planGreen } from './citygreen';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Building } from './citymetro';

export const BLOCK_RES: Record<MetroTier, number> = { lag: 512, medel: 1024, hog: 2048 };
/** Andel av husen (närmast kameran först) som får nivå 0 (10 000 trianglar) respektive högst nivå 1 (5 000); resten nivå 2. Värdena håller banan inom 850 000 trianglar. */
export const BLOCK_QUOTA: Record<MetroTier | 'forslag', [number, number]> = { lag: [0, 0], medel: [0, 0.1], hog: [0.14, 0.45], forslag: [0.5, 1] }; // forslag = föreslagen egen budget för High/Ultra (?kvarterbudget=1, dev)
/** Två taknivåer per familj (office, residential, shopping, corporate), uppmätta ur modellernas vågräta ytor. */
const ROOFS: [number, number][] = [[0.285, 0.385], [0.085, 0.335], [0.265, 0.265], [0.48, 0.75], [9, 9], [9, 9], [9, 9]]; // V2-modellerna (sista tre) har inga uppmätta taknivåer ännu: inga taklinjer
/** Uppmätta vågräta ytor (störst yta) på V2-modellerna: office2, residential2, corporate2. Används bara i &husv2=2. */
const ROOFS_V2: [number, number][] = [[0.24, 0.36], [0.38, 0.64], [0.3, 0.64]];
/** Egenljusets styrka per grafiknivå: texturfönster, glaspartier, texturneon, taklinjer. Hög har starkare glöd i efterbehandlingen (×1,3), så materialet lyser svagare där för att inte bli vitt. */
const EMIT: Record<MetroTier, [number, number, number, number]> = { lag: [1.45, 0.75, 1.55, 1.3], medel: [1.45, 0.75, 1.55, 1.3], hog: [0.95, 0.5, 0.88, 0.72] };
/** Företagsnamn på takskyltar (PROJECT PHANTOM är reserverat för HQ). */
/** Skyltade kvartershus: högst tio i hela staden, var sin begripliga verksamhet. model = husfamilj (0 kontor, 1 bostäder, 2 köpcentrum, 3 högt företagshus); roof = takskylt, annars en mindre skylt vid entrén. */
export const BLOCK_SIGNS: { name: string; model: number; roof: boolean }[] = [
  { name: 'SHOPPING MALL', model: 2, roof: true }, { name: 'HOTEL', model: 3, roof: true }, { name: 'PIZZERIA', model: 1, roof: false }, { name: 'TECH OFFICES', model: 0, roof: true }, { name: 'RESTAURANT', model: 2, roof: false },
  { name: 'APARTMENTS', model: 1, roof: true }, { name: 'BANK', model: 0, roof: false }, { name: 'SKY BAR', model: 3, roof: true }, { name: 'BUSINESS CENTER', model: 0, roof: true }, { name: 'CAFÉ', model: 1, roof: false }];
export interface CityBlocks { propTriangles: number; group: THREE.Group; triangles(): number; instances: number; drawCalls(): number; update(camX: number, camZ: number): void }

export async function loadCityBlocks(plan: Block[], tier: MetroTier, opts: { env?: THREE.Texture; aniso?: number; quota?: [number, number]; towers?: Building[]; urban?: boolean; urbanOnly?: string; polish?: boolean; mergeLod?: boolean; green?: Block[] } = {}): Promise<CityBlocks> {
  const res = BLOCK_RES[tier], quota = opts.quota ?? BLOCK_QUOTA[tier], loader = new GLTFLoader(), group = new THREE.Group(); group.name = 'cityBlocks';
  const used = BLOCK_MODELS.map((_, mi) => plan.some((b) => blockModelIndex(b) === mi));
  const glbs = await Promise.all(BLOCK_MODELS.map((m, mi) => !used[mi] ? null : loader.loadAsync(import.meta.env.BASE_URL + 'models/city_blocks/' + m.name + '_' + res + '.glb')));
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), mt = new THREE.Matrix4();
  const mats = new Float32Array(plan.length * 16); // färdiga matriser per hus: kopieras bara mellan nivåerna
  plan.forEach((b, i) => { q.setFromAxisAngle(up, b.yaw); p.set(b.x, METRO_BASE_Y - 0.22 - BLOCK_MODELS[blockModelIndex(b)].y0 * b.scale, b.z); s.setScalar(b.scale); mt.compose(p, q, s).toArray(mats, i * 16); });
  const meshes: THREE.InstancedMesh[][] = [], tris: number[][] = [];
  BLOCK_MODELS.forEach((M, mi) => {
    if (!used[mi]) { meshes.push([]); tris.push([]); return; }
    const n = plan.filter((b) => blockModelIndex(b) === mi).length, src = [0, 1, 2].map((l) => glbs[mi]!.scene.getObjectByName('lod' + l) as THREE.Mesh), pbr = src[0].material as THREE.MeshStandardMaterial;
    const map = pbr.map!; map.anisotropy = opts.aniso ?? 4;
    let mat: THREE.Material;
    if (tier === 'hog') { pbr.envMap = opts.env ?? null; pbr.envMapIntensity = opts.env ? 2.2 : 1.2; pbr.emissive.set(0x000000); if (pbr.normalMap) pbr.normalMap.anisotropy = opts.aniso ?? 4; mat = pbr; }
    else mat = new THREE.MeshLambertMaterial({ map }); // enkel ljusmodell på svagare nivåer (samma princip som höghusen)
    const roofs = opts.polish && mi >= 4 ? ROOFS_V2[mi - 4] : ROOFS[mi], E = EMIT[tier], glassAll = M.name === 'office' || (!!opts.polish && M.name === 'office2'); // Final Polish (&husv2=2): de nya husen får diskreta taklinjer i turkos och lila, och det nya kontorshusets glas får varmt ljus som det gamla // uppmätta taknivåer (modellens enheter) och egenljusets styrka per grafiknivå
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBPos; varying float vBRim;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBPos = position; vBRim = step(0.55, fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453));');
      if (tier === 'hog') sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n#ifdef USE_MAP\n{ vec3 gT = sampledDiffuseColor.rgb; float gM = smoothstep(1.25, 1.9, gT.b / (gT.r + 0.004)) * (1.0 - smoothstep(0.12, 0.3, gT.b)); roughnessFactor = mix(roughnessFactor * 0.85, 0.1, gM); metalnessFactor = mix(metalnessFactor, 0.92, gM); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.3, 0.6), gM * 0.7); }\n#endif'); // mörkblått glas blir en blank, blåtonad spegel av stadens miljö; metallen något blankare
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBPos; varying float vBRim;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_MAP
          vec3 bT = sampledDiffuseColor.rgb; // linjär färg (texturen är sRGB och avkodas av grafikkortet)
          vec3 bN = normalize(cross(dFdx(vBPos), dFdy(vBPos))); // ytans verkliga normal i husets egna axlar (inte den utjämnade): raka, rena linjer
          float bWall = 1.0 - smoothstep(0.3, 0.5, abs(bN.y)); // lodräta ytor
          // fönster: texturens egna tända fönster (husets verkliga arkitektur). Inga slumpade rutor.
          float bWarm = smoothstep(0.05, 0.18, bT.r - bT.b) * smoothstep(0.1, 0.38, bT.r) * step(bT.g, bT.r) * bWall;
          // mörkblå glaspartier som saknar tända fönster i texturen (kontorshusets fönsterband, övriga hus baksidor): glaset lyser jämnt, delat i våningar och spröjs
          float bGl = bWall * smoothstep(1.25, 1.9, bT.b / (bT.r + 0.004)) * (1.0 - smoothstep(0.12, 0.3, bT.b)) * ${glassAll ? '1.0' : '(smoothstep(0.25, 0.6, -bN.z) * 0.4)'};
          vec2 bF = fract(vec2((vBPos.x + vBPos.z) * 11.0, vBPos.y * 19.0)); // våningsband och glesa, mjuka spröjs: glaset följer husets egen textur (ljusare där texturens glas är ljusare)
          float bGlass = bGl * smoothstep(0.03, 0.09, bF.x) * (1.0 - smoothstep(0.93, 0.99, bF.x)) * smoothstep(0.2, 0.36, bF.y) * (1.0 - smoothstep(0.8, 0.96, bF.y)) * (0.45 + 4.0 * bT.b) * 0.75 * (1.0 - bWarm);
          // neon: texturens egna turkosa och lila linjer, plus en rak linje på väggen precis under varje takkant
          float bNeon = smoothstep(0.08, 0.25, max(min(bT.g, bT.b) - bT.r, min(bT.r, bT.b) - bT.g)) * smoothstep(0.15, 0.45, max(bT.g, bT.b));
          float bRimA = vBRim * bWall * smoothstep(${(roofs[0] - 0.04).toFixed(3)}, ${(roofs[0] - 0.032).toFixed(3)}, vBPos.y) * (1.0 - smoothstep(${(roofs[0] - 0.006).toFixed(3)}, ${(roofs[0] + 0.002).toFixed(3)}, vBPos.y));
          float bRimB = vBRim * bWall * smoothstep(${(roofs[1] - 0.04).toFixed(3)}, ${(roofs[1] - 0.032).toFixed(3)}, vBPos.y) * (1.0 - smoothstep(${(roofs[1] - 0.006).toFixed(3)}, ${(roofs[1] + 0.002).toFixed(3)}, vBPos.y));
          vec3 bRim = ${mi % 2 === 0 ? 'vec3(0.2, 0.72, 1.0)' : 'vec3(0.72, 0.16, 0.8)'} * bRimA + ${mi % 2 === 0 ? 'vec3(0.72, 0.16, 0.8)' : 'vec3(0.2, 0.72, 1.0)'} * bRimB;
          vec3 bHue = bT / (max(bT.r, max(bT.g, bT.b)) + 0.001); // neonets rena färg: styrkan begränsas, så glöden blir turkos eller lila och aldrig vit
          totalEmissiveRadiance += vec3(1.0, 0.43, 0.07) * ((0.6 + 0.5 * bT.r) * bWarm * ${E[0].toFixed(2)} + bGlass * ${E[1].toFixed(2)}) + bHue * bHue * bNeon * ${E[2].toFixed(2)} + bRim * ${E[3].toFixed(2)};
          float bLit = max(max(bWarm, bGlass), max(bNeon, max(bRimA, bRimB)));
          diffuseColor.rgb *= mix(mix(vec3(0.7, 0.78, 1.3), vec3(1.0), bNeon), vec3(0.7, 0.36, 0.1), max(bWarm, bGlass));
          totalEmissiveRadiance += (diffuseColor.rgb + 0.014) * vec3(0.11, 0.1, 0.25) * (1.0 - bLit) * (0.8 + 0.5 * abs(bN.y)); // fasaderna blir aldrig helt svarta, och taken läses mot väggarna
        #endif`);
    };
    mat.customProgramCacheKey = () => 'cityblocks8' + tier + M.name + (opts.polish ? 'p' : '');
    meshes.push(src.map((m, l) => { const im = new THREE.InstancedMesh(m.geometry, mat, Math.max(1, n)); im.count = 0; im.frustumCulled = false; im.renderOrder = -4; im.name = M.name + l; group.add(im); return im; }));
    tris.push(src.map((m) => m.geometry.index!.count / 3));
  });
  const props = planProps(plan, opts.towers ?? []), groundY = METRO_BASE_Y - 0.22;
  { // gatlyktor och träd: två instansierade nät (ett ritanrop var), färgen ligger i hörnen, inga ljuskällor
    const paint = (g: THREE.BufferGeometry, f: (y: number) => [number, number, number]): THREE.BufferGeometry => { const n = g.toNonIndexed(), pa = n.getAttribute('position'), col = new Float32Array(pa.count * 3); for (let i = 0; i < pa.count; i++) col.set(f(pa.getY(i)), i * 3); n.setAttribute('color', new THREE.BufferAttribute(col, 3)); n.deleteAttribute('uv'); n.deleteAttribute('normal'); return n; };
    const lampG = mergeGeometries([paint(new THREE.CylinderGeometry(0.009, 0.014, 0.44, 5).translate(0, 0.22, 0), () => [0.05, 0.055, 0.075]), paint(new THREE.BoxGeometry(0.03, 0.02, 0.03).translate(0, 0.01, 0), () => [0.05, 0.055, 0.075]), paint(new THREE.BoxGeometry(0.014, 0.012, 0.13).translate(0, 0.445, -0.055), () => [0.05, 0.055, 0.075]), paint(new THREE.BoxGeometry(0.036, 0.014, 0.075).translate(0, 0.434, -0.1), () => [2.3, 1.6, 0.8])])!; // smal konisk stolpe med fot, arm in över trottoaren och en liten varm armatur
    const treeG = mergeGeometries([paint(new THREE.BoxGeometry(0.03, 0.14, 0.03).translate(0, 0.07, 0), () => [0.035, 0.03, 0.04]), paint(new THREE.IcosahedronGeometry(0.13, 1).scale(1, 1.3, 1).translate(0, 0.26, 0), (y) => { const k = Math.min(1, Math.max(0, (y - 0.1) / 0.4)); return [0.008 + 0.03 * k, 0.035 + 0.13 * k, 0.03 + 0.05 * k]; })])!;
    const pm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    for (const [kind, geo, name] of [[0, lampG, 'cityLamps'], [1, treeG, 'cityTreesOld']].slice(0, opts.urban === false ? 2 : 1) as [number, THREE.BufferGeometry, string][] /* träden ritas av stadsmiljön (cityurban.ts) */) { const list = props.filter((pr) => pr.kind === kind), im = new THREE.InstancedMesh(geo, pm, Math.max(1, list.length));
      list.forEach((pr, k) => { q.setFromAxisAngle(up, pr.yaw); p.set(pr.x, groundY, pr.z); s.set(pr.s, pr.s, pr.s); im.setMatrixAt(k, mt.compose(p, q, s)); }); im.count = list.length; im.frustumCulled = false; im.name = name; group.add(im); }
    console.info('[stad] gatumiljö: ' + props.filter((pr) => pr.kind === 0).length + ' lyktor, ' + props.filter((pr) => pr.kind === 1).length + ' träd');
  }
  const green = opts.green && opts.urban !== false ? planGreen(planUrban(plan, opts.towers ?? []), plan, opts.towers ?? [], opts.green) : undefined;
  if (green) console.info('[stad] grönska: ' + green.parks + ' parker, ' + green.trees.length + ' träd, ' + green.small.length + ' buskar och bänkar');
  const urban = opts.urban === false ? { group: new THREE.Group(), triangles: () => 0, drawCalls: 1, info: 'av', update: () => {} } : buildUrban(plan, opts.towers ?? [], groundY, opts.urbanOnly, tier === 'hog', green); group.add(urban.group); console.info('[stad] stadsmiljö: ' + urban.info + '; ' + urban.triangles() + ' trianglar, ' + urban.drawCalls + ' ritanrop');
  if (tier === 'hog') { // High och Ultra: mjuk kontaktskugga runt varje kvartershus (ett ritanrop, ingen skuggkarta)
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), SP = 0.9, sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
      vertexShader: 'attribute vec2 aSize; varying vec2 vP; varying vec2 vS; void main() { vP = position.xz * aSize; vS = aSize * 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; varying vec2 vS; void main() { vec2 d = abs(vP) - (vS - ' + SP.toFixed(2) + '); float o = clamp(length(max(d, 0.0)) / ' + SP.toFixed(2) + ', 0.0, 1.0); float f = 1.0 - o; gl_FragColor = vec4(0.0, 0.0, 0.02, f * f * 0.6); }' }), im = new THREE.InstancedMesh(g, sm, plan.length), size = new Float32Array(plan.length * 2);
    plan.forEach((b, i) => { q.setFromAxisAngle(up, b.yaw); p.set(b.x, groundY + 0.015, b.z); s.set(b.w + 2 * SP, 1, b.d + 2 * SP); im.setMatrixAt(i, mt.compose(p, q, s)); size[i * 2] = b.w + 2 * SP; size[i * 2 + 1] = b.d + 2 * SP; });
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 2)); im.frustumCulled = false; im.renderOrder = -6; im.name = 'cityBlockShadows'; group.add(im); }
  // varm markbelysning (ett ritanrop, ingen ljuskälla): ett mjukt sken som är starkast vid fasaden och avtar utåt med rundade hörn, tydligast på entrésidan. Inga hårda kanter.
  { const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), PAD = 2.2, lot = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: 'attribute vec2 aSize; attribute vec2 aLamp; varying vec2 vP; varying vec2 vS; varying vec2 vL; void main() { vL = aLamp; vP = position.xz * aSize; vS = aSize * 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; varying vec2 vS; varying vec2 vL; void main() { vec2 d = abs(vP) - (vS - ' + PAD.toFixed(2) + ' - 0.35); float o = clamp(length(max(d, 0.0)) / ' + PAD.toFixed(2) + ', 0.0, 1.0); float f = 1.0 - o; f = f * f * f; float inner = clamp(1.0 + min(max(d.x, d.y), 0.0) / 0.9, 0.0, 1.0); float front = 0.55 + 0.45 * smoothstep(-0.2, 0.6, vP.y / vS.y); vec2 lp = vec2(abs(vP.x), vP.y) - (vS - ' + (PAD - LAMP_OUT).toFixed(2) + '); float lamp = 1.0 - clamp(length(lp) / 0.7, 0.0, 1.0); lamp *= lamp * (vP.x < 0.0 ? vL.x : vL.y); gl_FragColor = vec4(vec3(1.0, 0.5, 0.14) * f * inner * front * 0.2 + vec3(1.0, 0.62, 0.25) * lamp * 0.55, 1.0); }' }), plan.length);
    const size = new Float32Array(plan.length * 2), lampOk = new Float32Array(plan.length * 2); props.forEach((pr) => { if (pr.kind === 0) lampOk[pr.block * 2 + (pr.side < 0 ? 0 : 1)] = 1; });
    plan.forEach((b, i) => { q.setFromAxisAngle(up, b.yaw); p.set(b.x, METRO_BASE_Y - 0.22 + 0.03, b.z); s.set(b.w + 2 * PAD, 1, b.d + 2 * PAD); lot.setMatrixAt(i, mt.compose(p, q, s)); size[i * 2] = b.w + 2 * PAD; size[i * 2 + 1] = b.d + 2 * PAD; });
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 2)); g.setAttribute('aLamp', new THREE.InstancedBufferAttribute(lampOk, 2)); lot.frustumCulled = false; lot.renderOrder = -5; lot.name = 'cityLots'; group.add(lot); }
  // skyltar (ett ritanrop, en gemensam textur): tio verksamheter jämnt fördelade runt staden, helst på husen närmast ytterkanten (närmast kameran); ingen skylt används två gånger
  { const rows = BLOCK_SIGNS.length, used = new Set<number>(), picks: number[] = [];
    BLOCK_SIGNS.forEach((sg, k) => { const ta = (k / rows) * Math.PI * 2; let best = -1, bs = 1e9;
      plan.forEach((b, i) => { if (b.model !== sg.model || b.variant || used.has(i)) return; let da = Math.abs(Math.atan2(b.x, b.z) - ta) % (Math.PI * 2); if (da > Math.PI) da = Math.PI * 2 - da; const sc = da + (4 - b.ring) * 0.3; if (sc < bs) { bs = sc; best = i; } });
      picks.push(best); if (best >= 0) used.add(best); });
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160 * rows; const c2 = cv.getContext('2d')!;
    BLOCK_SIGNS.forEach((sg, r) => { const col = sg.roof ? '#c6ecff' : '#ffd9a0'; c2.fillStyle = '#060912'; c2.fillRect(0, r * 160, 1024, 160); c2.strokeStyle = col; c2.globalAlpha = 0.7; c2.lineWidth = 6; c2.strokeRect(7, r * 160 + 7, 1010, 146); c2.globalAlpha = 1;
      c2.fillStyle = col; c2.font = '700 98px "Segoe UI", Arial, sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText(sg.name.split('').join('\u200a'), 512, r * 160 + 86, 930); });
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = opts.aniso ?? 4;
    const g = new THREE.PlaneGeometry(1, 1), sm = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: false, toneMapped: true });
    sm.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec2 bUv = vMapUv; if (!gl_FrontFacing) bUv.x = 1.0 - bUv.x; diffuseColor *= texture2D(map, bUv);'); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRow;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.y = (aRow + vMapUv.y) / ' + rows.toFixed(1) + ';'); }; // baksidan visar texten rättvänd
    const sign = new THREE.InstancedMesh(g, sm, rows), rowA = new Float32Array(rows); let n = 0;
    picks.forEach((bi, k) => { if (bi < 0) return; const b = plan[bi], sg = BLOCK_SIGNS[k], M = BLOCK_MODELS[b.model], sw = sg.roof ? Math.min(b.w * 0.55, 2.8) : Math.min(b.w * 0.34, 1.5), sh2 = sw / 6.4;
      q.setFromAxisAngle(up, b.yaw);
      if (sg.roof) p.set(b.x, groundY + (ROOFS[b.model][1] - M.y0) * b.scale + sh2 * 0.46, b.z); // står med underkanten i taket
      else { const lz = b.d / 2 + 0.04; p.set(b.x + lz * Math.sin(b.yaw), groundY + Math.min(0.62, b.h * 0.3), b.z + lz * Math.cos(b.yaw)); } // på huvudfasaden, strax över entrén
      s.set(sw, sh2, 1); sign.setMatrixAt(n, mt.compose(p, q, s)); rowA[n] = rows - 1 - k; n++; });
    g.setAttribute('aRow', new THREE.InstancedBufferAttribute(rowA, 1)); sign.count = n; sign.frustumCulled = false; sign.name = 'cityBlockSigns'; group.add(sign); }
  const order = plan.map((_, i) => i), dist = new Float32Array(plan.length), cnt = BLOCK_MODELS.map(() => [0, 0, 0]); let lx = 1e9, lz = 1e9;
  const merge = !!opts.mergeLod && tier !== 'hog'; // &husv2=3: V2-modellernas lägsta nivå ritas med den mer detaljerade mellannivån (nästan samma triangelantal), så de två nivåerna blir ett ritanrop. High och Ultra är oförändrade
  const update = (cx: number, cz: number): void => {
    if (Math.hypot(cx - lx, cz - lz) < 1.5) return; lx = cx; lz = cz; urban.update(cx, cz); // bara när kameran flyttat sig märkbart i stadens ram
    for (let i = 0; i < plan.length; i++) dist[i] = Math.hypot(plan[i].x - cx, plan[i].z - cz);
    order.sort((a, b) => dist[a] - dist[b]);
    for (const c of cnt) c[0] = c[1] = c[2] = 0;
    const n0 = quota[0] * plan.length, n1 = quota[1] * plan.length;
    for (let r = 0; r < order.length; r++) { const i = order[r], m = blockModelIndex(plan[i]), l0 = r < n0 ? 0 : r < n1 ? 1 : 2, l = merge && m >= 4 && l0 === 2 ? 1 : l0, im = meshes[m][l]; (im.instanceMatrix.array as Float32Array).set(mats.subarray(i * 16, i * 16 + 16), cnt[m][l]++ * 16); }
    meshes.forEach((ms, m) => ms.forEach((im, l) => { im.count = cnt[m][l]; im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; }));
  };
  update(0, 60);
  return { group, instances: plan.length, update, triangles: () => { let t = 0; meshes.forEach((ms, m) => ms.forEach((im, l) => { t += im.count * tris[m][l]; })); return t; }, drawCalls: () => meshes.flat().filter((im) => im.count > 0).length + (tier === 'hog' ? 4 : 3) + urban.drawCalls, propTriangles: props.reduce((a, pr) => a + (pr.kind === 0 ? 24 : 0), 0) + urban.triangles() };
}
