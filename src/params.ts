// Testparametrar från adressen. Ogiltiga värden ignoreras (standardvärde används).

export interface TestParams { enemies: number; invincible: boolean; debug: boolean }

export const DEFAULT_ENEMIES = 12;
export const MAX_ENEMIES = 500;

export function parseParams(search: string): TestParams {
  const q = new URLSearchParams(search);
  let enemies = DEFAULT_ENEMIES;
  const raw = q.get('fiender');
  if (raw !== null && /^\d+$/.test(raw)) {
    const n = Number(raw);
    if (n <= MAX_ENEMIES) enemies = n;
  }
  return { enemies, invincible: q.has('ododlig'), debug: q.has('debug') };
}
