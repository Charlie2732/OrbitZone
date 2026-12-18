import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';

beforeEach(resetTuning);
const withSeed = <T,>(seed: number, fn: () => T): T => { const old = Math.random; let s = seed >>> 0; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { return fn(); } finally { Math.random = old; } };

/** Tre Interceptorer mot ett skepp som flyger; registrerar varje salvas första projektil: framför/bakom nosen, avstånd och tid till träff. */
function run(flight: (t: number) => { moveX: number; moveY: number }, secs: number, tactics: boolean) {
  const r = { front: 0, back: 0, minDist: 99, minImpact: 99, strikes: 0, minSep: 99 };
  for (const seed of [1, 2, 3]) withSeed(seed, () => {
    resetTuning(); const g = new Game(3, true); g.setMix(['spets', 'spets', 'spets']); g.tac.anchors = tactics; g.tac.reset(); g.ship.shield = 99;
    const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {}, hit() {} } as unknown as Hooks;
    const prevN = new Int8Array(10), prevSt = new Int8Array(10);
    for (let i = 0; i < secs * 60; i++) {
      g.update(1 / 60, { ...flight(i / 60), fire: false } as never, hooks);
      for (const e of g.enemies) { if (!e.alive || !e.ib) continue; const b = e.ib;
        const dx = angleDiff(e.theta, g.ship.theta) * RADIUS * g.ship.facing, dy = e.y - g.ship.y;
        r.minSep = Math.min(r.minSep, Math.hypot(dx, dy));
        if (b.state === 2 && prevSt[e.cid] !== 2) r.strikes++; prevSt[e.cid] = b.state;
        const n = b.bState === 2 ? b.bN : 0;
        if (n > 0 && prevN[e.cid] === 0) { const rx = angleDiff(g.ship.theta, e.theta) * RADIUS, ahead = rx * b.sx, pcl = -g.ship.velTheta * RADIUS * b.sx;
          if (ahead > 0) r.front++; else r.back++; r.minDist = Math.min(r.minDist, Math.abs(rx)); r.minImpact = Math.min(r.minImpact, Math.abs(rx) / (b.bSpeed + Math.max(0, pcl))); }
        prevN[e.cid] = n; }
    }
  });
  return r;
}
describe('Interceptor: frontal avskärning med salva (Offensive Interception)', () => {
  it('mötande flygning: frontala salvor förekommer, första projektilen alltid ≥22 enheter och ≥0,5 s från träff', () => {
    for (const tactics of [false, true]) {
      const r = run(() => ({ moveX: 1, moveY: 0 }), 80, tactics);
      console.log('SALVOR rak flykt tactics=' + tactics, JSON.stringify(r));
      expect(r.front + r.back, 'salvor i total').toBeGreaterThan(0);
      if (r.front + r.back > 0) { expect(r.minDist).toBeGreaterThanOrEqual(21.5); expect(r.minImpact).toBeGreaterThanOrEqual(0.5); }
      if (tactics) expect(r.front, 'frontala salvor med taktik').toBeGreaterThan(0);
    }
  }, 280000);
  it('flygande skepp med täta byten och stilla skepp: salvor förekommer och reaktionstiden bevaras', () => {
    const a = run((t) => ({ moveX: Math.sin(t * 0.5) > 0 ? 1 : -1, moveY: Math.sin(t * 1.1) }), 80, false);
    const s = run(() => ({ moveX: 0, moveY: 0 }), 80, false);
    console.log('SALVOR byten', JSON.stringify(a), 'stilla', JSON.stringify(s));
    for (const r of [a, s]) { expect(r.front + r.back).toBeGreaterThan(0); expect(r.minDist).toBeGreaterThanOrEqual(21.5); expect(r.minImpact).toBeGreaterThanOrEqual(0.5); }
    expect(s.minSep, 'stilla spelaren: ingen närkontakt').toBeGreaterThan(1.0);
  }, 280000);
});
