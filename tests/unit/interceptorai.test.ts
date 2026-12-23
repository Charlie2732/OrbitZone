import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import { INT_STRIKE, INT_RECOVER, INT_SEARCH, INT_BREAK } from '../../src/interceptorai';
import { INT_L1_SIZE } from '../../src/enemies';

beforeEach(resetTuning);
const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;
const idle = { moveX: 0, moveY: 0, fire: false };
const mk = (n = 1, phase = 2.3) => {
  TUNING.enemyDodge = 0; // deterministiskt (väjningen är slumpad)
  const g = new Game(n, true);
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'spets'; x.theta = (0.7 + i * 0.5) ; x.y = 8 + i; x.velTheta = 0; x.velY = 0; x.phase = phase + i * 1.9; x.fireTimer = 999; } });
  g.ship.theta = 0; g.ship.y = 9;
  return g;
};
/** Kör 40 s med givet bildfrekvens; mäter anfall, högsta fart under Strike och minsta avstånd till skeppet under Strike. */
const sim = (fps: number, n = 1) => {
  const g = mk(n), dt = 1 / fps; let strikes = 0, vmax = 0, minD = 99, inStrike = false; const dts = new Array(n).fill(false);
  for (let i = 0; i < 40 * fps; i++) {
    g.update(dt, idle, hooks);
    for (let k = 0; k < n; k++) {
      const e = g.enemies[k]; if (!e.ib) continue;
      const s = e.ib.state === INT_STRIKE;
      if (s && !dts[k]) strikes++; dts[k] = s;
      if (s) { vmax = Math.max(vmax, Math.hypot(e.velTheta * RADIUS, e.velY)); minD = Math.min(minD, Math.hypot(angleDiff(g.ship.theta, e.theta) * RADIUS, g.ship.y - e.y)); }
    }
    inStrike = inStrike || strikes > 0;
  }
  return { strikes, vmax, minD };
};

describe('Interceptor-hjärnan', () => {
  it('gör anfall med Strike-fart 20–25 u/s och passerar alltid med marginal (aldrig rakt in i spelaren)', () => {
    const r = sim(120);
    expect(r.strikes).toBeGreaterThanOrEqual(2);
    expect(r.vmax).toBeGreaterThan(17); expect(r.vmax).toBeLessThan(27);
    expect(r.minD).toBeGreaterThan(3.5); // kontaktradien är ca 2,1 enheter; en naturlig förbiflygning ligger klart utanför den
  });
  it('kolliderar inte med ett skepp som flyger runt (ingen självmordsfiende): inga kontakter och säkert avstånd i alla tillstånd', () => {
    TUNING.enemyDodge = 0.5; const g = mk(11), dt = 1 / 60; let minAll = 99;
    const contact = (0.85 * 1.5 * INT_L1_SIZE * ((1 + 1.15) / 2) * 0.82 + TUNING.shipHit) * TUNING.modelScale; // spelets verkliga kontaktavstånd: Interceptors träffyta på bana 1 följer storleksfaktorn, Phantoms träffyta är oförändrad
    for (let i = 0; i < 60 * 60; i++) {
      const t = i * dt; g.update(dt, { moveX: Math.sin(t * 0.7) > 0 ? 1 : -1, moveY: Math.sin(t * 1.3), fire: false } as never, hooks);
      for (const e of g.enemies) if (e.alive && e.ib) minAll = Math.min(minAll, Math.hypot(angleDiff(g.ship.theta, e.theta) * RADIUS, g.ship.y - e.y));
    }
    expect(minAll).toBeGreaterThan(contact); // aldrig inom kontaktradien
  });
  it('beter sig likadant vid 21, 60 och 120 fps (ingen bildfrekvensberoende mekanik)', () => {
    const a = sim(21), b = sim(60), c = sim(120);
    for (const r of [a, b, c]) { expect(r.strikes).toBeGreaterThanOrEqual(2); expect(r.vmax).toBeLessThan(27); expect(r.minD).toBeGreaterThan(1.8); }
    expect(Math.abs(a.strikes - c.strikes)).toBeLessThanOrEqual(2); expect(Math.abs(b.strikes - c.strikes)).toBeLessThanOrEqual(2);
    expect(Math.abs(a.vmax - c.vmax)).toBeLessThan(3);
  });
  it('högst två samtidiga anfall och minst 1,2 s mellan nya anfall (11 Interceptors)', () => {
    const g = mk(11), dt = 1 / 60; let maxAtt = 0, last = -9, prev = new Array(11).fill(0);
    for (let i = 0; i < 60 * 40; i++) {
      g.update(dt, idle, hooks); let att = 0;
      g.enemies.forEach((e, k) => { if (e.ib && (e.ib.state === 1 || e.ib.state === 2)) att++; if (e.ib && e.ib.state === 1 && prev[k] !== 1) { expect(g.time - last).toBeGreaterThanOrEqual(1.2 - 0.02); last = g.time; } prev[k] = e.ib?.state ?? 0; });
      maxAtt = Math.max(maxAtt, att);
    }
    expect(maxAtt).toBeLessThanOrEqual(2);
  });
  it('har Recover efter hårda avbrott, utan väjning', () => {
    TUNING.enemyDodge = 1; const g = mk(1); let rec = 0;
    for (let i = 0; i < 120 * 40; i++) { g.update(1 / 120, idle, hooks); const e = g.enemies[0]; if (e.ib?.state === INT_RECOVER) { rec++; expect(e.dodgeTime).toBe(0); } }
    expect(rec).toBeGreaterThan(60);
  });
  it('Cloak: avbryter anfallet och söker, och anfaller inte det dolda läget', () => {
    const g = mk(1); g.burst = true;
    for (let i = 0; i < 120 * 60 && g.enemies[0].ib?.state !== INT_STRIKE; i++) g.update(1 / 120, idle, hooks);
    expect(g.enemies[0].ib?.state).toBe(INT_STRIKE);
    for (let i = 0; i < 2; i++) g.update(1 / 120, { ...idle, dodge: true } as never, hooks);
    let sawBreak = false, sawStrikeAfter = false;
    for (let i = 0; i < 120 * 1; i++) { g.ship.theta = 2; g.update(1 / 120, idle, hooks); const s = g.enemies[0].ib!.state; if (s === INT_BREAK) sawBreak = true; else if (sawBreak && s === INT_STRIKE) sawStrikeAfter = true; if (g.ship.dodgeLeft <= 0.02) break; }
    expect(sawBreak || g.enemies[0].ib!.state === INT_SEARCH).toBe(true);
    expect(sawStrikeAfter).toBe(false);
  });
});
