// Voxelmodeller. Varje kub är (dx,dy,dz) voxlar från objektets mitt, med färg (HDR, värden >1 glöder).
// dx = framåt, dy = upp, dz = utåt från cylindern. s = valfri skala för kuben.

export interface Voxel { dx: number; dy: number; dz: number; r: number; g: number; b: number; s?: number; glow?: boolean }
export type VoxelModel = Voxel[];

function color(hex: number, k: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255 * k, ((hex >> 8) & 255) / 255 * k, (hex & 255) / 255 * k];
}

/** Liten, bestämd variation i ljusstyrka så att ytan får voxelkänsla i stället för platt färg. */
function jitter(x: number, y: number, z: number): number {
  return 0.88 + 0.24 * (((x * 7 + y * 13 + z * 5) % 5 + 5) % 5) / 4;
}

export function voxel(dx: number, dy: number, dz: number, hex: number, k: number, s?: number): Voxel {
  const [r, g, b] = color(hex, k * jitter(dx, dy, dz));
  return { dx, dy, dz, r, g, b, s };
}

// Fiende "Skrym": en oktaeder av kuber med glödande kärna och två spetsar.
function buildEnemy(): VoxelModel {
  const out: VoxelModel = [];
  for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) for (let z = -3; z <= 3; z++) {
    const l1 = Math.abs(x) + Math.abs(y) + Math.abs(z);
    if (l1 === 3) out.push(voxel(x, y, z, 0xff3fa8, 1.5));
    else if (l1 === 1) out.push(voxel(x, y, z, 0xff90d0, 2.0));
    else if (l1 === 0) out.push(voxel(x, y, z, 0xffe8ff, 2.8));
  }
  out.push(voxel(0, 4, 0, 0xffd0ff, 2.2), voxel(0, -4, 0, 0xffd0ff, 2.2));
  return out;
}

// Skott: en ljus stråle som bleknar bakåt.
function buildBullet(): VoxelModel {
  const out: VoxelModel = [];
  for (let i = 0; i < 3; i++) out.push(voxel(-i, 0, 0, i < 1 ? 0xfff6c0 : 0xff9a20, 3.4 - i * 0.7, 0.95 - i * 0.15));
  return out;
}

export const ENEMY_MODEL = buildEnemy();
export const BULLET_MODEL = buildBullet();

/** Enkel slumpgenerator med fast frö, så att staden ser likadan ut varje gång. */
function seeded(seed: number): () => number {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

export interface TerrainCube { theta: number; y: number; dz: number; size: number; r: number; g: number; b: number }
export const TERRAIN_CUBE = 0.4;
/** Högsta punkten i staden. Skeppet och fienderna flyger ovanför detta. */
export const TERRAIN_TOP = 3.4;

/**
 * Nattstad av voxelhus längs cylinderns botten: främre rad med tända fönster och neonkanter,
 * bakre rad högre och mörkare för djup. Bara fasaderna byggs, eftersom det är det kameran ser.
 */
export function terrainCubes(radius: number): TerrainCube[] {
  const out: TerrainCube[] = [];
  const rnd = seeded(7);
  // Resogun-känsla: mörka, höga megastrukturer med små kyligt tända fönster och några varma accenter.
  const window_ = [[0.2, 1.3, 1.5], [0.15, 1.0, 1.2], [0.3, 1.5, 1.0], [1.5, 0.8, 0.2]];
  const neon = [[0.1, 1.1, 1.4], [0.2, 1.4, 0.6], [1.3, 0.35, 0.2]];
  const cols = Math.floor((Math.PI * 2 * radius) / TERRAIN_CUBE);
  for (const row of [{ dz: -9, dim: 0.28, maxH: 20 }, { dz: -6, dim: 0.4, maxH: 14 }, { dz: -3, dim: 0.6, maxH: 10 }, { dz: 0, dim: 1, maxH: 8 }]) {
    let c = 0;
    while (c < cols) {
      const w = 2 + Math.floor(rnd() * 4);
      // mest låga och mellanhöga hus, några höga: ger en siluett med variation
      const tall = rnd() < 0.15;
      const h = tall ? Math.ceil(row.maxH * (0.75 + rnd() * 0.25)) : 2 + Math.floor(rnd() * rnd() * (row.maxH - 1) * 1.4);
      const neonColor = neon[Math.floor(rnd() * neon.length)];
      const neonEdges = rnd() < 0.35; // vissa hus har glödande kanter längs hörnen
      for (let i = 0; i < w && c + i < cols; i++) {
        for (let j = 0; j < h; j++) {
          const top = j === h - 1;
          const lit = !top && i % 2 === 1 && j % 2 === 1 && rnd() < 0.5;
          const win = window_[Math.floor(rnd() * window_.length)];
          const shade = 0.8 + rnd() * 0.4;
          let col: number[] = [0.035 * shade, 0.06 * shade, 0.085 * shade];
          if (top) col = neonColor;
          else if (neonEdges && (i === 0 || i === w - 1)) col = neonColor.map((x) => x * 0.55);
          else if (lit) col = win;
          out.push({
            theta: ((c + i) / cols) * Math.PI * 2, y: j * TERRAIN_CUBE - 0.4, dz: row.dz, size: TERRAIN_CUBE * 0.96,
            r: col[0] * row.dim, g: col[1] * row.dim, b: col[2] * row.dim,
          });
        }
      }
      c += w + (rnd() < 0.3 ? 1 : 0); // tät stad: få gluggar mellan husen
    }
  }
  return out;
}

/** Banans rutnät: ring upptill och pelare. [theta, y, ljusstyrka, kubstorlek][] */
export function trackCubes(radius: number, height: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const ringN = Math.floor((Math.PI * 2 * radius) / 0.5);
  for (let i = 0; i < ringN; i++) {
    const t = (i / ringN) * Math.PI * 2;
    out.push([t, height, 1.0, 0.26], [t, height - 0.3, 0.5, 0.18]);
    out.push([t, -0.55, 1.15, 0.3]); // glödande kant längst ned, som banans skena
  }
  const pillars = 144;
  for (let p = 0; p < pillars; p++) {
    const t = (p / pillars) * Math.PI * 2;
    const major = p % 6 === 0;
    for (let y = TERRAIN_TOP + 0.6; y < height - 0.5; y += 1) out.push([t, y, major ? 0.55 : 0.22, major ? 0.16 : 0.1]);
  }
  return out;
}
