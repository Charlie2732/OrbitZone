// Testparametrar från adressen. Ogiltiga värden ignoreras (standardvärde används).

import { DEFAULT_SHIP, type ShipId } from './ships';
import type { ShipModelId } from './shipmodel';

export interface TestParams { enemies: number; invincible: boolean; debug: boolean; ship: ShipId; boss: boolean; level: number; shipModel: ShipModelId }

export const DEFAULT_ENEMIES = 11; // lagom för en stor bana: smarta fiender, så hellre färre än så att det blir trångt
export const MAX_ENEMIES = 500;

export function parseParams(search: string): TestParams {
  const q = new URLSearchParams(search);
  let enemies = DEFAULT_ENEMIES;
  const raw = q.get('fiender');
  if (raw !== null && /^\d+$/.test(raw)) {
    const n = Number(raw);
    if (n <= MAX_ENEMIES) enemies = n;
  }
  const s = q.get('skepp');
  const ship: ShipId = s === 'pil' || s === 'klinga' || s === 'vinge' ? s : DEFAULT_SHIP;
  return { enemies, invincible: q.has('ododlig'), debug: q.has('debug'), ship, boss: [...q.keys()].some((k) => k.startsWith('boss')), level: q.get('bana')?.startsWith('2') ? 2 : q.get('bana')?.startsWith('3') ? 3 : q.get('bana')?.startsWith('4') ? 4 : 1, shipModel: s === '2' ? 'skepp2' : s === '3' ? 'jakt' : 'klinga' }; // ?skepp=2: testskeppet skepp2.glb
}
