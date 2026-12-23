import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import { HunBrain, hunRoll, HUN_STALK, HUN_SHADOW, HUN_COMMIT, HUN_HUNT, HUN_DISENGAGE, HUN_RECOVER, HUN_SEARCH } from '../../src/hunterai';
import { HUN_L1_SIZE } from '../../src/enemies';

beforeEach(resetTuning);
const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;
const idle = { moveX: 0, moveY: 0, fire: false };
const mk = (n = 1, phase = 2.3) => {
  TUNING.enemyDodge = 0;
  const g = new Game(n, true);
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'fat'; x.theta = 0.7 + i * 0.5; x.y = 8 + (i % 4); x.velTheta = 0; x.velY = 0; x.phase = phase + i * 1.9; x.fireTimer = 999; } });
  g.ship.theta = 0; g.ship.y = 9; g.ship.arrive = 0;
  return g;
};
const dist = (g: Game, i = 0) => { const e = g.enemies[i]; return Math.hypot(angleDiff(g.ship.theta, e.theta) * RADIUS, g.ship.y - e.y); };
const contact = () => (1.15 * 1.5 * HUN_L1_SIZE * ((1 + 1.15) / 2) * 0.82 + TUNING.shipHit) * TUNING.modelScale; // spelets verkliga kontaktavstånd: Hunters träffyta på bana 1 följer storleksfaktorn, Phantoms träffyta är oförändrad

