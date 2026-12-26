// Horizon Bay – Urban Landscaping (dev-provläget &stadgron=1): stadens befintliga träd längs kajen, ringvägen, yttervägen och vid utvalda entréer, och små parker på de tomter som blev fria i &husv2=2/3. Rena beräkningar, testbara.
import { ROAD_OUTER, MALL_STREET } from './cityroads';
import { roadClearance, mallStreetGap } from './cityroadmask';
import { corners, quadsOverlap, type Block } from './cityblocks';
import type { Building } from './citymetro';
import type { Item, Plate, Urban } from './cityurban';

export const QUAY_R = 49.78 - 0.4; // yttervägens insida: 0,4 innanför körbanans kant (körbanan börjar vid 49,78)
export const RING_R = ROAD_OUTER + 0.5; // remsan mellan ringvägens ytterkant och ytterkvarteren
export const RING_IN = ROAD_OUTER - 2.3 - 0.4; // ringvägens insida: 0,4 innanför körbanans kant
export const QUAY_N = 48, RING_N = 36, GROUPS = 7; // alléernas antal träd per varv och antalet trädgrupper
export interface Green { trees: Item[]; small: Item[]; plates: Plate[]; parks: number }

function seeded(seed: number): () => number { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

/** Planerar grönskan. Samma resultat varje gång. Ingenting hamnar i ett hus, på en väg, på en parkering eller i en infart. removed = tomterna som blev fria. */
export function planGreen(u: Urban, blocks: Block[], towers: Building[], removed: Block[]): Green {
  const rnd = seeded(4177), trees: Item[] = [], small: Item[] = [], plates: Plate[] = [];
  const bq = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw, 0.15)), tq = towers.map((t) => corners(t.radius * Math.sin(t.theta), t.radius * Math.cos(t.theta), t.foot + 0.3, t.foot + 0.3, t.theta));
  const occ = u.plates.filter((p) => p.kind >= 1 && p.kind <= 3).map((p) => corners(p.x, p.z, p.w + 0.1, p.d + 0.1, p.yaw));
  const free = (x: number, z: number, size: number): boolean => { const q = corners(x, z, size, size, 0); return mallStreetGap(x, z) > size / 2 + 0.2 && !bq.some((o) => quadsOverlap(o, q)) && !tq.some((o) => quadsOverlap(o, q)) && !occ.some((o) => quadsOverlap(o, q)); };
  const far = (x: number, z: number, d: number): boolean => !trees.some((p) => Math.hypot(p.x - x, p.z - z) < d);
  const leaf = (): [number, number, number] => { const k = 0.8 + 0.4 * rnd(); return [0.75 * k, k, 0.7 * k]; };
  const tree = (x: number, z: number, s: number): void => { trees.push({ v: rnd() < 0.35 ? 1 : 0, x, z, yaw: rnd() * 6.283, s, tint: leaf() }); plates.push({ kind: 7, x, z, yaw: 0, w: 0.34 * s, d: 0.34 * s, open: 0 }); };
  const bed = (x: number, z: number, yaw: number): void => { plates.push({ kind: 6, x, z, yaw, w: 0.42, d: 0.42, open: 0 }); };
  // yttervägen: allé med jämna avstånd på vägens insida (kajdäcket är för smalt för träd), varje träd i en planteringsruta 0,4 utanför körbanan; platser som är upptagna av hus, parkering eller infart lämnas tomma
  for (let k = 0; k < QUAY_N; k++) { const a = (k + 0.5) / QUAY_N * Math.PI * 2, x = QUAY_R * Math.sin(a), z = QUAY_R * Math.cos(a); if (!free(x, z, 0.5)) continue; bed(x, z, a); tree(x, z, 1.55 + 0.25 * rnd()); }
  // ringvägen: allé med jämna avstånd i remsan utanför körbanan; där remsan är upptagen (hus, parkering, infart) flyttas trädet till vägens insida, och vid korsande vägar lämnas en lucka
  for (let k = 0; k < RING_N; k++) { const a = (k + 0.5) / RING_N * Math.PI * 2;
    for (const r of [RING_R, RING_IN]) { const x = r * Math.sin(a), z = r * Math.cos(a); if (roadClearance(x, z) < 0.38 || !free(x, z, 0.5)) continue; bed(x, z, a); tree(x, z, 1.45 + 0.25 * rnd()); break; } }
  // mellan byggnaderna: naturliga grupper om tre träd med buskar, bara där en hel yta är fri
  { const centers: [number, number][] = []; for (let n = 0; n < 400 && centers.length < GROUPS; n++) { const outer = rnd() < 0.5, r = outer ? 44.4 + 4.2 * rnd() : 21.5 + 17 * rnd(), a = rnd() * Math.PI * 2, x = r * Math.sin(a), z = r * Math.cos(a);
      if ((!outer && roadClearance(x, z) < 0.9) || !free(x, z, 1.3) || centers.some((c) => Math.hypot(c[0] - x, c[1] - z) < 7) || removed.some((b) => Math.hypot(b.x - x, b.z - z) < 4)) continue; centers.push([x, z]);
      const t0 = rnd() * 6.283; for (let k = 0; k < 3; k++) { const t = t0 + k * 2.094 + (rnd() - 0.5) * 0.6, d = 0.3 + 0.14 * rnd(); tree(x + d * Math.cos(t), z + d * Math.sin(t), 1.2 + 0.8 * rnd()); }
      for (let k = 0; k < 2; k++) { const t = t0 + 1.05 + k * 3.14 + (rnd() - 0.5) * 0.5; small.push({ v: 0, x: x + 0.5 * Math.cos(t), z: z + 0.5 * Math.sin(t), yaw: rnd() * 6.283, s: 0.9 + 0.5 * rnd(), tint: leaf() }); } } }
  // utvalda entréer: vartannat köpcentrum och enstaka kontor i ytterraden får ett träd på var sida om huvudfasaden
  blocks.forEach((b, i) => { if (!((b.model === 2 && i % 2 === 0) || (b.model === 0 && b.ring === 4 && i % 4 === 0))) return; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), outer = Math.hypot(b.x, b.z) > ROAD_OUTER;
    for (const side of [-1, 1]) { const lx = side * (b.w / 2 + 0.3), lz = b.d / 2 + 0.3, x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c, r = Math.hypot(x, z);
      if ((outer ? r > ROAD_OUTER + 0.3 && r < 49.5 : roadClearance(x, z) > 0.3) && free(x, z, 0.4) && far(x, z, 0.7)) tree(x, z, 1.4 + 0.4 * rnd()); } });
  // parker på de fria tomterna: gräsyta, en ring av träd med luft i mitten, buskar och en bänk
  let parks = 0;
  removed.forEach((b) => { const w = Math.min(b.w, 3.6) * 0.86, d = Math.max(1.2, Math.min(b.d, 2.4) * 0.86); if (!free(b.x, b.z, Math.min(w, d))) return; parks++;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), at = (lx: number, lz: number): [number, number] => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
    plates.push({ kind: 6, x: b.x, z: b.z, yaw: b.yaw, w, d, open: 0 });
    const n = 5 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) { const t = (k + rnd() * 0.5) / n * 6.283, [x, z] = at(Math.cos(t) * w * 0.36, Math.sin(t) * d * 0.34), sc = 1.2 + 0.7 * rnd(); if (!free(x, z, 0.2)) continue; trees.push({ v: k % 3 === 0 ? 1 : 0, x, z, yaw: rnd() * 6.283, s: sc, tint: leaf() }); plates.push({ kind: 7, x, z, yaw: 0, w: 0.34 * sc, d: 0.34 * sc, open: 0 }); }
    for (let k = 0; k < 4; k++) { const [x, z] = at((rnd() - 0.5) * w * 0.8, (k % 2 ? 1 : -1) * d * 0.44); small.push({ v: 0, x, z, yaw: rnd() * 6.283, s: 0.9 + 0.5 * rnd(), tint: leaf() }); }
    { const [x, z] = at(0, 0); small.push({ v: 2, x, z, yaw: b.yaw, s: 1, tint: [1, 1, 1] }); } });
  if (mallStreetGap(0, 30) < 0) { // huvudinfarten till Horizon Bay Mall (provläget &mall=1): symmetrisk allé med jämna avstånd, ett träd i en planteringsruta på var sida; korsningarna och gatan själv hålls fria
    const off = MALL_STREET.half + 0.6; for (const [z0, z1] of [[21.2, 38.4], [43.6, 48.6]]) { const n = Math.round((z1 - z0) / 1.6); let run: number[] = []; // boulevard: tätare och ca 35 % högre träd (den rundare trädsorten), i sammanhängande planteringsremsor där flera par står i följd
      const strip = (): void => { if (run.length) for (const x of [-off, off]) plates.push({ kind: 6, x, z: (run[0] + run[run.length - 1]) / 2, yaw: 0, w: 0.5, d: run[run.length - 1] - run[0] + 0.7, open: 0 }); run = []; };
      for (let k = 0; k <= n; k++) { const z = z0 + (z1 - z0) * k / n; if (!free(-off, z, 0.5) || !free(off, z, 0.5)) { strip(); continue; } run.push(z); const sc = 2.05 + 0.2 * rnd(); for (const x of [-off, off]) { tree(x, z, sc); trees[trees.length - 1].v = 0; } } strip(); } }
  return { trees, small, plates, parks };
}
