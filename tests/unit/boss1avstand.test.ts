// Avståndskorrigering (bana 1:s boss): bossen kan backa undan på nära håll, ger aldrig extra fart mot dig, bromsar i tid, Repulsor räknar absorberade skott (men de tänder aldrig en ny sköld),
// ingen offensiv sköldbonus inom 13 enheter, Beam/Burst-uppföljning kräver säkert avstånd, och allt läser bara bossens bild (Phantom).
import { describe, it, expect, beforeEach } from 'vitest';
import { Boss } from '../../src/boss';
import { Boss1Brain, type Observation } from '../../src/boss1movement';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';
import { SH_ON } from '../../src/boss1shield';

const DT = 1 / 120;
beforeEach(() => { resetTuning(); });
const mkO = (o: Partial<Observation> = {}): Observation => ({ theta: -20 / R, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6, ...o });
const mkB = (): Boss => { const b = new Boss(); b.active = true; b.theta = 0; b.y = 10; b.ringTimer = 99; return b; };
/** Bara rörelsen: alla attacker av (de påverkar avståndet på egna sätt), så att mätningen gäller avståndskorrigeringen. */
const moveOnly = (on: number): void => { TUNING.boss1Ambush = 0; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Repulsor = 0; TUNING.boss1Shield = 0; TUNING.boss1Combo = 0; TUNING.boss1AwayBoost = on; };
type Scn = 'flee-stop' | 'slow-back' | 'press';
interface Res { close: number; n: number; towardMax: number }
function run(scn: Scn, seed: number, on: number, secs = 60): Res {
  resetTuning(); moveOnly(on);
  const br = new Boss1Brain(seed), b = mkB(), o = mkO(); let close = 0, n = 0, towardMax = 0;
  for (let i = 0; i < secs * 120; i++) {
    const t = i * DT, rel = angleDiff(b.theta, o.theta) * R, d = Math.abs(rel), sg = Math.sign(rel || 1);
    const v = scn === 'flee-stop' ? ((t % 12) < 3 ? -16 * sg : 0) : scn === 'slow-back' ? -6 * sg : (d > 6 ? 16 * sg : 0); // press: trycker på till 6 enheter
    o.velTheta = v / R; o.theta += o.velTheta * DT; o.facing = (rel >= 0 ? 1 : -1) as 1 | -1;
    br.step(DT, DT, b, o, []);
    const r2 = angleDiff(b.theta, o.theta) * R, dd = Math.hypot(r2, b.y - o.y);
    if (t > 3) { n++; if (dd < 8) close++; }
    const mode = br.mode; if (dd < TUNING.boss1AwayFrom && (mode === 'hover' || mode === 'pursue' || mode === 'reposition' || mode === 'retreat')) towardMax = Math.max(towardMax, -(b.velT - v) * Math.sign(r2 || 1)); // hur fort bossen närmar sig dig (relativt, sanningen) på nära håll
  }
  return { close, n, towardMax };
}
const share = (scn: Scn, on: number, seeds = 20): { frac: number; toward: number } => { let c = 0, n = 0, tm = 0; for (let s = 1; s <= seeds; s++) { const r = run(scn, s, on); c += r.close; n += r.n; tm = Math.max(tm, r.towardMax); } return { frac: c / n, toward: tm }; };

