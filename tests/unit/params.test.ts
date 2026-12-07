import { describe, it, expect } from 'vitest';
import { parseParams, DEFAULT_ENEMIES } from '../../src/params';

describe('URL-parametrar', () => {
  it('standardvärden när inget anges', () => {
    expect(parseParams('')).toEqual({ enemies: DEFAULT_ENEMIES, invincible: false, debug: false, ship: 'pil', boss: false, level: 1 });
  });
  it('läser fiender, ododlig och debug', () => {
    expect(parseParams('?debug&fiender=50&ododlig')).toEqual({ enemies: 50, invincible: true, debug: true, ship: 'pil', boss: false, level: 1 });
    expect(parseParams('?fiender=0').enemies).toBe(0);
    expect(parseParams('?fiender=500').enemies).toBe(500);
  });
  it('ogiltiga värden ger standard', () => {
    for (const bad of ['abc', '-3', '9999', '', '1.5', '5e2'])
      expect(parseParams('?fiender=' + bad).enemies).toBe(DEFAULT_ENEMIES);
  });
});

describe('?skepp', () => {
  it('pil som standard, klinga och vinge på begäran, ogiltigt ger pil', () => {
    expect(parseParams('').ship).toBe('pil');
    expect(parseParams('?skepp=klinga').ship).toBe('klinga');
    expect(parseParams('?skepp=pil').ship).toBe('pil');
    expect(parseParams('?skepp=vinge').ship).toBe('vinge');
    for (const bad of ['hammare', 'tvilling', 'x', '']) expect(parseParams('?skepp=' + bad).ship).toBe('pil');
  });
});

describe('?boss tål tecken efter länken', () => {
  it('?boss, och ?boss. räknas som ?boss', () => {
    expect(parseParams('?boss,').boss).toBe(true);
    expect(parseParams('?boss.').boss).toBe(true);
    expect(parseParams('?bo').boss).toBe(false);
  });
});
