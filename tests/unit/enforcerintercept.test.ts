import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks, type Input } from '../../src/entities';
import { resetTuning } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
const withSeed = <T,>(seed: number, fn: () => T): T => { const old = Math.random; let s = (seed * 7919) >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; try { return fn(); } finally { Math.random = old; } };
const MIX: EnemyKind[] = ['skold', 'skold', 'skold', 'spets', 'spets', 'spets', 'tvilling', 'tvilling', 'fat', 'fat', 'fat'];
/** Blandad arena, odödligt skepp. input(t) styr flygningen. Räknar Enforcer-laddningar, samtidiga avskärare, fart och råd under Stealth. */
function run(seed: number, on: boolean, input: (t: number) => Input, secs = 60) {
  return withSeed(seed, () => {
    const g = new Game(MIX.length, true); g.setMix(MIX); g.burst = true; g.ship.arrive = 0; g.introHold = 0; g.tac.enfIntercept = on;
    let starts = 0, maxLocked = 0, lockedCloak = 0, maxV = 0, t = 0, cloakT = 0; const prev = new Map<number, number>();
    const h = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, enforcerCharge() { starts++; } } as unknown as Hooks;
    const cloaked = () => (g as unknown as { aiCloaked: boolean }).aiCloaked, DT = 1 / 60;
    for (let i = 0; i < secs * 60; i++) {
      t = i * DT; g.update(DT, input(t), h);
      let locked = 0;
      for (const e of g.enemies) if (e.alive && e.kind === 'skold') {
        if (g.tac.lockW[e.cid] > 0 && g.tac.lockUntil[e.cid] > g.time && g.tac.lockTok[e.cid] === e.phase) locked++;
        const p = prev.get(e.cid), v = p === undefined ? 0 : Math.abs(angleDiff(e.theta, p)) * RADIUS / DT; if (v < 60) maxV = Math.max(maxV, v); prev.set(e.cid, e.theta); // (steg över 60 u/s är återspawn, ingen flygning)
      }
      maxLocked = Math.max(maxLocked, locked); cloakT = cloaked() ? cloakT + DT : 0; if (cloakT > 0.3 && locked > 0) lockedCloak++; // gruppens beslut går ca 4 Hz: råden rensas senast 0,25 s in i Stealth (och tillämpas aldrig under Stealth, se entities)
    }
    return { starts, maxLocked, lockedCloak, maxV, plans: g.tac.enfPlans };
  });
}
const straight = (): Input => ({ moveX: 1, moveY: 0, fire: false });

describe('Enforcer Tactical Interception (på som standard)', () => {
  it('standard: på. Avstängd får ingen Enforcer något positionsråd (det tidigare beteendet)', () => {
    expect(new Game(1, true).tac.enfIntercept).toBe(true);
    const r = run(1, false, straight); expect(r.plans).toBe(0); expect(r.maxLocked).toBe(0);
  });
  it('rak flykt: en Enforcer i taget får avskärningsråd, och Enforcer laddar oftare än utan (frön 1–3), utan högre fart', () => {
    let a = 0, b = 0;
    for (const seed of [1, 2, 3]) { const off = run(seed, false, straight), on = run(seed, true, straight); a += off.starts; b += on.starts; expect(on.plans).toBeGreaterThan(0); expect(on.maxLocked).toBe(1); expect(on.maxV).toBeLessThanOrEqual(off.maxV + 0.5); }
    expect(b).toBeGreaterThan(a);
  }, 20000); // egen tidsgräns: testet tar ca 3 s ensamt men har fallit på standardgränsen 5 s när hela sviten körs med två arbetare på den här datorn (belastning, inget krav bryts)
  it('stillastående spelare (normal strid): exakt samma utfall med och utan', () => {
    const still = (): Input => ({ moveX: 0, moveY: 0, fire: false });
    const off = run(2, false, still), on = run(2, true, still); expect(on.plans).toBe(0); expect(on.starts).toBe(off.starts);
  });
  it('Stealth: inget avskärningsråd gäller medan du är osynlig', () => {
    const r = run(1, true, (t) => ({ moveX: 1, moveY: 0, fire: false, dodge: Math.floor(t * 4) % 48 < 2 })); expect(r.plans).toBeGreaterThan(0); expect(r.lockedCloak).toBe(0);
  });
});
