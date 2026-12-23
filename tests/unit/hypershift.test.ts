import { describe, it, expect, beforeEach } from 'vitest';
import { Game, HYPER_TIME, HYPER_COOL, HYPER_SLOW, CLOAK_TIME, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';

beforeEach(resetTuning);
const DT = 1 / 120;
const withSeed = <T>(seed: number, fn: () => T): T => { const orig = Math.random; let s = seed >>> 0; Math.random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { return fn(); } finally { Math.random = orig; } };
const mkHooks = () => { const ev: string[] = [], shots: { k: string; t: number }[] = [], charge: number[] = []; const r = { ev, shots, charge, real: 0 }; const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { shots.push({ k, t: r.real }); }, enforcerCharge() { charge.push(r.real); }, hypershift(w: string) { ev.push(w); } } as unknown as Hooks; return { r, h }; };
/** Bana 1, skeppet stilla och klart, inga fiender om inte 'kind' anges. */
const mk = (kind?: 'skold' | 'fat' | 'tvilling' | 'spets', n = 1) => {
  TUNING.enemyDodge = 0; const g = new Game(Math.max(1, n), true);
  g.enemies.forEach((x, i) => { x.alive = !!kind && i < n; if (x.alive) { x.kind = kind!; x.theta = 0.55 + i * 0.12; x.y = 9 + i * 2; x.velTheta = 0; x.velY = 0; x.phase = 1.7 + i * 2.1; } });
  g.ship.theta = 0; g.ship.y = 9; g.ship.arrive = 0; g.introHold = 0; g.hyperOn = true;
  return g;
};
const idle = () => ({ moveX: 0, moveY: 0, fire: false }) as never;
const run = (g: Game, h: Hooks, s: number, input: () => never = idle, each?: () => void) => { for (let i = 0; i < Math.round(s / DT); i++) { g.update(DT, input(), h); each?.(); } };
const bullet = (g: Game, theta: number) => { const b = g.enemyBullets.find((x) => !x.alive)!; b.alive = true; b.kind = 'tung'; b.theta = theta; b.y = 9; b.velTheta = 0.05; b.velY = 0; b.life = 30; b.age = 0; b.turn = 0; return b; };

