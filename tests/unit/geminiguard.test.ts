import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';

beforeEach(resetTuning);
const idle = { moveX: 0, moveY: 0, fire: false };
const mkHooks = () => { const r = { charge: [] as number[], shots: [] as { k: string; t: number; guard: boolean }[], g: null as Game | null }; const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { r.shots.push({ k, t: r.g!.time, guard: r.g!.enemies.some((e) => e.alive && e.guard) }); }, cryoHit() {}, cryoResist() {}, geminiCharge() { r.charge.push(r.g!.time); } } as unknown as Hooks; return { r, h }; };
/** n Gemini ca 20 enheter från ett stillastående skepp, var och en med en kristall intill sig som hålls vid liv (så att de förblir vakter). */
const mk = (n: number) => {
  TUNING.enemyDodge = 0; const g = new Game(n, true);
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'tvilling'; x.theta = 0.42 + i * 0.08; x.y = 7 + i * 3; x.velTheta = 0; x.velY = 0; x.phase = 2.3 + i * 1.9; } });
  g.ship.theta = 0; g.ship.y = 9; g.ship.arrive = 0; g.introHold = 0;
  const keep = () => { for (let i = 0; i < n; i++) { const c = g.crystals[i]; c.alive = true; c.theta = 0.42 + i * 0.08; c.y = 7 + i * 3; c.life = 4; c.velY = 0; } };
  return { g, keep };
};

describe('kristallvaktande Gemini (bana 1) behåller Cryo Pulse', () => {
  it('vakten står kvar vid kristallen och avfyrar Cryo Pulse med samma förvarning och nedkylning, aldrig det gamla skottet', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; let guardFrames = 0, far = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); const e = g.enemies[0]; if (e.guard) guardFrames++; far = Math.max(far, Math.abs(e.y - 7)); }
    expect(guardFrames).toBeGreaterThan(120 * 38); // den vaktar hela tiden
    expect(far).toBeLessThan(4); // och håller sig vid kristallen (vaktens svävning)
    const cry = r.shots.filter((s) => s.k === 'cryo');
    expect(cry.length).toBeGreaterThanOrEqual(2); expect(r.shots.every((s) => s.k === 'cryo' && s.guard)).toBe(true);
    expect(r.charge.length).toBe(cry.length);
    cry.forEach((s, i) => { const w = s.t - r.charge[i]; expect(w).toBeGreaterThanOrEqual(0.8 - 0.02); expect(w).toBeLessThanOrEqual(1.0 + 0.04); });
    for (let i = 1; i < cry.length; i++) expect(cry[i].t - cry[i - 1].t).toBeGreaterThanOrEqual(10 - 0.05);
  });
  it('tre vakter: högst två projektiler inklusive laddningar, minst 2,5 s mellan avfyringar', () => {
    const { g, keep } = mk(3), { r, h } = mkHooks(); r.g = g; let maxLoad = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); const live = g.enemyBullets.filter((b) => b.alive && b.kind === 'cryo').length, chg = g.enemies.filter((e) => e.alive && e.gb && e.gb.cState === 1).length; maxLoad = Math.max(maxLoad, live + chg); }
    const cry = r.shots.filter((s) => s.k === 'cryo');
    expect(cry.length).toBeGreaterThanOrEqual(3); expect(maxLoad).toBeLessThanOrEqual(2);
    for (let i = 1; i < cry.length; i++) expect(cry[i].t - cry[i - 1].t).toBeGreaterThanOrEqual(2.5 - 0.02);
  });
  it('Cloak avbryter vaktens laddning och inget skott avfyras mot det dolda läget', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; g.burst = true; const e = g.enemies[0];
    for (let i = 0; i < 120 * 60 && e.gb?.cState !== 1; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(e.gb?.cState).toBe(1); expect(e.guard).not.toBeNull();
    for (let i = 0; i < 2; i++) { keep(); g.update(1 / 120, { ...idle, dodge: true } as never, h); }
    const before = r.shots.length;
    for (let i = 0; i < 120 * 2; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(e.gb?.cState).toBe(0); expect(r.shots.length).toBe(before);
  });
});
