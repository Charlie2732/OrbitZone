// Energy Shield (bana 1:s boss): aktivering (intensiv beskjutning), faser och tider, vila, absorption (hela tefatet inklusive ögat), specialvapen genom skölden,
// bossen rör sig och använder Plasma Beam, Plasma Burst och Tractor Beam medan skölden är aktiv, släckning vid Ambush och Repulsor Wave, Phantom, rättvisa fönster.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { Boss, bossShape } from '../../src/boss';
import { Boss1Brain, type Observation } from '../../src/boss1movement';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';
import * as S from '../../src/boss1shield';

const DT = 1 / 120;
const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {} } as unknown as Hooks & { deaths: number }; return h; };
const mv = (x = 0, y = 0, dodge = false, bomb = false): Input => ({ moveX: x, moveY: y, fire: false, fireDir: 1, dodge, bomb });
beforeEach(() => { resetTuning(); TUNING.boss1Ambush = 0; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Repulsor = 0; });

describe('Energy Shield: ren logik', () => {
  it('nivåkurvan: växer under förvarningen, full under absorptionen, löses upp under upplösningen', () => {
    expect(S.shieldLevel(S.SH_OFF, 1, 0.5, 0.6)).toBe(0); expect(S.shieldLevel(S.SH_WARN, 0, 0.5, 0.6)).toBe(0); expect(S.shieldLevel(S.SH_WARN, 0.5, 0.5, 0.6)).toBeCloseTo(1, 6);
    expect(S.shieldLevel(S.SH_ON, 1, 0.5, 0.6)).toBe(1); expect(S.shieldLevel(S.SH_FADE, 0, 0.5, 0.6)).toBe(1); expect(S.shieldLevel(S.SH_FADE, 0.6, 0.5, 0.6)).toBe(0);
    let prev = -1; for (let t = 0; t <= 0.5; t += 0.01) { const v = S.shieldLevel(S.SH_WARN, t, 0.5, 0.6); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });
  it('skölden absorberar bara under den aktiva fasen', () => {
    expect(S.shieldAbsorbs(true, S.SH_ON)).toBe(true);
    for (const ph of [S.SH_OFF, S.SH_WARN, S.SH_FADE]) expect(S.shieldAbsorbs(true, ph)).toBe(false);
    expect(S.shieldAbsorbs(false, S.SH_ON)).toBe(false);
  });
});

const mkO = (o: Partial<Observation> = {}): Observation => ({ theta: 0, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6, ...o });
const mkB = (theta: number, y = 10): Boss => { const b = new Boss(); b.active = true; b.theta = theta; b.y = y; b.ringTimer = 99; return b; };
/** Hjärnan med skeppet stilla på avståndet dist; träffar (som tagit skada) läggs på bossen var hitEvery:e sekund. */
function run(opts: { dist?: number; hitEvery: number; secs: number; seed?: number; first?: number; vis?: (t: number) => boolean; hook?: (t: number, b: Boss, br: Boss1Brain) => void }): { started: number; b: Boss; br: Boss1Brain } {
  const br = new Boss1Brain(opts.seed ?? 1); br.shCool = opts.first ?? 0;
  const b = mkB(0, 10), o = mkO({ theta: -(opts.dist ?? 18) / R, y: 10 }); let started = -1, next = 0;
  for (let i = 0; i < opts.secs * 120; i++) {
    const t = i * DT; o.visible = opts.vis ? opts.vis(t) : true;
    if (opts.hitEvery > 0 && t >= next) { b.hitsTaken++; next = t + opts.hitEvery; }
    opts.hook?.(t, b, br); br.step(DT, DT, b, o, []); if (b.shield && started < 0) started = t;
  }
  return { started, b, br };
}

describe('Energy Shield: aktivering', () => {
  it('startar vid intensiv beskjutning (6 träffar inom 2 s), men inte före första vilan (10 s)', () => {
    let n = 0; for (let seed = 1; seed <= 12; seed++) if (run({ hitEvery: 0.25, secs: 14, seed }).started >= 0) n++;
    expect(n).toBeGreaterThanOrEqual(11);
    expect(run({ hitEvery: 0.25, secs: 9.5, first: 10 }).started).toBe(-1);
    expect(run({ hitEvery: 0.25, secs: 14, first: 10 }).started).toBeGreaterThanOrEqual(10);
  });
  it('för få träffar (för utspridda) startar inte', () => { for (let seed = 1; seed <= 8; seed++) expect(run({ hitEvery: 0.5, secs: 40, seed }).started).toBe(-1); }); // 4 träffar per 2 s
  it('ingen beskjutning alls: ingen sköld', () => { expect(run({ hitEvery: 0, secs: 40 }).started).toBe(-1); });
  it('osynlig (Phantom): ingen start, och en påbörjad förvarning avbryts utan att skölden blir aktiv', () => {
    expect(run({ hitEvery: 0.25, secs: 20, vis: (t) => t < 0.2 || t > 30 }).started).toBe(-1);
    let ons = 0, aborted = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let hide = -1, on = false;
      run({ hitEvery: 0.25, secs: 15, seed, vis: (t) => !(hide >= 0 && t >= hide), hook: (t, b) => { if (b.shield && hide < 0) hide = t + 0.1; if (b.shieldPhase === S.SH_ON) on = true; } });
      if (on) ons++; else aborted++;
    }
    expect(ons).toBe(0); expect(aborted).toBe(10);
  });
  it('av med boss1Shield = 0', () => { TUNING.boss1Shield = 0; expect(run({ hitEvery: 0.2, secs: 20 }).started).toBe(-1); });
  it('absorberade skott räknas aldrig mot nästa sköld: träffräknaren nollställs vid start', () => {
    const r = run({ hitEvery: 0, secs: 0.1 }); r.br.forceShield = true; const b = r.b; let i = 0;
    for (; i < 120 * 6; i++) r.br.step(DT, DT, b, mkO({ theta: -18 / R }), []);
    expect(b.shield).toBe(false); expect(r.br.shCool).toBeGreaterThan(0);
  });
});

