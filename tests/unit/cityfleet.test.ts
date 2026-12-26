import { describe, it, expect } from 'vitest';
import { planFleet, FLEET_LEN, FLEET_SCALE, FLEET_R } from '../../src/cityfleet';

describe('fordonsvariation (&fordon=1)', () => {
  it('exakt 74 fordon: 38 sedaner, 20 SUV, 10 skåpbilar, 3 lastbilar, 3 bussar; lastbilar och bussar bara på yttervägens ytterfält', () => {
    const p = planFleet(), all = p.net.concat(p.fixed), n = (m: number): number => all.filter((x) => x === m).length;
    expect(p.net.length).toBe(54); expect(p.fixed.length).toBe(20); expect([n(0), n(1), n(2), n(3), n(4)]).toEqual([38, 20, 10, 3, 3]);
    expect(p.net.every((m) => m <= 2)).toBe(true); expect(p.fixed.filter((m) => m === 2).length).toBe(0);
  });
  it('ytterfältet: fritt avstånd mellan varje par av fordon runt hela cirkeln, räknat på verklig längd', () => {
    const p = planFleet(), L = p.fixed.map((m) => FLEET_LEN[m] * FLEET_SCALE); let min = 1e9;
    for (let j = 0; j < 20; j++) { const k = (j + 1) % 20, d = ((p.angles[k] - p.angles[j] + 2 * Math.PI * (k === 0 ? 1 : 0)) * FLEET_R) - (L[j] + L[k]) / 2; min = Math.min(min, d); }
    expect(min).toBeGreaterThan(8);
  });
});