describe('Hypershift (gameplay, dev-provläge)', () => {
  it('förlopp: 4 s aktiv, 30 s uppladdning som börjar efter den aktiva fasen, en händelse per tillstånd och ingen återaktivering däremellan', () => {
    const g = mk(), { r, h } = mkHooks();
    g.hyperAsk = true; run(g, h, 0.1); expect(r.ev).toEqual(['on']); expect(g.hyperT).toBeGreaterThan(HYPER_TIME - 0.2);
    g.hyperAsk = true; run(g, h, 1); expect(r.ev).toEqual(['on']); // aktiv: nytt tryck gör ingenting
    run(g, h, HYPER_TIME - 1.1 + 0.05); expect(r.ev).toEqual(['on', 'off']); expect(g.hyperT).toBe(0); expect(g.hyperCool).toBeGreaterThan(HYPER_COOL - 0.2);
    g.hyperAsk = true; run(g, h, 10); expect(r.ev).toEqual(['on', 'off']); expect(g.hyperCool).toBeGreaterThan(HYPER_COOL - 10.3); // uppladdning: nytt tryck gör ingenting och förlänger inget
    run(g, h, HYPER_COOL - 10 - 0.2); expect(r.ev).toEqual(['on', 'off']);
    run(g, h, 0.4); expect(r.ev).toEqual(['on', 'off', 'ready']);
    run(g, h, 5); expect(r.ev).toEqual(['on', 'off', 'ready']); // redo sägs en gång
    g.hyperAsk = true; run(g, h, 0.1); expect(r.ev).toEqual(['on', 'off', 'ready', 'on']); // och går att aktivera igen
  });
  it('redan avfyrade fiendeskott går i 30 % fart och åldras i samma takt; efteråt mjuk återgång till exakt normal fart', () => {
    const g = mk(), { h } = mkHooks(), b = bullet(g, 2);
    let a = b.theta; run(g, h, 1); const normal = b.theta - a; expect(normal).toBeCloseTo(0.05, 4);
    g.hyperAsk = true; run(g, h, 1); // inbromsningen hinner klart
    expect(g.hyperK).toBe(HYPER_SLOW);
    a = b.theta; const life = b.life; run(g, h, 1); expect((b.theta - a) / normal).toBeCloseTo(HYPER_SLOW, 3); expect(life - b.life).toBeCloseTo(HYPER_SLOW, 3);
    run(g, h, HYPER_TIME - 2 + 0.02); // slut
    let prev = g.hyperK, maxStep = 0; run(g, h, 2.5, idle, () => { expect(g.hyperK).toBeGreaterThanOrEqual(prev); maxStep = Math.max(maxStep, g.hyperK - prev); prev = g.hyperK; });
    expect(maxStep).toBeLessThan(0.03); expect(g.hyperK).toBe(1); // inga ryck, och tillbaka på exakt 1
    a = b.theta; run(g, h, 1); expect(b.theta - a).toBeCloseTo(normal, 6);
  });
  it('Phantom, dina skott och spelets klocka är opåverkade; timeScale rörs inte', () => {
    const fly = (hyper: boolean) => { const g = mk(), { h } = mkHooks(); if (hyper) g.hyperAsk = true; run(g, h, 0.5); const t0 = g.ship.theta, time0 = g.time; let shotMove = 0; run(g, h, 1.5, () => ({ moveX: 1, moveY: 0.5, fire: true, fireDir: 1 }) as never); const pb = g.bullets.find((x) => x.alive); if (pb) { const p = pb.theta; g.update(DT, idle(), h); shotMove = pb.theta - p; } return { dx: g.ship.theta - t0, y: g.ship.y, time: g.time - time0, shotMove, ts: g.timeScale, cool: g.ship.fireCooldown }; };
    const a = fly(false), b = fly(true);
    expect(b.dx).toBeCloseTo(a.dx, 9); expect(b.y).toBeCloseTo(a.y, 9); expect(b.time).toBeCloseTo(a.time, 9); expect(b.ts).toBe(1);
    expect(a.shotMove).not.toBe(0); expect(b.shotMove).toBeCloseTo(a.shotMove, 9); expect(b.cool).toBeCloseTo(a.cool, 9);
  });
  it('fiendernas rörelse och attacker bromsas: en Enforcers laddning (0,7–0,9 s) tar ca 3,3 gånger så lång verklig tid, och den rör sig ca 30 % så långt', () => {
    for (const seed of [1, 2, 3]) {
      const chargeTime = (hyper: boolean) => withSeed(seed, () => { const g = mk('skold'), { r, h } = mkHooks(); let c = -1, f = -1; for (let i = 0; i < 120 * 40 && f < 0; i++) { r.real = i * DT; g.update(DT, idle(), h); if (c < 0 && r.charge.length) { c = r.real; if (hyper) g.hyperAsk = true; } if (c >= 0 && r.shots.length) f = r.shots[0].t; } return { c, w: f - c }; });
      const a = chargeTime(false), b = chargeTime(true);
      expect(a.c).toBeGreaterThan(0); expect(a.w).toBeGreaterThanOrEqual(0.7 - 0.03); expect(a.w).toBeLessThanOrEqual(0.9 + 0.03);
      expect(b.c).toBeCloseTo(a.c, 6); // samma förlopp fram till aktiveringen
      expect(b.w / a.w).toBeGreaterThan(2.8); expect(b.w / a.w).toBeLessThan(1 / HYPER_SLOW + 0.05);
    }
    {
      const path = (hyper: boolean) => withSeed(5, () => { const g = mk('fat', 3), { h } = mkHooks(); run(g, h, 2); if (hyper) g.hyperAsk = true; run(g, h, 0.8); let d = 0; const p = g.enemies.slice(0, 3).map((e) => [e.theta, e.y]); run(g, h, 2, idle, () => g.enemies.slice(0, 3).forEach((e, i) => { d += Math.hypot((e.theta - p[i][0]) * 60, e.y - p[i][1]); p[i][0] = e.theta; p[i][1] = e.y; })); return d; });
      const a = path(false), b = path(true); expect(a).toBeGreaterThan(5); expect(b / a).toBeGreaterThan(0.15); expect(b / a).toBeLessThan(0.5);
    }
  });
  it('inga uppsamlade attacker: skotten per verklig tid efter avslutet är inte fler än utan Hypershift, och aldrig två skott från samma Enforcer tätare än nedkylningen', () => {
    for (const seed of [1, 2]) {
      const count = (hyper: boolean) => withSeed(seed, () => { const g = mk('skold'), { r, h } = mkHooks(); for (let i = 0; i < 120 * 60; i++) { r.real = i * DT; if (hyper && i === 120 * 8) g.hyperAsk = true; g.update(DT, idle(), h); } return r.shots.map((s) => s.t); });
      const a = count(false), b = count(true);
      expect(b.length).toBeLessThanOrEqual(a.length); expect(b.length).toBeGreaterThan(0);
      for (let i = 1; i < b.length; i++) expect(b[i] - b[i - 1]).toBeGreaterThanOrEqual(3 - 0.05); // Enforcers personliga nedkylning är minst 3 s
    }
  });
  it('avstängt läge är exakt det vanliga spelet, och påslaget men oanvänt ändrar ingenting', () => {
    const trace = (on: boolean) => withSeed(9, () => { const g = mk('spets', 3), { r, h } = mkHooks(); g.hyperOn = on; if (!on) g.hyperAsk = true; let s = 0; for (let i = 0; i < 120 * 20; i++) { r.real = i * DT; g.update(DT, idle(), h); for (const e of g.enemies) if (e.alive) s += e.theta * 3 + e.y; } return { s, n: r.shots.length, ev: r.ev.length, k: g.hyperK }; });
    const a = trace(false), b = trace(true);
    expect(a.ev).toBe(0); expect(a.k).toBe(1); expect(b.s).toBe(a.s); expect(b.n).toBe(a.n);
  });
  it('bossar: under bosskamp nekas aktiveringen utan att något förbrukas, och fiendernas tidsfaktor står kvar på 1', () => {
    const g = mk(), { r, h } = mkHooks(), b = bullet(g, 2);
    g.boss.active = true; g.hyperAsk = true; const a = b.theta; run(g, h, 1);
    expect(r.ev).toEqual([]); expect(g.hyperT).toBe(0); expect(g.hyperCool).toBe(0); expect(g.hyperK).toBe(1); expect(b.theta - a).toBeCloseTo(0.05, 4);
    g.boss.active = false; g.hyperAsk = true; run(g, h, 0.05); expect(r.ev).toEqual(['on']); // direkt tillgänglig efter bossen: ingen uppladdning förbrukades
  });
  it('slow motion (Perfect Stealth) samtidigt: fiendeskotten går med den långsammaste av de två faktorerna, inte produkten', () => {
    const g = mk(), { h } = mkHooks();
    g.hyperAsk = true; run(g, h, 1.5); expect(g.hyperK).toBeCloseTo(0.3, 2);
    for (const [ts, want] of [[0.5, 0.3], [0.2, 0.1]] as const) { // 0,5: skottbromsen ger 0,34, Hypershift 0,30 är långsammast; 0,2: skottbromsen 0,10 är långsammast
      g.timeScale = ts; const b = bullet(g, 2), a0 = b.theta; for (let i = 0; i < 30; i++) g.update(DT * ts, idle(), h); // 0,5 s verklig tid
      expect((b.theta - a0) / (0.05 * 30 * DT)).toBeCloseTo(want, 2); b.alive = false;
    }
    g.timeScale = 1;
  });
  it('död avslutar den aktiva fasen och startar uppladdningen; ny bana nollställer allt', () => {
    const g = mk(), { r, h } = mkHooks();
    g.hyperAsk = true; run(g, h, 1); g.ship.alive = false; run(g, h, 0.05);
    expect(r.ev).toEqual(['on', 'off']); expect(g.hyperT).toBe(0); expect(g.hyperCool).toBeGreaterThan(HYPER_COOL - 0.2);
    g.hyperAsk = true; run(g, h, 0.1); expect(r.ev).toEqual(['on', 'off']);
    g.startLevel(1); expect(g.hyperT).toBe(0); expect(g.hyperCool).toBe(0); expect(g.hyperK).toBe(1); expect(g.hyperAsk).toBe(false);
  });
  it('Stealth räknas i vanlig takt under Hypershift (7 s), och Hypershift räknas i vanlig takt under Stealth', () => {
    const g = mk(), { h } = mkHooks(); g.burst = true;
    g.hyperAsk = true; g.update(DT, { moveX: 0, moveY: 0, fire: false, dodge: true } as never, h);
    expect(g.ship.dodgeLeft).toBeGreaterThan(CLOAK_TIME - 0.1); run(g, h, 2);
    expect(g.ship.dodgeLeft).toBeCloseTo(CLOAK_TIME - 2, 1); expect(g.hyperT).toBeCloseTo(HYPER_TIME - 2, 1);
  });
});
