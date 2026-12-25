import { describe, expect, it } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { SmoothView } from '../../src/smoothview';
import { RADIUS, angleDiff } from '../../src/world';

// &smooth=2: de ritade lägena flyttas före ritningen och läggs tillbaka efteråt. Simuleringen får aldrig märka det.
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const STEP = 1 / 120;
function run(seed: number, view: boolean, secs: number, boss: boolean) {
  const o = Math.random; Math.random = rng(seed); const fr = rng(seed * 77 + 5);
  const g = new Game(11, true); g.wdSeed = seed; applyProductionConfig(g); g.reset(); g.invincible = seed % 2 === 0; if (boss) g.startBoss();
  const ev: string[] = []; const h = new Proxy({}, { get: (_t, name) => (...a: unknown[]) => { if (name === 'enemyKilled' || name === 'shipKilled' || name === 'shot') ev.push(String(name) + ':' + g.time.toFixed(6) + (typeof a[0] === 'number' ? ':' + a[0] : '')); } }) as unknown as Hooks;
  const sv = new SmoothView(), buf: number[] = []; let acc = 0, T = 0, off = 0, debt = 0; const speed: number[] = []; let shown = g.ship.theta, rawSpeed: number[] = [], rawPrev = g.ship.theta;
  while (T < secs) {
    const dt = fr() < 0.63 ? 1 / 30 : fr() < 0.8 ? 0.05 : 1 / 60; T += dt;
    const inp: Input = { moveX: Math.floor(T / 4) % 2 === 0 ? 1 : -1, moveY: Math.sin(T * 1.3) > 0.5 ? 1 : Math.sin(T * 1.3) < -0.5 ? -1 : 0, fire: true, power: Math.floor(T) % 40 === 2, dodge: Math.floor(T) % 40 === 16 && T % 1 < 0.1, bomb: Math.floor(T) % 40 === 25 && T % 1 < 0.1 };
    buf.push(dt); if (buf.length > 12) buf.shift(); const mean = buf.reduce((a, b) => a + b, 0) / buf.length, dtS = mean + Math.max(-0.002, Math.min(0.002, debt * 0.1)); debt += dt - dtS;
    if (view) sv.begin(g);
    acc += dt; let n = 0; while (acc >= STEP) { if (Math.floor(T) % 40 === 9) g.hyperAsk = true; g.update(STEP, inp, h); acc -= STEP; n++; }
    rawSpeed.push(Math.abs(angleDiff(g.ship.theta, rawPrev)) * RADIUS / dtS); rawPrev = g.ship.theta;
    if (view) { sv.end(n * STEP); off = Math.max(-0.045, Math.min(0.045, off + dtS - n * STEP)); sv.shift(off); speed.push(Math.abs(angleDiff(g.ship.theta, shown)) * RADIUS / dtS); shown = g.ship.theta; sv.restore(); }
  }
  Math.random = o;
  const pos = (l: { alive: boolean; theta: number; y: number }[]) => l.map((e) => (e.alive ? e.theta + ',' + e.y : '-')).join(';');
  return { state: [g.time, g.score, g.lives, g.state, g.boss.hp, g.ship.theta, g.ship.y, g.ship.velTheta, pos(g.enemies), pos(g.bullets), pos(g.enemyBullets), pos(g.crystals), ev.length, ev.join('|')].join('#'), speed, rawSpeed, kills: ev.filter((x) => x.startsWith('enemyKilled')).length };
}
const cv = (v: number[]) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m; };

describe('smooth=2: interpolering i bilden', () => {
  it('simuleringen är bit för bit densamma med och utan flyttade ritlägen (frön 1–6, bana och boss, 45 s)', () => {
    for (const boss of [false, true]) for (let seed = 1; seed <= 6; seed++) {
      const a = run(seed, false, 45, boss), b = run(seed, true, 45, boss);
      expect(b.state).toBe(a.state);
    }
  }, 120000);
  it('skeppets ritade fart under full fart är jämnare än simuleringens steg per bildruta', () => {
    const r = run(2, true, 30, false); // odödlig, flyger 4 s åt vart håll
    const pick = (v: number[]) => v.filter((_x, i) => r.rawSpeed[i] > 12 && r.speed[i] > 0); // bara full fart, inte vändningarna
    const shown = cv(pick(r.speed)), raw = cv(pick(r.rawSpeed));
    console.log('fartvariation full fart: steg per bildruta', raw.toFixed(3), 'ritad', shown.toFixed(3));
    expect(shown).toBeLessThan(raw * 0.5);
  }, 60000);
});
