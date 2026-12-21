import { describe, it, expect, beforeEach } from 'vitest';
import { Game } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';
import { HunBrain, hunRoll, hunSteer, hunLanceMin, HUN_LANCE_MIN, HUN_LANCE_MIN_OD, HUN_SHADOW, HUN_STALK, HUN_COMMIT, HUN_HUNT, HUN_RECOVER, HUN_VIEW, HUN_VIEW_LEAD } from '../../src/hunterai';

beforeEach(resetTuning);
const YMIN = 2, YMAX = 22, LMIN = 23.5; // lanceMin som Game skickar: minimiavstånd + mynning + 0,5
/** En hjärna i valt tillstånd; rx/ry = från Huntern till dig. */
function brain(seed: number): HunBrain { const b = new HunBrain(); hunRoll(b, seed); b.n = 8; return b; }
const steer = (b: HunBrain, rx: number, ry: number, shipVx: number, shipY = 12, lanceMin = LMIN): void => hunSteer(b, 1 / 60, 10, rx, ry, shipVx, 0, 0, 0, shipY, shipY - ry, 2.2, false, YMIN, YMAX, lanceMin, true);

describe('Hunter Combat Choreography (godkänd, standard)', () => {
  it('följer din observerade rörelse i sidled under laddningen, högst med sin Shadow-fart (står inte nästan still)', () => {
    for (const seed of [1, 2, 3, 4, 5]) for (const mx of [16, -16, 6]) {
      const b = brain(seed); b.state = HUN_COMMIT; b.stateT = 0.8; b.hdx = 1; b.hdy = 0; b.commitSpeed = 4; b.mx = mx;
      b.lState = 0; steer(b, 24, 0, mx); const still = b.wantVx; // utan laddning: kryper bara
      b.state = HUN_COMMIT; b.stateT = 0.8; b.lState = 1; steer(b, 24, 0, mx); const follow = b.wantVx;
      const exp = Math.sign(mx) * Math.min(Math.abs(mx), b.shadowSpeed);
      expect(Math.abs(still)).toBeLessThanOrEqual(b.commitSpeed + 0.01);
      expect(follow).toBeCloseTo(4 * 0.1 + exp, 1);
      expect(Math.abs(follow)).toBeLessThanOrEqual(b.shadowSpeed + 0.5); // ingen högre fart än den redan har
    }
  });
  it('i hög fart ryms inte ett anfall bakifrån i bild: den byter till framifrån eller snett framifrån; i låg fart behålls bakifrån', () => {
    expect(LMIN + 2).toBeGreaterThan(HUN_VIEW - HUN_VIEW_LEAD * 16); // full fart: fönstret bakom dig räcker inte
    expect(LMIN + 2).toBeLessThanOrEqual(HUN_VIEW - HUN_VIEW_LEAD * 4); // långsamt: det räcker
    let front = 0, obl = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const fast = brain(seed); fast.state = HUN_SHADOW; fast.stateT = 5; fast.mode = 0; fast.facing = 1; fast.mx = 16; steer(fast, 20, -4, 16);
      expect(fast.mode).not.toBe(0); if (fast.mode === 1) front++; else { obl++; expect(fast.side).toBe(1); } // snett: från sidan framför dig
      const slow = brain(seed); slow.state = HUN_SHADOW; slow.stateT = 5; slow.mode = 0; slow.facing = 1; slow.mx = 4; steer(slow, 20, -4, 4);
      expect(slow.mode).toBe(0);
    }
    expect(front).toBeGreaterThan(obl); expect(obl).toBeGreaterThan(0); // variationen finns kvar: mest framifrån, ibland snett
  });
  it('snett anfall väljs ovanifrån när det finns plats över dig, underifrån bara när du flyger högt', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const mid = brain(seed); mid.state = HUN_STALK; mid.stateT = 0; steer(mid, 25, 0, 0, 12); expect(mid.state).toBe(HUN_SHADOW); expect(mid.obl).toBe(1);
      const high = brain(seed); high.state = HUN_STALK; high.stateT = 0; steer(high, 25, 0, 0, YMAX - 2); expect(high.obl).toBe(-1);
    }
  });
  it('bryter ut åt anfallets håll och börjar nästa manöver från den sidan', () => {
    for (const dir of [1, -1] as const) {
      const b = brain(3); b.state = HUN_HUNT; b.stateT = 0; b.hdx = dir; b.hdy = 0; b.side = -dir as 1 | -1; steer(b, -dir * 6, 0, 0);
      expect(b.state).toBe(HUN_RECOVER); expect(b.side).toBe(dir);
      b.stateT = 0; steer(b, -dir * 20, 0, 0); expect(b.state).toBe(HUN_STALK); expect(b.side).toBe(dir);
    }
  });
  it('minimiavståndet: 22 normalt, 23 när du flyger mot den fortare än normal toppfart (Overdrive)', () => {
    expect(HUN_LANCE_MIN).toBe(22); expect(HUN_LANCE_MIN_OD).toBe(23);
    expect(hunLanceMin(16, 16)).toBe(22); expect(hunLanceMin(0, 16)).toBe(22); expect(hunLanceMin(19.2, 16)).toBe(23);
  });
  it('mötande lans under faktiskt aktiv Overdrive (19,2 u/s) från 23 enheter: minst 0,25 s reaktionsmarginal, även för den snabbaste lansen', () => {
    const run = (delay: number, speed: number): { ok: boolean; v: number } => {
      resetTuning(); TUNING.enemyDodge = 0; const g = new Game(0, false); g.burst = true; g.ship.arrive = 0; g.introHold = 0; g.ship.theta = 0; g.ship.y = 12; g.ship.facing = -1;
      const h = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} } as never, dt = 1 / 120;
      for (let t = 0; t < 1.5; t += dt) { g.burstT = 5; g.update(dt, { moveX: -1, moveY: 0, fire: false } as never, h); } // redan i full Overdrive-fart mot lansen
      const v = Math.abs(g.ship.velTheta) * RADIUS;
      const b = g.enemyBullets.find((x) => !x.alive)!; b.alive = true; b.kind = 'lans'; b.theta = g.ship.theta - HUN_LANCE_MIN_OD / RADIUS; b.y = g.ship.y; b.velTheta = speed / RADIUS; b.velY = 0; b.life = 3; b.age = 0;
      for (let t = 0; t < 1.5; t += dt) { g.burstT = 5; g.update(dt, { moveX: -1, moveY: t >= delay ? 1 : 0, fire: false } as never, h); if (!g.ship.alive) return { ok: false, v }; if (!b.alive) break; }
      return { ok: g.ship.alive, v };
    };
    for (const speed of [28, 32]) { const r = run(0.25, speed); expect(r.v).toBeCloseTo(19.2, 0); expect(r.ok, `lans ${speed} u/s`).toBe(true); }
  });
});