describe('Energy Shield: faser, tider, vila', () => {
  it('förvarning 0,5 s, aktiv 3,0 s, upplösning 0,6 s, sedan vila 12 s (och 85 % i fas 3; den gamla arg-flaggan är ersatt av bossfaserna)', () => {
    for (const rage of [false, true]) {
      const br = new Boss1Brain(2); br.forceShield = true; const b = mkB(0, 10), o = mkO({ theta: -18 / R }); if (rage) { b.maxHp = 100; b.hp = 20; } // fas 3 (under 35 % HP)
      const at: Record<number, number> = {}; let end = -1, cool = 0;
      for (let i = 0; i < 120 * 8; i++) {
        br.step(DT, DT, b, o, []); const t = i * DT;
        if (b.shield && at[b.shieldPhase] === undefined) at[b.shieldPhase] = t;
        if (!b.shield && at[S.SH_WARN] !== undefined && end < 0) { end = t; cool = br.shCool; }
      }
      expect(at[S.SH_ON] - at[S.SH_WARN]).toBeCloseTo(0.5, 1); expect(at[S.SH_FADE] - at[S.SH_ON]).toBeCloseTo(3, 1); expect(end - at[S.SH_FADE]).toBeCloseTo(0.6, 1);
      expect(cool).toBeCloseTo(rage ? 12 * 0.85 : 12, 0);
    }
  });
  it('skölden är aldrig permanent: i ett långt slag med ständig eld är den på högst ca 3,6 av 15,6 s och det finns minst 12 s fria fönster', () => {
    const starts: number[] = [], ends: number[] = []; let was = false;
    run({ hitEvery: 0.2, secs: 120, first: 0, hook: (t, b) => { if (b.shield && !was) starts.push(t); if (!b.shield && was) ends.push(t); was = b.shield; } });
    expect(starts.length).toBeGreaterThanOrEqual(5);
    for (let k = 1; k < starts.length; k++) expect(starts[k] - ends[k - 1]).toBeGreaterThan(12 - 0.3);
    const on = ends.reduce((a, e, k) => a + (e - starts[k]), 0); expect(on / 120).toBeLessThan(0.24);
  });
  it('värdena går att ändra i tuning', () => {
    TUNING.boss1ShieldTime = 1; TUNING.boss1ShieldWarn = 0.3; TUNING.boss1ShieldFade = 0.4; TUNING.boss1ShieldCool = 5;
    const br = new Boss1Brain(2); br.forceShield = true; const b = mkB(0, 10), o = mkO({ theta: -18 / R }); const at: Record<number, number> = {}; let end = -1;
    for (let i = 0; i < 120 * 6; i++) { br.step(DT, DT, b, o, []); const t = i * DT; if (b.shield && at[b.shieldPhase] === undefined) at[b.shieldPhase] = t; if (!b.shield && at[S.SH_WARN] !== undefined && end < 0) end = t; }
    expect(at[S.SH_ON] - at[S.SH_WARN]).toBeCloseTo(0.3, 1); expect(at[S.SH_FADE] - at[S.SH_ON]).toBeCloseTo(1, 1); expect(end - at[S.SH_FADE]).toBeCloseTo(0.4, 1); expect(br.shCool).toBeGreaterThan(0);
  });
});

