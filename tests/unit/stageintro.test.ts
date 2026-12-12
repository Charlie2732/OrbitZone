import { describe, it, expect } from 'vitest';
import { STAGES, stageInfo, STAGE_TOTAL, STAGE_FADE_IN, STAGE_HOLD, STAGE_FADE_OUT } from '../../src/stageintro';
import { Game } from '../../src/entities';

const none = { moveX: 0, moveY: 0, fire: false };
const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };

describe('banintro', () => {
  it('har rätt namn per bana och tar ungefär 3 sekunder (in, två sekunder stilla, ut)', () => {
    expect(['NEON CITY', 'SAHARA STORM', 'FROZEN AURORA', 'INFERNO CORE']).toEqual([1, 2, 3, 4].map((l) => STAGES[l].name));
    expect(stageInfo(9).name).toBe('NEON CITY');
    expect(STAGE_HOLD).toBe(2);
    expect(STAGE_TOTAL).toBeCloseTo(STAGE_FADE_IN + STAGE_HOLD + STAGE_FADE_OUT, 5);
  });
  it('inga fiender medan introt visas, sedan kommer de (bana 1)', () => {
    const g = new Game(30, true); g.startLevel(1);
    g.holdIntro(STAGE_TOTAL);
    let during = 0;
    for (let i = 0; i < 60 * (STAGE_TOTAL - 0.2); i++) { g.update(1 / 60, none, hooks as never); during = Math.max(during, g.enemies.filter((e) => e.alive).length); }
    expect(during).toBe(0);
    for (let i = 0; i < 60 * 0.5; i++) g.update(1 / 60, none, hooks as never);
    expect(g.enemies.filter((e) => e.alive).length).toBe(30);
  });
  it('bana 4: ingen våg och ingen jägare under introt, sedan börjar vågorna och jägaren väntar', () => {
    const g = new Game(30, true); g.startLevel(4);
    g.holdIntro(STAGE_TOTAL);
    for (let i = 0; i < 60 * (STAGE_TOTAL - 0.2); i++) g.update(1 / 60, none, hooks as never);
    expect(g.enemies.filter((e) => e.alive).length).toBe(0);
    for (let i = 0; i < 60 * 8; i++) g.update(1 / 60, none, hooks as never);
    expect(g.enemies.filter((e) => e.alive && e.kind !== 'jagare').length).toBeGreaterThan(0);
  });
  it('skeppet står still under introt (ingen styrning, ingen entré) och entrén börjar när texten är borta', () => {
    const g = new Game(30, true); g.startLevel(1); g.ship.arrive = 1.2;
    g.holdIntro(STAGE_TOTAL);
    const th = g.ship.theta, y = g.ship.y;
    for (let i = 0; i < 60 * (STAGE_TOTAL - 0.2); i++) g.update(1 / 60, { moveX: 1, moveY: 1, fire: true, dodge: true } as never, hooks as never);
    expect(g.ship.theta).toBe(th);
    expect(g.ship.y).toBe(y);
    expect(g.ship.arrive).toBe(1.2); // entrén har inte börjat
    for (let i = 0; i < 60 * 0.5; i++) g.update(1 / 60, none, hooks as never);
    expect(g.ship.arrive).toBeLessThan(1.2); // nu flyger skeppet in
  });
  it('under entrén kan man varken skjuta, styra eller ta skada, och skeppet kommer in från vänster kant', async () => {
    const { arriveOffset } = await import('../../src/entities');
    const g = new Game(30, true); g.startLevel(1); g.ship.arrive = 1.2;
    expect(Math.abs(arriveOffset(g.ship)) * 48).toBeGreaterThanOrEqual(36); // startar utanför bildens kant (ungefär 31 enheter åt sidan)
    const th = g.ship.theta;
    for (let i = 0; i < 60 * 0.6; i++) g.update(1 / 60, { moveX: 1, moveY: 1, fire: true } as never, hooks as never);
    expect(g.ship.theta).toBe(th); // ingen styrning
    expect(g.bullets.filter((b) => b.alive).length).toBe(0); // ingen eld
    expect(g.ship.alive).toBe(true);
    for (let i = 0; i < 60 * 1; i++) g.update(1 / 60, none, hooks as never);
    expect(g.ship.arrive).toBeLessThanOrEqual(0); // entrén klar: nu har man kontroll
    for (let i = 0; i < 20; i++) g.update(1 / 60, { moveX: 1, moveY: 0, fire: true } as never, hooks as never);
    expect(g.ship.theta).not.toBe(th);
  });
});
