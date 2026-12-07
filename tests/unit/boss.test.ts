import { describe, it, expect, beforeEach } from 'vitest';
import { Game, BOSS_GOAL, LIVES, type Hooks } from '../../src/entities';
import { bossShape } from '../../src/boss';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false, fireDir: 0 as const };
type H = Hooks & { deaths: number; over: number; hits: number; eyeHits: number; died: number; crystals: number };
const mk = (): H => {
  const h = {
    deaths: 0, over: 0, hits: 0, eyeHits: 0, died: 0, crystals: 0,
    shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() { h.over++; },
    crystal() { h.crystals++; }, bossHit(eye: boolean) { h.hits++; if (eye) h.eyeHits++; }, bossDied() { h.died++; },
  };
  return h as unknown as H;
};
beforeEach(resetTuning);

const shoot = (g: Game, theta: number, y: number) => {
  const b = g.bullets.find((x) => !x.alive)!;
  b.alive = true; b.theta = theta; b.y = y; b.velTheta = 0; b.life = 1;
};
/** Skjuter ner en fiende rakt framför skeppet och returnerar var den stod. */
const killOne = (g: Game, h: Hooks) => {
  const e = g.enemies.find((x) => x.alive)!;
  e.theta = g.ship.theta + 0.5; e.y = g.ship.y; e.velTheta = 0; e.velY = 0;
  shoot(g, e.theta, e.y);
  const at = { theta: e.theta, y: e.y };
  g.update(1 / 120, none, h);
  return at;
};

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
    g.startBoss();
    const xs: number[] = [];
    for (let i = 0; i < 30 * 120; i++) { g.update(1 / 120, none, h); if (i % 120 === 0) xs.push(g.boss.theta); }
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.1);
    for (let i = 1; i < xs.length; i++) expect(Math.abs(xs[i] - xs[i - 1])).toBeLessThan(0.1);
  });
  it('flyger du in i bossen exploderar du, förbi går bra', () => {
    const g = new Game(0, false), h = mk();
    g.startBoss(h);
    g.update(1 / 120, none, h);
    g.ship.shield = 0; g.ship.theta = g.boss.theta + 1; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(true);
    g.ship.theta = g.boss.theta; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(false);
  });
  it('ögat tar mer skada än kroppen, och bossen blinkar vid träff', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h);
    g.ship.theta = g.boss.theta + 1; // skeppet till höger: ögat sitter på den sidan
    const sh = bossShape(), hp0 = g.boss.hp;
    shoot(g, g.boss.theta + (sh.eyeDx) / RADIUS, g.boss.y + sh.eyeDy);
    g.update(1 / 120, none, h);
    expect(hp0 - g.boss.hp).toBe(3);
    expect(h.eyeHits).toBe(1);
    expect(g.boss.flash).toBeGreaterThan(0);
    const hp1 = g.boss.hp;
    shoot(g, g.boss.theta - sh.rx * 0.8 / RADIUS, g.boss.y);
    g.update(1 / 120, none, h);
    expect(hp1 - g.boss.hp).toBe(1);
  });
  it('skott som missar bossen flyger förbi', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h);
    const hp0 = g.boss.hp;
    shoot(g, g.boss.theta, g.boss.y + bossShape().ry * 2 + 2);
    g.update(1 / 120, none, h);
    expect(g.boss.hp).toBe(hp0);
  });
  it('bossen besegrad: spelet är vunnet och ingen ny boss kommer', () => {
    const g = new Game(5, true), h = mk();
    g.startBoss(h);
    g.boss.hp = 1;
    shoot(g, g.boss.theta, g.boss.y);
    g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(false);
    expect(g.state).toBe('won');
    expect(h.died).toBe(1);
    g.crystalPoints = BOSS_GOAL; g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(false);
  });
});