function setup(seed = 1, shipY = 9) {
  const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.ship.theta = 0; g.ship.y = shipY; g.invincible = true;
  g.startBoss(h);
  let t = 0; while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(), h); t += DT; if (t > 60) throw new Error('entrén klar aldrig'); }
  g.enemyBullets.forEach((e) => { e.alive = false; }); g.ship.velY = 0; g.ship.velTheta = 0;
  return { g, h, b: g.boss };
}
type G = ReturnType<typeof setup>;
const toPhase = (s: G, ph: number): void => { s.g.brain.forceShield = true; let k = 0; while (!(s.b.shield && s.b.shieldPhase === ph) && k++ < 120 * 12) { s.g.update(DT, mv(), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); } };
/** Lägger ett skott på avståndet fromX (enh) från bossens mitt, i riktning mot den, och kör några ticks; returnerar bossens HP-förlust, och om skottet dog. */
function shot(s: G, ex = 7, ey = 0, eye = false): { dmg: number; hits: number } {
  const hp0 = s.b.hp, n0 = s.b.shieldHitN, sh = bossShape(), dir = angleDiff(s.g.ship.theta, s.b.theta) >= 0 ? 1 : -1;
  const bu = s.g.bullets.find((x) => !x.alive)!; bu.alive = true; bu.pierce = false; bu.dmg = 1; bu.life = 1; bu.velTheta = (TUNING.bulletSpeed / R) * (ex > 0 ? -1 : 1);
  bu.theta = s.b.theta + (eye ? dir * sh.eyeDx : ex) / R + (eye ? dir * 3 / R : 0); bu.y = s.b.y + (eye ? sh.eyeDy : ey); if (eye) bu.velTheta = -dir * (TUNING.bulletSpeed / R);
  for (let i = 0; i < 40; i++) s.g.update(DT, mv(), s.h);
  return { dmg: hp0 - s.b.hp, hits: s.b.shieldHitN - n0 };
}

