// Plasma Burst (bana 1:s boss): framförhållning per skott, nåbarhet, mönstrens öppningar, val, Phantom, inga samtidiga attacker, rättvisa för alla skepp.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, wrapAngle } from '../../src/world';
import * as U from '../../src/boss1burst';

const DT = 1 / 120;
const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {} } as unknown as Hooks & { deaths: number }; return h; };
const mv = (x: number, y = 0, dodge = false): Input => ({ moveX: x, moveY: y, fire: false, fireDir: x >= 0 ? 1 : -1, dodge });
beforeEach(() => { resetTuning(); TUNING.boss1Ambush = 0; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Tactics = 0; }); // mönstren mäts i den gamla framför-geometrin; de taktiska platserna har egna tester

const still = (theta: number, y: number): U.ShipBelief => ({ theta, y, vt: 0, vy: 0, at: 0, ay: 0 });
const aim = (): U.Aim => ({ vx: 0, vy: 0, t: 0, dx: 0, dy: 0, dist: 0 });
const VT = 16 / R, VY = 11.5;

describe('Plasma Burst: framförhållning och nåbarhet', () => {
  it('mot ett stillastående mål går skottet rakt mot det, och flygtiden är avstånd / fart', () => {
    const a = aim(); expect(U.interceptShot(0, 9, still(14 / R, 9), 0.25, 20, VT, VY, 4.2, 17, a)).toBe(true);
    expect(a.t).toBeCloseTo(14 / 20, 2); expect(a.vx).toBeCloseTo(20, 1); expect(a.vy).toBeCloseTo(0, 1);
  });
  it('mot ett mål i rörelse möter skottet målets förväntade plats (framför det), åt båda hållen', () => {
    for (const dir of [1, -1]) {
      const a = aim(), s = { ...still((dir * 12) / R, 9), vt: (dir * 8) / R }; // flyger bort 8 enh/s
      expect(U.interceptShot(0, 9, s, 0.25, 20, VT, VY, 4.2, 17, a)).toBe(true);
      expect(Math.sign(a.dx)).toBe(dir); expect(Math.abs(a.dx)).toBeGreaterThan(12 + 8 * a.t * 0.9); expect(Math.hypot(a.dx, a.dy) / 20).toBeCloseTo(a.t, 1);
    }
  });
  it('lodrät fart räknas in (höjden leds), och accelerationen ger mer än jämn fart', () => {
    const a = aim(), b = aim();
    expect(U.interceptShot(0, 9, { ...still(14 / R, 9), vy: 6 }, 0.25, 20, VT, VY, 4.2, 17, a)).toBe(true); expect(a.dy).toBeGreaterThan(3);
    U.interceptShot(0, 9, { ...still(14 / R, 9), vy: 4, ay: 20 }, 0.25, 20, VT, VY, 4.2, 17, b); expect(b.dy).toBeGreaterThan(U.interceptShot(0, 9, { ...still(14 / R, 9), vy: 4 }, 0.25, 20, VT, VY, 4.2, 17, a) ? a.dy : 0);
  });
  it('skjuter inte mot ett mål som skottet inte hinner ikapp (full fart rakt bort med långsamma skott), men hinner ikapp med snabba', () => {
    const s = { ...still(14 / R, 9), vt: VT }, a = aim();
    expect(U.interceptShot(0, 9, s, 0.25, 13, VT, VY, 4.2, 17, a)).toBe(false);
    expect(U.interceptShot(0, 9, { ...s, vt: 8 / R }, 0.25, 20, VT, VY, 4.2, 17, a)).toBe(true);
  });
  it('för nära mål ger inget skott', () => { expect(U.interceptShot(0, 9, still(1.5 / R, 9), 0.25, 20, VT, VY, 4.2, 17, aim())).toBe(false); });
});

