import { describe, it, expect } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { bossShape } from '../../src/boss';

const none = { moveX: 0, moveY: 0, fire: false, fireDir: 0 as const };
const mk = () => { const h = { killed: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.killed++; } }; return h as unknown as Hooks & { killed: number }; };

describe('bossen', () => {
  it('syns bara med ?boss och gör annars inget', () => {
    const g = new Game(0, false), h = mk();
    g.ship.shield = 0; g.ship.theta = 0.12; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(false);
    expect(g.ship.alive).toBe(true);
  });
  it('svävar långsamt fram och tillbaka', () => {
    const g = new Game(0, true), h = mk();
    g.boss.active = true;
    const xs: number[] = [];
    for (let i = 0; i < 30 * 120; i++) { g.update(1 / 120, none, h); if (i % 120 === 0) xs.push(g.boss.theta); }
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.1);
    for (let i = 1; i < xs.length; i++) expect(Math.abs(xs[i] - xs[i - 1])).toBeLessThan(0.1);
  });
  it('flyger du in i bossen exploderar du', () => {
    const g = new Game(0, false), h = mk();
    g.boss.active = true;
    g.update(1 / 120, none, h);
    g.ship.shield = 0; g.ship.theta = g.boss.theta; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(false);
    expect(h.killed).toBe(1);
  });
  it('flyger du förbi bossen händer inget', () => {
    const g = new Game(0, false), h = mk();
    g.boss.active = true;
    g.update(1 / 120, none, h);
    g.ship.shield = 0; g.ship.theta = g.boss.theta + 1; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(true);
    expect(bossShape().rx).toBeGreaterThan(1);
  });
});
