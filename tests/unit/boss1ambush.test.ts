// Hyperspeed Ambush (bana 1:s boss): tidslinje, rörelse utan teleport, osårbarhetens gränser, rättvis återkomst, Phantom, cooldown, återställning.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';
import * as A from '../../src/boss1ambush';
import * as E from '../../src/boss1entrance';

const DT = 1 / 120;
const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {} }; return h as never; };
const mv = (x: number, y = 0, dodge = false): Input => ({ moveX: x, moveY: y, fire: true, fireDir: x >= 0 ? 1 : -1, dodge });
beforeEach(resetTuning);

/** Startar bossen, väntar tills entrén är klar och tvingar fram en Ambush. */
function setup(seed = 1, phantom = false) {
  const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.ship.theta = 0; g.ship.y = 9; g.startBoss(h);
  if (phantom) g.burst = true;
  let t = 0;
  while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(0), h); t += DT; if (t > 60) throw new Error('entrén klar aldrig'); }
  return { g, h, b: g.boss };
}
function force(s: ReturnType<typeof setup>): void { s.g.brain.forceAmbush = true; s.b.ringTimer = 4; for (let i = 0; i < 2400 && !s.b.ambush; i++) s.g.update(DT, mv(0), s.h); }

describe('Hyperspeed Ambush: konstanter och kurvor', () => {
  it('lokala kopior av entréns konstanter är identiska (ingen import-cykel, men samma värden)', () => {
    expect(A.SLOT_W).toBe(E.SLOT_W); expect(A.SLOT_AMAX).toBe(E.SLOT_AMAX); expect(A.SLOT_VMAX).toBe(E.SLOT_VMAX); expect(A.CLEAR_PUSH).toBe(E.CLEAR_PUSH); expect(A.CLEAR_DY).toBe(E.CLEAR_DY);
  });
  it('tidslinjen är godkänd: 1,1 s laddning, 0,8 s språng, 0,7 s broms, 1,8 s återhämtning', () => {
    expect([A.AMBUSH_CHARGE, A.AMBUSH_SURGE, A.AMBUSH_BRAKE, A.AMBUSH_RECOVER]).toEqual([1.1, 0.8, 0.7, 1.8]);
    expect(TUNING.boss1AmbushV).toBe(170); expect(TUNING.boss1AmbushCool).toBe(18);
  });
  it('bromskurvan börjar på hela sträckan och slutar stilla utan hopp', () => {
    expect(A.brakePos(10, 0)).toBeCloseTo(10, 6); expect(A.brakePos(10, 1)).toBeCloseTo(0, 6);
    let prev = A.brakePos(10, 0);
    for (let k = 1; k <= 100; k++) { const p = A.brakePos(10, k / 100); expect(p).toBeLessThanOrEqual(prev + 1e-9); prev = p; }
    expect(Math.abs(A.brakePos(10, 1) - A.brakePos(10, 0.99))).toBeLessThan(0.01); // nästan stilla vid slutet
  });
  it('visuella kurvor är rena och begränsade: laddning bara i fas 1, chockålder bara i fas 5', () => {
    expect(A.chargeLevel(A.PH_SURGE, 0.5)).toBe(0); expect(A.chargeLevel(A.PH_CHARGE, 1.1)).toBeGreaterThan(A.chargeLevel(A.PH_CHARGE, 0.2));
    expect(A.shockAge(A.PH_RECOVER, 0.3)).toBe(0.3); expect(A.shockAge(A.PH_BRAKE, 0.3)).toBe(-1);
    expect(A.speedLevel(0, 170)).toBe(0); expect(A.speedLevel(170, 170)).toBe(1); expect(A.speedLevel(-170, 170)).toBe(1);
  });
  it('varvets längd lämnar platsen bakom spelaren fri', () => { expect(A.LAP_LENGTH).toBeCloseTo(2 * Math.PI * R - 2 * A.AMBUSH_SLOT, 6); });
});

