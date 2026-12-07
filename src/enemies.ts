// Fiender och fiendeskott: egna voxelmodeller. Sedda från sidan, nosen åt höger (+dx), som skeppen.
// Bokstäver i ritningarna: H skrov, A accent, C kupol (självlysande), E motor (självlysande), W vapen (självlysande).
import { voxel, type Voxel, type VoxelModel } from './voxels';

export type EnemyKind = 'skold' | 'spets' | 'tvilling' | 'fat';
/** Vilka fiendetyper som ritas med triangelmodellen (resten ritas som UFO). Blandningen ger variation i bild. */
export const TRIANGLE_KINDS: EnemyKind[] = ['spets'];
/** Vridning (radianer, X, Y, Z) som lägger triangelns nos längs +x och dess plana yta mot kameran. */
export const TRIANGLE_ROT: [number, number, number] = [Math.PI / 2, Math.PI, 0];
export const ENEMY_KINDS: EnemyKind[] = ['skold', 'spets', 'tvilling', 'fat'];
export type BulletKind = 'klot' | 'mina' | 'lang' | 'drop' | 'laser' | 'boll';

/** radius = träffyta i världsenheter (före modelScale); fireMul = hur ofta typen skjuter jämfört med reglaget. */
/** Fienderna ritas så här mycket större än skeppets kuber, så de syns bättre. Träffytan följer med. */
export const ENEMY_SIZE = 1.5;
export const ENEMY_DEFS: Record<EnemyKind, { radius: number; fireMul: number }> = {
  skold: { radius: 1.0 * ENEMY_SIZE, fireMul: 1 },
  spets: { radius: 0.85 * ENEMY_SIZE, fireMul: 2.2 },
  tvilling: { radius: 1.05 * ENEMY_SIZE, fireMul: 1.1 },
  fat: { radius: 1.15 * ENEMY_SIZE, fireMul: 0.8 },
};
export const BULLET_RADIUS: Record<BulletKind, number> = { klot: 0.35, mina: 0.3, lang: 0.4, drop: 0.35, laser: 0.35, boll: 0.25 };

type Glyph = 'H' | 'A' | 'C' | 'E' | 'W';
interface Blueprint { colors: Record<Glyph, number>; layers: string[][] }
const BRIGHTNESS: Record<Glyph, number> = { H: 0.9, A: 1.1, C: 2.2, E: 2.4, W: 2.6 };
const GLOWING: string[] = ['C', 'E', 'W'];

const BLUEPRINTS: Record<Exclude<EnemyKind, 'fat'>, Blueprint> = {
  // Sköld: röd, bred, V-formad pansarkropp med silverkant.
  skold: {
    colors: { H: 0xd02a40, A: 0xe3ebf2, C: 0xff7a40, E: 0xffb060, W: 0x7f8cff },
    layers: [
      ['....HHH......', '..HHHHHHHH...', 'EHHHCCHHHHHW.', '..HHHHHHHH...', '....HHH......'],
      ['...AHH.......', '..HHHHHHH....', 'EHHHHHHHHHA..', '..HHHHHHH....', '...AHH.......'],
      ['.A...........', '..HHHHH......', '..HHHHHHA....', '..HHHHH......', '.A...........'],
      ['.............', '.AHHH........', '..HHHA.......', '.AHHH........', '.............'],
    ],
  },
  // Spets: grön, smal, spetsig nos.
  spets: {
    colors: { H: 0x1f9a5a, A: 0xd8e6e0, C: 0xff6a3c, E: 0x9bff9b, W: 0xff4a4a },
    layers: [
      ['.............', '...HHHH......', 'EHHHHCHHHHHHW', '...HHHH......', '.............'],
      ['.............', '..AHHH.......', '.HHHHHHHH....', '..AHHH.......', '.............'],
      ['.............', '.A...........', '.HHHH........', '.A...........', '.............'],
    ],
  },
  // Tvilling: vitt dubbelskrov med röda kanter, förbundna av en brygga.
  tvilling: {
    colors: { H: 0xdcdce6, A: 0xc02a2a, C: 0xb04bff, E: 0xc88bff, W: 0xd07bff },
    layers: [
      ['.............', '.............', '.AAAAAA......', '.............', '.............'],
      ['.............', '..HHH........', '.AHHHHHHHA...', '..HHH........', '.............'],
      ['...AA........', '.HHHHHHH.....', 'EHHHCHHHHHHW.', '.HHHHHHH.....', '...AA........'],
      ['.............', '..AHH........', '.HHHHHA......', '..AHH........', '.............'],
    ],
  },
};

