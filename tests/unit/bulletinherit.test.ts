import { describe, it, expect, afterEach } from 'vitest';
import { Game } from '../../src/entities';
import { TUNING } from '../../src/tuning';

const idle = { moveX: 0, moveY: 0, fire: false };
const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} } as never;
function firedWhileClimbing(): { shipVy: number; bulletVy: number } {
  const g = new Game(30, true); g.startLevel(1); g.ship.arrive = 0;
  for (let i = 0; i < 12; i++) g.update(1 / 60, { ...idle } as never, hooks);
  for (const e of g.enemies) e.alive = false;
  for (let i = 0; i < 30; i++) g.update(1 / 60, { ...idle, moveY: 1 } as never, hooks); // flyger uppåt tills farten byggts upp
  g.update(1 / 60, { ...idle, moveY: 1, fire: true } as never, hooks);
  const b = g.bullets.find((x) => x.alive)!;
  return { shipVy: g.ship.velY, bulletVy: b.velY };
}
const keep = TUNING.bulletInherit;
afterEach(() => { TUNING.bulletInherit = keep; });

describe('skott ärver skeppets höjdfart', () => {
  it('med reglaget på 0 flyger skotten rakt, som förut', () => {
    TUNING.bulletInherit = 0;
    const r = firedWhileClimbing();
    expect(r.shipVy).toBeGreaterThan(5);
    expect(r.bulletVy).toBe(0);
  });
  it('annars följer de en del av skeppets fart uppåt', () => {
    TUNING.bulletInherit = 0.4;
    const r = firedWhileClimbing();
    expect(r.bulletVy).toBeGreaterThan(0);
    expect(r.bulletVy).toBeCloseTo(r.shipVy * 0.4, 1);
  });
});