describe('Hyperspeed Ambush: förloppet i spelet', () => {
  it('tvingad Ambush följer faserna 1→2→3→4→5, tar ca 5,25 s och slutar i vanligt läge', () => {
    const s = setup(); force(s); const seen: number[] = []; let t = 0;
    while (s.b.ambush && t < 12) { if (seen[seen.length - 1] !== s.b.ambushPhase) seen.push(s.b.ambushPhase); s.g.update(DT, mv(0), s.h); t += DT; }
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(t).toBeGreaterThan(4.6); expect(t).toBeLessThan(6.2);
    expect(s.b.ghost).toBe(false); expect(s.g.brain.ambushes).toBe(1);
  });
  it('ingen teleport: bossen rör sig aldrig mer än toppfarten per tick, och accelerationen är begränsad', () => {
    const s = setup(); force(s); let pth = s.b.theta, py = s.b.y, pvx = 0, pvy = 0, maxStep = 0, maxA = 0, i = 0;
    while (s.b.ambush && i < 1500) { s.g.update(DT, mv(0), s.h); const vx = angleDiff(s.b.theta, pth) * R / DT, vy = (s.b.y - py) / DT; maxStep = Math.max(maxStep, Math.hypot(vx, vy) * DT); if (i > 3) maxA = Math.max(maxA, Math.hypot(vx - pvx, vy - pvy) / DT); pvx = vx; pvy = vy; pth = s.b.theta; py = s.b.y; i++; }
    expect(maxStep).toBeLessThan((TUNING.boss1AmbushV * 1.05) * DT); expect(maxA).toBeLessThan(450);
  });
  it('bossen flyger ett helt varv (≈ LAP_LENGTH) och landar på motsatt sida om där den startade', () => {
    const s = setup(); force(s); const th0 = s.b.theta; let dist = 0, pth = th0, i = 0;
    while (s.b.ambush && i < 1500) { s.g.update(DT, mv(0), s.h); dist += Math.abs(angleDiff(s.b.theta, pth)) * R; pth = s.b.theta; i++; }
    expect(dist).toBeGreaterThan(A.LAP_LENGTH * 0.8); expect(dist).toBeLessThan(A.LAP_LENGTH * 1.25);
  });
  it('osårbarhet bara i fas 2–4: sårbar under laddning och återhämtning', () => {
    const s = setup(); force(s); const ghost: Record<number, boolean[]> = {}; let i = 0;
    while (s.b.ambush && i < 1500) { (ghost[s.b.ambushPhase] ??= []).push(s.b.ghost); s.g.update(DT, mv(0), s.h); i++; }
    expect(ghost[1].every((x) => !x)).toBe(true); expect(ghost[5].every((x) => !x)).toBe(true);
    for (const p of [2, 3, 4]) expect(ghost[p].every((x) => x)).toBe(true);
  });
  it('skott skadar inte bossen medan den är spökläge men skadar den i laddningen', () => {
    const s = setup(); force(s); const hp0 = s.b.hp;
    (s.g as any).damageBoss(5, false, s.h);
    expect(s.b.hp).toBeLessThan(hp0); // fas 1: sårbar
    while (s.b.ambushPhase < 2) s.g.update(DT, mv(0), s.h);
    const hp1 = s.b.hp; (s.g as any).damageBoss(5, false, s.h); expect(s.b.hp).toBe(hp1);
  });
  it('ringar och laser är frusna medan manövern pågår (inga samtidiga attacker)', () => {
    const s = setup(); force(s); const r0 = s.b.ringTimer, l0 = s.b.laserTimer; let i = 0;
    while (s.b.ambush && i < 1500) { s.g.update(DT, mv(0), s.h); if (s.b.ambush) { expect(s.b.ringTimer).toBeGreaterThanOrEqual(r0 - 1e-9); expect(s.b.laserTimer).toBeGreaterThanOrEqual(l0 - 1e-9); } i++; }
  });
  it('cooldownen hindrar en ny Ambush direkt efteråt, och sätts till tuning-värdet', () => {
    const s = setup(); force(s); while (s.b.ambush) s.g.update(DT, mv(0), s.h);
    expect(s.g.brain.ambushCool).toBeGreaterThan(TUNING.boss1AmbushCool * 0.6); expect(s.g.brain.ambushCool).toBeLessThanOrEqual(TUNING.boss1AmbushCool);
    let again = false; for (let i = 0; i < 120 * 8; i++) { s.g.update(DT, mv(0), s.h); if (s.b.ambush) again = true; }
    expect(again).toBe(false);
  });
  it('avstängd via tuning: ingen Ambush startar ens när den tvingas på normalt vis', () => {
    TUNING.boss1Ambush = 0; const s = setup(); let any = false;
    for (let i = 0; i < 120 * 40; i++) { s.g.update(DT, mv(0), s.h); if (s.b.ambush) any = true; }
    expect(any).toBe(false);
  });
  it('återställs vid ny boss: inga kvarglömda ambush- eller ghostflaggor', () => {
    const s = setup(); force(s); s.g.startBoss(s.h);
    expect(s.g.boss.ambush).toBe(false); expect(s.g.boss.ghost).toBe(false); expect(s.g.boss.ambushPhase).toBe(0); expect(s.g.bossGhost).toBe(false);
  });
  it('determinism: samma frö ger exakt samma bana', () => {
    const run = () => { const s = setup(7); force(s); const xs: number[] = []; for (let i = 0; i < 600; i++) { s.g.update(DT, mv(0), s.h); xs.push(s.b.theta); } return xs; };
    expect(run()).toEqual(run());
  });
});

