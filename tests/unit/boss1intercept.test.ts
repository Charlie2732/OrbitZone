// Predictive Interception (bana 1:s boss): en Ambush som möter dig framifrån när du flytt länge åt samma håll.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';
import * as A from '../../src/boss1ambush';
import { IC_FLEE_T, IC_COOL, IC_D_MIN, IC_D_MAX, MAN_LOCK } from '../../src/boss1movement';

const DT = 1 / 120;
const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, } as unknown as Hooks & { deaths: number }; return h; };
const mv = (x: number): Input => ({ moveX: x, moveY: 0, fire: true, fireDir: x >= 0 ? 1 : -1, dodge: false });
beforeEach(resetTuning);

function setup(seed: number) {
  const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.ship.theta = 0; g.ship.y = 9; g.startBoss(h);
  let t = 0; while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(0), h); t += DT; if (t > 60) throw new Error('entrén klar aldrig'); }
  return { g, h, b: g.boss };
}
/** Flyr åt ett håll tills en Interception startar (eller tiden tar slut). */
function flee(seed: number, secs = 40) {
  const s = setup(seed); const br = s.g.brain; let prev = s.b.theta, maxStep = 0, t = 0, start = -1, deathsDuring = 0, d0 = s.h.deaths;
  for (; t < secs; t += DT) {
    if (br.intercepts === 0) s.g.enemyBullets.forEach((e) => { e.alive = false; }); // tidigare ringskott ingår inte i mätningen
    s.g.update(DT, mv(1), s.h);
    maxStep = Math.max(maxStep, Math.abs(angleDiff(s.b.theta, prev)) * R / DT); prev = s.b.theta;
    if (s.b.ambush && s.b.ambushPhase < 5 && br.intercepts > 0) { deathsDuring += s.h.deaths - d0; } d0 = s.h.deaths;
    if (start < 0 && br.intercepts > 0) start = t;
    if (start >= 0 && !s.b.ambush && t > start + 1) break;
  }
  return { ...s, br, start, maxStep, t, deathsDuring };
}

describe('Predictive Interception', () => {
  it('konstanterna är de godkända startvärdena', () => { expect([IC_FLEE_T, IC_COOL, IC_D_MIN, IC_D_MAX]).toEqual([2.5, 8, 8, 55]); expect(TUNING.boss1Intercept).toBe(1); });

  it('boss1Intercept = 0 ger aldrig en genskjutning (som förut)', () => {
    TUNING.boss1Intercept = 0;
    for (const seed of [1, 2, 3]) { const r = flee(seed, 25); expect(r.br.intercepts).toBe(0); }
  });

  it('flyr du länge åt samma håll genskjuter bossen (minst ett av tre frön), efter flyktdetektorns tid', () => {
    let hits = 0;
    for (const seed of [1, 2, 3]) { const r = flee(seed); if (r.br.intercepts > 0) { hits++; expect(r.start).toBeGreaterThan(IC_FLEE_T - 0.01); } }
    expect(hits).toBeGreaterThan(0);
  });

  it('ingen teleportering: bossens fart är aldrig mer än toppfarten, och spelaren dör inte', () => {
    for (const seed of [1, 2, 3]) { const r = flee(seed); expect(r.maxStep).toBeLessThan(TUNING.boss1AmbushV * 1.35); expect(r.deathsDuring).toBe(0); }
  });

  it('landar framför spelaren på säkert avstånd, och gör ingen attack direkt efter landningen (återhämtning)', () => {
    for (const seed of [1, 2, 3]) {
      const s = setup(seed); const br = s.g.brain; let t = 0, land = NaN, rec = 0, fired = 0;
      for (; t < 40; t += DT) {
        s.g.update(DT, mv(1), s.h);
        if (br.intercepts > 0 && s.b.ambushPhase === A.PH_RECOVER) { if (Number.isNaN(land)) land = Math.abs(angleDiff(s.b.theta, s.g.ship.theta)) * R; rec += DT; }
        if (rec > 0 && rec < A.AMBUSH_RECOVER - 0.2 && s.b.ambushPhase === A.PH_RECOVER && s.b.ghost) fired++;
        if (rec > A.AMBUSH_RECOVER) break;
      }
      if (!Number.isNaN(land)) { expect(land).toBeGreaterThan(8); expect(fired).toBe(0); }
    }
  });

  it('startar ingen genskjutning medan spelaren är osynlig (cloak) eller under vilan', () => {
    const s = setup(1); const br = s.g.brain as unknown as { intercepts: number; bVisible: boolean };
    let seen = false; for (let t = 0; t < 20; t += DT) { s.g.ship.cloak = true; s.g.ship.dodgeLeft = 1; s.g.update(DT, mv(1), s.h); if (!br.bVisible) seen = true; } // Phantom: osynlig medan väjningen pågår
    expect(seen).toBe(true);
    expect(br.intercepts).toBe(0);
    const s2 = setup(2); const b2 = s2.g.brain as unknown as { interceptCool: number; intercepts: number };
    for (let t = 0; t < 20; t += DT) { b2.interceptCool = 5; s2.g.update(DT, mv(1), s2.h); }
    expect(b2.intercepts).toBe(0);
  });

  it('byter spelaren håll nollställs flyktdetektorn', () => {
    const s = setup(1); const br = s.g.brain;
    for (let t = 0; t < 3; t += DT) s.g.update(DT, mv(1), s.h);
    for (let t = 0; t < 1.5; t += DT) s.g.update(DT, mv(-1), s.h);
    expect(br.fleeT).toBeLessThan(1.6);
  });

  it('vilan mellan två genskjutningar är minst IC_COOL', () => {
    const r = flee(1, 80); expect(r.br.intercepts).toBeLessThanOrEqual(Math.floor(80 / IC_COOL) + 1);
  });

  it('gemensam spärr: minst MAN_LOCK s mellan avslutad manöver och nästa Ambush/Interception, ingen kedjning', () => {
    expect(MAN_LOCK).toBe(10);
    for (const seed of [1, 2, 3]) {
      const s = setup(seed), br = s.g.brain; let endT = -99, startT = -99, was = false, minGap = 1e9, lastCount = 0;
      for (let t = 0; t < 120; t += DT) {
        s.g.enemyBullets.forEach((e) => { e.alive = false; }); s.g.update(DT, mv(1), s.h);
        const cnt = br.ambushes; if (cnt > lastCount) { startT = t; lastCount = cnt; if (endT > -90) minGap = Math.min(minGap, startT - endT); }
        if (was && s.b.ambushPhase !== A.PH_RECOVER && !s.b.ambush) endT = t; was = s.b.ambush && s.b.ambushPhase === A.PH_RECOVER;
      }
      expect(minGap).toBeGreaterThanOrEqual(MAN_LOCK - 0.05);
    }
  }, 20000); // egen tidsgräns: tre bosskamper på 120 s tar ca 3 s ensamt och mer under full svit (standardgränsen är 5 s)

  it('interceptionen blockeras inte av den ordinarie Ambush-vilan (men den ordinarie vilan är oförändrad, 18 s)', () => {
    expect(TUNING.boss1AmbushCool).toBe(18);
    const s = setup(1), br = s.g.brain; br.ambushCool = 30; br.interceptCool = 0; br.manLock = 0;
    for (let t = 0; t < 40 && br.intercepts === 0; t += DT) { s.g.enemyBullets.forEach((e) => { e.alive = false; }); br.ambushCool = 30; s.g.update(DT, mv(1), s.h); }
    expect(br.intercepts).toBeGreaterThan(0);
  });
});
