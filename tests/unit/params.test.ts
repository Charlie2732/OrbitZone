import { describe, it, expect } from 'vitest';
import { parseParams, DEFAULT_ENEMIES } from '../../src/params';

describe('URL-parametrar', () => {
  it('standardvärden när inget anges', () => {
    expect(parseParams('')).toEqual({ enemies: DEFAULT_ENEMIES, invincible: false, debug: false });
  });
  it('läser fiender, ododlig och debug', () => {
    expect(parseParams('?debug&fiender=50&ododlig')).toEqual({ enemies: 50, invincible: true, debug: true });
    expect(parseParams('?fiender=0').enemies).toBe(0);
    expect(parseParams('?fiender=500').enemies).toBe(500);
  });
  it('ogiltiga värden ger standard', () => {
    for (const bad of ['abc', '-3', '9999', '', '1.5', '5e2'])
      expect(parseParams('?fiender=' + bad).enemies).toBe(DEFAULT_ENEMIES);
  });
});