describe('Hyperspeed Ambush: rättvisa och säkerhet', () => {
  /** Kör en manöver med en spelarstrategi och returnerar landningsavståndet, antal dödsfall före landningen  . */
  function run(ctl: (t: number, d: number) => Input, opts: { phantom?: boolean; seed?: number; th?: number } = {}) {
    const s = setup(opts.seed ?? 1, opts.phantom); if (opts.th !== undefined) s.g.ship.theta = opts.th;
    force(s); s.g.enemyBullets.forEach((e) => { e.alive = false; }); // ringar som bossen sköt före manövern ingår inte i mätningen
    const d = s.b.ambushDir, deaths0 = s.h.deaths; let tau = 0, land = NaN, i = 0, deathsBefore = 0;
    while (s.b.ambush && i < 2000) {
      s.g.update(DT, tau < A.AMBUSH_CHARGE ? mv(0) : ctl(tau, d), s.h); tau += DT; i++; // under laddningen står bossen still och är solid: att köra in i den är egen krock
      if (s.b.ambushPhase >= 1 && s.b.ambushPhase < 5) deathsBefore = s.h.deaths - deaths0; // dödsfall efter landningen när spelaren själv kör in i den stillastående bossen räknas inte
      if (s.b.ambushPhase === 5 && Number.isNaN(land)) land = Math.abs(angleDiff(s.b.theta, s.g.ship.theta)) * R;
    }
    return { land, deaths: deathsBefore, s };
  }
  const strategies: Record<string, (t: number, d: number) => Input> = {
    still: () => mv(0),
    'full fart bort': (_t, d) => mv(d),
    'full fart mot återkomsten': (_t, d) => mv(-d),
    'ryck var 0,3 s': (t, d) => mv((Math.floor(t / 0.3) % 2 ? 1 : -1) * d),
    'vänder mot återkomsten sent': (t, d) => (t < 3.8 ? mv(d) : mv(-d)),
  };
  for (const [name, ctl] of Object.entries(strategies)) {
    it(`landar bakom spelaren och dödar inte spelaren: ${name}`, () => {
      for (const seed of [1, 2, 3]) { const r = run(ctl, { seed }); expect(r.deaths).toBe(0); expect(r.land).toBeGreaterThan(8); }
    });
  }
  it('sömmen vid theta = π är ingen särskild punkt', () => {
    for (const d of [(_t: number, dd: number) => mv(dd), (_t: number, dd: number) => mv(-dd)]) { const r = run(d, { th: Math.PI - 0.15 }); expect(r.deaths).toBe(0); expect(r.land).toBeGreaterThan(8); }
  });
  it('genomflygning: spelaren 9 enheter framför bossen på samma höjd vid språngets start dör inte', () => {
    const s = setup(); force(s); const d = s.b.ambushDir;
    while (s.b.ambushPhase < 2) s.g.update(DT, mv(0), s.h);
    s.g.ship.theta = s.b.theta + d * (9 / R); s.g.ship.y = s.b.y; const deaths0 = s.h.deaths;
    for (let i = 0; i < 120 * 6 && s.b.ambush; i++) s.g.update(DT, mv(0), s.h);
    expect(s.h.deaths).toBe(deaths0);
  });
  it('respitrutan: landar bossen över skeppet är den ofarlig och oskadbar högst 1,5 s och tar slut när skeppet lämnar lådan', () => {
    expect(A.AMBUSH_GRACE).toBeLessThanOrEqual(1.5);
    const s = setup(); force(s); const d = s.b.ambushDir; let i = 0;
    while (s.b.ambushPhase < 4 && i < 2000) { s.g.update(DT, mv(0), s.h); i++; }
    s.g.ship.theta = s.b.theta + d * (1 / R); s.g.ship.y = s.b.y; // tvinga fram en överlappning vid landningen
    const deaths0 = s.h.deaths; let graceMax = 0, j = 0;
    while (s.b.ambush && j < 2000) { s.g.update(DT, mv(0), s.h); graceMax = Math.max(graceMax, (s.g as any).ambushGraceT); j++; }
    expect(s.h.deaths).toBe(deaths0); expect(graceMax).toBeLessThanOrEqual(A.AMBUSH_GRACE + 1e-9);
  });
});