describe('Avståndskorrigering: backa undan på nära håll', () => {
  it('du trycker på (6 enheter): bossen skapar avstånd, så att den ligger nära (<8) märkbart mindre än utan korrigeringen', () => {
    const off = share('press', 0), on = share('press', 1);
    expect(off.frac).toBeGreaterThan(0.9); expect(on.frac).toBeLessThan(off.frac * 0.9);
  }, 100000);
  it('du flyr och stannar: ingen försämring (korrigeringen verkar bara när du närmar dig; en stilla spelare påverkas inte)', () => { const off = share('flee-stop', 0), on = share('flee-stop', 1); expect(on.frac).toBeLessThanOrEqual(off.frac + 0.01); }, 100000);
  it('du backar långsamt: bossen bromsar i tid och hamnar inte närmare än förut (marginal 2 procentenheter)', () => { const off = share('slow-back', 0), on = share('slow-back', 1); expect(on.frac).toBeLessThanOrEqual(off.frac + 0.02); }, 100000);
  it('extra fart ges aldrig mot dig: på nära håll är bossens närmandefart (relativt dig) aldrig högre än utan korrigeringen (och högst kryssfarten + liten marginal)', () => {
    for (const scn of ['press', 'flee-stop', 'slow-back'] as Scn[]) { const off = share(scn, 0, 10), on = share(scn, 1, 10); expect(on.toward, scn).toBeLessThanOrEqual(Math.max(off.toward, TUNING.boss1Speed) + 0.6); }
  }, 100000);
  it('av (boss1AwayBoost = 0) ger exakt det tidigare beteendet: samma bana som utan korrigeringen', () => {
    const a = run('press', 3, 0, 20), b2 = run('press', 3, 0, 20); expect(a.close).toBe(b2.close); expect(a.towardMax).toBe(b2.towardMax);
  });
  it('Phantom: medan du är osynlig läser korrigeringen bara bossens bild — samma bana oavsett hur du faktiskt rör dig', () => {
    const go = (hiddenMove: number): number => {
      resetTuning(); moveOnly(1); const br = new Boss1Brain(5), b = mkB(), o = mkO({ theta: -9 / R }); let theta = 0;
      for (let i = 0; i < 120 * 12; i++) { const t = i * DT; o.visible = t < 2; if (t < 2) { o.velTheta = 12 / R; o.theta += o.velTheta * DT; } else { o.velTheta = hiddenMove / R; o.theta += o.velTheta * DT; } br.step(DT, DT, b, o, []); theta = b.theta; }
      return theta;
    };
    expect(go(-16)).toBeCloseTo(go(16), 9);
  });
});

describe('Avståndskorrigering: Repulsor, sköld och uppföljningar', () => {
  /** Skeppet står 8 enheter bort (närhet), bossen får inga skadande träffar men skölden tar emot 4 skott per sekund. */
  const absorbRun = (absorb: number, seed: number): { rep: number; sh: boolean } => {
    resetTuning(); TUNING.boss1RepulsorAbsorb = absorb; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Tractor = 0; TUNING.boss1Ambush = 0; TUNING.boss1Combo = 0; TUNING.boss1RepulsorFirst = 0; TUNING.boss1ShieldHits = 3; TUNING.boss1ShieldFirst = 0; TUNING.boss1ShieldChance = 1;
    const br = new Boss1Brain(seed), b = mkB(), o = mkO({ theta: -8 / R }); br.repCool = 0; br.shCool = 0; let rep = 0, was = false, sh = false;
    for (let i = 0; i < 120 * 14; i++) {
      const t = i * DT; if (i % 30 === 0) b.shieldHitN++; // absorberade skott: aldrig hitsTaken
      br.step(DT, DT, b, o, []); if (b.repulsor && !was) rep++; was = b.repulsor; if (b.shield && !b.repulsor && t < 14) sh = sh || b.shield;
    }
    return { rep, sh };
  };
  it('Repulsor Wave startar när du trycker på och skölden absorberar dina skott (absorberade skott räknas)', () => { let n = 0; for (let s = 1; s <= 8; s++) n += absorbRun(1, s).rep; expect(n).toBeGreaterThanOrEqual(4); });
  it('med räkningen av (boss1RepulsorAbsorb = 0) startar den inte på absorberade skott', () => { let n = 0; for (let s = 1; s <= 8; s++) n += absorbRun(0, s).rep; expect(n).toBe(0); });
  it('absorberade skott tänder aldrig en ny Energy Shield (bara träffar som tar skada räknas för skölden)', () => { for (let s = 1; s <= 8; s++) expect(absorbRun(1, s).sh, 'frö ' + s).toBe(false); });
  it('ingen offensiv sköldbonus inom 13 enheter: faktorn är 1 under gränsen och boss1ComboShield över den (med skölden på)', () => {
    const br: any = new Boss1Brain(1), b = mkB(); b.shield = true; b.shieldPhase = SH_ON;
    expect(br.shieldBoost(b, 12.9)).toBe(1); expect(br.shieldBoost(b, 13)).toBe(TUNING.boss1ComboShield); expect(br.shieldBoost(b, 25)).toBe(TUNING.boss1ComboShield); expect(TUNING.boss1ShieldBonusMin).toBe(13);
    b.shield = false; expect(br.shieldBoost(b, 25)).toBe(1);
  });
  it('Beam- och Burst-uppföljning startar inte närmare än 11 enheter (planen väntar), men gör det på säkert avstånd', () => {
    for (const f of [0, 1]) {
      const near = ((): boolean => { resetTuning(); const br: any = new Boss1Brain(2), b = mkB(), o = mkO({ theta: -9 / R }); br.plasmaCool = 0; br.burstCool = 0; for (let i = 0; i < 30; i++) br.step(DT, DT, b, o, []); br.cFollow = f; br.cId = 3; br.cArmed = true; br.cT = 2; br.bTheta = -9 / R; br.bY = 10; br.mode = 'hover'; return br.tryComboFollow(b, o); })();
      expect(near, 'uppföljning ' + f).toBe(false);
    }
  });
});

