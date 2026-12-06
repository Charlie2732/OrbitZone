import { describe, it, expect } from 'vitest';
import { parseParams, DEFAULT_ENEMIES } from '../../src/params';

describe('URL-parametrar', () => {
  it('standardvärden när inget anges', () => {
    expect(parseParams('')).toEqual({ enemies: DEFAULT_ENEMIES, invincible: false, debug: false, ship: 'vinge' });
  });
  it('läser fiender, ododlig och debug', () => {
    expect(parseParams('?debug&fiender=50&ododlig')).toEqual({ enemies: 50, invincible: true, debug: true, ship: 'vinge' });
    expect(parseParams('?fiender=0').enemies).toBe(0);
    expect(parseParams('?fiender=500').enemies).toBe(500);
  });
  it('ogiltiga värden ger standard', () => {
    for (const bad of ['abc', '-3', '9999', '', '1.5', '5e2'])
      expect(parseParams('?fiender=' + bad).enemies).toBe(DEFAULT_ENEMIES);
  });
});

describe('?skepp', () => {
  it('vinge som standard, pil och klinga på begäran, ogiltigt ger vinge', () => {
    expect(parseParams('').ship).toBe('vinge');
    expect(parseParams('?skepp=klinga').ship).toBe('klinga');
    expect(parseParams('?skepp=pil').ship).toBe('pil');
    expect(parseParams('?skepp=vinge').ship).toBe('vinge');
    for (const bad of ['hammare', 'tvilling', 'x', '']) expect(parseParams('?skepp=' + bad).ship).toBe('vinge');
  });
});
