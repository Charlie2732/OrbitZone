import { describe, it, expect, beforeEach } from 'vitest';
import { bergLayout, crystalLayout, wreckLayout, clearWrecks, snowHeight, BERG_BASE } from '../../src/ice';
import { CITY_BASE_Y } from '../../src/city';
import { Game } from '../../src/entities';
import { parseParams } from '../../src/params';
import { resetTuning } from '../../src/tuning';
import { TERRAIN_TOP } from '../../src/voxels';
import { RADIUS, angleDiff } from '../../src/world';

beforeEach(resetTuning);

describe('bana 3: isvärlden', () => {
  it('?bana=3 startar bana 3', () => {
    expect(parseParams('?bana=3').level).toBe(3);
  });
  it('isbergen har olika storlek och vridning', () => {
    const bergs = bergLayout(RADIUS);
    expect(bergs.length).toBeGreaterThanOrEqual(10);
    expect(new Set(bergs.map((b) => b.turn)).size).toBe(bergs.length);
    expect(new Set(bergs.map((b) => b.size)).size).toBe(bergs.length);
  });
  it('kristallerna står aldrig ovanpå ett isberg', () => {
    const bergs = bergLayout(RADIUS);
    const crystals = crystalLayout(RADIUS, bergs);
    expect(crystals.length).toBeGreaterThan(20);
    for (const c of crystals) for (const b of bergs) {
      const d = Math.hypot(angleDiff(c.theta, b.theta) * c.radius, c.radius - b.radius);
      expect(d).toBeGreaterThanOrEqual(b.size * BERG_BASE * 0.62 - 1e-6);
    }
  });
  it('har tre vrak: olika storlek, vridning och djup, jämnt utspridda och med kristaller runt sig', () => {
    const { wrecks, crystals } = wreckLayout(RADIUS, bergLayout(RADIUS));
    expect(wrecks.length).toBe(3);
    expect(new Set(wrecks.map((w) => w.size)).size).toBe(3);
    expect(new Set(wrecks.map((w) => w.turn)).size).toBe(3);
    expect(new Set(wrecks.map((w) => w.sink)).size).toBe(3);
    for (let i = 0; i < 3; i++) expect(Math.abs(angleDiff(wrecks[i].theta, wrecks[(i + 1) % 3].theta))).toBeGreaterThan(1.0);
    for (const w of wrecks) expect(w.radius).toBeLessThan(RADIUS * 0.8);
    expect(crystals.length).toBeGreaterThanOrEqual(12);
  });
  it('inget isberg står framför ett vrak', () => {
    const bergs = bergLayout(RADIUS);
    const { wrecks } = wreckLayout(RADIUS, bergs);
    clearWrecks(bergs, wrecks);
    for (const w of wrecks) for (const b of bergs) {
      if (b.radius < w.radius - 2) continue;
      expect(Math.abs(angleDiff(b.theta, w.theta)) * w.radius).toBeGreaterThanOrEqual(b.size * BERG_BASE * 0.55 + w.size * 0.6 - 1e-6);
    }
  });
  it('snön når aldrig upp i flyghöjden', () => {
    for (let i = 0; i < 2000; i++) expect(CITY_BASE_Y + snowHeight(i * 0.013, RADIUS - (i % 20), RADIUS)).toBeLessThan(TERRAIN_TOP);
  });
  it('har ingen boss än: fulla mätare startar inte bossen', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    expect(g.level).toBe(3);
    expect(g.boss.active).toBe(false);
  });
});

describe('isbergsmodeller', () => {
  it('blandar tre modeller och grannar är aldrig samma', () => {
    const bergs = bergLayout(RADIUS);
    expect(new Set(bergs.map((b) => b.model)).size).toBe(3);
    bergs.forEach((b, i) => expect(b.model).not.toBe(bergs[(i + 1) % bergs.length].model));
  });
});
