import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { avoidVector } from '../../src/collision';
import { resetTuning } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
const withSeed = <T,>(seed: number, fn: () => T): T => { const old = Math.random; let s = seed >>> 0; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { return fn(); } finally { Math.random = old; } };

describe('prediktivt kollisionsundvikande (enhet)', () => {
  const o = { x: 0, y: 0 };
  it('närmar sig underifrån rakt mot spelaren: styr bort i god tid, och starkare ju närmare', () => {
    avoidVector(o, 0, -8, 0, 7, 3.5, 1.6, -1); const far = Math.abs(o.y); expect(o.y).toBeLessThan(0); // fienden ligger under: den ska styra nedåt, bort
    avoidVector(o, 0, -3, 0, 7, 3.5, 1.6, -1); expect(Math.abs(o.y)).toBeGreaterThan(far);
  });
  it('rör sig ifrån varandra eller passerar med marginal: ingen styrning', () => {
    avoidVector(o, 0, -8, 0, -7, 3.5, 1.6, -1); expect(Math.hypot(o.x, o.y)).toBe(0);
    avoidVector(o, 0, -8, 12, 0, 3.5, 1.6, -1); expect(Math.hypot(o.x, o.y)).toBe(0); // passerar 8 enheter under
  });
  it('rakt mot varandra utan sidavvikelse: stabilt, anroparens val av håll (ingen fladdrande riktning)', () => {
    avoidVector(o, 6, 0, -8, 0, 3.5, 1.6, 1); const a = o.y; avoidVector(o, 5.5, 0, -8, 0, 3.5, 1.6, 1); expect(Math.sign(o.y)).toBe(Math.sign(a)); expect(a).toBeGreaterThan(0);
  });
  it('styrkan är kontinuerlig: små ändringar i läge ger små ändringar i svar (inga hopp)', () => {
    let prev = -1; for (let d = 0; d <= 3.4; d += 0.1) { avoidVector(o, d, -6, 0, 7, 3.5, 1.6, 1); const m = Math.hypot(o.x, o.y); if (prev >= 0) expect(Math.abs(m - prev)).toBeLessThan(0.2); prev = m; }
  });
});

describe('kollisionsundvikande i spelet (stilla spelare, fasta frön)', () => {
  const run = (kind: EnemyKind, on: boolean) => { let min = 99, overlaps = 0; for (const seed of [1, 2]) withSeed(seed, () => {
    resetTuning(); const g = new Game(3, true); g.setMix([kind, kind, kind]); g.avoidOn = on; g.ship.shield = 99; let was = false;
    const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {}, hit() {} } as unknown as Hooks;
    for (let i = 0; i < 40 * 60; i++) { g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, hooks); let close = false;
      for (const e of g.enemies) { if (!e.alive) continue; const d = Math.hypot(angleDiff(e.theta, g.ship.theta) * RADIUS, e.y - g.ship.y); min = Math.min(min, d); if (d < 1.8) close = true; }
      if (close && !was) overlaps++; was = close; } }); return { min, overlaps }; };
  for (const kind of ['skold', 'spets', 'tvilling', 'fat'] as EnemyKind[]) {
    it(`${kind}: aldrig närmare än ca 1,0 enheter mot ett stilla skepp, och inte fler närkontakter än utan undvikande`, () => {
      const on = run(kind, true), off = run(kind, false);
      expect(on.min, JSON.stringify({ on, off })).toBeGreaterThan(1.0); expect(on.overlaps, JSON.stringify({ on, off })).toBeLessThanOrEqual(off.overlaps);
    }, 120000);
  }
});
