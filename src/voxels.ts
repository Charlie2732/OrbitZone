// Voxelmodeller. Varje kub är (dx,dy,dz) voxlar från objektets mitt, med färg (HDR, värden >1 glöder).
// dx = framåt, dy = upp, dz = utåt från cylindern. s = valfri skala för kuben.

export interface Voxel { dx: number; dy: number; dz: number; r: number; g: number; b: number; s?: number }
export type VoxelModel = Voxel[];

function color(hex: number, k: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255 * k, ((hex >> 8) & 255) / 255 * k, (hex & 255) / 255 * k];
}

/** Liten, bestämd variation i ljusstyrka så att ytan får voxelkänsla i stället för platt färg. */
function jitter(x: number, y: number, z: number): number {
  return 0.88 + 0.24 * (((x * 7 + y * 13 + z * 5) % 5 + 5) % 5) / 4;
}

function voxel(dx: number, dy: number, dz: number, hex: number, k: number, s?: number): Voxel {
  const [r, g, b] = color(hex, k * jitter(dx, dy, dz));
  return { dx, dy, dz, r, g, b, s };
}

// Skeppet ritas som lager (z = 0, ±1, ±2). Varje lager är rader uppifrån och ned, tecken = färg.
// H = skrov, e = motor, c = kupé, W = vit kant/nos. Nosen pekar åt höger (+dx).
const PALETTE: Record<string, [number, number]> = {
  H: [0x2ab8e0, 1.0], e: [0xff8a20, 2.4], c: [0xaaf8ff, 1.8], W: [0xffffff, 1.5],
};
const SHIP_LAYERS: [number, string[]][] = [
  [0, [
    '....HH..........',
    '...HHHH.........',
    '.HHHHHHHHH......',
    'eHHHHHHcHHHHHHWW',
    '.HHHHHHHHH......',
    '...HHHH.........',
    '....HH..........',
  ]],
  [1, [
    '................',
    '..HHHHHH........',
    '.eHHHHHHHHH.....',
    'eHHHHHHHHHHHH...',
    '.eHHHHHHHHH.....',
    '..HHHHHH........',
    '................',
  ]],
  [2, [
    '................',
    '................',
    '..WHHHH.........',
    '..WHHHHHH.......',
    '..WHHHH.........',
    '................',
    '................',
  ]],
];

function buildShip(): VoxelModel {
  const out: VoxelModel = [];
  const cx = 7; // mitten ligger bakom nosen så skeppet "drar" sig framåt
  for (const [z, rows] of SHIP_LAYERS) {
    for (const sz of z === 0 ? [0] : [z, -z]) {
      rows.forEach((row, ry) => {
        for (let x = 0; x < row.length; x++) {
          const p = PALETTE[row[x]];
          if (p) out.push(voxel(x - cx, 3 - ry, sz, p[0], p[1]));
        }
      });
    }
  }
  return out;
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
  for (let i = 0; i < 6; i++) out.push(voxel(-i, 0, 0, i < 2 ? 0xfff6c0 : 0xff9a20, 3.4 - i * 0.45, 0.85 - i * 0.1));
  return out;
}

export const SHIP_MODEL = buildShip();
export const ENEMY_MODEL = buildEnemy();
export const BULLET_MODEL = buildBullet();
/** Motorns läge i skeppets modellrum (för flamman). */
export const SHIP_ENGINE_DX = -8;

/** Banans rutnät: ringar upp- och nedtill, pelare runt om. [theta, y, ljusstyrka, kubstorlek][] */
export function trackCubes(radius: number, height: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const ringN = Math.floor((Math.PI * 2 * radius) / 0.5);
  for (let i = 0; i < ringN; i++) {
    const t = (i / ringN) * Math.PI * 2;
    out.push([t, 0, 1.0, 0.26], [t, 0.3, 0.5, 0.18], [t, height, 1.0, 0.26], [t, height - 0.3, 0.5, 0.18]);
  }
  const pillars = 72;
  for (let p = 0; p < pillars; p++) {
    const t = (p / pillars) * Math.PI * 2;
    const major = p % 6 === 0;
    for (let y = 1; y < height - 0.5; y += 1) out.push([t, y, major ? 0.55 : 0.22, major ? 0.16 : 0.1]);
  }
  return out;
}