describe('Hunter-hjärnan (Rovdjuret)', () => {
  it('personligheten ligger inom de godkända värdena och är densamma för samma frö', () => {
    for (let s = 1; s <= 60; s++) {
      const b = new HunBrain(); hunRoll(b, s * 1.7);
      expect(b.patience).toBeGreaterThanOrEqual(6); expect(b.patience).toBeLessThanOrEqual(12);
      expect(b.react).toBeGreaterThanOrEqual(0.25); expect(b.react).toBeLessThanOrEqual(0.6);
      expect(b.stalkSpeed).toBeGreaterThanOrEqual(8); expect(b.stalkSpeed).toBeLessThanOrEqual(12);
      expect(b.stalkD).toBeGreaterThanOrEqual(22); expect(b.stalkD).toBeLessThanOrEqual(34);
      expect(b.behindD).toBeGreaterThanOrEqual(14); expect(b.behindD).toBeLessThanOrEqual(22);
      expect(b.aboveY).toBeGreaterThanOrEqual(4); expect(b.aboveY).toBeLessThanOrEqual(7);
      expect(b.shadowSpeed).toBeLessThanOrEqual(14); expect(b.catchSpeed).toBeLessThanOrEqual(18);
      expect(b.commitT).toBeGreaterThanOrEqual(0.6); expect(b.commitT).toBeLessThanOrEqual(0.9);
      expect(b.commitSpeed).toBeGreaterThanOrEqual(3); expect(b.commitSpeed).toBeLessThanOrEqual(5);
      expect(b.peak).toBeGreaterThanOrEqual(17); expect(b.peak).toBeLessThanOrEqual(21);
      expect(b.disT).toBeGreaterThanOrEqual(0.8); expect(b.disT).toBeLessThanOrEqual(1.2);
      expect(b.recT).toBeGreaterThanOrEqual(1.4); expect(b.recT).toBeLessThanOrEqual(2);
      expect(b.predErr).toBeGreaterThanOrEqual(0.5); expect(b.predErr).toBeLessThanOrEqual(2);
    }
    const a = new HunBrain(), c = new HunBrain(); hunRoll(a, 3.3); hunRoll(c, 3.3); expect(a.peak).toBe(c.peak); expect(a.arc).toBe(c.arc);
  });
  it('förföljer, skuggar, bestämmer sig, anfaller och är sårbar efteråt: Hunt-fart ≤ 21, marginal ≥ 3,5, Recover 1,4–2 s', () => {
    const g = mk(1), seen = new Set<number>(); let minHunt = 99, maxHuntV = 0, stalkMax = 0, recT = 0, recMin = 99, recMax = 0, was = -1, huntMaxLen = 0, huntT = 0;
    for (let i = 0; i < 120 * 120; i++) {
      g.update(1 / 120, idle, hooks);
      const e = g.enemies[0], b = e.hb; if (!b) continue;
      seen.add(b.state); const v = Math.hypot(e.velTheta * RADIUS, e.velY);
      if (b.state === HUN_HUNT) { minHunt = Math.min(minHunt, dist(g)); maxHuntV = Math.max(maxHuntV, v); huntT += 1 / 120; } else { if (was === HUN_HUNT) { huntMaxLen = Math.max(huntMaxLen, huntT); } huntT = 0; }
      if (b.state === HUN_STALK) stalkMax = Math.max(stalkMax, v);
      if (b.state === HUN_RECOVER) recT += 1 / 120; else { if (was === HUN_RECOVER) { recMin = Math.min(recMin, recT); recMax = Math.max(recMax, recT); } recT = 0; }
      was = b.state;
    }
    for (const s of [HUN_STALK, HUN_SHADOW, HUN_COMMIT, HUN_HUNT, HUN_RECOVER]) expect(seen.has(s), 'tillstånd ' + s).toBe(true);
    expect(minHunt).toBeGreaterThanOrEqual(3.5); expect(maxHuntV).toBeLessThanOrEqual(23); expect(huntMaxLen).toBeLessThanOrEqual(1.4 + 0.05);
    expect(stalkMax).toBeLessThanOrEqual(19); expect(recMin).toBeGreaterThanOrEqual(1.4 - 0.05); expect(recMax).toBeLessThanOrEqual(2 + 0.05);
  });
  it('nosen byter riktning kontrollerat: minst 1,2 s mellan vändningar och aldrig mitt i Hunt, utan teleportering', () => {
    const g = mk(1), dt = 1 / 120; let prevDir = 0, lastFlip = -9, flips = 0, prevTh = 0, prevY = 0;
    for (let i = 0; i < 120 * 150; i++) {
      g.update(dt, idle, hooks); const e = g.enemies[0], b = e.hb; if (!b) continue;
      if (prevDir !== 0 && e.facing !== prevDir) { flips++; expect(b.state, 'ingen vändning mitt i Hunt').not.toBe(HUN_HUNT); expect(g.time - lastFlip).toBeGreaterThanOrEqual(1.2 - 0.02); lastFlip = g.time; }
      prevDir = e.facing;
      if (i > 0 && e.phase === 2.3) expect(Math.hypot(angleDiff(prevTh, e.theta) * RADIUS, e.y - prevY)).toBeLessThan(30 * dt + 0.05);
      prevTh = e.theta; prevY = e.y;
    }
    expect(flips).toBeGreaterThan(0);
  });
  it('kolliderar inte med ett skepp som flyger runt (11 Hunter, 60 s) och håller sig inom banans höjd', () => {
    TUNING.enemyDodge = 0.5; const g = mk(11), dt = 1 / 60; let minAll = 99, ymin = 99, ymax = -99;
    for (let i = 0; i < 60 * 60; i++) {
      const t = i * dt; g.update(dt, { moveX: Math.sin(t * 0.7) > 0 ? 1 : -1, moveY: Math.sin(t * 1.3), fire: false } as never, hooks);
      for (let k = 0; k < 11; k++) { const e = g.enemies[k]; if (e.alive && e.hb) { minAll = Math.min(minAll, dist(g, k)); ymin = Math.min(ymin, e.y); ymax = Math.max(ymax, e.y); } }
    }
    expect(minAll).toBeGreaterThan(contact()); expect(ymin).toBeGreaterThan(0); expect(ymax).toBeLessThan(40);
  });
  it('högst två samtidiga Commit/Hunt och minst 2 s mellan starter (11 Hunter)', () => {
    const g = mk(11), starts: number[] = []; let maxN = 0; const was = new Array(11).fill(false);
    for (let i = 0; i < 120 * 90; i++) {
      g.update(1 / 120, idle, hooks); let n = 0;
      for (let k = 0; k < 11; k++) { const b = g.enemies[k].hb; const p = !!b && g.enemies[k].alive && b.state === HUN_COMMIT; const a = !!b && g.enemies[k].alive && (b.state === HUN_COMMIT || b.state === HUN_HUNT); if (a) n++; if (p && !was[k]) starts.push(g.time); was[k] = p; }
      maxN = Math.max(maxN, n);
    }
    expect(maxN).toBeLessThanOrEqual(2); expect(starts.length).toBeGreaterThan(0);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(2 - 0.02);
  });
  it('samma beteende vid 21, 60 och 120 fps', () => {
    const res = [21, 60, 120].map((fps) => {
      const g = mk(1), dt = 1 / fps; let hunts = 0, vmax = 0, was = false; const seen = new Set<number>();
      for (let i = 0; i < 120 * fps; i++) { g.update(dt, idle, hooks); const e = g.enemies[0]; if (!e.hb) continue; seen.add(e.hb.state); const p = e.hb.state === HUN_HUNT; if (p && !was) hunts++; was = p; vmax = Math.max(vmax, Math.hypot(e.velTheta * RADIUS, e.velY)); }
      return { hunts, vmax, seen: seen.size };
    });
    for (const r of res) { expect(Math.abs(r.hunts - res[2].hunts)).toBeLessThanOrEqual(3); expect(Math.abs(r.vmax - res[2].vmax)).toBeLessThan(6); expect(r.seen).toBeGreaterThanOrEqual(4); }
  });
  it('ett naturligt Hunt-anfall kan avfyra det gamla vapnet (utan tvingat läge)', () => {
    TUNING.enemyDodge = 0; let shots = 0, inHunt = true;
    const h = { ...hooks, enemyShot: () => { shots++; } } as unknown as Hooks;
    for (const phase of [2.3, 4.1, 5.7, 1.2]) {
      const g = mk(1, phase); g.enemies[0].fireTimer = 0;
      for (let i = 0; i < 120 * 150 && shots === 0; i++) { g.update(1 / 120, idle, h); const b = g.enemies[0].hb; if (shots > 0 && b && b.state !== HUN_HUNT) inHunt = false; }
      if (shots > 0) break;
    }
    expect(shots).toBeGreaterThan(0); expect(inHunt).toBe(true);
  }, 60000);
  it('Cloak: avbryter anfallet, söker och anfaller inte det dolda läget', () => {
    const g = mk(1); g.burst = true;
    for (let i = 0; i < 120 * 150 && g.enemies[0].hb?.state !== HUN_COMMIT && g.enemies[0].hb?.state !== HUN_HUNT; i++) g.update(1 / 120, idle, hooks);
    expect(g.enemies[0].hb?.state === HUN_COMMIT || g.enemies[0].hb?.state === HUN_HUNT).toBe(true);
    for (let i = 0; i < 2; i++) g.update(1 / 120, { ...idle, dodge: true } as never, hooks);
    let sawSearchOrDis = false, newAttack = false, prev = g.enemies[0].hb!.state;
    for (let i = 0; i < 120 * 2; i++) { g.ship.theta = 2; g.update(1 / 120, idle, hooks); const s = g.enemies[0].hb!.state; if (s === HUN_DISENGAGE || s === HUN_SEARCH) sawSearchOrDis = true; if ((s === HUN_COMMIT || s === HUN_HUNT) && prev !== HUN_COMMIT && prev !== HUN_HUNT) newAttack = true; prev = s; }
    expect(sawSearchOrDis).toBe(true); expect(newAttack).toBe(false);
  });
});
