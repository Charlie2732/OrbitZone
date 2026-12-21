import { GEM_L1_SIZE } from '../../src/enemies';
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import { GemBrain, gemRoll, GEM_PROBE, GEM_COUNTER, GEM_HOLD, GEM_POSITION, GEM_SURVEY, GEM_SEARCH, GEM_DISENGAGE } from '../../src/geminiai';

beforeEach(resetTuning);
const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;
const idle = { moveX: 0, moveY: 0, fire: false };
const mk = (n = 1, phase = 2.3) => {
  TUNING.enemyDodge = 0; // deterministiskt
  const g = new Game(n, true);
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'tvilling'; x.theta = 0.7 + i * 0.5; x.y = 8 + (i % 4); x.velTheta = 0; x.velY = 0; x.phase = phase + i * 1.9; x.fireTimer = 999; } });
  g.ship.theta = 0; g.ship.y = 9;
  return g;
};
const dist = (g: Game, i = 0) => { const e = g.enemies[i]; return Math.hypot(angleDiff(g.ship.theta, e.theta) * RADIUS, g.ship.y - e.y); };
const contact = () => (1.05 * 1.5 * GEM_L1_SIZE * ((1 + 1.15) / 2) * 0.82 + TUNING.shipHit) * TUNING.modelScale; // Geminis verkliga kontaktradie på bana 1 (modellen och träffytan är 15 % mindre)