describe('Energy Shield: absorption', () => {
  it('under den aktiva fasen tas skottet emot (ingen skada), före och efter går det igenom och skadar', () => {
    const s = setup(1); s.g.ship.theta = s.b.theta + 14 / R; s.g.ship.y = s.b.y; s.b.hp = s.b.maxHp = 1e6;
    const before = shot(s, 9); expect(before.dmg).toBeGreaterThan(0); expect(before.hits).toBe(0);
    toPhase(s, S.SH_WARN); const warn = shot(s, 9); expect(warn.dmg).toBeGreaterThan(0); // förvarningen absorberar inte
    toPhase(s, S.SH_ON); s.g.ship.theta = s.b.theta + 14 / R; const on = shot(s, 9); expect(on.dmg).toBe(0); expect(on.hits).toBe(1);
    toPhase(s, S.SH_FADE); const fade = shot(s, 9); expect(fade.dmg).toBeGreaterThan(0);
    let k = 0; while (s.b.shield && k++ < 1000) s.g.update(DT, mv(), s.h); const after = shot(s, 9); expect(after.dmg).toBeGreaterThan(0);
  });
  it('skyddar hela tefatet, även den svaga punkten (ögat): ögonträff ger ingen skada under skölden', () => {
    const s = setup(1); s.g.ship.theta = s.b.theta + 14 / R; s.b.hp = s.b.maxHp = 1e6;
    toPhase(s, S.SH_ON); const hp0 = s.b.hp; let hits = 0;
    for (const [ex, ey] of [[5, 0], [-5, 0], [0, 3], [0, -3], [4, 2], [-4, -2]]) { const r = shot(s, ex, ey); hits += r.hits; }
    const e = shot(s, 0, 0, true); hits += e.hits;
    expect(s.b.hp).toBe(hp0); expect(hits).toBeGreaterThanOrEqual(6);
  });
  it('varje absorberat skott ger en träffpunkt (för energivågen) nära skalet, relativt bossens mitt', () => {
    const s = setup(1); s.g.ship.theta = s.b.theta + 14 / R; s.b.hp = s.b.maxHp = 1e6; toPhase(s, S.SH_ON); const n0 = s.b.shieldHitN; const r = shot(s, 9, 1.0);
    expect(r.hits).toBe(1); const k = (n0 & 7) * 2; expect(Math.abs(s.b.shieldHit[k])).toBeLessThan(bossShape().rx + S.SHIELD_PAD + 1.5); expect(Math.abs(s.b.shieldHit[k])).toBeGreaterThan(3);
  });
  it('specialvapnen penetrerar: bomben skadar bossen även under aktiv sköld', () => {
    const s = setup(1); s.b.hp = s.b.maxHp = 1e6; toPhase(s, S.SH_ON); s.g.bombs = 3; s.g.ship.theta = s.b.theta + 6 / R; s.g.ship.y = s.b.y + 6; const hp0 = s.b.hp;
    s.g.update(DT, mv(0, 0, false, true), s.h); for (let i = 0; i < 240; i++) s.g.update(DT, mv(), s.h);
    expect(s.b.shield || s.b.shieldPhase >= 0).toBe(true); expect(s.b.hp).toBeLessThan(hp0);
  });
  it('en ny boss nollställer skölden och träffpunkterna', () => {
    const s = setup(1); toPhase(s, S.SH_ON); s.g.startBoss(s.h);
    expect(s.b.shield).toBe(false); expect(s.b.shieldPhase).toBe(0); expect(s.b.shieldLevel).toBe(0); expect(s.b.shieldHitN).toBe(0);
  });
});

