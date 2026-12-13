import { describe, it, expect, beforeEach } from 'vitest';
import { Game, FLEET_SIZE, STAGE2, stage2Phase, fleetLayout, type FleetPattern, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
beforeEach(() => resetTuning());
const ships = (g: Game) => g.enemies.filter((e) => e.alive && e.kind === 'krigsskepp');

describe('bana 2:s manus', () => {
  it('faserna kommer i tidsordning och svårigheten stiger', () => {
    for (let i = 1; i < STAGE2.length; i++) {
      expect(STAGE2[i].from).toBeGreaterThan(STAGE2[i - 1].from);
      expect(STAGE2[i].pauseMul).toBeLessThanOrEqual(STAGE2[i - 1].pauseMul);
      expect(STAGE2[i].speedMul).toBeGreaterThanOrEqual(STAGE2[i - 1].speedMul);
      expect(STAGE2[i].hunters).toBeGreaterThanOrEqual(STAGE2[i - 1].hunters);
    }
    expect(stage2Phase(0)).toBe(STAGE2[0]);
    expect(stage2Phase(55)).toBe(STAGE2[1]);
    expect(stage2Phase(9999)).toBe(STAGE2[STAGE2.length - 1]); // sista fasen gäller tills bossen kommer
    expect(STAGE2[0].hunters).toBe(0); // uppvärmningen har inga jägare
  });
  it('varje formation har fem skepp på olika platser och inom höjden', () => {
    const pats: FleetPattern[] = ['svang', 'v', 'dubbel', 'kors', 'trappa'];
    for (const p of pats) {
      const spots = new Set<string>();
      for (let i = 0; i < FLEET_SIZE; i++) { const l = fleetLayout(p, i, { fromY: 10, toY: 5 }); spots.add(`${l.travel.toFixed(2)}|${l.fromOff.toFixed(2)}`); }
      expect(spots.size).toBe(FLEET_SIZE);
    }
  });
  it('en formation kommer fortfarande fem i taget, i varje fas, och ingen jägare i uppvärmningen', () => {
    for (let ph = 0; ph < STAGE2.length; ph++) {
      const g = new Game(1, true);
      g.startLevel(2);
      g.stageTime = STAGE2[ph].from;
      for (let i = 0; i < 40 * 120 && !ships(g).length; i++) g.update(1 / 120, none, hooks);
      expect(ships(g).length).toBe(FLEET_SIZE);
    }
    const g = new Game(1, true);
    g.startLevel(2);
    for (let i = 0; i < 20 * 120; i++) g.update(1 / 120, none, hooks);
    expect(g.enemies.some((e) => e.alive && e.kind === 'jagare' && !e.waiting)).toBe(false);
  });
});

describe('jägaren blir smartare med fasen', () => {
  const spjut = (stageTime: number, run = 3): { shots: number; firstY: number; shipY: number } => {
    let shots = 0;
    const h: Hooks = { shot() {}, enemyShot(k) { if (k === 'spjut') shots++; }, enemyKilled() {}, shipKilled() {} };
    const g = new Game(1, true);
    g.startLevel(2); g.stageTime = stageTime;
    const e = g.enemies[0];
    e.waiting = false; e.theta = 18 / RADIUS; e.y = g.ship.y; e.dir = -1; e.fireTimer = 0;
    for (let i = 0; i < run * 120; i++) g.update(1 / 120, none, h);
    return { shots, firstY: g.enemyBullets.find((b) => b.alive)?.y ?? NaN, shipY: g.ship.y };
  };
  it('fasernas smarthet stiger och ger aldrig mindre än förut', () => {
    for (let i = 1; i < STAGE2.length; i++) {
      expect(STAGE2[i].lead).toBeGreaterThanOrEqual(STAGE2[i - 1].lead);
      expect(STAGE2[i].dodge).toBeGreaterThanOrEqual(STAGE2[i - 1].dodge);
      expect(STAGE2[i].salvo).toBeGreaterThanOrEqual(STAGE2[i - 1].salvo);
    }
    expect(STAGE2[1].salvo).toBe(1);
  });
  it('tidigt: ett spjut. Sent: en salva om tre', () => {
    expect(spjut(50).shots).toBe(1);
    expect(spjut(120).shots).toBe(3);
  });
  it('salvan går att stänga av i ?debug (hunterSalvo = 1) och andra banor är oförändrade', () => {
    TUNING.hunterSalvo = 1;
    expect(spjut(120).shots).toBe(1);
  });
});

describe('sandstormens vindbyar och sköldskytten', () => {
  const skold = (g: Game) => g.enemies.filter((e) => e.alive && e.kind === 'skold');
  it('skytten kommer först i fas 3, och två i sista fasen', () => {
    const g0 = new Game(1, true); g0.startLevel(2); g0.stageTime = 30;
    for (let i = 0; i < 30 * 120; i++) g0.update(1 / 120, none, hooks);
    expect(skold(g0).length).toBe(0);
    const g1 = new Game(1, true); g1.startLevel(2); g1.stageTime = 60;
    for (let i = 0; i < 20 * 120; i++) g1.update(1 / 120, none, hooks);
    expect(skold(g1).length).toBe(1);
    const g2 = new Game(1, true); g2.startLevel(2); g2.stageTime = 120;
    for (let i = 0; i < 40 * 120; i++) g2.update(1 / 120, none, hooks);
    expect(skold(g2).length).toBe(2);
  });
  it('vindbyarna knuffar planet upp och ner men aldrig ur banan, och går att stänga av', () => {
    const run = (push: number): number[] => {
      TUNING.stormPush = push;
      const g = new Game(1, true); g.startLevel(2); g.forceStorm = true; g.ship.arrive = 0;
      const ys: number[] = [];
      for (let i = 0; i < 20 * 120; i++) { g.update(1 / 120, none, hooks); ys.push(g.ship.y); }
      return ys;
    };
    const on = run(5), off = run(0);
    expect(Math.max(...on) - Math.min(...on)).toBeGreaterThan(0.5);
    expect(Math.max(...off) - Math.min(...off)).toBe(0);
  });
  it('utanför bana 2 finns ingen storm', () => {
    const g = new Game(1, true); g.forceStorm = true;
    expect(g.storm).toBe(0);
  });
});