describe('Hyperspeed Ambush: Phantoms osynlighet', () => {
  it('banan läcker inte spelarens verkliga läge medan Phantom är osynlig under språnget', () => {
    const trace = (shipTheta: number) => {
      const s = setup(3, true); force(s); const xs: number[] = []; let tau = 0;
      while (s.b.ambush && tau < 6) { // osynlig från språnget; skeppet flyttas på olika sätt utan att rapporteras till bossen
        s.g.update(DT, mv(0, 0, tau > 1.15), s.h); tau += DT; if (tau > 1.2) s.g.ship.theta = shipTheta; xs.push(s.b.theta);
        if (s.b.ambushPhase === 4) break;
      }
      return xs.slice(0, Math.min(xs.length, 200));
    };
    const a = trace(0.2), b = trace(-1.0);
    for (let k = 0; k < Math.min(a.length, b.length); k++) expect(Math.abs(angleDiff(a[k], b[k]))).toBeLessThan(1e-6);
  });
  it('osynlig under laddningen avbryter manövern innan språnget och ger cooldown', () => {
    const s = setup(2, true); force(s); expect(s.b.ambushPhase).toBe(1);
    let surged = false;
    for (let i = 0; i < 120 * 3 && s.b.ambush; i++) { s.g.update(DT, mv(0, 0, true), s.h); if (s.b.ambushPhase >= 2) surged = true; }
    expect(surged).toBe(false); expect(s.b.ambush).toBe(false); expect(s.g.brain.ambushCool).toBeGreaterThan(0);
  });
});

describe('Hyperspeed Ambush: tidsskala och bildfrekvens', () => {
  for (const dt of [1 / 30, 1 / 60]) it(`stabil vid ${Math.round(1 / dt)} fps (utan teleport, ingen död, normalt slut)`, () => {
    const s = setup(); force(s); let n = 0; let pth = s.b.theta, maxStep = 0;
    while (s.b.ambush && n < 2000) { s.g.update(dt, mv(0), s.h); maxStep = Math.max(maxStep, Math.abs(angleDiff(s.b.theta, pth)) * R); pth = s.b.theta; n++; }
    expect(s.b.ambush).toBe(false); expect(maxStep / dt).toBeLessThan(TUNING.boss1AmbushV * 1.1);
  });
});
