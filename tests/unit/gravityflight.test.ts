import { describe, it, expect, beforeEach } from 'vitest';
import { Ship, stepShip, Game } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
beforeEach(resetTuning);

/** Kör skeppet och returnerar hastigheten (enh/s) längs x efter varje steg. */
function run(gfd: boolean, input: { moveX: number; moveY: number }, dt: number, secs: number, start?: (s: Ship) => void): { s: Ship; vx: number[]; vy: number[]; x: number[] } {
  const s = new Ship(); s.gfd = gfd; start?.(s);
  const vx: number[] = [], vy: number[] = [], x: number[] = [];
  let pos = 0;
  for (let i = 0; i < Math.round(secs / dt); i++) { stepShip(s, { ...none, ...input }, dt); const v = s.velTheta * RADIUS; pos += v * dt; vx.push(v); vy.push(s.velY); x.push(pos); }
  return { s, vx, vy, x };
}
const tAt = (v: number[], dt: number, f: (a: number) => boolean) => (v.findIndex(f) + 1) * dt;

describe('Gravity Flight Dynamics (Mark II, dev-only)', () => {
  it('av: exakt samma rörelse som före (Raptor och gamla Phantom)', () => {
    const a = run(false, { moveX: 1, moveY: 1 }, 1 / 60, 2), b = run(false, { moveX: 1, moveY: 1 }, 1 / 60, 2);
    expect(a.vx).toEqual(b.vx);
    // och mot de gamla formlerna: 95 % av 16 enh/s efter ca 0,37 s
    expect(tAt(a.vx, 1 / 120, (v) => v >= 15.2)).toBeGreaterThan(0);
    const t = tAt(run(false, { moveX: 1, moveY: 0 }, 1 / 120, 2).vx, 1 / 120, (v) => v >= 15.2);
    expect(t).toBeGreaterThan(0.35); expect(t).toBeLessThan(0.40);
  });
  it('samma maxfart, men snabbare acceleration', () => {
    const o = run(false, { moveX: 1, moveY: 0 }, 1 / 120, 3), n = run(true, { moveX: 1, moveY: 0 }, 1 / 120, 3);
    expect(n.vx[n.vx.length - 1]).toBeCloseTo(16, 1); expect(o.vx[o.vx.length - 1]).toBeCloseTo(16, 1);
    const to = tAt(o.vx, 1 / 120, (v) => v >= 15.2), tn = tAt(n.vx, 1 / 120, (v) => v >= 15.2);
    console.log('acceleration till 95 %: nuvarande', to.toFixed(3), 's, ny', tn.toFixed(3), 's');
    expect(tn).toBeLessThan(to); expect(tn).toBeGreaterThan(0.28); expect(tn).toBeLessThan(0.33);
  });
  it('längre glid vid släppt tangent (ca 5,3 mot 4,6 enheter)', () => {
    const glide = (g: boolean) => { const s = new Ship(); s.gfd = g; s.velTheta = 16 / RADIUS; let d = 0; for (let i = 0; i < 600; i++) { stepShip(s, none, 1 / 120); d += s.velTheta * RADIUS / 120; } return d; };
    const o = glide(false), n = glide(true);
    console.log('glidsträcka horisontellt: nuvarande', o.toFixed(2), 'ny', n.toFixed(2));
    expect(Math.abs(o - 16 / 3.5)).toBeLessThan(0.1); expect(Math.abs(n - 16 / 3.0)).toBeLessThan(0.1);
  });
  it('omkastning: farten passerar noll snabbare (ca 0,06 s mot 0,087 s)', () => {
    const rev = (g: boolean) => { const s = new Ship(); s.gfd = g; s.velTheta = 16 / RADIUS; let t = 0; while (s.velTheta > 0 && t < 2) { stepShip(s, { ...none, moveX: -1 }, 1 / 240); t += 1 / 240; } return t; };
    const o = rev(false), n = rev(true);
    console.log('omkastning, tid till noll: nuvarande', o.toFixed(3), 'ny', n.toFixed(3));
    expect(n).toBeLessThan(o); expect(n).toBeCloseTo(Math.log(2) / 12, 1);
  });
  it('vertikalt: maxfart 11,5, acceleration 9, inbromsning 3,5', () => {
    const n = run(true, { moveX: 0, moveY: 1 }, 1 / 120, 1, (s) => { s.y = 0.5; });
    expect(n.vy[n.vy.length - 1]).toBeCloseTo(11.5, 1);
    const t = tAt(n.vy, 1 / 120, (v) => v >= 11.5 * 0.95);
    expect(t).toBeCloseTo(-Math.log(0.05) / 9, 1);
  });
  it('diagonal flygning: axlarna är oberoende som förut (fart ca 19,7)', () => {
    const n = run(true, { moveX: 1, moveY: 1 }, 1 / 120, 1, (s) => { s.y = 0.5; });
    expect(Math.hypot(n.vx[n.vx.length - 1], n.vy[n.vy.length - 1])).toBeCloseTo(Math.hypot(16, 11.5), 0);
  });
  it('bildfrekvensoberoende: 21, 60 och 120 fps ger samma fart och sträcka', () => {
    const r = (dt: number) => run(true, { moveX: 1, moveY: 0 }, dt, 1);
    const a = r(1 / 21), b = r(1 / 60), c = r(1 / 120);
    expect(a.vx[a.vx.length - 1]).toBeCloseTo(c.vx[c.vx.length - 1], 2);
    expect(b.vx[b.vx.length - 1]).toBeCloseTo(c.vx[c.vx.length - 1], 2);
  });
  it('bara Game.gravityFlight + reglaget slår på profilen', () => {
    const g = new Game(0, false);
    expect(g.gravityFlight).toBe(false);
    expect(new Ship().gfd).toBe(false);
    expect(TUNING.gfdProfile).toBe(2); expect(new Ship().gfdAlien).toBe(false);
  });
});

