import { describe, it, expect } from 'vitest';
import { cityBuildings, CITY_BASE_Y } from '../../src/city';
import { RADIUS } from '../../src/world';
import { planTowers, towerPriority, pickCityTier, TOWER_COUNT, SECTORS, ASPECT } from '../../src/citytowers';

describe('Meshy-tornen på bana 1', () => {
  const b = cityBuildings(RADIUS);
  const towers = planTowers(b);

  it('är samma varje gång och rör inte stadens layout', () => {
    expect(planTowers(b)).toEqual(towers);
    expect(cityBuildings(RADIUS)).toEqual(b); // city.ts är oförändrad
  });

  it('finns tillräckligt många för alla nivåer, med unik rangordning', () => {
    expect(towers.length).toBeGreaterThanOrEqual(TOWER_COUNT.hog);
    expect(towers.map((t) => t.rank)).toEqual(towers.map((_, i) => i));
    expect(TOWER_COUNT.lag).toBeLessThan(TOWER_COUNT.medel);
    expect(TOWER_COUNT.medel).toBeLessThan(TOWER_COUNT.hog);
  });

  it('sockel + torn är husets ursprungliga höjd (siluetten ändras inte)', () => {
    for (const t of towers) {
      const base = b[t.base], top = t.top >= 0 ? b[t.top] : null;
      const orig = (top ? top.y + top.h / 2 : base.y + base.h / 2) - CITY_BASE_Y;
      expect(t.podium + t.height).toBeCloseTo(orig, 6);
      expect(t.baseY).toBeCloseTo(CITY_BASE_Y + t.podium, 6);
      expect(t.podium).toBeGreaterThan(0.3); // en riktig sockel, inte ett torn som svävar
    }
  });

  it('tornets fot ryms i husets egen plats, så inget överlappar (varken grannhus eller raden bakom)', () => {
    for (const t of towers) {
      const base = b[t.base];
      expect(t.foot).toBeLessThanOrEqual(Math.min(base.w, base.d) * 0.9 + 1e-9);
      expect(t.foot).toBeGreaterThan(0.2);
      expect(t.theta).toBe(base.theta); expect(t.radius).toBe(base.radius);
    }
  });

  it('fasaden töjs aldrig: modellens proportioner bevaras, högst 25 % sträckning i höjd', () => {
    for (const t of towers) {
      const stretch = t.height / (ASPECT * t.foot);
      expect(stretch).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(stretch).toBeLessThanOrEqual(1.25 + 1e-9);
    }
  });

  it('varje hus används högst en gång, och tornet ersätter bara huset och dess topp', () => {
    const used = new Set<number>();
    for (const t of towers) {
      for (const i of [t.base, t.top]) { if (i < 0) continue; expect(used.has(i)).toBe(false); used.add(i); }
      if (t.top >= 0) { expect(t.top).toBe(t.base + 1); expect(b[t.top].theta).toBe(b[t.base].theta); }
    }
  });

  it('sektorerna ligger inom intervallet och täcker staden', () => {
    for (const t of towers) { expect(t.sector).toBeGreaterThanOrEqual(0); expect(t.sector).toBeLessThan(SECTORS); }
    expect(new Set(towers.map((t) => t.sector)).size).toBeGreaterThan(SECTORS * 0.8);
  });

  it('de viktigaste först: höga hus rankas före låga', () => {
    for (let i = 1; i < towers.length; i++) expect(towerPriority(towers[i - 1])).toBeGreaterThanOrEqual(towerPriority(towers[i]) - 1e-9);
  });

  it('de 100 första (medel) sprids över alla fyra rader, inte bara de bakre', () => {
    const rows = new Set(towers.slice(0, TOWER_COUNT.medel).map((t) => t.radius.toFixed(2)));
    expect(rows.size).toBe(4);
  });

  it('nivån väljs med ?stad=, annars mobil = låg, kraftigt grafikkort = hög, annars medel', () => {
    expect(pickCityTier('?stad=lag', false, '')).toBe('lag');
    expect(pickCityTier('?stad=medel', false, 'NVIDIA GeForce RTX 4070')).toBe('medel');
    expect(pickCityTier('?stad=hog', true, '')).toBe('hog');
    expect(pickCityTier('', true, '')).toBe('lag');
    expect(pickCityTier('', false, 'ANGLE (Intel, Intel(R) HD Graphics 520)')).toBe('medel');
    expect(pickCityTier('?debug', false, 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)')).toBe('hog');
  });
});
