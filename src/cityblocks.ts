// Neon City – Metropolitan Core (dev-provläge ?kvarter): kvartershus mellan rondellen och ytterringen. Rena beräkningar, testbara.
// Fyra byggnadsfamiljer (public/models/city_blocks, gjorda med scripts/cityblocks/build.mjs). Staden är densamma i alla grafiklägen; bara textur- och detaljnivå skiljer.
import { ROAD, ROAD_OUTER, gateDist, HQ_GATE } from './cityroads';
import { roadClearance, mallStreetGap } from './cityroadmask';
import { METRO_SECTORS, MODELS, type Building } from './citymetro';

/** Modellernas uppmätta mått (GLB:ns enheter): bredd längs x, djup längs z, höjd, och lägsta punkt. */
export interface BlockModel { name: string; w: number; d: number; h: number; y0: number; tall: boolean }
export const BLOCK_MODELS: BlockModel[] = [
  { name: 'office', w: 1.902, d: 1.115, h: 0.853, y0: -0.43, tall: false },
  { name: 'residential', w: 1.901, d: 1.044, h: 1.133, y0: -0.567, tall: false },
  { name: 'shopping', w: 1.904, d: 1.299, h: 0.585, y0: -0.293, tall: false },
  { name: 'corporate', w: 1.631, d: 0.896, h: 1.904, y0: -0.952, tall: true },
];
export interface Block { variant?: 1; model: number; x: number; z: number; yaw: number; scale: number; w: number; d: number; h: number; ring: number }

/** Building Diversity V2 (dev-provläget &husv2=1): en andra modell per familj för kontor (0), bostäder (1) och företagshus (3). k = skala mot husets gamla skala, vald så att foten ryms i den gamla tomten och proportionerna är modellens egna. */
export const BLOCK_MODELS_V2: (BlockModel & { family: number; k: number })[] = [
  { name: 'office2', w: 1.907, d: 0.742, h: 1.15, y0: -0.58, tall: false, family: 0, k: 0.9 },
  { name: 'residential2', w: 1.903, d: 0.85, h: 1.675, y0: -0.842, tall: false, family: 1, k: 0.85 },
  { name: 'corporate2', w: 0.922, d: 0.739, h: 1.904, y0: -0.953, tall: true, family: 3, k: 1.12 },
];
/** Index i renderarens modellista: de fyra gamla följt av V2-modellerna. */
export function blockModelIndex(b: Block): number { return b.variant ? BLOCK_MODELS.length + BLOCK_MODELS_V2.findIndex((m) => m.family === b.model) : b.model; }
/** Ersätter vartannat hus i varje familj (ordnade efter rad och vinkel, så de sprids jämnt runt staden) med familjens nya modell. Antal, lägen och vridning är oförändrade; köpcentrum rörs inte. Familjen (model) behålls, så skyltar, parkeringar och grannregler gäller som förut. */
export function diversifyBlocks(blocks: Block[]): Block[] {
  const out = blocks.map((b) => ({ ...b }));
  for (const V of BLOCK_MODELS_V2) {
    const list = out.filter((b) => b.model === V.family).sort((a, b) => a.ring - b.ring || Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z));
    list.forEach((b, i) => { if (i % 2) return; b.variant = 1; b.scale *= V.k; b.w = V.w * b.scale; b.d = V.d * b.scale; b.h = V.h * b.scale; });
  }
  return out;
}
/** Final Polish (&husv2=2): tar bort det mest repetitiva huset per modell (det som står närmast ett annat hus av exakt samma modell), sju hus totalt. Övriga hus är orörda. */
export function trimBlocks(blocks: Block[]): Block[] {
  const drop = new Set<number>();
  for (let mi = 0; mi < BLOCK_MODELS.length + BLOCK_MODELS_V2.length; mi++) {
    let best = -1, bd = 1e9;
    blocks.forEach((b, i) => { if (blockModelIndex(b) !== mi) return; let nd = 1e9; blocks.forEach((o, k) => { if (k !== i && blockModelIndex(o) === mi) nd = Math.min(nd, Math.hypot(o.x - b.x, o.z - b.z)); }); if (nd < bd - 1e-9) { bd = nd; best = i; } });
    if (best >= 0) drop.add(best);
  }
  return blocks.filter((_, i) => !drop.has(i));
}
export const BLOCK_ROAD_GAP = 0.55; // minsta avstånd från en husvägg till närmaste vägyta
export const BLOCK_GAP = 0.45; // minsta avstånd mellan två hus
export const BLOCK_IN = ROAD.hub + ROAD.hubHalf + BLOCK_ROAD_GAP, BLOCK_OUT = ROAD.ring - ROAD.ringHalf - BLOCK_ROAD_GAP;
export const OUTER_IN = ROAD_OUTER + 1, OUTER_OUT = 48.6; // ytterkanten utanför ringvägen (där höghusen stod)
/** Kvartersrader enligt V3-layouten: fyra rader i mittfältet och en utanför ringvägen. Få, stora hus med luft emellan. */
const RINGS: { r: number; outer: boolean }[] = [{ r: 22.9, outer: false }, { r: 27.6, outer: false }, { r: 32.4, outer: false }, { r: 36.8, outer: false }, { r: 45.75, outer: true }];
export const BLOCK_RINGS = RINGS.length;
/** Minsta avstånd (enheter) mellan två hus ur samma familj; köpcentrum (2) längst isär. */
export const FRONT_SHIFT = 0.6;
export const SAME_GAP = [8, 8, 15, 7];
/** Höghusens största fot (enheter) och höjdtak: de förstoras likformigt mot en målhöjd, aldrig bredare än så. */
export const TOWER_FOOT = 2.3, TOWER_MAX_H = 7.8;

