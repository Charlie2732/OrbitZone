import { describe, it, expect, beforeEach } from 'vitest';
import { Game, FLEET_SIZE, type Hooks } from '../../src/entities';
import { resetTuning } from '../../src/tuning';
import { RADIUS, angleDiff } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
let kills = 0, shots = 0;
const hooks: Hooks = { shot() {}, enemyShot() { shots++; }, enemyKilled() { kills++; }, shipKilled() {} };
beforeEach(() => { resetTuning(); kills = 0; shots = 0; });
const ships = (g: Game) => g.enemies.filter((e) => e.alive && e.kind === 'krigsskepp');
const spawn = () => {
  const g = new Game(1, true);
  g.startLevel(2);
  g.enemies[0].alive = false; // ingen jägare i vägen
  for (let i = 0; i < 20 * 120 && !ships(g).length; i++) g.update(1 / 120, none, hooks);
  return g;
};

describe('krigsskeppen', () => {
  it('kommer fem i led, långt bort, skjuter inte och flyger igenom', () => {
    const g = spawn();
    expect(ships(g).length).toBe(FLEET_SIZE);
    for (const e of ships(g)) expect(Math.abs(angleDiff(e.theta, g.ship.theta)) * RADIUS).toBeGreaterThan(45);
    g.ship.shield = 0;
    for (let i = 0; i < 12 * 120; i++) g.update(1 / 120, none, hooks);
    expect(ships(g).length).toBe(0);
    expect(shots).toBe(0);
  });
  it('sprängs av en träff', () => {
    const g = spawn();
    const e = ships(g)[0];
    const hit = () => {
      Object.assign(g.bullets[0], { alive: true, theta: e.theta, y: e.y, velTheta: 0, velY: 0, life: 1 });
      g.update(1 / 120, none, hooks);
    };
    hit();
    expect(e.alive).toBe(false);
    expect(kills).toBe(1);
  });
});
