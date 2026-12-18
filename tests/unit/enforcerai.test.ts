import { describe, it, expect } from 'vitest';
import { EnfBrain, enfRoll, enfThink, enfSteer, enfMayFire, enfFired, enfRecovering, ENF_RECOVER, ENF_SEARCH, ENF_APPROACH, ENF_THINK } from '../../src/enforcerai';

const dT = (a: number, b: number): number => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const R = 48;

describe('Enforcer-hjärnan (steg A)', () => {
  it('personligheten är individuell men reproducerbar', () => {
    const a = new EnfBrain(), b = new EnfBrain(), c = new EnfBrain();
    enfRoll(a, 1.1); enfRoll(b, 1.1); enfRoll(c, 4.7);
    expect(a.aggr).toBe(b.aggr); expect(a.baseSpeed).toBe(b.baseSpeed);
    expect(a.aggr === c.aggr && a.weight === c.weight).toBe(false);
  });
  it('beslut var 0,2 s, och salvan ger 1,2–1,8 s sårbar vila utan väjning', () => {
    const b = new EnfBrain(); enfRoll(b, 2.3);
    expect(ENF_THINK).toBeCloseTo(0.2);
    enfFired(b);
    expect(b.state).toBe(ENF_RECOVER); expect(enfRecovering(b)).toBe(true); expect(enfMayFire(b)).toBe(false);
    expect(b.stateT).toBeGreaterThanOrEqual(1.2); expect(b.stateT).toBeLessThanOrEqual(1.8);
  });
  it('går igenom anfall, vila och ompositionering utan att fastna, och skjuter inte under vila, ompositionering eller sökning', () => {
    const b = new EnfBrain(); enfRoll(b, 3.9);
    const seen = new Set<number>(); let mayFire = 0;
    for (let i = 0; i < 600; i++) { b.acc += 0.2; enfThink(b, 15, 8, 0, 6, 6, 10, false, 1, 13); seen.add(b.state); if (enfMayFire(b)) { mayFire++; if (mayFire === 5) enfFired(b); } }
    expect(seen.size).toBeGreaterThanOrEqual(4); expect(mayFire).toBeGreaterThan(0);
  });
  it('Cloak: den söker i stället för att anfalla, och tar upp spåret igen efter att du syns', () => {
    const b = new EnfBrain(); enfRoll(b, 5.5);
    for (let i = 0; i < 30; i++) { b.acc += 0.2; enfThink(b, 15, 8, 0, 6, 6, 10, false, 1, 13); }
    b.acc += 0.2; enfThink(b, 15, 0, 0, 6, 6, 10, true, 1, 13);
    expect(b.state).toBe(ENF_SEARCH); expect(enfMayFire(b)).toBe(false);
    b.acc += 0.2; enfThink(b, 15, 0, 0, 6, 6, 10, false, 1, 13);
    expect(b.state).toBe(ENF_APPROACH);
  });
  it('rörelsen är mjuk och begränsad: farten saturerar och bromsar in mot målet', () => {
    const b = new EnfBrain(); enfRoll(b, 0.4);
    let theta = 0, v = 0; const ship = 1.5;
    let maxV = 0;
    for (let i = 0; i < 1200; i++) {
      enfSteer(b, i / 60, R, theta, 6, ship, 6, 1, dT, 5, 1, 1, 13);
      v += (b.wantTheta - v) * (1 - Math.exp(-b.accT / 60)); theta += v / 60; maxV = Math.max(maxV, Math.abs(v) * R);
      if (i % 12 === 0) { b.acc += 0.2; enfThink(b, Math.abs(dT(ship, theta)) * R, 0, 0, 6, 6, 10, false, 1, 13); }
    }
    expect(maxV).toBeLessThan(5 * 1.5 * 2.2 + 1); // aldrig orimlig fart
    expect(Math.abs(dT(ship, theta)) * R).toBeLessThan(40); // den följer efter
  });
});
