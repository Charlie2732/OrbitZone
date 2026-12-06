// Staden längs cylinderns botten: släta hus (lådor med avfasade kanter) i fyra rader, några höga torn med smalare toppar.
// Här finns bara data (var varje hus står och hur stort det är), så det går att testa. Utseendet (fönster, neon) ritas av citymaterial.ts.
import { VOXEL } from './world';

export interface Building {
  theta: number; // vinkel runt cylindern
  radius: number; // avstånd från mitten
  y: number; // höjden på husets mitt
  w: number; h: number; d: number; // bredd (längs banan), höjd, djup (utåt)
  neon: 0 | 1 | 2; // takkant: 0 ingen, 1 cyan, 2 magenta
  seed: number; // slumpfrö per hus, styr vilka fönster som lyser
  dim: number; // 1 = främre raden, lägre = längre bak (mörkare, ger djup)
}

/** Ungefärlig höjd på det högsta huset i främre raden, för kollisionsgränser. */
export const CITY_BASE_Y = -0.4;

function seeded(seed: number): () => number {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

const ROWS = [
  { dz: -9, dim: 0.28, maxH: 20 },
  { dz: -6, dim: 0.4, maxH: 14 },
  { dz: -3, dim: 0.6, maxH: 10 },
  { dz: 0, dim: 1, maxH: 8 },
];
const UNIT = 0.4; // en höjdenhet (samma steg som den gamla stadens kuber, så siluetten och spelhöjderna är desamma)

export function cityBuildings(radius: number): Building[] {
  const out: Building[] = [];
  const rnd = seeded(7);
  for (const row of ROWS) {
    const r = radius + row.dz * VOXEL;
    const circumference = Math.PI * 2 * r;
    let at = 0; // sträcka längs raden
    while (at < circumference - 0.6) {
      const w = Math.min(circumference - at - 0.05, (2 + rnd() * 3.4) * UNIT * 1.4);
      const tall = rnd() < 0.15;
      const hCubes = tall ? row.maxH * (0.75 + rnd() * 0.25) : 2 + rnd() * rnd() * (row.maxH - 1) * 1.4;
      const h = Math.max(0.9, hCubes * UNIT);
      const d = 0.62 + rnd() * 0.25;
      const neon: 0 | 1 | 2 = rnd() < 0.6 ? (rnd() < 0.62 ? 1 : 2) : 0;
      const seed = rnd() * 1000;
      const theta = ((at + w / 2) / circumference) * Math.PI * 2;
      const slim = w > 0.9 && (tall || (h > 2 && rnd() < 0.12)); // torn och några höga hus får en smalare topp
      if (slim) {
        const baseH = h * (0.62 + rnd() * 0.12);
        out.push({ theta, radius: r, y: CITY_BASE_Y + baseH / 2, w, h: baseH, d, neon, seed, dim: row.dim });
        const topH = h - baseH;
        out.push({ theta, radius: r, y: CITY_BASE_Y + baseH + topH / 2, w: w * 0.55, h: topH, d: d * 0.6, neon, seed: seed + 17, dim: row.dim });
      } else {
        out.push({ theta, radius: r, y: CITY_BASE_Y + h / 2, w, h, d, neon, seed, dim: row.dim });
      }
      at += w + (rnd() < 0.3 ? 0.35 : 0.04); // tät stad: få gluggar mellan husen
    }
  }
  return out;
}