describe('liv och sköld', () => {
  it('tre liv: efter tredje dödsfallet är spelet slut och du dyker inte upp igen', () => {
    const g = new Game(0, false), h = mk();
    expect(g.lives).toBe(LIVES);
    for (let i = 0; i < 3; i++) {
      g.ship.shield = 0; g.ship.y = 0.1; // under husen
      g.update(1 / 120, none, h);
      expect(g.ship.alive).toBe(false);
      for (let k = 0; k < 120 * 3; k++) g.update(1 / 120, none, h); // väntar förbi återuppståndelsen
    }
    expect(h.deaths).toBe(3);
    expect(g.lives).toBe(0);
    expect(g.state).toBe('over');
    expect(h.over).toBe(1);
    expect(g.ship.alive).toBe(false);
  });
  it('efter varje död får du en sköld i 7 sekunder', () => {
    const g = new Game(0, false), h = mk();
    g.ship.shield = 0; g.ship.y = 0.1;
    g.update(1 / 120, none, h);
    for (let k = 0; k < 120 * 2.4; k++) g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(true);
    expect(g.ship.shield).toBeGreaterThan(6.5);
    expect(g.ship.shield).toBeLessThanOrEqual(7);
    for (let k = 0; k < 120 * 7.1; k++) g.update(1 / 120, none, h);
    expect(g.ship.shield).toBeLessThanOrEqual(0);
  });
});

describe('kristaller och bossens ankomst', () => {
  it('varje fiende du skjuter släpper en kristall som ger poäng när du tar den', () => {
    TUNING.enemySpeed = 0;
    const g = new Game(4, true), h = mk();
    const e = killOne(g, h);
    const c = g.crystals.find((x) => x.alive)!;
    expect(c).toBeTruthy();
    expect(Math.abs(c.theta - e.theta)).toBeLessThan(0.05);
    expect(g.crystalPoints).toBe(0);
    g.ship.theta = c.theta; g.ship.y = c.y;
    g.update(1 / 120, none, h);
    expect(g.crystalPoints).toBe(TUNING.crystalValue);
    expect(h.crystals).toBe(1);
  });
  it('kristaller nära skeppet dras mot det, långt bort ligger de kvar', () => {
    const g = new Game(0, true), h = mk();
    const c = g.crystals[0]; c.alive = true; c.life = 10; c.velTheta = 0; c.velY = 0;
    c.theta = g.ship.theta + 3 / RADIUS; c.y = g.ship.y;
    for (let i = 0; i < 120; i++) g.update(1 / 120, none, h);
    expect(g.crystalPoints).toBeGreaterThan(0);
  });
  it('kristaller försvinner efter en stund', () => {
    const g = new Game(0, true), h = mk();
    const c = g.crystals[0]; c.alive = true; c.life = 1; c.velTheta = 0; c.velY = 0; c.theta = 3; c.y = 10;
    for (let i = 0; i < 120 * 1.2; i++) g.update(1 / 120, none, h);
    expect(c.alive).toBe(false);
    expect(g.crystalPoints).toBe(0);
  });
  it('vid 1000 poäng kommer bossen, och alla andra fiender försvinner', () => {
    TUNING.enemySpeed = 0;
    const g = new Game(8, true), h = mk();
    g.crystalPoints = BOSS_GOAL - TUNING.crystalValue;
    const c = g.crystals[0]; c.alive = true; c.life = 10; c.velTheta = 0; c.velY = 0; c.theta = g.ship.theta; c.y = g.ship.y;
    expect(g.enemies.some((e) => e.alive)).toBe(true);
    g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(true);
    expect(g.enemies.some((e) => e.alive)).toBe(false);
    expect(g.enemyBullets.some((b) => b.alive)).toBe(false);
    for (let i = 0; i < 240; i++) g.update(1 / 120, none, h);
    expect(g.enemies.some((e) => e.alive)).toBe(false); // och inga nya under kampen
  });
  it('dör du under bosskampen dyker du upp igen med bossen kvar, utan vanliga fiender', () => {
    const g = new Game(6, false), h = mk();
    g.startBoss(h);
    g.ship.shield = 0; g.ship.theta = g.boss.theta; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(false);
    for (let k = 0; k < 120 * 2.5; k++) g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(true);
    expect(g.boss.active).toBe(true);
    expect(g.enemies.some((e) => e.alive)).toBe(false);
    expect(Math.abs(g.ship.theta - g.boss.theta)).toBeGreaterThan(0.3);
  });
});
