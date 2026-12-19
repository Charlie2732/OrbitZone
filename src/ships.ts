// Skeppen, ritade som lager enligt docs/skeppsritningar.md. Sedda från sidan: vänster = bak (motor), höger = nos.
// Lager 0 är mittskivan; lager n>0 speglas till z = +n och -n. Översta raden är högst upp.
// H = skrov (matt), A = accent, C = cockpit, E = motor (alla tre självlysande), G = skottpunkt.
import { voxel, type VoxelModel } from './voxels';

export type ShipId = 'pil' | 'klinga' | 'vinge';
export const DEFAULT_SHIP: ShipId = 'pil';

type Glyph = 'H' | 'A' | 'C' | 'E' | 'G';
interface Blueprint { colors: Record<Glyph, number>; layers: string[][] }

const BLUEPRINTS: Record<ShipId, Blueprint> = {
  // Vinge: långt avsmalnande skrov, breda bakåtsvepta vingar som ligger lågt, två fenor, ljus kropp med blå accenter.
  vinge: {
    colors: { H: 0xeef2f8, A: 0x2a5bff, C: 0xffe28a, E: 0x9fd8ff, G: 0xffffff },
    layers: [
      [ // mitten
        '....................',
        '..HH................',
        '.HHHHHH.CCCC........',
        'EHHHHHHHHHHHHHHHHHHG',
        '.HHHHHHHHHHHH.......',
        '..HHHH..............',
        '....................',
      ],
      [ // z = ±1: fenor, motorer och kroppens sidor
        '..A.................',
        '..HH................',
        '.HHHHHH.............',
        'EHHHHHHHHHHHHHH.....',
        '.HHHHHHHHH..........',
        '....................',
        '....................',
      ],
      [ // z = ±2: vingens rot
        '....................',
        '....................',
        '....................',
        '..HHHHHH............',
        '...HHHHHHHHAA.......',
        '....................',
        '....................',
      ],
      [ // z = ±3
        '....................',
        '....................',
        '....................',
        '....................',
        '..HHHHHHHA..........',
        '....................',
        '....................',
      ],
      [ // z = ±4
        '....................',
        '....................',
        '....................',
        '....................',
        '.HHHHHHA............',
        '....................',
        '....................',
      ],
      [ // z = ±5: vingspets
        '....................',
        '....................',
        '....................',
        '....................',
        'AHHHA...............',
        '....................',
        '....................',
      ],
    ],
  },
  pil: {
    colors: { H: 0xe8f4ff, A: 0x19c8ff, C: 0x7df9ff, E: 0xffb347, G: 0xffffff },
    layers: [
      ['..............', '......CCC.....', 'EHHHHHHHHHHHHG', 'EHHAAAAHHHHH..', '..HHHH........'],
      ['..............', '..............', 'EHHHHHHHHHH...', '.HHAAAHHH.....', '..............'],
      ['..............', '..............', '..HHHHHH......', '...AAA........', '..............'],
      ['..............', '..............', '..AHH.........', '..............', '..............'],
    ],
  },
  klinga: {
    colors: { H: 0x2a1f3d, A: 0xff2bd6, C: 0xff9bf0, E: 0xb14bff, G: 0xffffff },
    layers: [
      ['.............', '.....CCC.....', 'EHHHHHHHHHHHG', '.HHAAHHH.....', '.............'],
      ['.............', '.............', 'EHHHHHHHHH....', '.............', '.............'],
      ['.............', '.............', '...HHHHHA....', '.............', '.............'],
      ['.............', '.............', '.....HHHHA...', '.............', '.............'],
      ['.............', '.............', '.......AAAA..', '.............', '.............'],
    ],
  },
};

// Ljusstyrka per tecken. Självlysande tecken ligger långt över 1 så att bloom tar dem;
// skrovet dämpas så att det förblir matt och inte glöder av ljuset.
const BRIGHTNESS: Record<Glyph, number> = { H: 0.55, A: 0.8, C: 0.8, E: 1.8, G: 0.8 };
const GLOWING: Glyph[] = ['E']; // bara motorn lyser starkt; accenter och kupol behåller sin färg

export interface ShipDef {
  id: ShipId;
  model: VoxelModel;
  /** Skottpunkten (G-kuben längst fram) i modellens rum. */
  muzzle: { dx: number; dy: number };
  /** Motorns läge och färg, för flamman. */
  engine: { dx: number; dz: number; r: number; g: number; b: number };
  /** Skeppets längd i kuber (nos till akter), för att skala glb-modellen lika lång. */
  length: number;
  /** Mitten av skeppet längs längdaxeln, i kuber. */
  centre: number;
}

// Nosspetsen på skeppsmodellen ligger så här långt under mitten, som andel av längden (uppmätt på modellen).
export const NOSE_DROP = 0.133;
/** Phantom Mark II (Phantom_MarkII_Game.glb): nosspetsen uppmätt ur geometrin: x-min −0,9506, y −0,0232, z −0,0002 i filen; bbox-mitt y 0,0007; längd 1,9024 → (0,0232 + 0,0007) / 1,9024 = 0,0126; med grundlutningen 15° runt nosaxeln (cos 15°) 0,0121 → 0,012. */
export const MARKII_NOSE_DROP = 0.012;

/** Nosspetsen i kuber från skeppets läge: där skott och mynningsflamma kommer ut. `scale` = skeppets extra storlek. */
export function nose(def: ShipDef, scale: number, drop = NOSE_DROP): { dx: number; dy: number } {
  return { dx: def.centre + (def.length / 2) * scale, dy: -drop * def.length * scale };
}

function build(id: ShipId): ShipDef {
  const bp = BLUEPRINTS[id];
  const width = bp.layers[0][0].length;
  const cx = Math.floor(width * 0.4); // mitten ligger bakom nosen
  const rows = bp.layers[0].length;
  const model: VoxelModel = [];
  let engineColor = { r: 1, g: 1, b: 1 };
  bp.layers.forEach((rowsOfLayer, z) => {
    for (const sz of z === 0 ? [0] : [z, -z]) {
      rowsOfLayer.forEach((row, ry) => {
        for (let x = 0; x < row.length; x++) {
          const ch = row[x] as Glyph | '.';
          if (ch === '.') continue;
          const v = voxel(x - cx, Math.floor(rows / 2) - ry, sz, bp.colors[ch], BRIGHTNESS[ch]);
          v.glow = GLOWING.includes(ch);
          if (ch === 'E') engineColor = { r: v.r, g: v.g, b: v.b };
          model.push(v);
        }
      });
    }
  });

  const guns = bp.layers[0].flatMap((row, ry) => [...row].flatMap((ch, x) => (ch === 'G' ? [{ dx: x - cx, dy: Math.floor(rows / 2) - ry }] : [])));
  const muzzle = guns.reduce((a, b) => (b.dx > a.dx ? b : a));
  const backmost = Math.min(...model.map((m) => m.dx));
  const frontmost = Math.max(...model.map((m) => m.dx));
  const length = frontmost - backmost + 1;
  // de två motorerna sitter i varsin pod bak på vingarna, ungefär 16 % av längden från mitten
  return { id, model, muzzle, engine: { dx: backmost - 1, dz: length * 0.165, ...engineColor }, length, centre: (frontmost + backmost) / 2 };
}

const cache = new Map<ShipId, ShipDef>();
export function getShip(id: ShipId): ShipDef {
  let s = cache.get(id);
  if (!s) { s = build(id); cache.set(id, s); }
  return s;
}
