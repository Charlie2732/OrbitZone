import { describe, it, expect } from 'vitest';
import { Game, BOMBS, type Hooks } from '../../src/entities';

const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
const run = (g: Game, bomb: boolean) => {
  const input = { moveX: 0, moveY: 0, fire: false, bomb };
  for (let i = 0; i < 90; i++) g.update(1 / 120, input, hooks);
};

describe('bomben', () => {
  it('spränger fiender och skott nära skeppet och kostar en bomb', () => {
    const g = new Game(1, true);
    const e = g.enemies[0], b = g.enemyBullets[0];
    e.theta = 0.2; e.y = g.ship.y;
    b.alive = true; b.theta = -0.2; b.y = g.ship.y; b.velTheta = 0; b.velY = 0; b.life = 9;
    run(g, true);
    expect(b.alive).toBe(false);
    expect(Math.abs(e.theta)).toBeGreaterThan(0.6); // sprängd och ny fiende långt bort
    expect(g.bombs).toBe(BOMBS - 1);
    expect(g.crystals.some((c) => c.alive)).toBe(false);
  });
  it('tar en tiondel av bossens liv, en gång', () => {
    const g = new Game(0, true);
    g.startBoss(); g.boss.enter = 0;
    run(g, true);
    expect(g.boss.hp).toBeCloseTo(g.boss.maxHp * 0.9);
  });
  it('gör inget utan bomber kvar', () => {
    const g = new Game(0, true);
    g.bombs = 0;
    run(g, true);
    expect(g.wave.active).toBe(false);
    expect(g.bombs).toBe(0);
  });
});
