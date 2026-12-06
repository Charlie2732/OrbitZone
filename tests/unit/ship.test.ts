import { describe, it, expect, beforeEach } from 'vitest';
import { Ship, stepShip, Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING, TUNING_DEFS } from '../../src/tuning';
import { RADIUS } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
const hooks = (): Hooks & { shots: number; kills: number; deaths: number } => {
  const h = { shots: 0, kills: 0, deaths: 0, shot() { h.shots++; }, enemyKilled() { h.kills++; }, shipKilled() { h.deaths++; } };
  return h;
};
beforeEach(resetTuning);

describe('skeppets tröghet', () => {
  it('accelererar gradvis', () => {
    const s = new Ship();
    stepShip(s, { ...none, moveX: 1 }, 1 / 120);
    expect(s.velTheta).toBeGreaterThan(0);
    expect(s.velTheta).toBeLessThan((TUNING.shipSpeedAngular / RADIUS) * 0.1);
  });
  it('glider vidare efter släppt styrning', () => {
    const s = new Ship();
    for (let i = 0; i < 240; i++) stepShip(s, { ...none, moveX: 1 }, 1 / 120);
    const v = s.velTheta;
    for (let i = 0; i < 12; i++) stepShip(s, none, 1 / 120);
    expect(s.velTheta).toBeGreaterThan(0);
    expect(s.velTheta).toBeLessThan(v);
    expect(s.velTheta).toBeGreaterThan(v * 0.5);
  });
  it('tål ytterlägen i alla justerbara värden', () => {
    for (const edge of ['min', 'max'] as const) {
      for (const d of TUNING_DEFS) TUNING[d.key] = d[edge];
      const g = new Game(50, false);
      for (let i = 0; i < 600; i++) g.update(1 / 120, { moveX: 1, moveY: 1, fire: true }, hooks());
      expect(Number.isFinite(g.ship.theta)).toBe(true);
      expect(Number.isFinite(g.ship.y)).toBe(true);
    }
  });
});

describe('spel', () => {
  it('skott avfyras i färdriktningen och kontinuerligt', () => {
    const g = new Game(0, false), h = hooks();
    for (let i = 0; i < 120; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: true }, h);
    expect(h.shots).toBeGreaterThanOrEqual(11);
    expect(g.bullets.some((b) => b.alive && b.velTheta > 0)).toBe(true);
  });
  it('skott förstör en fiende framför skeppet', () => {
    const g = new Game(1, false), h = hooks();
    const e = g.enemies[0];
    e.theta = 0.3; e.y = g.ship.y; e.speedMul = 0;
    TUNING.enemySpeed = 0;
    for (let i = 0; i < 120 && h.kills === 0; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: true }, h);
    expect(h.kills).toBe(1);
  });
  it('fiende som kolliderar förstör skeppet, ?ododlig skonar det', () => {
    for (const invincible of [false, true]) {
      const g = new Game(1, invincible), h = hooks();
      const e = g.enemies[0];
      e.theta = g.ship.theta; e.y = g.ship.y;
      g.update(1 / 120, none, h);
      expect(h.deaths).toBe(invincible ? 0 : 1);
      expect(g.ship.alive).toBe(invincible);
    }
  });
  it('går att flyga över sömmen utan att skott eller fiender försvinner', () => {
    const g = new Game(0, false), h = hooks();
    g.ship.theta = Math.PI - 0.01;
    g.enemies[0].alive = true; g.enemies[0].theta = -Math.PI + 0.2; g.enemies[0].y = g.ship.y; TUNING.enemySpeed = 0;
    for (let i = 0; i < 200 && h.kills === 0; i++) g.update(1 / 120, { moveX: 1, moveY: 0, fire: true }, h);
    expect(h.kills).toBeGreaterThan(0);
  });
});

describe('skjuta oberoende av flygriktning (som Resogun)', () => {
  it('skeppet kan flyga höger och skjuta vänster, och vänder sig åt skjutriktningen', () => {
    const g = new Game(0, false), h = hooks();
    for (let i = 0; i < 60; i++) g.update(1 / 120, { moveX: 1, moveY: 0, fire: true, fireDir: -1 }, h);
    expect(g.ship.velTheta).toBeGreaterThan(0);
    expect(g.ship.facing).toBe(-1);
    const live = g.bullets.filter((b) => b.alive);
    expect(live.length).toBeGreaterThan(0);
    expect(live.every((b) => b.velTheta < 0)).toBe(true);
  });
  it('utan fireDir skjuts det dit skeppet flyger (mellanslag)', () => {
    const g = new Game(0, false), h = hooks();
    for (let i = 0; i < 60; i++) g.update(1 / 120, { moveX: -1, moveY: 0, fire: true }, h);
    expect(g.ship.facing).toBe(-1);
    expect(g.bullets.filter((b) => b.alive).every((b) => b.velTheta < 0)).toBe(true);
  });
  it('byter skjutriktning direkt', () => {
    const g = new Game(0, false), h = hooks();
    g.update(1 / 120, { moveX: 0, moveY: 0, fire: true, fireDir: 1 }, h);
    expect(g.ship.facing).toBe(1);
    g.update(1 / 120, { moveX: 0, moveY: 0, fire: true, fireDir: -1 }, h);
    expect(g.ship.facing).toBe(-1);
  });
});

describe('skeppet rullar när man flyger upp och ner', () => {
  it('nosen lutar inte som standard, bara vingarna rullar', () => {
    const s = new Ship();
    s.y = 12;
    for (let i = 0; i < 60; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.pitch).toBe(0);
    expect(s.roll).toBeGreaterThan(0.4);
  });
  it('med lutning på går nosen upp med W, ner med S, och tillbaka direkt när man släpper', () => {
    TUNING.shipPitch = 18;
    const s = new Ship();
    s.y = 12;
    for (let i = 0; i < 30; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.pitch).toBeGreaterThan(0.2);
    expect(s.roll).toBeGreaterThan(0.4);
    for (let i = 0; i < 30; i++) stepShip(s, { moveX: 0, moveY: -1, fire: false }, 1 / 120);
    expect(s.pitch).toBeLessThan(-0.2);
    expect(s.roll).toBeLessThan(-0.4);
    for (let i = 0; i < 40; i++) stepShip(s, none, 1 / 120);
    expect(Math.abs(s.pitch)).toBeLessThan(0.02);
    expect(Math.abs(s.roll)).toBeLessThan(0.02);
  });
  it('rullningen följer tangenten även när skeppet står mot taket och inte rör sig', () => {
    const s = new Ship();
    s.y = 100; // utanför banan, klampas till taket
    for (let i = 0; i < 200; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.velY).toBe(0);
    expect(s.roll).toBeGreaterThan(0.4);
  });
  it('går att stänga av med reglagen', () => {
    TUNING.shipPitch = 0; TUNING.shipBank = 0;
    const s = new Ship();
    for (let i = 0; i < 60; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.pitch).toBe(0); expect(s.roll).toBe(0);
  });
});