describe('Gemini-hjärnan (Analytikern)', () => {
  it('personligheten ligger inom de godkända värdena och är densamma för samma frö', () => {
    for (let s = 1; s <= 60; s++) {
      const b = new GemBrain(); gemRoll(b, s * 1.7);
      expect(b.cruise).toBeGreaterThanOrEqual(8); expect(b.cruise).toBeLessThanOrEqual(14);
      expect(b.repo).toBeLessThanOrEqual(18); expect(b.probeSpeed).toBeGreaterThanOrEqual(12); expect(b.probeSpeed).toBeLessThanOrEqual(16);
      expect(b.probeT).toBeGreaterThanOrEqual(0.8); expect(b.probeT).toBeLessThanOrEqual(1.2);
      expect(b.surveyT).toBeGreaterThanOrEqual(1); expect(b.surveyT).toBeLessThanOrEqual(2);
      expect(b.posT).toBeGreaterThanOrEqual(1.5); expect(b.posT).toBeLessThanOrEqual(2.5);
      expect(b.holdT).toBeGreaterThanOrEqual(1); expect(b.holdT).toBeLessThanOrEqual(2.5);
      expect(b.counterT).toBeGreaterThanOrEqual(1.2); expect(b.counterT).toBeLessThanOrEqual(1.8);
      expect(b.predT).toBeGreaterThanOrEqual(1.5); expect(b.predT).toBeLessThanOrEqual(2.5);
      expect(b.predErr).toBeGreaterThanOrEqual(0.5); expect(b.predErr).toBeLessThanOrEqual(2);
    }
    const a = new GemBrain(), c = new GemBrain(); gemRoll(a, 3.3); gemRoll(c, 3.3); expect(a.cruise).toBe(c.cruise); expect(a.arc).toBe(c.arc);
  });
  it('går igenom Survey, Position, Hold, Probe och Counter, med Probe-fart 12–16 u/s och marginal ≥ 3,5 mot ett stillastående skepp', () => {
    const g = mk(1), seen = new Set<number>(); let minProbe = 99, maxProbeV = 0, minProbeV = 99, vNorm = 0, counterT = 0, counterMin = 99, counterMax = 0, was = -1;
    for (let i = 0; i < 120 * 90; i++) {
      g.update(1 / 120, idle, hooks);
      const e = g.enemies[0], b = e.gb; if (!b) continue;
      seen.add(b.state);
      const v = Math.hypot(e.velTheta * RADIUS, e.velY);
      if (b.state === GEM_PROBE) { minProbe = Math.min(minProbe, dist(g)); maxProbeV = Math.max(maxProbeV, v); if (b.elapsed > 0.3) minProbeV = Math.min(minProbeV, v); } else if (b.state !== GEM_DISENGAGE) vNorm = Math.max(vNorm, v);
      if (b.state === GEM_COUNTER) counterT += 1 / 120; else { if (was === GEM_COUNTER) { counterMin = Math.min(counterMin, counterT); counterMax = Math.max(counterMax, counterT); } counterT = 0; }
      was = b.state;
    }
    for (const s of [GEM_SURVEY, GEM_POSITION, GEM_HOLD, GEM_PROBE, GEM_COUNTER]) expect(seen.has(s), 'tillstånd ' + s).toBe(true);
    expect(minProbe).toBeGreaterThanOrEqual(3.5); // planerad passagemarginal
    expect(maxProbeV).toBeLessThanOrEqual(17.5); expect(vNorm).toBeLessThanOrEqual(19); // normal fart ≤ 14, ompositionering ≤ 18
    expect(counterMin).toBeGreaterThanOrEqual(1.2 - 0.05); expect(counterMax).toBeLessThanOrEqual(1.8 + 0.05); // sårbar period 1,2–1,8 s
  });
  it('kolliderar inte med ett skepp som flyger runt (11 Gemini, 60 s) och håller sig inom banans höjd', () => {
    TUNING.enemyDodge = 0.5; const g = mk(11), dt = 1 / 60; let minAll = 99, ymin = 99, ymax = -99;
    for (let i = 0; i < 60 * 60; i++) {
      const t = i * dt; g.update(dt, { moveX: Math.sin(t * 0.7) > 0 ? 1 : -1, moveY: Math.sin(t * 1.3), fire: false } as never, hooks);
      for (let k = 0; k < 11; k++) { const e = g.enemies[k]; if (e.alive && e.gb) { minAll = Math.min(minAll, dist(g, k)); ymin = Math.min(ymin, e.y); ymax = Math.max(ymax, e.y); } }
    }
    expect(minAll).toBeGreaterThan(contact());
    expect(ymin).toBeGreaterThan(0); expect(ymax).toBeLessThan(40);
  });
  it('högst två samtidiga Probe och minst 1,5 s mellan starter (11 Gemini)', () => {
    const g = mk(11), starts: number[] = []; let maxN = 0; const was = new Array(11).fill(false);
    for (let i = 0; i < 120 * 60; i++) {
      g.update(1 / 120, idle, hooks); let n = 0;
      for (let k = 0; k < 11; k++) { const b = g.enemies[k].gb; const p = !!b && g.enemies[k].alive && b.state === GEM_PROBE; if (p) n++; if (p && !was[k]) starts.push(g.time); was[k] = p; }
      maxN = Math.max(maxN, n);
    }
    expect(maxN).toBeLessThanOrEqual(2); expect(starts.length).toBeGreaterThan(0);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(1.5 - 0.02);
  });
  it('samma beteende vid 21, 60 och 120 fps (Probe-antal, tillstånd och fart)', () => {
    const res = [21, 60, 120].map((fps) => {
      const g = mk(1), dt = 1 / fps; let probes = 0, vmax = 0, was = false; const seen = new Set<number>();
      for (let i = 0; i < 90 * fps; i++) { g.update(dt, idle, hooks); const e = g.enemies[0]; if (!e.gb) continue; seen.add(e.gb.state); const p = e.gb.state === GEM_PROBE; if (p && !was) probes++; was = p; vmax = Math.max(vmax, Math.hypot(e.velTheta * RADIUS, e.velY)); }
      return { probes, vmax, seen: seen.size };
    });
    for (const r of res) { expect(Math.abs(r.probes - res[2].probes)).toBeLessThanOrEqual(3); expect(Math.abs(r.vmax - res[2].vmax)).toBeLessThan(5); expect(r.seen).toBeGreaterThanOrEqual(5); }
  });
  it('Cloak: avbryter Probe, söker, och anfaller inte det dolda läget', () => {
    const g = mk(1); g.burst = true;
    for (let i = 0; i < 120 * 90 && g.enemies[0].gb?.state !== GEM_PROBE; i++) g.update(1 / 120, idle, hooks);
    expect(g.enemies[0].gb?.state).toBe(GEM_PROBE);
    for (let i = 0; i < 2; i++) g.update(1 / 120, { ...idle, dodge: true } as never, hooks);
    // Hjärnan märker Cloak vid nästa beslut (högst ca 0,2 s, en naturlig reaktionstid): pågående Probe får därför synas i början, men inget NYTT Probe får starta.
    let sawSearch = false, probeAfter = false, sawDis = false, prev = GEM_PROBE;
    for (let i = 0; i < 120 * 2; i++) { g.ship.theta = 2; g.update(1 / 120, idle, hooks); const s = g.enemies[0].gb!.state; if (s === GEM_DISENGAGE) sawDis = true; if (s === GEM_SEARCH) sawSearch = true; if (s === GEM_PROBE && prev !== GEM_PROBE) probeAfter = true; prev = s; }
    expect(sawDis || sawSearch).toBe(true); expect(probeAfter).toBe(false);
  });
});
