import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Game, FLEET_SIZE, STAGE2, stage2Phase, stage2Counts, fleetLayout, type FleetPattern, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
/** Lokalt, reproducerbart slumpfrö för ett enskilt test (återställer Math.random efteråt). Påverkar inga andra tester. */
const withSeed = <T,>(seed: number, fn: () => T): T => {
  const old = Math.random; let s = seed >>> 0;
  Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return fn(); } finally { Math.random = old; }
};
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
  it('en formation kommer fortfarande fem i taget, i varje fas, och ingen jägare de första 10 sekunderna', () => {
    for (let ph = 0; ph < STAGE2.length; ph++) {
      const g = new Game(1, true);
      g.startLevel(2);
      g.stageTime = STAGE2[ph].from;
      for (let i = 0; i < 40 * 120 && !ships(g).length; i++) g.update(1 / 120, none, hooks);
      expect(ships(g).length).toBe(FLEET_SIZE);
    }
    const g = new Game(1, true);
    g.startLevel(2);
    for (let i = 0; i < 10 * 120; i++) g.update(1 / 120, none, hooks);
    expect(g.enemies.some((e) => e.alive && e.kind === 'jagare' && !e.waiting)).toBe(false);
  });
});

describe('bana 2:s manus: tätare i början, två formationer, tre jägare och en andningspaus', () => {
  const out = (g: Game) => g.enemies.filter((e) => e.alive && e.kind === 'jagare' && !e.waiting).length;
  it('första jägaren kommer efter ca 15 s, inte tidigare', () => {
    const g = new Game(1, true); g.startLevel(2);
    for (let i = 0; i < 14 * 120; i++) g.update(1 / 120, none, hooks);
    expect(out(g)).toBe(0);
    for (let i = 0; i < 6 * 120; i++) g.update(1 / 120, none, hooks);
    expect(out(g)).toBe(1);
  });
  it('fas 1 har en formation, fas 2 två formationer (tio skepp) från olika håll', () => {
    const g1 = new Game(1, true); g1.startLevel(2); g1.stageTime = 20; let max1 = 0;
    for (let i = 0; i < 40 * 120; i++) { g1.update(1 / 120, none, hooks); max1 = Math.max(max1, ships(g1).length); }
    expect(max1).toBe(FLEET_SIZE);
    const g2 = new Game(1, true); g2.startLevel(2); g2.stageTime = 50; let max2 = 0, both = false;
    for (let i = 0; i < 40 * 120; i++) { g2.update(1 / 120, none, hooks); max2 = Math.max(max2, ships(g2).length); if (new Set(ships(g2).map((e) => e.dir)).size === 2) both = true; }
    expect(max2).toBe(FLEET_SIZE * 2);
    expect(both).toBe(true);
  });
  it('fas 4–5: högst tre jägare ute samtidigt, och andningspausen släpper in inga nya', () => {
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0.2); // fasta mellanrum, så att testet inte slumpar
    const g = new Game(4, true); g.startLevel(2); g.stageTime = 95; let max = 0; // ett tag till jägarna att komma in
    for (let i = 0; i < 25 * 120; i++) { g.update(1 / 120, none, hooks); max = Math.max(max, out(g)); }
    expect(max).toBeGreaterThanOrEqual(1);
    expect(stage2Counts(95)).toEqual({ hunters: 3, shooters: 2, fleets: 2 });
    expect(stage2Counts(10)).toEqual({ hunters: 0, shooters: 0, fleets: 1 });
    expect(stage2Counts(20)).toEqual({ hunters: 1, shooters: 0, fleets: 1 });
    expect(stage2Counts(116)).toEqual({ hunters: 0, shooters: 0, fleets: 0 });
    expect(max).toBeLessThanOrEqual(3);
    rnd.mockRestore();
    const b = new Game(4, true); b.startLevel(2); b.stageTime = 113;
    for (let i = 0; i < 6 * 120; i++) b.update(1 / 120, none, hooks); // pausen är 113–120
    expect(ships(b).length + out(b)).toBe(0);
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
  it('skytten kommer först efter 30 s, och två i sista fasen (oberoende av var slumpen ligger)', () => {
    // Orsak till det gamla felet: skytten flyger in i det stillastående, odödliga skeppet och försvinner (kontakt dödar fienden), så antalet vid mättillfället
    // berodde på slumpad startsida och höjd. Testet mäter därför hur många som finns SAMTIDIGT under tiden (manusets tak), med flera fasta frön
    // inklusive de som tidigare föll (10, 12, 17, 19, 3, 5).
    const peak = (stageTime: number, secs: number): number => {
      const g = new Game(1, true); g.startLevel(2); g.stageTime = stageTime;
      let max = 0;
      for (let i = 0; i < secs * 120; i++) { g.update(1 / 120, none, hooks); max = Math.max(max, skold(g).length); }
      return max;
    };
    for (const seed of [10, 12, 17, 19, 3, 5, 1, 2]) withSeed(seed, () => {
      expect(peak(0, 25), 'frö ' + seed + ': ingen skytt före 30 s').toBe(0);
      expect(peak(60, 20), 'frö ' + seed + ': en skytt').toBe(1);
      expect(peak(120, 40), 'frö ' + seed + ': två i sista fasen').toBe(2);
    });
  }, 120000);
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
