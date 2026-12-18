import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { Coordinator, W_ENF } from '../../src/coordinator';
import { resetTuning } from '../../src/tuning';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
const withSeed = <T,>(seed: number, fn: () => T): T => { const old = Math.random; let s = seed >>> 0; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { return fn(); } finally { Math.random = old; } };

describe('Coordinator: reservationer och budget (enhet)', () => {
  it('kapacitet efter antal levande: 1–3 → 1, 4–6 → 2, 7–11 → 3', () => {
    const c = new Coordinator(20);
    for (const [n, cap] of [[1, 1], [3, 1], [4, 2], [6, 2], [7, 3], [11, 3]]) { c.frame(n, 0); expect(c.cap, String(n)).toBe(cap); }
  });
  it('atomiska reservationer i samma bildruta: den andra ser den första', () => {
    const c = new Coordinator(20); c.frame(4, 0); // cap 2
    expect(c.canStart(0, 1, W_ENF, false)).toBe(true); c.reserve();
    expect(c.canStart(1, 1, W_ENF, false)).toBe(true); c.reserve();
    expect(c.canStart(2, 1, W_ENF, false)).toBe(false);
  });
  it('reservation som inte hålls frigörs nästa bildruta (död, respawn, avbrott, Cloak)', () => {
    const c = new Coordinator(20); c.frame(4, 0); c.reserve(); c.reserve();
    c.frame(4, 0); expect(c.used).toBe(2); c.hold(); // en fortsätter ladda, den andra har dött/avbrutits
    c.frame(4, 0); expect(c.used).toBe(1);
    c.frame(4, 0); expect(c.used).toBe(0);
  });
  it('reset nollställer', () => { const c = new Coordinator(20); c.frame(4, 0); c.reserve(); c.reset(); c.frame(4, 0); expect(c.used).toBe(0); });
  it('gemensam Cryo-regel blockerar nya reservationer men inte luftlasten som redan finns', () => {
    const c = new Coordinator(20); c.frame(4, 0); expect(c.canStart(0, 1, W_ENF, true)).toBe(false); expect(c.canStart(0, 1, W_ENF, false)).toBe(true);
  });
  it('luftlasten är skild från reservationer: för hög last nekar, en låg gör det inte, och reserverad kapacitet dubbelräknas inte', () => {
    const c = new Coordinator(20); c.frame(4, 3.6); expect(c.canStart(0, 1, W_ENF, false)).toBe(false); // 3,6 + 0,7 > 4
    c.frame(4, 1.0); expect(c.canStart(0, 1, W_ENF, false)).toBe(true); c.reserve(); expect(c.air).toBe(1.0);
  });
  it('rättvisa: sista platsen går till den som väntat längst, men ingen blockerar för alltid', () => {
    const c = new Coordinator(20); c.frame(1, 0); c.reserve(); // cap 1, upptagen
    expect(c.canStart(5, 10, 1, false)).toBe(false); // 5 väntar sedan t=10
    c.frame(1, 0); c.frame(1, 0); // platsen blir ledig
    c.frame(1, 0);
    expect(c.canStart(7, 10.6, 1, false)).toBe(false); // 7 kommer senare men 5 har väntat 0,6 s
    expect(c.canStart(5, 10.6, 1, false)).toBe(true);
    // efter 2,5 s upphör förtur
    const d = new Coordinator(20); d.frame(1, 0); d.reserve(); d.canStart(5, 10, 1, false); d.frame(1, 0); d.frame(1, 0);
    expect(d.canStart(7, 13, 1, false)).toBe(true);
  });
});

describe('Coordinator i Mixed Enemy Test Arena', () => {
  const run = (mix: EnemyKind[], seed: number, on: boolean, secs = 90) => withSeed(seed, () => {
    let starts = 0, shots = 0, maxUsed = 0, maxAir = 0, simult = 0;
    const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() { shots++; }, enforcerCharge() { starts++; }, hunterCharge() { starts++; }, geminiCharge() { starts++; }, interceptorWarn() { starts++; }, hit() {} } as unknown as Hooks;
    resetTuning();
    const g = new Game(mix.length, true); g.setMix(mix); g.coord.enabled = on; g.ship.shield = 99;
    for (let i = 0; i < secs * 60; i++) {
      const t = i / 60;
      g.update(1 / 60, { moveX: Math.sin(t * 0.5) > 0 ? 1 : -1, moveY: Math.sin(t * 1.1), fire: false } as never, hooks);
      maxUsed = Math.max(maxUsed, g.coord.used); maxAir = Math.max(maxAir, g.coord.air);
      if (g.coord.used > g.coord.cap) simult++;
    }
    return { starts, shots, maxUsed, maxAir, cap: g.coord.cap, airCap: g.coord.airCap, simult };
  });
  it('fyra fiender (1/1/1/1): aldrig fler samtidiga reservationer än kapaciteten, ingen total passivitet', () => {
    for (const seed of [1, 2, 3]) {
      const on = run(['skold', 'spets', 'tvilling', 'fat'], seed, true), off = run(['skold', 'spets', 'tvilling', 'fat'], seed, false);
      const msg = `frö ${seed}: på ${JSON.stringify(on)} av ${JSON.stringify(off)}`;
      expect(on.simult, msg).toBe(0); expect(on.maxUsed, msg).toBeLessThanOrEqual(on.cap);
      expect(on.starts, msg).toBeGreaterThanOrEqual(Math.floor(off.starts * 0.6)); // total offensiv aktivitet får inte sjunka väsentligt
    }
  }, 120000);
  it('elva fiender (3/3/2/3): kapacitet 3, luftlasten inom taket, aktiviteten bevaras', () => {
    const mix: EnemyKind[] = [...Array(3).fill('skold'), ...Array(3).fill('spets'), ...Array(2).fill('tvilling'), ...Array(3).fill('fat')];
    for (const seed of [1, 2]) {
      const on = run(mix, seed, true), off = run(mix, seed, false);
      const msg = `frö ${seed}: på ${JSON.stringify(on)} av ${JSON.stringify(off)}`;
      expect(on.simult, msg).toBe(0); expect(on.maxUsed, msg).toBeLessThanOrEqual(3);
      expect(on.starts, msg).toBeGreaterThanOrEqual(Math.floor(off.starts * 0.6));
    }
  }, 180000);
});
