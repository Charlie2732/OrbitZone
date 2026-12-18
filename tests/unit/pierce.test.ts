import { describe, it, expect } from 'vitest';
import { Game } from '../../src/entities';
import { TUNING } from '../../src/tuning';

const idle = { moveX: 0, moveY: 0, fire: false };
function setup(pierce: boolean): { g: Game; kills: () => number; starts: () => number; hooks: never } {
  let kills = 0, starts = 0;
  const hooks = { shot() {}, enemyShot() {}, enemyKilled() { kills++; }, shipKilled() {}, burst() { starts++; } } as never;
  const g = new Game(30, true); g.pierce = pierce; g.startLevel(1); g.ship.arrive = 0;
  for (let i = 0; i < 12; i++) g.update(1 / 60, { ...idle } as never, hooks);
  for (const e of g.enemies) e.alive = false;
  g.ship.shield = 99;
  return { g, kills: () => kills, starts: () => starts, hooks };
}
/** Tre fiender rakt framför skeppet. De står still (hastigheten nollas varje bildruta). */
function row(g: Game): void {
  const R = 48;
  for (let i = 0; i < 3; i++) {
    const e = g.enemies[i];
    e.alive = true; e.waiting = false; e.kind = 'spets'; e.y = g.ship.y; // Interceptor: en träff (Enforcer har pansar och tål två, se armor.test.ts)
    e.theta = g.ship.theta + g.ship.facing * (7 + i * 5) / R;
  }
}
const fireOnce = (g: Game, hooks: never) => {
  g.update(1 / 60, { ...idle, fire: true } as never, hooks);
  for (let i = 0; i < 40; i++) { for (const e of g.enemies) if (e.alive) { e.velTheta = 0; e.velY = 0; } g.update(1 / 60, { ...idle } as never, hooks); }
};

describe('Raptor: pierce (V / X)', () => {
  it('ett pansarbrytande skott tar flera fiender på rad, ett vanligt bara en', () => {
    const plain = setup(true); row(plain.g); fireOnce(plain.g, plain.hooks);
    const p = setup(true); row(p.g);
    p.g.update(1 / 60, { ...idle, power: true } as never, p.hooks);
    expect(p.starts()).toBe(1);
    fireOnce(p.g, p.hooks);
    expect(plain.kills()).toBe(1);
    expect(p.kills()).toBeGreaterThanOrEqual(2);
  });
  it('går igenom en halvmåne och dubbel skada fäller den på en träff', () => {
    const p = setup(true);
    p.g.update(1 / 60, { ...idle, power: true } as never, p.hooks);
    const e = p.g.enemies[0];
    e.alive = true; e.waiting = false; e.kind = 'halvmane'; e.hp = 2; e.y = p.g.ship.y; e.theta = p.g.ship.theta + p.g.ship.facing * 7 / 48;
    fireOnce(p.g, p.hooks);
    expect(TUNING.pierceDamage).toBeGreaterThanOrEqual(2);
    expect(p.kills()).toBe(1);
  });
  it('tar slut efter pierceTime och laddar om, och Phantom påverkas inte', () => {
    const { g, starts, hooks } = setup(true);
    g.update(1 / 60, { ...idle, power: true } as never, hooks);
    expect(g.burstT).toBeGreaterThan(0);
    for (let i = 0; i < Math.round(60 * (TUNING.pierceTime + 0.5)); i++) g.update(1 / 60, { ...idle } as never, hooks);
    expect(g.burstT).toBe(0);
    g.update(1 / 60, { ...idle, power: true } as never, hooks);
    expect(starts()).toBe(1);
    const ph = setup(false);
    ph.g.update(1 / 60, { ...idle, power: true } as never, ph.hooks);
    expect(ph.starts()).toBe(0);
  });
});
