import { describe, it, expect, beforeEach } from 'vitest';
import { Particles, FLOOR, MAX_PARTICLES } from '../../src/particles';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';
import { getEnemyModel } from '../../src/enemies';

beforeEach(resetTuning);

const boom = (p: Particles) => p.spawnExplosion(getEnemyModel('skold'), 1, 10, 1, 0, 1);
const alive = (p: Particles) => [...Array(MAX_PARTICLES).keys()].filter((i) => p.life[i] > 0 && p.kind[i] === 1);

describe('fragment från explosioner', () => {
  it('faller, landar på taket och ligger kvar en stund innan de försvinner', () => {
    const p = new Particles();
    boom(p);
    for (let t = 0; t < 2.2 * 120; t++) p.update(1 / 120);
    const ids = alive(p);
    expect(ids.length).toBeGreaterThan(20);
    for (const i of ids) expect(p.pos[i * 3 + 1]).toBeGreaterThanOrEqual(FLOOR - 0.01);
    // vid 2,2 s ligger de flesta på taket
    const resting = ids.filter((i) => p.pos[i * 3 + 1] < FLOOR + 0.5).length;
    expect(resting).toBeGreaterThan(ids.length * 0.5);
    for (let t = 0; t < 6 * 120; t++) p.update(1 / 120);
    expect(alive(p).length).toBe(0);
  });
  it('stannar i ett band runt banans yta', () => {
    const p = new Particles();
    boom(p);
    for (let t = 0; t < 600; t++) {
      p.update(1 / 120);
      for (const i of alive(p)) {
        const r = Math.hypot(p.pos[i * 3], p.pos[i * 3 + 2]);
        expect(r - RADIUS).toBeLessThanOrEqual(1.3);
        expect(r - RADIUS).toBeGreaterThanOrEqual(-5.1);
      }
    }
  });
  it('ligger kvar kortare eller längre efter reglaget', () => {
    TUNING.debrisRest = 0;
    const p = new Particles();
    boom(p);
    for (let t = 0; t < 2 * 120; t++) p.update(1 / 120);
    expect(alive(p).length).toBe(0);
  });
});