function fromBlueprint(bp: Blueprint): VoxelModel {
  const out: VoxelModel = [];
  const cx = Math.floor(bp.layers[0][0].length * 0.5);
  const rows = bp.layers[0].length;
  bp.layers.forEach((rowsOfLayer, z) => {
    for (const sz of z === 0 ? [0] : [z, -z]) {
      rowsOfLayer.forEach((row, ry) => {
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch === '.') continue;
          const v: Voxel = voxel(x - cx, Math.floor(rows / 2) - ry, sz, bp.colors[ch as Glyph], BRIGHTNESS[ch as Glyph]);
          v.glow = GLOWING.includes(ch);
          out.push(v);
        }
      });
    }
  });
  return out;
}

/** Fat: rund skiva med lysande kant och en glödande kupol. Ser likadan ut från alla håll. */
function fat(): VoxelModel {
  const out: VoxelModel = [];
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) {
    const r = Math.hypot(x, z);
    if (r > 6) continue;
    const rim = r > 5;
    out.push(rim && (x + z) % 2 === 0 ? voxel(x, 0, z, 0xffe45a, 2.6) : voxel(x, 0, z, 0x8c98b3, 0.9));
    if (r <= 4) out.push(voxel(x, -1, z, 0x5d6882, 0.8));
    if (r <= 3) out.push(voxel(x, 1, z, 0x66ffcc, 1.9));
    if (r <= 1.5) out.push(voxel(x, 2, z, 0xb8ffe6, 2.4));
  }
  return out.map((v) => ({ ...v, glow: v.r > 1.5 || v.g > 1.5 || v.b > 1.5 }));
}

const BULLET_MODELS: Record<BulletKind, () => VoxelModel> = {
  // boll: bossens ring av skott ritas som glödande puffar som växer (se render.ts); modellen här är bara en reserv
  boll: () => [voxel(0, 0, 0, 0xff3a2a, 3.0, 1.4)],
  // laser: ritas inte som kuber utan som en glödande röd stråle (se render.ts); modellen här är bara en reserv
  laser: () => [voxel(0, 0, 0, 0xff4a3a, 3.0, 0.8)],
  // klot: ljusblå kula
  klot: () => [voxel(0, 0, 0, 0xcfd8ff, 3.4, 1.2), ...([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([x, y]) => voxel(x, y, 0, 0x6f7bff, 2.2, 0.8))],
  // mina: röd, en liten kub med fyra spetsar
  mina: () => [voxel(0, 0, 0, 0xff5a2a, 3.2, 1.3), ...([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([x, y]) => voxel(x, y, 0, 0xff2a1a, 2.0, 0.6))],
  // lång: lila stråle som bleknar bakåt
  lang: () => Array.from({ length: 8 }, (_, i) => voxel(-i, 0, 0, i < 2 ? 0xf0d8ff : 0xb04bff, 3.6 - i * 0.4, 0.9 - i * 0.07)),
  // drop: grön droppe som faller, svansen uppåt
  drop: () => Array.from({ length: 5 }, (_, i) => voxel(0, i, 0, i === 0 ? 0xe8ffd0 : 0x6bff4a, 3.4 - i * 0.5, 0.95 - i * 0.1)),
};

const enemyCache = new Map<EnemyKind, VoxelModel>();
const bulletCache = new Map<BulletKind, VoxelModel>();
export function getEnemyModel(kind: EnemyKind): VoxelModel {
  let m = enemyCache.get(kind);
  if (!m) { m = kind === 'fat' ? fat() : fromBlueprint(BLUEPRINTS[kind]); enemyCache.set(kind, m); }
  return m;
}
export function getBulletModel(kind: BulletKind): VoxelModel {
  let m = bulletCache.get(kind);
  if (!m) { m = BULLET_MODELS[kind](); bulletCache.set(kind, m); }
  return m;
}