describe('Plasma Burst: öppningar i mönstren', () => {
  const clear = (U.BURST_R + 0.6) * 1.2;
  it('solfjädern: minst FAN_GAP mellan skotten vid din plats och en verklig öppning mellan dem', () => {
    for (const D of [8.5, 10, 12, 16, 22, 30]) {
      const L = U.fanLayout(D); expect(L.n).toBeGreaterThanOrEqual(3);
      expect(D * 2 * Math.sin(L.step / 2)).toBeGreaterThanOrEqual(U.FAN_GAP * 0.97); // avståndet mellan två skott vid mötespunkten
      expect(D * L.step - 2 * clear).toBeGreaterThanOrEqual(U.BURST_OPEN_MIN - 0.05);
    }
    expect(U.fanLayout(5).n).toBe(0); expect(U.fanLayout(30).n).toBe(5); expect(U.fanLayout(9).n).toBe(3);
    expect(U.fanOffsets(5)).toEqual([-2, -1, 0, 1, 2]); expect(U.fanOffsets(3)).toEqual([-1, 0, 1]);
  });
  it('gardinen: fyra linjer, en lucka bredare än skeppet på den sida med mest plats, och den når en verklig öppning', () => {
    for (const y of [6, 8, 10, 12, 14, 16]) {
      const c = U.curtainLines(y, 4.2, 17, clear); expect(c).not.toBeNull(); if (!c) continue;
      expect(c.ys.length).toBe(U.CURTAIN_LINES - 1); expect(c.free).toBeGreaterThanOrEqual(U.BURST_OPEN_MIN);
      expect(c.ys.some((v) => Math.abs(v - y) < 1e-9)).toBe(true); // en linje går genom dig: du måste flytta dig
      expect(c.ys.some((v) => Math.abs(v - c.gapY) < 1e-9)).toBe(false); // luckan är tom
    }
  });
  it('gardinen väljer bort sidan utan plats: nära taket ligger luckan nedåt, nära marken uppåt', () => {
    const hi = U.curtainLines(16.5, 4.2, 17, clear), lo = U.curtainLines(4.8, 4.2, 17, clear);
    expect(hi && hi.gapY < 16.5).toBe(true); expect(lo && lo.gapY > 4.8).toBe(true);
  });
});

type Kind = 'plain' | 'raptor' | 'skepp2';
function setup(kind: Kind = 'plain', y = 9, offs = 14, seed = 1) {
  const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.ship.theta = 0; g.ship.y = y;
  if (kind === 'raptor') g.raptor = true; if (kind === 'skepp2') g.skepp2 = true;
  g.startBoss(h);
  let t = 0; while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(0), h); t += DT; if (t > 60) throw new Error('entrén klar aldrig'); }
  g.ship.theta = wrapAngle(g.boss.theta + offs / R); g.ship.y = y; g.ship.velY = 0; g.ship.velTheta = 0; g.ship.facing = -1; g.enemyBullets.forEach((e) => { e.alive = false; }); g.brain.forgetShip(); // bossen ligger framför skeppets nos (som den gör i spelet)
  return { g, h, b: g.boss };
}
type S = ReturnType<typeof setup>;
const burstsAlive = (s: S): number => s.g.enemyBullets.filter((e) => e.alive && e.kind === 'burst').length;
/** Tvingar fram en Burst med mönstret pat; kör (skeppet står still) tills skotten avfyrats; returnerar sekunder sedan avfyrningen började via ctl(t). */
function fire(s: S, pat: number, ctl: (t: number) => Input = () => mv(0), maxS = 8): { fired: boolean; peak: number } {
  s.g.brain.forceBurst = true; s.g.brain.forcePattern = pat; let t0 = -1, peak = 0, fired = false;
  for (let i = 0; i < maxS * 120; i++) {
    const t = t0 < 0 ? 0 : i * DT - t0;
    s.g.update(DT, t0 < 0 ? mv(0) : ctl(t), s.h); peak = Math.max(peak, burstsAlive(s));
    if (t0 < 0 && s.b.burst && s.b.burstPhase >= U.BU_FIRE) { t0 = i * DT; fired = true; }
    if (t0 >= 0 && !s.b.burst && burstsAlive(s) === 0) break;
    if (s.h.deaths > 0) break;
  }
  return { fired, peak };
}

