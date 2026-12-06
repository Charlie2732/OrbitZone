import { describe, it, expect } from 'vitest';
import { getShip } from '../../src/ships';

describe('skepp enligt docs/skeppsritningar.md', () => {
  it('Pil har 95 kuber och Klinga 73 (ritningen ger 73, dokumentets "71" stämmer inte)', () => {
    expect(getShip('pil').model.length).toBe(95);
    expect(getShip('klinga').model.length).toBe(73);
  });
  it('bara motorn (E) är självlysande, och den lyser över 1 så bloom tar den', () => {
    for (const id of ['pil', 'klinga', 'vinge'] as const) {
      const m = getShip(id).model;
      expect(m.some((v) => v.glow)).toBe(true);
      for (const v of m) {
        const peak = Math.max(v.r, v.g, v.b);
        if (v.glow) expect(peak).toBeGreaterThan(1);
        else expect(peak).toBeLessThanOrEqual(1);
      }
    }
  });
  it('skottet utgår från G längst fram, framför alla andra kuber', () => {
    for (const id of ['pil', 'klinga', 'vinge'] as const) {
      const s = getShip(id);
      expect(s.muzzle.dx).toBe(Math.max(...s.model.map((v) => v.dx)));
      expect(s.engine.dx).toBeLessThan(Math.min(...s.model.map((v) => v.dx)) + 1);
    }
  });
  it('speglade lager ger symmetri över mittskivan', () => {
    const m = getShip('klinga').model;
    for (const v of m) if (v.dz > 0) expect(m.some((w) => w.dz === -v.dz && w.dx === v.dx && w.dy === v.dy)).toBe(true);
  });
});
