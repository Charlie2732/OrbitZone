import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';

beforeEach(resetTuning);
const h = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} } as unknown as Hooks;
const DT = 1 / 120;
/** Phantom utan fiender, flyger åt höger hela tiden; Overdrive trycks vid t = 2 s. Returnerar fart i sidled (u/s) och i höjd per bildruta. */
function run(odSpeed: number, opts: { cryo?: boolean; up?: boolean; fps?: number } = {}) {
  const dt = opts.fps ? 1 / opts.fps : DT, g = new Game(0, true); g.burst = true; g.odSpeed = odSpeed; g.ship.arrive = 0; g.introHold = 0;
  const vx: number[] = [], vy: number[] = [], od: boolean[] = []; let shots = 0; const hh = { ...h, shot() { shots++; } } as unknown as Hooks;
  for (let i = 0; i * dt < 12; i++) {
    const t = i * dt; if (opts.cryo) { g.ship.cryoF = 1; g.ship.cryoT = 1; }
    const inp: Input = { moveX: 1, moveY: opts.up ? (Math.floor(t / 1) % 2 ? -1 : 1) : 0, fire: true, fireDir: 1, power: t >= 2 && t < 2 + dt * 1.5 };
    g.update(dt, inp, hh); vx.push(g.ship.velTheta * RADIUS); vy.push(g.ship.velY); od.push(g.burstT > 0);
  }
  return { vx, vy, od, shots, dt, g };
}
const at = (r: { dt: number }, t: number) => Math.round(t / r.dt);

describe('Overdrive: 20 % högre horisontell maxfart (odSpeed)', () => {
  it('standardvärdet är 1,2, och normal flygning utan Overdrive är oförändrad: 16 u/s, multiplikatorn rörs aldrig', () => {
    expect(new Game(0, true).odSpeed).toBe(1.2); expect(TUNING.shipSpeedAngular).toBe(16);
    const g = new Game(0, true); g.burst = true; g.ship.arrive = 0; g.introHold = 0; let top = 0;
    for (let i = 0; i < 120 * 6; i++) { g.update(DT, { moveX: 1, moveY: 0, fire: false }, h); top = Math.max(top, g.ship.velTheta * RADIUS); expect(g.ship.spdMul).toBe(1); }
    expect(top).toBeLessThanOrEqual(16 + 1e-6); expect(g.ship.velTheta * RADIUS).toBeCloseTo(16, 3);
  });
  it('odSpeed 1 (jämförelse): farten är 16 u/s även under Overdrive', () => {
    const r = run(1);
    expect(Math.max(...r.vx)).toBeLessThanOrEqual(16 + 1e-6); expect(r.vx[at(r, 4)]).toBeCloseTo(16, 3); expect(r.g.ship.spdMul).toBe(1);
  });
  it('odSpeed 1,2: 19,2 u/s under Overdrive, mjukt upp och ner, och tillbaka till 16 efteråt utan kvarstående ökning', () => {
    const r = run(1.2), on = r.od.indexOf(true), off = r.od.lastIndexOf(true);
    expect((off - on + 1) * r.dt).toBeCloseTo(TUNING.burstTime, 1); // varaktigheten 3,5 s är oförändrad
    expect(r.vx[on - 1]).toBeCloseTo(16, 2);
    expect(r.vx[at(r, 4)]).toBeCloseTo(19.2, 1); expect(Math.max(...r.vx)).toBeLessThanOrEqual(19.2 + 1e-6);
    let maxStep = 0; for (let i = on; i < r.vx.length; i++) maxStep = Math.max(maxStep, Math.abs(r.vx[i] - r.vx[i - 1]));
    expect(maxStep).toBeLessThan(0.25); // ingen knuff: högst 0,25 u/s per bildruta (120 fps), dvs. en mjuk ramp
    const t95up = r.vx.findIndex((v, i) => i > on && v >= 16 + 3.2 * 0.95) - on, back = r.vx.findIndex((v, i) => i > off && v <= 16 + 3.2 * 0.05) - off;
    expect(t95up * r.dt).toBeGreaterThan(0.3); expect(t95up * r.dt).toBeLessThan(1.2); expect(back * r.dt).toBeGreaterThan(0.3); expect(back * r.dt).toBeLessThan(1.2);
    expect(r.vx[r.vx.length - 1]).toBeCloseTo(16, 3); expect(r.g.ship.spdMul).toBe(1);
  });
  it('vertikal fart och eldhastighet påverkas inte', () => {
    const a = run(1, { up: true }), b = run(1.2, { up: true });
    expect(Math.max(...b.vy.map(Math.abs))).toBeCloseTo(Math.max(...a.vy.map(Math.abs)), 6); expect(Math.max(...b.vy.map(Math.abs))).toBeLessThanOrEqual(TUNING.shipSpeedVertical + 1e-6);
    expect(b.shots).toBe(a.shots);
  });
  it('Cryo gäller fortfarande: 45 % lägre målfart även under Overdrive', () => {
    const r = run(1.2, { cryo: true }); expect(r.vx[at(r, 4)]).toBeCloseTo(19.2 * 0.55, 1);
  });
  it('bildfrekvensoberoende: samma fart under och efter Overdrive vid 21, 60 och 120 fps', () => {
    for (const fps of [21, 60, 120]) { const r = run(1.2, { fps }); expect(r.vx[at(r, 4.5)]).toBeCloseTo(19.2, 1); expect(r.vx[r.vx.length - 1]).toBeCloseTo(16, 2); }
  });
});
