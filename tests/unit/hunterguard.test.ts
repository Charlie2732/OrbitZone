import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';

beforeEach(resetTuning);
const idle = { moveX: 0, moveY: 0, fire: false };
const mkHooks = () => { const r = { charge: [] as number[], shots: [] as { k: string; t: number }[], g: null as Game | null }; const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { r.shots.push({ k, t: r.g!.time }); }, hunterCharge() { r.charge.push(r.g!.time); } } as unknown as Hooks; return { r, h }; };
/** n Hunter ca 24 enheter från ett stillastående skepp på samma höjd, var och en med en kristall intill sig som hålls vid liv (så att de förblir vakter). */
const mk = (n: number, dist = 24.5) => {
  TUNING.enemyDodge = 0; const g = new Game(n, true); const th = (i: number) => (dist + i * 0.6) / RADIUS, y = (i: number) => 10 + (i - (n - 1) / 2) * 2.4;
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'fat'; x.theta = th(i); x.y = y(i); x.velTheta = 0; x.velY = 0; x.phase = 2.3 + i * 1.9; } });
  g.ship.theta = 0; g.ship.y = 10; g.ship.arrive = 0; g.introHold = 0;
  const keep = () => { for (let i = 0; i < n; i++) { const c = g.crystals[i]; c.alive = true; c.theta = th(i); c.y = y(i); c.life = 4; c.velY = 0; } };
  return { g, keep };
};

describe('kristallvaktande Hunter (bana 1) skjuter Predator Lance', () => {
  it('vakten står kvar vid kristallen och avfyrar lansen från vaktpositionen med samma förvarning och nedkylning, aldrig det gamla droppskottet', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; let guardFrames = 0, far = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); const e = g.enemies[0]; if (e.guard) guardFrames++; far = Math.max(far, Math.abs(e.y - 10)); }
    expect(guardFrames).toBeGreaterThan(120 * 38); expect(far).toBeLessThan(4);
    const lans = r.shots.filter((s) => s.k === 'lans');
    expect(lans.length).toBeGreaterThanOrEqual(2); expect(r.shots.every((s) => s.k === 'lans')).toBe(true); // inget droppskott
    expect(r.charge.length).toBeGreaterThanOrEqual(lans.length);
    for (const s of lans) { const c = r.charge.filter((t) => t <= s.t).pop()!, w = s.t - c; expect(w).toBeGreaterThanOrEqual(0.7 - 0.02); expect(w).toBeLessThanOrEqual(0.9 + 0.04); } // förvarning 0,7–0,9 s
    for (let i = 1; i < lans.length; i++) expect(lans[i].t - lans[i - 1].t).toBeGreaterThanOrEqual(5 - 0.05); // nedkylning 5–8 s
  });
  it('för nära (under 22 enheter): vakten skjuter varken lans eller droppskott', () => {
    const { g, keep } = mk(1, 14), { r, h } = mkHooks(); r.g = g;
    for (let i = 0; i < 120 * 30; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(r.shots.length).toBe(0);
  });
  it('tre vakter: högst två lansar inklusive laddningar, minst 2 s mellan avfyringar', () => {
    const { g, keep } = mk(3), { r, h } = mkHooks(); r.g = g; let maxLoad = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); const live = g.enemyBullets.filter((b) => b.alive && b.kind === 'lans').length, chg = g.enemies.filter((e) => e.alive && e.hb && e.hb.lState === 1).length; maxLoad = Math.max(maxLoad, live + chg); }
    const lans = r.shots.filter((s) => s.k === 'lans');
    expect(lans.length).toBeGreaterThanOrEqual(3); expect(maxLoad).toBeLessThanOrEqual(2); expect(r.shots.every((s) => s.k === 'lans')).toBe(true);
    for (let i = 1; i < lans.length; i++) expect(lans[i].t - lans[i - 1].t).toBeGreaterThanOrEqual(2 - 0.02);
  });
  it('Stealth avbryter vaktens laddning och ingen lans avfyras mot det dolda läget', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; g.burst = true; const e = g.enemies[0];
    for (let i = 0; i < 120 * 60 && e.hb?.lState !== 1; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(e.hb?.lState).toBe(1); expect(e.guard).toBeTruthy(); const before = r.shots.length;
    for (let i = 0; i < 2; i++) { keep(); g.update(1 / 120, { ...idle, dodge: true } as never, h); }
    expect((g as unknown as { aiCloaked: boolean }).aiCloaked).toBe(true);
    for (let i = 0; i < 120 * 1.2; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(r.shots.length).toBe(before); expect(e.hb?.lState).toBe(0);
  });
  it('Cryo på spelaren: ingen ny laddning startas', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g;
    for (let i = 0; i < 120 * 25; i++) { keep(); g.ship.cryoT = 1.5; g.update(1 / 120, idle as never, h); }
    expect(r.charge.length).toBe(0); expect(r.shots.length).toBe(0);
  });
});
