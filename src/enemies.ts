// Fiendemodeller. Alla egna; roller hämtade från klassiska arkadskjutspel (drönare, spjut, pansrad kub, orm).
// Varje kub: (dx,dy,dz) i voxlar från mitten, HDR-färg, glow = självlysande (kärnor, ögon, spetsar).
import { voxel, ENEMY_MODEL, type Voxel, type VoxelModel } from './voxels';

export type EnemyKind = 'kristall' | 'svarm' | 'spjut' | 'bastion' | 'orm';
export const ENEMY_KINDS: EnemyKind[] = ['kristall', 'svarm', 'spjut', 'bastion', 'orm'];

const hull = (x: number, y: number, z: number, hex: number, k = 1): Voxel => voxel(x, y, z, hex, k);
const glow = (x: number, y: number, z: number, hex: number, k = 2.4, s?: number): Voxel => {
  const v = voxel(x, y, z, hex, k, s);
  v.glow = true;
  return v;
};

/** Svärmdrönare: liten kub med glödande kärna och två spetsar. Snabb och många. */
function svarm(): VoxelModel {
  const out: VoxelModel = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const edges = Math.abs(x) + Math.abs(y) + Math.abs(z);
    if (edges === 0) out.push(glow(0, 0, 0, 0xfff0a0, 3));
    else if (edges >= 2) out.push(hull(x, y, z, 0xff7a1a, 1.2));
  }
  out.push(glow(2, 0, 0, 0xffd060, 2), glow(-2, 0, 0, 0xffd060, 2));
  return out;
}

/** Spjut: långt, smalt och spetsigt, pekar åt +dx. Dyker mot spelaren. */
function spjut(): VoxelModel {
  const out: VoxelModel = [];
  for (let x = -3; x <= 4; x++) out.push(hull(x, 0, 0, 0xff3b3b, 1.3));
  for (let x = -2; x <= 1; x++) out.push(hull(x, 1, 0, 0xc01818, 1.1), hull(x, -1, 0, 0xc01818, 1.1), hull(x, 0, 1, 0xc01818, 1.1), hull(x, 0, -1, 0xc01818, 1.1));
  out.push(hull(-3, 1, 0, 0xc01818), hull(-3, -1, 0, 0xc01818), hull(-3, 0, 1, 0xc01818), hull(-3, 0, -1, 0xc01818));
  out.push(glow(5, 0, 0, 0xffffc0, 3.2), glow(-4, 0, 0, 0xff9a20, 2.8), glow(0, 0, 0, 0xffe080, 2.4));
  return out;
}

/** Bastion: stor pansrad kub med glödande kärna som syns genom luckor. Tål mycket. */
function bastion(): VoxelModel {
  const out: VoxelModel = [];
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) {
    const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
    if (m !== 2) continue;
    const corner = Math.abs(x) === 2 && Math.abs(y) === 2 && Math.abs(z) === 2;
    const faceCentre = [x, y, z].filter((c) => c === 0).length === 2;
    if (faceCentre) continue; // lucka där kärnan syns
    out.push(corner ? glow(x, y, z, 0xffc040, 2.2) : hull(x, y, z, 0x5b3cff, 0.9));
  }
  out.push(glow(0, 0, 0, 0xffe090, 3.2), glow(1, 0, 0, 0xffb040, 2.4), glow(-1, 0, 0, 0xffb040, 2.4));
  return out;
}

/** Orm: ledad kedja av block med glödande ögon i huvudet, huvudet åt +dx. */
function orm(): VoxelModel {
  const out: VoxelModel = [];
  // huvudet: 3x3x3 vid x = -1..1
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) out.push(hull(x, y, z, 0x2fc260, 1.1));
  // kroppen: fem segment om 2x2x2 med glödande rand, ett steg mellanrum
  for (let i = 1; i <= 5; i++) {
    const cx = -i * 3 - 1;
    for (let x = cx; x <= cx + 1; x++) for (let y = 0; y <= 1; y++) for (let z = 0; z <= 1; z++) {
      out.push(x === cx + 1 ? glow(x, y - 0.5, z - 0.5, 0x6bffa0, 1.8) : hull(x, y - 0.5, z - 0.5, 0x24a050, 1));
    }
  }
  out.push(glow(2, 1, 1, 0xffffc0, 3.2), glow(2, 1, -1, 0xffffc0, 3.2));
  return out;
}

const BUILDERS: Record<EnemyKind, () => VoxelModel> = {
  kristall: () => ENEMY_MODEL,
  svarm, spjut, bastion, orm,
};
const cache = new Map<EnemyKind, VoxelModel>();
export function getEnemyModel(kind: EnemyKind): VoxelModel {
  let m = cache.get(kind);
  if (!m) { m = BUILDERS[kind](); cache.set(kind, m); }
  return m;
}