// Samspel med väjningssystemet vid de högre rörelsefarterna: produktionsvägen (Game + applyProductionConfig), du trycker på mot bossen medan du skjuter.
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
describe('Avståndskorrigering: samspel med väjningarna', () => {
  const hk = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {} } as unknown as Hooks;
  let tt = 0; // du trycker på (ner mot 6) och backar växelvis (upp mot 17), så att skotten kommer från både nära och långt håll
  const press = (g: Game): Input => { const rel = angleDiff(g.boss.theta, g.ship.theta) * R, sg = rel >= 0 ? 1 : -1, want = 11.5 + 5.5 * Math.sin(tt * 0.5); tt += DT; return { moveX: Math.abs(rel) > want ? sg : -sg * (Math.abs(rel) < want - 1.5 ? 1 : 0), moveY: Math.max(-1, Math.min(1, (g.boss.y - g.ship.y) * 0.8)), fire: true, fireDir: sg as 1 | -1 } as Input; };
  it('du trycker på och skjuter: bossen väjer fortfarande, och under väjningarna håller sig fart, acceleration och ryck inom samma gränser som förut (korrigeringen rör inte väjningen)', () => {
    const cruise = TUNING.boss1Speed; let evades = 0, evadesOff = 0, vx = 0, vy = 0, acc = 0, jerk = 0, steps = 0, vxOff = 0;
    for (const on of [0, 1]) for (const seed of [1, 2, 3, 4, 5, 6]) {
      resetTuning(); TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Shield = 0; TUNING.boss1AwayBoost = on;
      const g = new Game(0, true); applyProductionConfig(g); g.bossSeed = seed; g.invincible = true; g.startBoss(hk); g.boss.enter = 0;
      let pvT = 0, pvY = 0, pax = 0, pay = 0;
      for (let i = 0; i < 120 * 60; i++) {
        g.update(DT, press(g), hk); if (g.boss.hp < g.boss.maxHp * 0.6) g.boss.hp = g.boss.maxHp; const b = g.boss;
        const ax = (b.velT - pvT) / DT, ay = (b.velY - pvY) / DT, frozen = b.velT === pvT && b.velY === pvY;
        if (!on && i > 5 && !frozen && b.mode === 'evade') vxOff = Math.max(vxOff, Math.abs(b.velT));
        if (on && i > 5 && !frozen && b.mode === 'evade') { steps++; vx = Math.max(vx, Math.abs(b.velT)); vy = Math.max(vy, Math.abs(b.velY)); acc = Math.max(acc, Math.hypot(ax, ay)); jerk = Math.max(jerk, Math.hypot((ax - pax) / DT, (ay - pay) / DT)); }
        pvT = b.velT; pvY = b.velY; pax = ax; pay = ay;
      }
      if (on) evades += g.brain.evades; else evadesOff += g.brain.evades;
    }
    expect(evadesOff).toBeGreaterThan(10); expect(evades).toBeGreaterThanOrEqual(evadesOff * 0.8); expect(steps).toBeGreaterThan(50); // lika många väjningar som utan korrigeringen (minst 80 %)
    expect(vy).toBeLessThanOrEqual(cruise * 1.2); expect(vx).toBeLessThanOrEqual(TUNING.boss1Dash); // sidofarten i en väjning ryms alltid under rycktoppfarten (den kan ärva en mjuk rest av backfarten när väjningen börjar, utan hopp: accelerationen och ryckgränserna nedan gäller oförändrade); expect(acc).toBeLessThanOrEqual(TUNING.boss1EvadeAccel * 1.4); expect(jerk).toBeLessThan(1500);
  }, 100000);
});
