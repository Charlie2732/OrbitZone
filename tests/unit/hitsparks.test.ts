import { describe, it, expect } from 'vitest';
import { Game } from '../../src/entities';

describe('gnistor vid träff', () => {
  it('ett skott som träffar en fiende anropar hit-kroken med skottets plats', () => {
    const hits: [number, number][] = [];
    const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, hit(t: number, y: number) { hits.push([t, y]); } } as never;
    const g = new Game(30, true); g.startLevel(1); g.ship.arrive = 0;
    for (let i = 0; i < 12; i++) g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, hooks);
    const e = g.enemies.find((x) => x.alive)!;
    e.theta = g.ship.theta + 0.1; e.y = g.ship.y;
    const b = g.bullets.find((x) => !x.alive)!;
    b.alive = true; b.theta = e.theta; b.y = e.y; b.velTheta = 0; b.velY = 0; b.life = 1;
    g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, hooks);
    expect(hits.length).toBeGreaterThan(0);
  });
});
