import { describe, it, expect, beforeEach } from 'vitest';
import { Game, BOMBS, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS, angleDiff, wrapAngle } from '../../src/world';

const killed: unknown[] = [];
const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled(e) { killed.push(e); }, shipKilled() {} };
beforeEach(() => { resetTuning(); killed.length = 0; });
const idle = (): Input => ({ moveX: 0, moveY: 0, fire: false });
const step = (g: Game, inp: Input, s = 1 / 60) => g.update(s, inp, hooks);
// railgunen sitter på väja-knappen (Shift/LT): tryck = dodge, hålla in = dodgeHeld
const press = (): Input => ({ ...idle(), dodge: true, dodgeHeld: true });
const hold = (): Input => ({ ...idle(), dodgeHeld: true });

function skepp2(): Game {
  const g = new Game(5, true);
  g.skepp2 = true;
  g.startLevel(1);
  g.ship.arrive = 0;
  return g;
}

/** Ställer fiender på rad framför skeppet (avstånd i enheter, höjd relativt skeppet) och fryser dem på plats. */
function lineUp(g: Game, spots: [number, number][]) {
  const s = g.ship, list = g.enemies.filter((e) => e.alive).slice(0, spots.length);
  list.forEach((e, i) => { e.theta = wrapAngle(s.theta + (s.facing * spots[i][0]) / RADIUS); e.y = s.y + spots[i][1]; e.velTheta = 0; e.velY = 0; });
  return list;
}

describe('skepp 2: railgun på Shift/LT', () => {
  it('börjar med panelens antal railgunskott, och vanliga bomber som Klinga', () => {
    const g = skepp2();
    expect(g.rail.left).toBe(Math.round(TUNING.railCount));
    expect(g.bombs).toBe(BOMBS);
  });
  it('Shift/LT ger ingen roll på skepp 2', () => {
    const g = skepp2();
    step(g, press());
    expect(g.ship.dodgeLeft).toBe(0);
    expect(g.rail.charging).toBe(true);
  });
  it('släpp skjuter alltid: kort laddning ger en svagare stråle, full laddning full kraft', () => {
    const g = skepp2(), before = g.rail.left, bombs = g.bombs;
    const half = Math.round((TUNING.railCharge / 2) * 60);
    step(g, press());
    for (let i = 0; i < half - 1; i++) step(g, hold()); // halva laddtiden
    step(g, idle()); // släpp
    expect(g.rail.left).toBe(before - 1);
    expect(g.bombs).toBe(bombs); // bomberna rörs inte
    expect(g.rail.fireT).toBeGreaterThanOrEqual(0);
    expect(g.rail.power).toBeGreaterThan(0.4);
    expect(g.rail.power).toBeLessThan(0.6);
    for (let i = 0; i < 60; i++) step(g, idle());
    step(g, press());
    for (let i = 0; i < Math.ceil(TUNING.railCharge * 60) + 5; i++) step(g, hold());
    step(g, idle());
    expect(g.rail.power).toBe(1);
  });
  it('laddtiden är kort som standard', () => {
    expect(TUNING.railCharge).toBeLessThanOrEqual(0.6);
  });
  it('fulladdad och släppt: strålen går genom alla fiender i raden, men inte de som ligger vid sidan', () => {
    const g = skepp2();
    const [a, b, c, off] = lineUp(g, [[8, 0], [18, 0], [30, 0], [12, 6]]);
    step(g, press());
    for (let i = 0; i < Math.ceil(TUNING.railCharge * 60) + 2; i++) {
      step(g, hold());
      lineUp(g, [[8, 0], [18, 0], [30, 0], [12, 6]]); // fienderna står still under laddningen
    }
    expect(g.rail.charge).toBeCloseTo(TUNING.railCharge);
    killed.length = 0;
    step(g, idle()); // släpp
    // på bana 1 dyker en ny fiende upp direkt på samma plats i listan, så det som räknas är vilka som dödades
    expect(killed).toContain(a); expect(killed).toContain(b); expect(killed).toContain(c);
    expect(killed).not.toContain(off);
  });
  it('ingen laddning när railgunskotten är slut', () => {
    const g = skepp2();
    g.rail.left = 0;
    step(g, press());
    expect(g.rail.charging).toBe(false);
  });
});

describe('skepp 2: bomben som Klinga', () => {
  it('B/A fäller bomben', () => {
    const g = skepp2(), bombs = g.bombs;
    step(g, { ...idle(), bomb: true });
    expect(g.bombs).toBe(bombs - 1);
    expect(g.wave.active).toBe(true);
  });
});

describe('skepp 2: chockvågen (har ingen knapp just nu)', () => {
  it('släcker fiendeskott inom radien och knuffar bort fiender', () => {
    const g = skepp2();
    const [e] = lineUp(g, [[3, 0]]);
    const b = g.enemyBullets[0];
    b.alive = true; b.theta = wrapAngle(g.ship.theta + 4 / RADIUS); b.y = g.ship.y + 1; b.velTheta = 0; b.velY = 0; b.life = 9;
    const far = g.enemyBullets[1];
    far.alive = true; far.theta = wrapAngle(g.ship.theta + (TUNING.shockRadius + 6) / RADIUS); far.y = g.ship.y; far.velTheta = 0; far.velY = 0; far.life = 9;
    const d0 = Math.abs(angleDiff(e.theta, g.ship.theta)) * RADIUS;
    g.usePulse();
    for (let i = 0; i < 20; i++) step(g, idle());
    expect(b.alive).toBe(false);
    expect(far.alive).toBe(true);
    expect(Math.abs(angleDiff(e.theta, g.ship.theta)) * RADIUS).toBeGreaterThan(d0 + 3);
  });
  it('har cooldown: en andra våg går inte förrän vilan är över', () => {
    const g = skepp2();
    g.usePulse();
    for (let i = 0; i < 60; i++) step(g, idle()); // 1 s, vågen är klar
    g.usePulse();
    expect(g.pulse.active).toBe(false);
    for (let i = 0; i < Math.ceil(TUNING.shockCooldown * 60); i++) step(g, idle());
    g.usePulse();
    expect(g.pulse.active).toBe(true);
  });
});

describe('Klinga är oförändrad', () => {
  it('bomben är kvar och Shift ger rollen', () => {
    const g = new Game(5, true);
    g.startLevel(1);
    g.ship.arrive = 0;
    const bombs = g.bombs;
    step(g, { ...idle(), bomb: true });
    expect(g.bombs).toBe(bombs - 1);
    expect(g.wave.active).toBe(true);
    step(g, { ...idle(), dodge: true, dodgeHeld: true });
    expect(g.ship.dodgeLeft).toBeGreaterThan(0);
    expect(g.rail.charging).toBe(false);
  });
});
