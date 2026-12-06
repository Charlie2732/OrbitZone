import { describe, it, expect } from 'vitest';
import { cityBuildings } from '../../src/city';
import { RADIUS } from '../../src/world';

describe('staden', () => {
  const b = cityBuildings(RADIUS);
  it('är samma varje gång', () => {
    expect(cityBuildings(RADIUS)).toEqual(b);
  });
  it('är byggd av få lådor, inte tusentals kuber', () => {
    expect(b.length).toBeGreaterThan(300);
    expect(b.length).toBeLessThan(1500);
  });
  it('alla hus har rimliga mått och står på marken', () => {
    for (const x of b) {
      expect(x.w).toBeGreaterThan(0.2);
      expect(x.h).toBeGreaterThan(0.3);
      expect(x.d).toBeGreaterThan(0.2);
      expect(Number.isFinite(x.theta) && Number.isFinite(x.y)).toBe(true);
      expect(x.y - x.h / 2).toBeGreaterThan(-0.5); // foten ligger vid marken eller ovanpå ett annat hus
    }
  });
  it('har höga torn med smalare toppar', () => {
    const tops = b.filter((x) => x.neon !== undefined && x.seed % 1 !== 0 && b.some((y) => y !== x && y.theta === x.theta && y.radius === x.radius && y.w > x.w));
    expect(tops.length).toBeGreaterThan(5);
  });
  it('låg dimning bak, full fram', () => {
    expect(Math.max(...b.map((x) => x.dim))).toBe(1);
    expect(Math.min(...b.map((x) => x.dim))).toBeLessThan(0.5);
  });
});
