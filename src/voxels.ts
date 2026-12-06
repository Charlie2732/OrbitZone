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

/** Högsta punkten i staden. Skeppet och fienderna flyger ovanför detta. */
export const TERRAIN_TOP = 3.4;