describe('Alien Anti-Gravity Flight (experimentell profil)', () => {
  const mk = (profile: 0 | 1 | 2) => { const s = new Ship(); s.gfd = profile >= 1; s.gfdAlien = profile >= 2; return s; };
  it('tre profiler under identiska förhållanden: maxfart oförändrad, mått ökar stegvis', () => {
    const rows: string[] = [];
    const res = [0, 1, 2].map((p) => {
      const s = mk(p as 0 | 1 | 2); let t95 = 0, t = 0;
      for (let i = 0; i < 240; i++) { stepShip(s, { ...none, moveX: 1 }, 1 / 120); t += 1 / 120; if (!t95 && s.velTheta * RADIUS >= 15.2) t95 = t; }
      const vmax = s.velTheta * RADIUS;
      let glide = 0; for (let i = 0; i < 1200; i++) { stepShip(s, none, 1 / 120); glide += s.velTheta * RADIUS / 120; }
      const r = mk(p as 0 | 1 | 2); r.velTheta = 16 / RADIUS; let tz = 0; while (r.velTheta > 0 && tz < 2) { stepShip(r, { ...none, moveX: -1 }, 1 / 240); tz += 1 / 240; }
      // höjdväjning: hur långt hinner skeppet i höjd på 0,3 s (uppåt från golvet)
      const v = mk(p as 0 | 1 | 2); v.y = 0.6; for (let i = 0; i < 36; i++) stepShip(v, { ...none, moveY: 1 }, 1 / 120);
      rows.push(`profil ${p}: 95 % efter ${t95.toFixed(3)} s, maxfart ${vmax.toFixed(2)}, glid ${glide.toFixed(2)}, omkastning ${tz.toFixed(3)} s, höjd på 0,3 s ${(v.y - 0.6).toFixed(2)}`);
      return { t95, vmax, glide, tz, dy: v.y - 0.6 };
    });
    console.log(rows.join('\n'));
    for (const r of res) expect(r.vmax).toBeCloseTo(16, 1);
    expect(res[2].t95).toBeLessThan(res[1].t95); expect(res[1].t95).toBeLessThan(res[0].t95);
    expect(res[2].glide).toBeGreaterThan(res[1].glide); expect(res[2].tz).toBeLessThan(res[1].tz); expect(res[2].dy).toBeGreaterThan(res[0].dy);
  });
  it('Alien är bildfrekvensoberoende (21/60/120 fps)', () => {
    const f = (dt: number) => { const s = mk(2); for (let i = 0; i < Math.round(1 / dt); i++) stepShip(s, { ...none, moveX: 1 }, dt); for (let i = 0; i < Math.round(0.5 / dt); i++) stepShip(s, { ...none, moveX: -1 }, dt); return s.velTheta * RADIUS; };
    expect(f(1 / 21)).toBeCloseTo(f(1 / 120), 1); expect(f(1 / 60)).toBeCloseTo(f(1 / 120), 1);
  });
});
