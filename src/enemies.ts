// Fiender och fiendeskott: egna voxelmodeller. Sedda från sidan, nosen åt höger (+dx), som skeppen.
// Bokstäver i ritningarna: H skrov, A accent, C kupol (självlysande), E motor (självlysande), W vapen (självlysande).
import { TUNING } from './tuning';
import { modelUnit } from './world';
import { voxel, type Voxel, type VoxelModel } from './voxels';

/** 'jagare' finns bara på bana 2 och ingår därför inte i ENEMY_KINDS (bana 1:s blandning). */
export type EnemyKind = 'skold' | 'spets' | 'tvilling' | 'fat' | 'jagare' | 'krigsskepp' | 'halvmane' | 'tefat' | 'dronare';
/** Vilka fiendetyper som ritas med triangelmodellen (resten ritas som UFO). Blandningen ger variation i bild. */
export const TRIANGLE_KINDS: EnemyKind[] = ['spets'];
/** Vridning (radianer, X, Y, Z) som lägger triangelns nos längs +x och dess plana yta mot kameran. */
export const TRIANGLE_ROT: [number, number, number] = [Math.PI / 2, Math.PI, 0];
export const ENEMY_KINDS: EnemyKind[] = ['skold', 'spets', 'tvilling', 'fat'];
export type BulletKind = 'klot' | 'mina' | 'lang' | 'drop' | 'laser' | 'boll' | 'spjut' | 'gift' | 'plasma' | 'burst' | 'tung' | 'plasmasalva' | 'cryo' | 'lans';

/** radius = träffyta i världsenheter (före modelScale); fireMul = hur ofta typen skjuter jämfört med reglaget. */
/** Fienderna ritas så här mycket större än skeppets kuber, så de syns bättre. Träffytan följer med. */
export const ENEMY_SIZE = 1.5;
/** Enforcers vapenpipor i modellens normaliserade enhet (längsta sidan = 1): framåt från mitten och upp/ner. Verifierade mot pipornas läge i arenan. */
export const ENF_MUZZLE_FWD = 0.44, ENF_MUZZLE_UP = 0.22;
/** Gemini på bana 1 (godkänt): modellen är 15 % mindre än de övriga alien-modellernas grundstorlek. Träffyta, kontaktmarginal (Game.rad) och laddningsglöd följer samma faktor. Andra banor är oförändrade. */
export const GEM_L1_SIZE = 0.85;
/** Bana 1: individuella storleksfaktorer för Enforcer (−15 %), Interceptor (−10 %) och Hunter (−20 %). Modell, träffyta, kontaktmarginal och mynningar följer samma faktor. Elite Enforcer behåller full storlek (faktor 1). Andra banor är orörda. */
export const ENF_L1_SIZE = 0.85, INT_L1_SIZE = 0.9, HUN_L1_SIZE = 0.8;
export const ENEMY_DEFS: Record<EnemyKind, { radius: number; fireMul: number }> = {
  skold: { radius: 1.0 * ENEMY_SIZE, fireMul: 1 },
  spets: { radius: 0.85 * ENEMY_SIZE, fireMul: 2.2 },
  tvilling: { radius: 1.05 * ENEMY_SIZE, fireMul: 1.1 },
  fat: { radius: 1.15 * ENEMY_SIZE, fireMul: 0.8 },
  jagare: { radius: 1.0 * ENEMY_SIZE, fireMul: 1 },
  krigsskepp: { radius: 0.68 * ENEMY_SIZE, fireMul: 0 },
  halvmane: { radius: 1.0 * ENEMY_SIZE, fireMul: 0 }, // bana 3: skjuter med eget vapen
  tefat: { radius: 0.55 * ENEMY_SIZE, fireMul: 0 }, // bana 3: skjuter inte, rammar
  dronare: { radius: 1.25 * ENEMY_SIZE, fireMul: 1.6 }, // bana 4: tung, långsam, tål fler träffar; skjuter minringen som spets
};
/** Avståndet från jägarens mitt till nosspetsen. Modellen är lika lång som UFO:t är bred. */
/** Hunters vapenpipor (klornas främre spetsar, uppmätta i den korrigerade modellramen: främre spetsar vid x 0,45–0,49 och y ±0,129, i modellens normaliserade enhet). hunterUnit = en normaliserad enhet i spelenheter. */
export const HUN_MUZZLE_FWD = 0.47, HUN_MUZZLE_UP = 0.13;
export const hunterUnit = (): number => 13 * modelUnit() * ENEMY_SIZE * 0.55 * TUNING.enemyScale * HUN_L1_SIZE;
/** Hunters enhet vid designstorleken 1,15: positioneringen (var Hunter ska ligga för ett skott) ska inte ändras av den synliga storleken. */
export const hunterUnitRef = (): number => 13 * modelUnit() * ENEMY_SIZE * 0.55 * 1.15;
export const hunterNose = (): number => 0.5 * 13 * modelUnit() * ENEMY_SIZE * 0.55 * TUNING.enemyScale;
export const BULLET_RADIUS: Record<BulletKind, number> = { klot: 0.35, mina: 0.3, lang: 0.4, drop: 0.35, laser: 0.35, boll: 0.25, spjut: 0.2, gift: 0.5, plasma: 0.3, burst: 0.42, tung: 0.3, plasmasalva: 0.22, cryo: 0.3, lans: 0.22 }; // tung = Enforcers Heavy Plasma Bolt: träffytan motsvarar den synliga kärnan, inte glöden

type Glyph = 'H' | 'A' | 'C' | 'E' | 'W';
interface Blueprint { colors: Record<Glyph, number>; layers: string[][] }
const BRIGHTNESS: Record<Glyph, number> = { H: 0.9, A: 1.1, C: 2.2, E: 2.4, W: 2.6 };
const GLOWING: string[] = ['C', 'E', 'W'];

const BLUEPRINTS: Record<Exclude<EnemyKind, 'fat' | 'jagare' | 'krigsskepp' | 'halvmane' | 'tefat' | 'dronare'>, Blueprint> = {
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

const enemyCache = new Map<EnemyKind, VoxelModel>();
export function getEnemyModel(kind: EnemyKind): VoxelModel {
  let m = enemyCache.get(kind);
  if (!m) { m = kind === 'fat' || kind === 'jagare' || kind === 'krigsskepp' || kind === 'halvmane' || kind === 'tefat' || kind === 'dronare' ? fat() : fromBlueprint(BLUEPRINTS[kind]); enemyCache.set(kind, m); }
  return m;
}