function seeded(seed: number): () => number { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

/** Rektangelns fyra hörn (x, z) i världen. yaw vrider runt höjdaxeln som three (x' = x·cos + z·sin). */
export function corners(x: number, z: number, w: number, d: number, yaw: number, pad = 0): number[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2 + pad, hd = d / 2 + pad, o: number[] = [];
  for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) o.push(x + lx * c + lz * s, z - lx * s + lz * c);
  return o;
}
/** Sant om två konvexa fyrhörningar (hörnlistor) överlappar (separerande axlar). */
export function quadsOverlap(a: number[], b: number[]): boolean {
  for (const q of [a, b]) for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, nx = q[j * 2 + 1] - q[i * 2 + 1], nz = -(q[j * 2] - q[i * 2]);
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let k = 0; k < 4; k++) { const pa = a[k * 2] * nx + a[k * 2 + 1] * nz, pb = b[k * 2] * nx + b[k * 2 + 1] * nz; a0 = Math.min(a0, pa); a1 = Math.max(a1, pa); b0 = Math.min(b0, pb); b1 = Math.max(b1, pb); }
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}
/** Sant om rektangeln ligger fritt från vägar, portvägar, rondell och ytterring (provtagning längs kanterna). outer = zonen utanför ringvägen. */
export function clearOfRoads(x: number, z: number, w: number, d: number, yaw: number, gap = BLOCK_ROAD_GAP, outer = false): boolean {
  const q = corners(x, z, w, d, yaw), lo = outer ? OUTER_IN : BLOCK_IN - BLOCK_ROAD_GAP + gap, hi = outer ? OUTER_OUT : BLOCK_OUT + BLOCK_ROAD_GAP - gap;
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; for (let t = 0; t < 1; t += 0.125) {
    const px = q[i * 2] + (q[j * 2] - q[i * 2]) * t, pz = q[i * 2 + 1] + (q[j * 2 + 1] - q[i * 2 + 1]) * t, r = Math.hypot(px, pz);
    if (r < lo || r > hi) return false;
    if (mallStreetGap(px, pz) < gap) return false; // huvudinfarten (provläget &mall=1) går även genom ytterkanten
    if (outer) continue;
    if (roadClearance(px, pz) < gap) return false;
    if (gateDist(px, pz) < HQ_GATE.half + gap) return false;
  } }
  return mallStreetGap(x, z) >= gap && (outer || roadClearance(x, z) >= gap);
}