describe('Plasma Burst: attackerna', () => {
  it('förvarning 0,55 s utan skott, sedan skott av typen burst i spelets vanliga pool', () => {
    const s = setup(); s.g.brain.forceBurst = true; s.g.brain.forcePattern = U.BP_FAN; let warnT = 0, shotsInWarn = 0;
    for (let i = 0; i < 1200 && !(s.b.burst && s.b.burstPhase >= U.BU_FIRE); i++) { s.g.update(DT, mv(0), s.h); if (s.b.burst && s.b.burstPhase === U.BU_WARN) { warnT += DT; shotsInWarn += burstsAlive(s); } }
    expect(s.b.burst).toBe(true); expect(warnT).toBeGreaterThan(U.BURST_WARN - 0.05); expect(warnT).toBeLessThan(U.BURST_WARN + 0.1); expect(shotsInWarn).toBe(0);
    s.g.update(DT, mv(0), s.h); expect(s.g.enemyBullets.some((e) => e.alive && e.kind === 'burst')).toBe(true);
  });
  it('salva: fyra skott i rad med ca 0,12 s emellan, fart 20 x boss1BurstSpeed, var och en riktad individuellt', () => {
    const s = setup(); const at: number[] = []; s.g.brain.forceBurst = true; s.g.brain.forcePattern = U.BP_SALVO; let n = 0;
    for (let i = 0; i < 2400; i++) { s.g.update(DT, mv(0), s.h); const c = burstsAlive(s); if (c > n) { at.push(i * DT); n = c; } if (s.b.burstPhase === U.BU_RECOVER) break; }
    expect(n).toBe(U.SALVO_N); for (let k = 1; k < at.length; k++) expect(at[k] - at[k - 1]).toBeGreaterThan(U.BURST_SALVO_GAP - 0.02);
    const v = s.g.enemyBullets.find((e) => e.alive && e.kind === 'burst'); expect(v).toBeTruthy(); if (v) expect(Math.hypot(v.velTheta * R, v.velY)).toBeCloseTo(20 * TUNING.boss1BurstSpeed, 0);
  });
  it('solfjäder: 3–5 skott samtidigt; gardin: fyra skott i en vägg', () => {
    const a = setup(); const ra = fire(a, U.BP_FAN, () => mv(0), 9); expect(ra.fired).toBe(true); expect(ra.peak).toBeGreaterThanOrEqual(3); expect(ra.peak).toBeLessThanOrEqual(5);
    const b = setup(); const r = fire(b, U.BP_CURTAIN, () => mv(0, 1), 9); expect(r.fired).toBe(true); expect(r.peak).toBe(U.CURTAIN_LINES - 1);
  });
  it('en stillastående spelare träffas av varje mönster (de är dödliga enligt de vanliga reglerna)', () => {
    for (const pat of [U.BP_SALVO, U.BP_FAN, U.BP_CURTAIN]) { const s = setup('plain', 9, 14); fire(s, pat, () => mv(0), 12); expect(s.h.deaths).toBeGreaterThan(0); }
  });
  it('skölden och oskadbarhet skyddar enligt de vanliga reglerna', () => {
    const s = setup(); (s.g as unknown as { invincible: boolean }).invincible = true; fire(s, U.BP_SALVO, () => mv(0), 12); expect(s.h.deaths).toBe(0);
  });
  it('bossen rör sig under attacken: den står inte still under förvarning och avfyrning', () => {
    const s = setup('plain', 9, 14); let moved = 0, seen = false; s.g.brain.forceBurst = true; s.g.brain.forcePattern = U.BP_SALVO;
    for (let i = 0; i < 3000 && !(seen && !s.b.burst); i++) { s.g.update(DT, mv(0), s.h); if (s.b.burst) { seen = true; moved = Math.max(moved, Math.abs(s.b.velT) + Math.abs(s.b.velY)); } }
    expect(moved).toBeGreaterThan(0.5);
  });
});

