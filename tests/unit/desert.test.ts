import { describe, it, expect, beforeEach } from 'vitest';
import { rockLayout, duneHeight } from '../../src/desert';
import { CITY_BASE_Y } from '../../src/city';
import { Game, LIVES } from '../../src/entities';
import { parseParams } from '../../src/params';
import { resetTuning } from '../../src/tuning';
import { TERRAIN_TOP } from '../../src/voxels';
import { RADIUS } from '../../src/world';

beforeEach(resetTuning);

describe('bana 2: öknen', () => {
  it('har 12–20 klippor med olika storlek (50–150 %) och vridning', () => {
    const rocks = rockLayout(RADIUS);
    expect(rocks.length).toBeGreaterThanOrEqual(12);
    expect(rocks.length).toBeLessThanOrEqual(20);
    for (const k of rocks) { expect(k.size).toBeGreaterThanOrEqual(0.5); expect(k.size).toBeLessThanOrEqual(1.5); }
    expect(new Set(rocks.map((k) => k.turn)).size).toBe(rocks.length);
  });
  it('sanddynerna når aldrig upp i flyghöjden', () => {
    for (let i = 0; i < 2000; i++) expect(CITY_BASE_Y + duneHeight(i * 0.013, RADIUS - (i % 20), RADIUS)).toBeLessThan(TERRAIN_TOP);
  });
  it('börjar med tre liv, tom mätare och vanliga skott', () => {
    const g = new Game(5, true);
    g.lives = 1; g.fills = 2; g.crystalPoints = 500; g.bossDone = true; g.state = 'won';
    g.startLevel(2);
    expect([g.level, g.lives, g.fills, g.crystalPoints, g.bossDone, g.state]).toEqual([2, LIVES, 0, 0, false, 'play']);
  });
  it('har bara jägare och ingen boss ännu', () => {
    const g = new Game(5, true);
    g.startLevel(2);
    expect(g.enemies.every((e) => !e.alive || e.kind === 'jagare')).toBe(true);
    expect(g.boss.active).toBe(false);
  });
  it('kan öppnas direkt med ?bana=2', () => {
    expect(parseParams('?bana=2').level).toBe(2);
    expect(parseParams('').level).toBe(1);
  });
});