/** Placerar kvartershusen. Samma resultat varje gång (fast frö). Aldrig samma modell som grannen i raden eller som närmaste hus i raden innanför. */
export function planBlocks(): Block[] {
  const rnd = seeded(73), out: Block[] = [], quads: number[][] = [];
  RINGS.forEach(({ r: R, outer }, ring) => {
    const k = Math.min(1, ring / 3); // 0 innerst, 1 ytterst i mittfältet
    let a = rnd() * 0.3, prev = -1, slot = 0; const end = a + Math.PI * 2, row: Block[] = [];
    while (a < end) {
      let near = -1, nd = 1e9; if (!outer) for (const b of out) if (b.ring === ring - 1) { const dd = Math.hypot(b.x - R * Math.sin(a), b.z - R * Math.cos(a)); if (dd < nd) { nd = dd; near = b.model; } }
      const first = row.length ? row[0].model : -1, closing = a > end - 0.25; // sista husen i varvet får inte heller likna det första
      const px = R * Math.sin(a + 2.5 / R), pz = R * Math.cos(a + 2.5 / R), same = (m: number): boolean => out.some((b) => b.model === m && Math.hypot(b.x - px, b.z - pz) < SAME_GAP[m]); // samma familj aldrig nära, inte heller över raderna
      const cand = [0, 1, 2, 3].filter((m) => m !== prev && m !== near && !same(m) && !(closing && m === first) && (ring >= 1 || !BLOCK_MODELS[m].tall));
      const pool = cand.length ? cand : [0, 1, 2].filter((m) => m !== prev && !(closing && m === first));
      let model = pool[Math.floor(rnd() * pool.length)]; if (model === 0 && pool.length > 1 && rnd() < 0.6) model = pool.filter((m) => m !== 0)[Math.floor(rnd() * (pool.length - 1))]; // kontorshuset saknar tända fönster i sin textur: används sparsamt
      const M = BLOCK_MODELS[model];
      const long = M.tall ? 2.6 + 0.7 * rnd() + 0.3 * k : outer ? 5.2 + 1.8 * rnd() : 4.4 + 1.7 * rnd() + 0.5 * k, scale = long / M.w, w = M.w * scale, d = M.d * scale;
      const radial = !outer && rnd() < 0.18, flip = rnd() < 0, // huvudfasaden (modellens +z) vänds alltid utåt mot kameran: baksidorna saknar fönster i texturerna (slumptalet dras ändå, så planen i övrigt är stabil)
        span = (radial ? d : w) / R;
      const th = a + span / 2, x = R * Math.sin(th), z = R * Math.cos(th), yaw = th + (radial ? Math.PI / 2 : 0) + (flip ? Math.PI : 0);
      const q = corners(x, z, w, d, yaw, BLOCK_GAP / 2);
      if (th + span / 2 < end - 0.5 / R && clearOfRoads(x, z, w, d, yaw, BLOCK_ROAD_GAP, outer) && !quads.some((o) => quadsOverlap(o, q)) && !out.some((b) => b.model === model && Math.hypot(b.x - x, b.z - z) < SAME_GAP[model] * 0.8)) { // sista villkoret: samma familj aldrig nära, mätt mellan husens mittpunkter
        const b = { model, x, z, yaw, scale, w, d, h: M.h * scale, ring }; slot++;
        if (outer && slot % 5 === 3) { a = th + span / 2 + 0.7 / R; continue; } // var femte tomt i ytterkanten lämnas åt höghus (ersättning, inte fler byggnader)
        out.push(b); row.push(b); quads.push(q); prev = model;
        a = th + span / 2 + (outer ? (row.length % 3 === 0 ? 2.6 + 0.8 * rnd() : 0.7 + 0.7 * rnd()) : 0.7 + 1.0 * rnd()) / R; // täta kvarter med smala lokala gator; i ytterkanten lämnar var tredje lucka plats för ett höghus
      } else a += 0.6 / R;
    }
    if (row.length > 2 && row[row.length - 1].model === row[0].model) { out.pop(); quads.pop(); } // varvet sluts: sista huset får inte likna det första (hellre en lucka)
  });
  // Horizon Bay 1C: köpcentrum och kontor i ytterraden flyttas upp till 0,6 enheter inåt (mot ringvägen), så att en parkering får plats framför entrén mot yttervägen. Höjd, skala och vridning är orörda.
  out.forEach((b) => { if (b.ring !== 4 || (b.model !== 2 && b.model !== 0)) return; const r = Math.hypot(b.x, b.z), sh = Math.min(FRONT_SHIFT, r - b.d / 2 - OUTER_IN - 0.03); if (sh > 0.05) { b.x -= (sh * b.x) / r; b.z -= (sh * b.z) / r; } });
  return out;
}