describe('Plasma Burst: Phantom, val och samspel', () => {
  it('Phantom: osynlig under förvarningen avbryter attacken utan skott, och bossen siktar inte mot din verkliga plats', () => {
    const s = setup(); s.g.burst = true; s.g.brain.forceBurst = true; s.g.brain.forcePattern = U.BP_SALVO; let t0 = -1, shots = 0;
    let coolAfter = 0;
    for (let i = 0; i < 2400; i++) { const t = t0 < 0 ? 0 : i * DT - t0; const was = s.b.burst; s.g.update(DT, mv(0, 0, t >= 0.15 && t < 0.2), s.h); shots = Math.max(shots, burstsAlive(s)); if (t0 < 0 && s.b.burst) t0 = i * DT; if (was && !s.b.burst) { coolAfter = s.g.brain.burstCool; break; } }
    expect(shots).toBe(0); expect(s.b.burst).toBe(false); expect(coolAfter).toBeGreaterThan(0.5);
  });
  it('Phantom: redan avfyrade skott fortsätter i sina riktningar när du blir osynlig', () => {
    const s = setup(); s.g.burst = true; s.g.brain.forceBurst = true; s.g.brain.forcePattern = U.BP_FAN;
    for (let i = 0; i < 2400 && burstsAlive(s) === 0; i++) s.g.update(DT, mv(0), s.h);
    const b0 = s.g.enemyBullets.filter((e) => e.alive && e.kind === 'burst').map((e) => ({ vt: e.velTheta, vy: e.velY }));
    expect(b0.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < 30; i++) s.g.update(DT, mv(0, 0, true), s.h);
    const b1 = s.g.enemyBullets.filter((e) => e.alive && e.kind === 'burst');
    for (let k = 0; k < b0.length; k++) { expect(b1[k].velTheta).toBe(b0[k].vt); expect(b1[k].velY).toBe(b0[k].vy); }
  });
  it('inga samtidiga attacker: startar inte under Tractor, Ambush eller Plasma Beam, och de startar inte under en Burst', () => {
    TUNING.boss1Plasma = 1;
    const s = setup(); s.g.brain.forceBurst = true; s.g.brain.forcePattern = U.BP_SALVO; s.g.brain.plasmaCool = 0; s.g.brain.forcePlasma = true; let both = 0, plasmaStarted = false, burstStarted = false;
    for (let i = 0; i < 2400; i++) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { if (e.kind !== 'burst') e.alive = false; }); if (s.b.burst && (s.b.plasma || s.b.tractor || s.b.ambush)) both++; if (s.b.plasma) plasmaStarted = true; if (s.b.burst) burstStarted = true; if (s.h.deaths) break; }
    expect(both).toBe(0); expect(plasmaStarted || burstStarted).toBe(true);
  });
  it('avstängd (boss1Burst = 0) skjuter den aldrig, och första gången kommer tidigast efter BURST_FIRST', () => {
    TUNING.boss1Burst = 0; const s = setup(); s.g.brain.forceBurst = true; for (let i = 0; i < 1200; i++) s.g.update(DT, mv(0), s.h); expect(s.b.burst).toBe(false);
    resetTuning(); TUNING.boss1Plasma = 0; const q = setup('plain', 9, 14, 2); expect(q.g.brain.burstCool).toBeGreaterThan(0);
  });
  it('mönstervalet följer beteendet (över flera frön): stilla och lågt = solfjäder, flykt högt upp = gardin, full fart = salva', () => {
    const run = (y: number, vx: number, offs: number): number[] => {
      const out: number[] = [];
      for (let seed = 1; seed <= 10; seed++) {
        const s = setup('plain', y, offs, seed); s.g.brain.forceBurst = true; s.g.brain.burstCool = 0;
        for (let i = 0; i < 2500; i++) { s.g.update(DT, mv(vx), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.burst) { out.push(s.b.burstPattern); break; } }
      }
      return out;
    };
    const n = (a: number[], p: number): number => a.filter((x) => x === p).length;
    const calm = run(8, 0, 12), flee = run(15, 0.5, 16), high = run(15, 0, 14), full = run(12, 1, 16);
    expect(n(calm, U.BP_FAN)).toBeGreaterThanOrEqual(7); expect(n(flee, U.BP_CURTAIN)).toBeGreaterThanOrEqual(7); expect(n(high, U.BP_CURTAIN)).toBeGreaterThanOrEqual(1);
    expect(full.length).toBe(10); expect(n(full, U.BP_SALVO)).toBeGreaterThanOrEqual(7); // full fart bort: bossen anfaller ändå (skotten är snabbare än skeppet)
    expect(new Set([...calm, ...flee, ...high, ...full]).size).toBe(3);
  });
});

