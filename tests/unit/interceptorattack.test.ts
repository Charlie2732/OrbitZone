import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';
import { BULLET_RADIUS } from '../../src/enemies';
import { INT_STRIKE } from '../../src/interceptorai';

beforeEach(resetTuning);
const idle = { moveX: 0, moveY: 0, fire: false };
const mk = (n = 1, phase = 2.3) => {
  TUNING.enemyDodge = 0;
  const g = new Game(n, true);
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'spets'; x.theta = 0.7 + i * 0.5; x.y = 8 + i; x.velTheta = 0; x.velY = 0; x.phase = phase + i * 1.9; x.fireTimer = 999; } });
  g.ship.theta = 0; g.ship.y = 9;
  return g;
};
/** Kör tills första förvarningen börjar (eller tidsgränsen). */
const toWarn = (g: Game, dt: number) => { for (let i = 0; i < 90 / dt && g.enemies[0].ib?.bState !== 1; i++) g.update(dt, idle, { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks); return g.enemies[0].ib?.bState === 1; };
const rec = () => { const r = { warn: [] as number[], shots: [] as number[], g: null as Game | null }; const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { if (k === 'plasmasalva') r.shots.push(r.g!.time); }, interceptorWarn() { r.warn.push(r.g!.time); } } as unknown as Hooks; return { r, h }; };

describe('Interceptor: Rapid Plasma Burst', () => {
  it('förvarnar 0,5 s och avfyrar tre projektiler 0,12 s emellan, i fart 22–26 u/s (fps-oberoende)', () => {
    for (const fps of [21, 60, 120]) {
      const g = mk(1), dt = 1 / fps, { r, h } = rec(); r.g = g; let v0 = 0, sampled = false;
      for (let i = 0; i < 90 * fps && r.shots.length < 3; i++) {
        g.update(dt, idle, h);
        const b = g.enemyBullets.find((x) => x.alive && x.kind === 'plasmasalva');
        if (b && !sampled) { sampled = true; v0 = Math.hypot(b.velTheta * RADIUS, b.velY); }
      }
      expect(r.shots.length, 'fps ' + fps).toBe(3);
      expect(r.warn.length).toBe(1);
      expect(r.shots[0] - r.warn[0], 'förvarning ' + fps).toBeGreaterThanOrEqual(0.5 - 1e-6);
      expect(r.shots[0] - r.warn[0]).toBeLessThan(0.5 + 2 * dt + 0.02);
      expect(r.shots[2] - r.shots[0], 'salvans längd ' + fps).toBeGreaterThan(0.24 - 2 * dt - 0.02);
      expect(r.shots[2] - r.shots[0]).toBeLessThan(0.24 + 2 * dt + 0.02);
      expect(v0).toBeGreaterThanOrEqual(22 - 1e-6); expect(v0).toBeLessThanOrEqual(26 + 1e-6);
    }
    expect(BULLET_RADIUS.plasmasalva).toBe(0.22);
  });
  it('låser riktningen: ingen styrning av projektilerna efter avfyring', () => {
    const g = mk(1), { r, h } = rec(); r.g = g; expect(toWarn(g, 1 / 120)).toBe(true);
    let first: { vt: number; vy: number } | null = null, changed = false;
    for (let i = 0; i < 120 * 3; i++) {
      g.ship.theta += 0.004; g.ship.y += 0.01; g.update(1 / 120, idle, h); // skeppet ändrar kurs under tiden
      const b = g.enemyBullets.find((x) => x.alive && x.kind === 'plasmasalva');
      if (b) { if (!first) first = { vt: b.velTheta, vy: b.velY }; else if (b.velTheta !== first.vt || b.velY !== first.vy) changed = true; }
    }
    expect(first).not.toBeNull(); expect(changed).toBe(false);
  });
  it('högst en salva per anfall (och en personlig nedkylning 6–10 s mellan salvor)', () => {
    const g = mk(1), { r, h } = rec(); r.g = g; let strikes = 0, was = false;
    for (let i = 0; i < 120 * 120; i++) { g.update(1 / 120, idle, h); const s = g.enemies[0].ib?.state === INT_STRIKE; if (s && !was) strikes++; was = s; }
    expect(r.shots.length % 3).toBe(0); expect(r.shots.length / 3).toBeLessThanOrEqual(strikes); expect(r.shots.length).toBeGreaterThanOrEqual(3);
    for (let k = 3; k < r.shots.length; k += 3) expect(r.shots[k] - r.shots[k - 1]).toBeGreaterThanOrEqual(6 - 0.3);
  });
  it('Cloak under förvarningen: salvan avbryts och inga projektiler avfyras', () => {
    const g = mk(1), { r, h } = rec(); r.g = g; g.burst = true; expect(toWarn(g, 1 / 120)).toBe(true);
    for (let i = 0; i < 2; i++) g.update(1 / 120, { ...idle, dodge: true } as never, h);
    for (let i = 0; i < 120 * 2; i++) { g.ship.theta = 2; g.update(1 / 120, idle, h); }
    expect(r.shots.length).toBe(0);
  });
  it('avbryts om Strike avbryts (kontrollerat avbrott): återstående projektiler avfyras inte', () => {
    const g = mk(1), { r, h } = rec(); r.g = g; expect(toWarn(g, 1 / 120)).toBe(true);
    g.enemies[0].ib!.state = 3; g.enemies[0].ib!.stateT = 1; // Break
    for (let i = 0; i < 120; i++) g.update(1 / 120, idle, h);
    expect(r.shots.length).toBe(0);
  });
  it('11 Interceptors: högst sex aktiva projektiler, salvor förekommer, och Recover skjuter inte', () => {
    const g = mk(11), { r, h } = rec(); r.g = g; let maxLive = 0, recShots = 0;
    for (let i = 0; i < 120 * 60; i++) {
      g.update(1 / 120, idle, h);
      let live = 0; for (const b of g.enemyBullets) if (b.alive && b.kind === 'plasmasalva') live++;
      maxLive = Math.max(maxLive, live);
      for (const e of g.enemies) if (e.alive && e.ib && e.ib.state === 4 && e.ib.bState !== 0) recShots++;
    }
    expect(maxLive).toBeLessThanOrEqual(6); expect(r.shots.length).toBeGreaterThan(0); expect(recShots).toBe(0);
  });
});
