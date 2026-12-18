import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { TRIANGLE_KINDS } from '../../src/enemies';
import { angleDiff, RADIUS } from '../../src/world';

beforeEach(resetTuning);
const hooks: Hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;

describe('trianglar', () => {
  it('Interceptor byter riktning kontrollerat: aldrig mitt i ett dyk, högst var 0,5 s, och aldrig med teleportering', () => {
    // Tidigare kunde en triangel bara vända utom bild. Interceptorn (bana 1) har nu egen hjärna och får vända synligt, men bara som en styrd manöver.
    const g = new Game(60, true);
    const prevDir = new Map<number, number>(), lastFlip = new Map<number, number>(), prevPos = new Map<number, { th: number; y: number; ph: number }>();
    let flips = 0, ticks = 0; const dt = 1 / 120;
    for (let t = 0; t < 120 * 90; t++) {
      g.update(dt, { moveX: 0, moveY: 0, fire: false }, hooks);
      g.enemies.forEach((e, i) => {
        if (!e.alive || !TRIANGLE_KINDS.includes(e.kind)) { prevPos.delete(i); return; }
        const p = prevPos.get(i);
        if (p && p.ph === e.phase) { const mv = Math.hypot(angleDiff(p.th, e.theta) * RADIUS, e.y - p.y); expect(mv).toBeLessThan(45 * dt + 0.05); ticks++; } // ingen teleportering (högst 45 enheter/s)
        prevPos.set(i, { th: e.theta, y: e.y, ph: e.phase });
        const was = prevDir.get(i);
        if (was !== undefined && was !== e.dir && p && p.ph === e.phase) {
          flips++;
          expect(e.ib?.state, 'ingen vändning mitt i ett dyk').not.toBe(2); // INT_STRIKE
          const lf = lastFlip.get(i); if (lf !== undefined) expect(t * dt - lf).toBeGreaterThanOrEqual(0.5);
          lastFlip.set(i, t * dt);
        }
        prevDir.set(i, e.dir);
      });
    }
    expect(ticks).toBeGreaterThan(1000); expect(flips).toBeGreaterThan(0); // de vänder faktiskt (synliga, styrda vändningar)
  }, 60000); // 90 s simulerad tid med 60 fiender tar ca 4 s; vitests standardgräns på 5 s gav tidsavbrott under last (inget krav är sänkt)
  it('skjuter riktade skott rakt fram bara när spelaren ligger framför nosen på samma höjd', () => {
    const g = new Game(1, true);
    TUNING.enemySpeed = 0;
    const e = g.enemies[0];
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    e.kind = 'spets'; e.theta = 12 / RADIUS; e.y = g.ship.y; e.velTheta = 0; e.velY = 0; e.fireTimer = 0;
    e.dir = -1; // åt spelaren
    let shots = 0;
    const h = { ...hooks, enemyShot: () => { shots++; } } as unknown as Hooks;
    TUNING.enemyDodge = 0; e.phase = 2.3; g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, h); e.theta = 37 / RADIUS; e.y = g.ship.y; e.ib!.state = 2; // fast personlighet och start inne i skottfönstret (framför nosen, under räckvidden 39): testet ska bero på vapnets geometri, inte på slumpad personlighet
     e.ib!.stateT = 5; e.ib!.sx = -1; e.fireTimer = 0; // en Strike i början av anfallslinjen (där skottfönstret finns); vapnet är oförändrat // vapnet oförändrat; hjärnan tillåter skott bara under Strike (INT_STRIKE = 2)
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
    let dodged = false, moved = 0, hit = false;
    const h = { ...hooks, enemyKilled: () => { hit = true; } } as unknown as Hooks;
    for (let i = 0; i < 120; i++) {
      g.update(1 / 120, { moveX: 0, moveY: 0, fire: i < 2 }, h);
      if (hit) break; // en träffad fiende dyker upp på en slumpad plats, så mätningen slutar där
      if (e.dodgeTime > 0) dodged = true;
      moved = Math.max(moved, Math.abs(e.y - 9)); // längsta förflyttningen, eftersom fienden glider tillbaka efteråt
    }
    return { dodged, moved };
  };
  it('väjer alltid när chansen är 1', () => {
    const r = shootAt(1);
    expect(r.dodged).toBe(true);
    expect(r.moved).toBeGreaterThan(0.5);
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

const idle = { moveX: 0, moveY: 0, fire: false };
const only = (g: Game, ...ids: number[]) => g.enemies.forEach((x, i) => { x.alive = ids.includes(i); });

describe('smarta fiender', () => {
  const calm = (g: Game, i: number, theta: number, y: number, kind: 'skold' | 'tvilling' = 'skold') => {
    const e = g.enemies[i];
    e.kind = kind; e.theta = theta; e.y = y; e.velTheta = 0; e.velY = 0; e.fireTimer = 999; // flockreglerna (roller) gäller Gemini/Hunter; Enforcer på bana 1 har egen hjärna (enforcerai.test.ts) e.speedMul = 1; e.orbit = 0.5; e.wander = 0.5; e.phase = 0;
    return e;
  };
  it('omringar dig: en går ovanför, en under och en bakom', () => {
    TUNING.enemyDodge = 0;
    const g = new Game(3, true);
    only(g, 0, 1, 2);
    g.ship.theta = 0; g.ship.y = 10; g.ship.facing = 1;
    const [a, b, c] = [0, 1, 2].map((i) => { const e = calm(g, i, 0.5, i === 1 ? 8 : 13, 'tvilling'); e.role = i; return e; });
    for (let i = 0; i < 120 * 15; i++) g.update(1 / 120, idle, hooks);
    expect(a.y).toBeGreaterThan(g.ship.y + 2);
    expect(b.y).toBeLessThan(g.ship.y - 2);
    expect(angleDiff(c.theta, g.ship.theta)).toBeLessThan(0); // bakom (skeppet tittar åt höger)
  });
  it('glider ur skottlinjen framför din nos', () => {
    TUNING.enemyDodge = 0;
    const g = new Game(1, true);
    only(g, 0);
    g.ship.theta = 0; g.ship.y = 10; g.ship.facing = 1;
    const e = calm(g, 0, 12 / RADIUS, 10.2, 'tvilling'); e.role = 2;
    for (let i = 0; i < 120; i++) g.update(1 / 120, idle, hooks);
    expect(Math.abs(e.y - 10)).toBeGreaterThan(2);
  });
  it('vaktar en kristall du inte har hämtat', () => {
    const g = new Game(1, true);
    only(g, 0);
    g.ship.theta = 3; g.ship.y = 10;
    const e = calm(g, 0, 0.3, 14);
    const c = g.crystals[0]; c.alive = true; c.life = 20; c.theta = 0; c.y = 8; c.velTheta = 0; c.velY = 0;
    for (let i = 0; i < 120 * 6; i++) g.update(1 / 120, idle, hooks);
    expect(e.guard).toBe(c);
    expect(Math.abs(angleDiff(e.theta, c.theta)) * RADIUS).toBeLessThan(3);
    expect(Math.abs(e.y - c.y)).toBeLessThan(3);
  });
  it('skjuter dit du är på väg, inte dit du är', () => {
    const g = new Game(1, true);
    only(g, 0);
    g.ship.theta = 0; g.ship.y = 8;
    const e = calm(g, 0, 14 / RADIUS, 8); e.fireTimer = 0; TUNING.enemySpeed = 0;
    let vy = -99; const seen = new Set<unknown>();
    // Enforcerns Heavy Plasma Bolt (kind 'tung') siktar prediktivt: den ledar uppåt när du flyger uppåt. Några anfall, eftersom en av åtta bedömer fel med flit.
    for (let i = 0; i < 120 * 90 && seen.size < 4; i++) {
      g.ship.velY = 8; g.ship.y = 8;
      g.update(1 / 120, { moveX: 0, moveY: 1, fire: false }, hooks);
      for (const b of g.enemyBullets) if (b.alive && b.kind === 'tung' && !seen.has(b)) { seen.add(b); vy = Math.max(vy, b.velY); }
    }
    expect(seen.size).toBeGreaterThan(0);
    expect(vy).toBeGreaterThan(1.5); // siktar uppåt, dit du flyger
  });
});

describe('svårare att träffa och samla', () => {
  it('kortare skott, kristaller försvinner fortare och magneten når kortare', () => {
    expect(TUNING.bulletLife).toBe(0.8); // räckvidd 45 x 0,8 = 36 enheter (förut 0,6 = 27)
    expect(TUNING.enemyDodge).toBe(0.7);
    expect(TUNING.crystalLife).toBe(4);
    expect(TUNING.crystalMagnet).toBe(6);
  });
});