describe('Energy Shield: samspel med bossens övriga rörelser och förmågor', () => {
  it('bossen rör sig naturligt medan skölden är aktiv (byter läge och plats)', () => {
    let moved = 0, modes = new Set<string>();
    for (let seed = 1; seed <= 4; seed++) {
      const s = setup(seed); toPhase(s, S.SH_ON); const th0 = s.b.theta; let t = 0; const seen = new Set<string>();
      while (s.b.shieldPhase === S.SH_ON && t < 3) { s.g.update(DT, mv(Math.sin(t * 2)), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); seen.add(s.g.brain.mode); t += DT; }
      moved += Math.abs(angleDiff(s.b.theta, th0)) * R; for (const m of seen) modes.add(m);
    }
    expect(moved).toBeGreaterThan(8); expect(modes.size).toBeGreaterThanOrEqual(2);
  });
  it('Plasma Beam, Plasma Burst och Tractor Beam kan användas medan skölden är aktiv (och släcker den inte)', () => {
    for (const k of ['plasma', 'burst', 'tractor'] as const) {
      TUNING.boss1Plasma = 1; TUNING.boss1Burst = 1; TUNING.boss1Tractor = 1; TUNING.boss1PlasmaCool = 99; TUNING.boss1BurstCool = 99; TUNING.boss1TractorCool = 99;
      let ok = 0;
      for (let seed = 1; seed <= 6 && ok === 0; seed++) {
        const s = setup(seed); s.g.brain.plasmaCool = 99; s.g.brain.burstCool = 99; s.g.brain.tractorCool = 99; s.g.ship.y = 7; toPhase(s, S.SH_ON);
        if (k === 'plasma') s.g.brain.forcePlasma = true; else if (k === 'burst') s.g.brain.forceBurst = true; else s.g.brain.forceTractor = true;
        let t = 0, seen = false, off = false; const flag = (): boolean => (k === 'plasma' ? s.b.plasma : k === 'burst' ? s.b.burst : s.b.tractor);
        while (s.b.shieldPhase === S.SH_ON && t < 2.8) { s.g.update(DT, mv(), s.h); s.g.enemyBullets.forEach((e) => { if (e.kind !== 'burst') e.alive = false; }); if (flag()) { seen = true; if (!s.b.shield || s.b.shieldPhase !== S.SH_ON) off = true; } t += DT; }
        if (seen && !off) ok++;
      }
      expect(ok, k).toBeGreaterThan(0);
    }
  });
  it('skölden släcks (löses upp) när bossen går till Hyperspeed Ambush, och startar inte under en attack', () => {
    TUNING.boss1Ambush = 1; const s = setup(1); toPhase(s, S.SH_ON); s.g.brain.forceAmbush = true; let k = 0, saw = false;
    while (k++ < 120 * 6) { s.g.update(DT, mv(), s.h); if (s.b.ambush) { saw = true; for (let i = 0; i < 3; i++) s.g.update(DT, mv(), s.h); expect(s.b.shieldPhase === S.SH_FADE || !s.b.shield).toBe(true); break; } }
    expect(saw).toBe(true);
    const t = setup(2); t.g.brain.forceAmbush = true; k = 0; while (!t.b.ambush && k++ < 120 * 8) t.g.update(DT, mv(), t.h);
    t.g.brain.forceShield = true; for (let i = 0; i < 120; i++) { t.g.update(DT, mv(), t.h); if (t.b.ambush) expect(t.b.shield).toBe(false); }
  });
  it('skölden släcks när bossen släpper Repulsor Wave, och startar inte under den', () => {
    TUNING.boss1Repulsor = 1; const s = setup(1); toPhase(s, S.SH_ON); s.g.brain.forceRepulsor = true; let k = 0, saw = false;
    while (k++ < 120 * 6) { s.g.update(DT, mv(), s.h); if (s.b.repulsor) { saw = true; for (let i = 0; i < 3; i++) s.g.update(DT, mv(), s.h); expect(s.b.shieldPhase === S.SH_FADE || !s.b.shield).toBe(true); break; } }
    expect(saw).toBe(true);
    const t = setup(2); t.g.brain.forceRepulsor = true; k = 0; while (!t.b.repulsor && k++ < 120 * 8) t.g.update(DT, mv(), t.h);
    t.g.brain.forceShield = true; for (let i = 0; i < 120; i++) { t.g.update(DT, mv(), t.h); if (t.b.repulsor) expect(t.b.shield).toBe(false); }
  });
  it('rättvist fönster: efter sköldens upplösning tar bossen skada igen och den tänds inte om inom vilan', () => {
    const s = setup(1); s.g.ship.theta = s.b.theta + 14 / R; s.b.hp = s.b.maxHp = 1e6; toPhase(s, S.SH_FADE); let k = 0; while (s.b.shield && k++ < 1000) s.g.update(DT, mv(), s.h);
    for (let n = 0; n < 6; n++) { const r = shot(s, 9); expect(r.dmg).toBeGreaterThan(0); expect(s.b.shield).toBe(false); }
  });
});