/** V3-layouten: höghusen ersätts och omfördelas. Var sjätte flyttas in bland kvarteren, var femte står kvar i ytterkanten (förgrunden) om platsen är fri, övriga ersätts av kvartershusen. Modeller och detaljnivåer är oförändrade. */
export function spreadTowers(plan: Building[], blocks: Block[]): Building[] {
  const rnd = seeded(131), quads = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw, BLOCK_GAP / 2)), out: Building[] = []; let outerN = 0;
  plan.forEach((b, i) => {
    if (b.model === 3) return; // den låga breda modellen blir aldrig ett landmärke (förstorad ser den ut som en kloss)
    if (i % 8 === 3) { const want = 0.8 + 0.2 * rnd(); for (let tries = 0; tries < 80; tries++) { // landmärken: likformigt förstorade så att de dominerar över kvartershusen
      const r = BLOCK_IN + 7.5 + rnd() * (BLOCK_OUT - BLOCK_IN - 8.5), th = b.theta + (rnd() - 0.5) * 1.2, k = (r - BLOCK_IN) / (BLOCK_OUT - BLOCK_IN);
      const hMax = (4.4 + 3.4 * k) * want, s = Math.min(hMax / b.height, TOWER_FOOT / b.foot), foot = b.foot * s, x = r * Math.sin(th), z = r * Math.cos(th); // lägre nära mitten: sikten mot Project Phantom
      const q = corners(x, z, foot, foot, th, BLOCK_GAP / 2);
      if (!clearOfRoads(x, z, foot, foot, th) || quads.some((o) => quadsOverlap(o, q))) continue;
      quads.push(q);
      const t2 = ((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      out.push({ ...b, theta: t2, radius: r, foot, scale: foot / MODELS[b.model].foot, height: b.height * s, yaw: b.yaw + (t2 - b.theta), sector: Math.min(METRO_SECTORS - 1, Math.floor((t2 / (2 * Math.PI)) * METRO_SECTORS)) }); return;
    } return; }
    if (i % 3 !== 1 || outerN >= 23) return; // ersatt av kvartershus
    const s = Math.min((4.8 + 3.0 * rnd()) / b.height, TOWER_FOOT / b.foot), foot = b.foot * s; // förgrundens landmärken: ungefär dubbla höjden mot kvartershusen
    for (let tries = 0; tries < 40; tries++) { // söker en ledig plats i ytterkanten nära sin gamla
      const th = b.theta + (tries ? (rnd() - 0.5) * 0.5 : 0), lo = OUTER_IN + 0.75 * foot, r = lo + rnd() * (OUTER_OUT - 0.75 * foot - lo), q = corners(r * Math.sin(th), r * Math.cos(th), foot, foot, th, BLOCK_GAP / 2);
      if (quads.some((o) => quadsOverlap(o, q))) continue;
      const t2 = ((th % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      quads.push(q); outerN++; out.push({ ...b, theta: t2, radius: r, foot, scale: foot / MODELS[b.model].foot, height: b.height * s, yaw: b.yaw + (t2 - b.theta), sector: Math.min(METRO_SECTORS - 1, Math.floor((t2 / (2 * Math.PI)) * METRO_SECTORS)) }); return;
    }
  });
  return out;
}

/** Gatumiljö (dev-provläget): gatlyktor vid husens främre hörn och enstaka träd i de bredare mellanrummen. kind 0 = lykta, 1 = träd. */
export interface Prop { kind: 0 | 1; x: number; z: number; yaw: number; s: number; block: number; side: number }
export const LAMP_OUT = 0.55;
export function planProps(blocks: Block[], towers: Building[]): Prop[] {
  const quads = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw, 0.25)), tw = towers.map((t) => ({ x: t.radius * Math.sin(t.theta), z: t.radius * Math.cos(t.theta), r: t.foot * 0.71 + 0.3 })), out: Prop[] = [];
  const free = (x: number, z: number, self: number, outer: boolean): boolean => clearOfRoads(x, z, 0.3, 0.3, 0, 0.2, outer) && !quads.some((q, k) => k !== self && quadsOverlap(q, corners(x, z, 0.3, 0.3, 0))) && !tw.some((t) => Math.hypot(t.x - x, t.z - z) < t.r);
  blocks.forEach((b, i) => {
    const c = Math.cos(b.yaw), sn = Math.sin(b.yaw), outer = Math.hypot(b.x, b.z) > OUTER_IN, at = (lx: number, lz: number): [number, number] => [b.x + lx * c + lz * sn, b.z - lx * sn + lz * c];
    for (const side of [-1, 1]) { const [x, z] = at(side * (b.w / 2 + LAMP_OUT), b.d / 2 + LAMP_OUT); if (free(x, z, i, outer)) out.push({ kind: 0, x, z, yaw: b.yaw, s: 1, block: i, side }); }
    if (i % 3 === 2) return; // sparsam grönska: inte vid varje hus
    const side = i % 2 ? 1 : -1, [x, z] = at(side * (b.w / 2 + 0.5), -b.d * 0.2);
    if (free(x, z, i, outer)) out.push({ kind: 1, x, z, yaw: b.yaw + i, s: 0.8 + 0.5 * ((i * 0.618034) % 1), block: i, side });
  });
  return out;
}

/** Dev-provläget &mall=1: sant om fotavtrycket (hörn från corners) står på huvudinfarten till Horizon Bay Mall (x = 0 framför entrén). Träffar exakt två kvartershus och tre höghus (godkänt 2026-12-25: 183 byggnader). */
export function onMallStreet(q: number[]): boolean { let a = 1e9, b = -1e9, z1 = -1e9; for (let i = 0; i < 8; i += 2) { a = Math.min(a, q[i]); b = Math.max(b, q[i]); z1 = Math.max(z1, q[i + 1]); } return z1 > 19 && a < 0.95 && b > -0.95; }
