import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { TRIANGLE_KINDS } from '../../src/enemies';
import { angleDiff, RADIUS } from '../../src/world';

beforeEach(resetTuning);
const hooks: Hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;

describe('trianglar', () => {
  it('byter flygriktning (eller spawnar om) bara när de är utom bild', () => {
    const g = new Game(60, true);
    const prev = new Map<number, number>();
    for (let t = 0; t < 120 * 90; t++) {
      g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, hooks);
      g.enemies.forEach((e, i) => {
        if (!e.alive || !TRIANGLE_KINDS.includes(e.kind)) return;
        const was = prev.get(i);
        if (was !== undefined && was !== e.dir) expect(Math.abs(angleDiff(g.ship.theta, e.theta))).toBeGreaterThan(0.85);
        prev.set(i, e.dir);
      });
    }
  });
  it('skjuter riktade skott rakt fram bara när spelaren ligger framför nosen på samma höjd', () => {
    const g = new Game(1, true);
    TUNING.enemySpeed = 0;
    const e = g.enemies[0];
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    e.kind = 'spets'; e.theta = 12 / RADIUS; e.y = g.ship.y; e.velTheta = 0; e.velY = 0; e.fireTimer = 0;
    e.dir = -1; // åt spelaren
    let shots = 0;
    const h = { ...hooks, enemyShot: () => { shots++; } } as unknown as Hooks;
    for (let i = 0; i < 120 && shots === 0; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, h); // stanna direkt efter första skottet
    expect(shots).toBeGreaterThan(0);
    const b = g.enemyBullets.find((x) => x.alive)!;
    expect(Math.sign(b.velTheta)).toBe(-1);
    // fienden som tittar åt andra hållet skjuter inte
    const g2 = new Game(1, true);
    const e2 = g2.enemies[0];
    g2.enemies.forEach((x, i) => { x.alive = i === 0; });
    e2.kind = 'spets'; e2.theta = 12 / RADIUS; e2.y = g2.ship.y; e2.velTheta = 0; e2.fireTimer = 0; e2.dir = 1;
    let shots2 = 0;
    const h2 = { ...hooks, enemyShot: () => { shots2++; } } as unknown as Hooks;
    for (let i = 0; i < 120; i++) g2.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, h2);
    expect(shots2).toBe(0);
  });
  it('rör sig åt sin riktning', () => {
    const g = new Game(60, true);
    for (let t = 0; t < 240; t++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, hooks);
    const e = g.enemies.find((x) => x.alive && TRIANGLE_KINDS.includes(x.kind))!;
    expect(Math.sign(e.velTheta)).toBe(e.dir);
  });
});

describe('fart bakifrån', () => {
  const speedAt = (theta: number): number => {
    const g = new Game(1, true);
    g.ship.facing = 1; g.ship.theta = 0; g.ship.shield = 0;
    const e = g.enemies[0];
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    e.kind = 'skold'; e.theta = theta; e.y = g.ship.y; e.velTheta = 0; e.velY = 0; e.fireTimer = 99;
    e.speedMul = 1; e.orbit = 0; e.wander = 0; e.phase = 0;
    for (let i = 0; i < 60; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, hooks);
    return Math.abs(e.velTheta);
  };
  it('fiender bakom skeppet rör sig snabbare än de framför', () => {
    const ahead = speedAt(0.8), behind = speedAt(-0.8); // skeppet tittar åt höger (positivt)
    expect(behind).toBeGreaterThan(ahead * 1.2);
  });
});

describe('fienden väjer för skott', () => {
  /** Ett skott avfyras mot en UFO. Returnerar om den väjde, åt vilket håll, och hur långt den kom. */
  const shootAt = (chance: number) => {
    TUNING.enemyDodge = chance; TUNING.enemySpeed = 0;
    const g = new Game(1, true);
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    const e = g.enemies[0];
    e.kind = 'skold'; e.theta = 0.4; e.y = 9; e.velTheta = 0; e.velY = 0; e.fireTimer = 99; e.speedMul = 0; e.phase = 0; e.wander = 0;
    g.ship.theta = 0; g.ship.y = 9; g.ship.facing = 1; g.ship.shield = 0;
    let dodged = false, moved = 0;
    for (let i = 0; i < 120; i++) {
      g.update(1 / 120, { moveX: 0, moveY: 0, fire: i < 2 }, hooks);
      if (e.dodgeTime > 0) dodged = true;
      moved = Math.max(moved, Math.abs(e.y - 9)); // längsta förflyttningen, eftersom fienden glider tillbaka efteråt
    }
    return { dodged, moved };
  };
  it('väjer alltid när chansen är 1', () => {
    const r = shootAt(1);
    expect(r.dodged).toBe(true);
    expect(r.moved).toBeGreaterThan(1);
  });
  it('väjer aldrig när chansen är 0', () => {
    expect(shootAt(0).dodged).toBe(false);
  });
  it('väjer inte för skott som flyger bort från den', () => {
    TUNING.enemyDodge = 1; TUNING.enemySpeed = 0;
    const g = new Game(1, true);
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    const e = g.enemies[0];
    e.kind = 'skold'; e.theta = -0.4; e.y = 9; e.fireTimer = 99; e.speedMul = 0;
    g.ship.theta = 0; g.ship.y = 9; g.ship.facing = 1; g.ship.shield = 0; // skjuter åt höger, fienden är till vänster
    let dodged = false;
    for (let i = 0; i < 120; i++) { g.update(1 / 120, { moveX: 0, moveY: 0, fire: i < 2 }, hooks); if (e.dodgeTime > 0) dodged = true; }
    expect(dodged).toBe(false);
  });
});