describe('Plasma Burst: rättvisa med realistisk reaktionstid (räknat från att skotten avfyrats)', () => {
  const kinds: Kind[] = ['plain', 'raptor', 'skepp2'];
  it('alla skepp klarar solfjädern: flyg ur mittlinjen och stanna i öppningen (åt båda hållen) med 0,25 s reaktion', () => {
    for (const kind of kinds) for (const y of [8, 12]) for (const dy of [1, -1]) {
      const s = setup(kind, y, 14); fire(s, U.BP_FAN, (t) => mv(0, t >= 0.25 && t < 0.5 ? dy : 0), 9); // ur mittlinjen och stopp i öppningen
      expect(s.h.deaths).toBe(0);
    }
  });
  it('alla skepp klarar salvan och gardinen med 0,25 s reaktion (rätt riktning mot luckan)', () => {
    for (const kind of kinds) for (const y of [9, 13]) {
      const a = setup(kind, y, 14); fire(a, U.BP_SALVO, (t) => mv(0, t >= 0.25 && t < 0.6 ? 1 : 0), 9); expect(a.h.deaths).toBe(0);
      let ok = false;
      for (const dy of [1, -1]) { const c = setup(kind, y, 14); fire(c, U.BP_CURTAIN, (t) => mv(0, t >= 0.25 && t < 0.7 ? dy : 0), 9); if (c.h.deaths === 0) ok = true; }
      expect(ok).toBe(true); // luckan är verkligt nåbar för varje skepp
    }
  });
  it('för sen reaktion (efter att skotten nått dig) räddar inte', () => {
    const s = setup('plain', 9, 14); fire(s, U.BP_FAN, (t) => mv(0, t >= 0.9 ? 1 : 0), 9); expect(s.h.deaths).toBeGreaterThan(0);
  });
});

describe('Plasma Burst: ingen fly-taktik (skotten är snabbare än skeppet)', () => {
  it('alla mönster är snabbare än skeppets toppfart, så ingen kan springa ifrån dem', () => {
    for (const v of U.BURST_V) expect(v * TUNING.boss1BurstSpeed).toBeGreaterThan(TUNING.shipSpeedAngular);
  });
  it('mot en spelare som flyger bort i full fart går salvan att nå (förr: nej)', () => {
    const s = { ...still(14 / R, 9), vt: VT }, a = aim();
    for (const k of [0]) expect(U.interceptShot(0, 9, s, 0.25, U.BURST_V[k] * TUNING.boss1BurstSpeed, VT, VY, 4.2, 17, a)).toBe(true);
  });
  it('vilorna ligger i tuning.ts med de godkända värdena (Beam 1,5 s, Burst 2 s, Tractor 16,5 s, Ambush 18 s)', () => {
    expect(TUNING.boss1PlasmaCool).toBeCloseTo(1.5, 6); expect(TUNING.boss1BurstCool).toBeCloseTo(2, 6);
    expect(TUNING.boss1TractorCool).toBeCloseTo(16.5, 6); expect(TUNING.boss1AmbushCool).toBeCloseTo(18, 6);
  });
});
