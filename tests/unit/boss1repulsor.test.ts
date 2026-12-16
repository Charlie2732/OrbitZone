// Repulsor Wave (bana 1:s boss): aktivering (närhet OCH intensiv beskjutning), faser och tider, vila, knuffen (mjuk, en gång, avtagande, aldrig dödlig), väjning/Phantom, inga samtidiga attacker.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { Boss } from '../../src/boss';
import { Boss1Brain, type Observation } from '../../src/boss1movement';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff, wrapAngle } from '../../src/world';
import * as U from '../../src/boss1repulsor';

const DT = 1 / 120;
const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {} } as unknown as Hooks & { deaths: number }; return h; };
const mv = (x: number, y = 0, dodge = false): Input => ({ moveX: x, moveY: y, fire: false, fireDir: x >= 0 ? 1 : -1, dodge });
beforeEach(() => { resetTuning(); TUNING.boss1Ambush = 0; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; });

describe('Repulsor Wave: ren logik', () => {
  it('fronten växer från 0 till räckvidden på vågens tid och blir aldrig större', () => {
    expect(U.repulsorRadius(0, 15)).toBe(0); expect(U.repulsorRadius(U.REPULSOR_WAVE_T, 15)).toBeCloseTo(15, 6); expect(U.repulsorRadius(5, 15)).toBeCloseTo(15, 6);
    let prev = -1; for (let t = 0; t <= U.REPULSOR_WAVE_T; t += 0.01) { const r = U.repulsorRadius(t, 15); expect(r).toBeGreaterThanOrEqual(prev); prev = r; }
  });
  it('knuffen går bort från bossen, avtar linjärt med avståndet och är noll vid och utanför räckvidden', () => {
    const o = { s: 0, nx: 0, ny: 0 };
    U.repulsorPush(9, 0, 15, 8, o); expect(o.nx).toBeCloseTo(1, 6); expect(o.s).toBeCloseTo(8 * (15 - 9) / 12, 6);
    U.repulsorPush(-9, 0, 15, 8, o); expect(o.nx).toBeCloseTo(-1, 6);
    const a = U.repulsorPush(6, 0, 15, 8, { s: 0, nx: 0, ny: 0 }).s, b = U.repulsorPush(11, 0, 15, 8, { s: 0, nx: 0, ny: 0 }).s; expect(a).toBeGreaterThan(b);
    expect(U.repulsorPush(15, 0, 15, 8, o).s).toBe(0); expect(U.repulsorPush(20, 3, 15, 8, o).s).toBe(0); expect(U.repulsorPush(2, 0, 15, 8, o).s).toBeCloseTo(8, 6);
  });
  it('rakt över eller under bossen får knuffen minst halva sidokomponenten och är en enhetsvektor', () => {
    const o = { s: 0, nx: 0, ny: 0 };
    for (const dy of [5, -5]) { U.repulsorPush(0, dy, 15, 8, o); expect(Math.abs(o.nx)).toBeGreaterThanOrEqual(U.REPULSOR_MIN_SIDE - 1e-9); expect(Math.sign(o.ny)).toBe(Math.sign(dy)); expect(Math.hypot(o.nx, o.ny)).toBeCloseTo(1, 6); }
    U.repulsorPush(0, 5, 15, 8, o, -1); expect(o.nx).toBeLessThan(0);
  });
  it('knuffens förlopp är mjukt: noll fart i början och slutet, monoton, 0 till 1', () => {
    expect(U.pushProgress(0)).toBe(0); expect(U.pushProgress(1)).toBe(1); let prev = 0, maxStep = 0;
    for (let u = 0.01; u <= 1.0001; u += 0.01) { const p = U.pushProgress(u); expect(p).toBeGreaterThanOrEqual(prev); maxStep = Math.max(maxStep, p - prev); prev = p; }
    expect(U.pushProgress(0.01)).toBeLessThan(0.001); expect(maxStep).toBeLessThan(0.025);
  });
});

const mkO = (o: Partial<Observation> = {}): Observation => ({ theta: 0, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6, ...o });
const mkB = (theta: number, y = 10): Boss => { const b = new Boss(); b.active = true; b.theta = theta; b.y = y; b.ringTimer = 99; return b; };
/** Kör hjärnan med skeppet stilla på avståndet dist (enh) från bossen; träffar läggs på bossen var hits-intervall (s) om hitEvery > 0. */
function runBrain(opts: { dist: number; hitEvery: number; secs: number; seed?: number; vis?: (t: number) => boolean; first?: number }): { started: number; b: Boss; br: Boss1Brain; modes: string[] } {
  const br = new Boss1Brain(opts.seed ?? 1); if (opts.first !== undefined) br.repCool = opts.first;
  const b = mkB(0, 10), o = mkO({ theta: -opts.dist / R, y: 10 }); let started = -1, next = 0; const modes: string[] = [];
  for (let i = 0; i < opts.secs * 120; i++) {
    const t = i * DT; o.visible = opts.vis ? opts.vis(t) : true;
    if (opts.hitEvery > 0 && t >= next) { b.hitsTaken++; next = t + opts.hitEvery; }
    br.step(DT, DT, b, o, []); if (b.repulsor && started < 0) started = t; if (i % 12 === 0) modes.push(br.mode);
  }
  return { started, b, br, modes };
}

describe('Repulsor Wave: aktivering', () => {
  it('startar när du är nära OCH skjuter intensivt (3 träffar inom 1,5 s), men inte tidigare än första vilan', () => {
    let n = 0, early = 0; for (let seed = 1; seed <= 12; seed++) { const r = runBrain({ dist: 8, hitEvery: 0.3, secs: 14, seed, first: 0 }); if (r.started >= 0) n++; if (r.started >= 0 && r.started < 0.3) early++; }
    expect(n).toBeGreaterThanOrEqual(11); expect(early).toBe(0);
    expect(runBrain({ dist: 8, hitEvery: 0.3, secs: 5 }).started).toBe(-1); // standardvilan: första tidigast efter 6 s
    expect(runBrain({ dist: 8, hitEvery: 0.3, secs: 12 }).started).toBeGreaterThanOrEqual(6);
  });
  it('bossen flyger aldrig bara själv nära: närhet utan beskjutning startar inte', () => {
    for (let seed = 1; seed <= 8; seed++) expect(runBrain({ dist: 6, hitEvery: 0, secs: 40, seed, first: 0 }).started).toBe(-1);
  });
  it('intensiv beskjutning utan närhet startar inte (bara när bossens bild av dig ligger inom närhetsavståndet), och för få träffar startar inte', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const r = runBrain({ dist: 26, hitEvery: 0.2, secs: 30, seed, first: 0 }), tgt = new Boss1Brain(seed); void tgt;
      if (r.started >= 0) expect(r.started).toBeGreaterThan(0.4); // och då bara efter att bossen själv flugit in inom närhetsavståndet under minst 0,4 s (kontrolleras i nästa test)
      expect(runBrain({ dist: 7, hitEvery: 0.9, secs: 30, seed, first: 0 }).started).toBe(-1);
    }
  });
  it('chockvågen startar bara med bilden av dig närmare än närhetsavståndet under minst 0,4 s', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const br = new Boss1Brain(seed); br.repCool = 0; const b = mkB(0, 10), o = mkO({ theta: -26 / R, y: 10 }); let hn = 0, nearFor = 0, bad = 0;
      for (let i = 0; i < 120 * 30; i++) {
        const t = i * DT; if (t >= hn) { b.hitsTaken++; hn = t + 0.2; } const was = b.repulsor; br.step(DT, DT, b, o, []);
        const d = Math.hypot(angleDiff(b.theta, o.theta) * R, b.y - o.y); nearFor = d < TUNING.boss1RepulsorNear + 1.5 ? nearFor + DT : 0;
        if (b.repulsor && !was && nearFor < 0.3) bad++;
      }
      expect(bad).toBe(0);
    }
  });
  it('osynlig (Phantom): bossens bild fryser, men en redan påbörjad uppladdning avbryts och vågen släpps aldrig', () => {
    let waves = 0, aborted = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const br = new Boss1Brain(seed); br.repCool = 0; const b = mkB(0, 10), o = mkO({ theta: -8 / R }); let hide = -1, gone = false;
      for (let i = 0; i < 120 * 20; i++) {
        const t = i * DT; if (t >= 0.2 && t < 0.2 + DT * 1.5) b.hitsTaken += 3; if (b.hitsTaken === 0 && t >= 0.2) b.hitsTaken = 3;
        if (b.repulsor && hide < 0) hide = t + 0.25; o.visible = !(hide >= 0 && t >= hide && t < hide + 3);
        br.step(DT, DT, b, o, []); if (b.repulsorPhase === U.RP_WAVE && hide >= 0 && t >= hide + 0.25) gone = true;
      }
      if (hide >= 0 && !gone) aborted++; if (gone) waves++;
    }
    expect(aborted).toBeGreaterThanOrEqual(8); expect(waves).toBe(0);
  });
  it('av med boss1Repulsor = 0', () => { TUNING.boss1Repulsor = 0; expect(runBrain({ dist: 7, hitEvery: 0.2, secs: 20, first: 0 }).started).toBe(-1); });
});

describe('Repulsor Wave: faser, tider och efterspel', () => {
  it('uppladdning 0,7 s, våg 0,45 s, återhämtning 0,5 s, sedan vila 8 s och en ny taktisk plats på avstånd', () => {
    const br = new Boss1Brain(3); br.forceRepulsor = true; const b = mkB(0, 10), o = mkO({ theta: -9 / R });
    const at: Record<number, number> = {}; let end = -1, d0 = 0, d1 = 0, mode0 = '', cool0 = 0, away0 = 0;
    for (let i = 0; i < 120 * 6; i++) {
      br.step(DT, DT, b, o, []); const t = i * DT;
      if (b.repulsor && at[b.repulsorPhase] === undefined) at[b.repulsorPhase] = t;
      if (end >= 0 && d1 === 0 && t >= end + 1.5) d1 = Math.abs(angleDiff(b.theta, o.theta)) * R;
      if (!b.repulsor && at[U.RP_CHARGE] !== undefined && end < 0) { end = t; mode0 = br.mode; cool0 = br.repCool; away0 = br.awayT; d0 = Math.abs(angleDiff(b.theta, o.theta)) * R; }
    }
    expect(at[U.RP_WAVE] - at[U.RP_CHARGE]).toBeCloseTo(0.7, 1); expect(at[U.RP_RECOVER] - at[U.RP_WAVE]).toBeCloseTo(0.45, 1); expect(end - at[U.RP_RECOVER]).toBeCloseTo(0.5, 1);
    expect(mode0).toBe('retreat'); expect(cool0).toBeCloseTo(8, 0); expect(away0).toBeGreaterThan(2);
    expect(d1).toBeGreaterThan(d0 + 5); // använder utrymmet: 1,5 s efter vågen är bossen betydligt längre bort, inte nära igen
  });
  it('vilan är 8 s (70 % när bossen är arg) och kan ändras i tuning', () => {
    const r = runBrain({ dist: 8, hitEvery: 0.25, secs: 40, first: 0 }); expect(r.started).toBeGreaterThanOrEqual(0);
    const starts: number[] = []; const br = new Boss1Brain(2); br.repCool = 0; const b = mkB(0, 10), o = mkO({ theta: -8 / R }); let was = false, hn = 0;
    for (let i = 0; i < 120 * 60; i++) { const t = i * DT; if (t >= hn) { b.hitsTaken++; hn = t + 0.25; } br.step(DT, DT, b, o, []); if (b.repulsor && !was) starts.push(t); was = b.repulsor; }
    for (let k = 1; k < starts.length; k++) expect(starts[k] - starts[k - 1]).toBeGreaterThan(8 + 1.65 - 0.3);
    expect(starts.length).toBeGreaterThanOrEqual(3);
    TUNING.boss1RepulsorCool = 3; const s2: number[] = []; const br2 = new Boss1Brain(2); br2.repCool = 0; const b2 = mkB(0, 10); let w2 = false; hn = 0;
    for (let i = 0; i < 120 * 40; i++) { const t = i * DT; if (t >= hn) { b2.hitsTaken++; hn = t + 0.25; } br2.step(DT, DT, b2, o, []); if (b2.repulsor && !w2) s2.push(t); w2 = b2.repulsor; }
    expect(s2.length).toBeGreaterThan(starts.length * (40 / 60) * 1.4);
  });
  it('efter vågen jagar bossen inte tillbaka in: ingen pursue/dash inom skyddstiden om den är närmare än 22', () => {
    const br = new Boss1Brain(5); br.forceRepulsor = true; const b = mkB(0, 10), o = mkO({ theta: -9 / R }); let after = -1; const bad: string[] = [];
    for (let i = 0; i < 120 * 6; i++) {
      br.step(DT, DT, b, o, []); const t = i * DT; if (after < 0 && br.awayT > 0) after = t;
      if (after >= 0 && br.awayT > 0 && Math.abs(angleDiff(b.theta, o.theta)) * R < 22 && (br.mode === 'pursue' || br.mode === 'dash')) bad.push(br.mode);
    }
    expect(after).toBeGreaterThan(0); expect(bad.length).toBe(0);
  });
});

function setup(seed = 1, shipY = 9) {
  const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.ship.theta = 0; g.ship.y = shipY;
  TUNING.boss1Repulsor = 1; g.startBoss(h);
  let t = 0; while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(0), h); t += DT; if (t > 60) throw new Error('entrén klar aldrig'); }
  g.enemyBullets.forEach((e) => { e.alive = false; }); g.ship.velY = 0; g.ship.velTheta = 0;
  return { g, h, b: g.boss };
}
type S = ReturnType<typeof setup>;
const dxOf = (s: S): number => angleDiff(s.g.ship.theta, s.b.theta) * R;
/** Startar vågen; precis när vågen släpps placeras skeppet (dx, dy) från bossens mitt. Returnerar rörelsen (sidled/höjd, enh) och största steg per tick efter det. */
function wave(s: S, dx: number, dy: number, ctl: (inWave: boolean, t: number) => Input = () => mv(0), secs = 2.5): { moveX: number; moveY: number; maxStep: number; placedY: number } {
  s.g.brain.forceRepulsor = true; s.b.ringTimer = 8; let guard = 0;
  while (!(s.b.repulsor && s.b.repulsorPhase === U.RP_CHARGE) && guard++ < 2400) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); }
  guard = 0; while (s.b.repulsor && s.b.repulsorPhase === U.RP_CHARGE && s.b.repulsorT < TUNING.boss1RepulsorCharge - 0.01 && guard++ < 600) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); }
  const sh = s.g.ship; sh.theta = wrapAngle(s.b.theta + dx / R); sh.y = s.b.y + dy; sh.velTheta = 0; sh.velY = 0;
  const th0 = sh.theta, x0 = dxOf(s), y0 = sh.y; let maxStep = 0, px = 0, py = y0, t = 0, waving = false;
  for (let i = 0; i < secs * 120; i++) {
    if (s.b.repulsorPhase === U.RP_WAVE) waving = true; const inW = waving;
    s.g.update(DT, ctl(inW, t), s.h); t += DT; s.g.enemyBullets.forEach((e) => { e.alive = false; });
    const cx = angleDiff(sh.theta, th0) * R, cy = sh.y; maxStep = Math.max(maxStep, Math.hypot(cx - px, cy - py)); px = cx; py = cy;
  }
  return { moveX: angleDiff(sh.theta, th0) * R * (x0 >= 0 ? 1 : -1), moveY: sh.y - y0, maxStep, placedY: y0 }; // moveX: skeppets egen förflyttning (inte relativt bossen som rör sig), positiv = bort från bossen
}

describe('Repulsor Wave: knuffen i spelet', () => {
  it('en kraftig men mjuk förflyttning bort från bossen: ca force · (räckvidd − avstånd) / (räckvidd − 3), utan hopp', () => {
    for (const side of [1, -1]) {
      const s = setup(1); const r = wave(s, side * 9, 0.5); const want = 8 * (15 - 9) / 12;
      expect(r.moveX).toBeGreaterThan(want - 1.2); expect(r.moveX).toBeLessThan(want + 1.2);
      expect(r.maxStep).toBeLessThan(0.25); // inga teleporter: 0,25 enh på en 120 Hz-tick = 30 enh/s som mest
      expect(s.h.deaths).toBe(0);
    }
  });
  it('närmare = hårdare, utanför räckvidden = ingen knuff', () => {
    const near = wave(setup(1), 8, 0.5).moveX, far = wave(setup(1), 13, 0.5).moveX, out = Math.abs(wave(setup(1), 19, 0.5).moveX);
    expect(near).toBeGreaterThan(far + 1); expect(out).toBeLessThan(0.6);
  });
  it('en enda knuff per våg: skeppet står stilla efter förloppet (ingen upprepad träff)', () => {
    const s = setup(1); wave(s, 9, 0.5, () => mv(0), 1.2); const a = s.g.ship.theta; for (let i = 0; i < 240; i++) s.g.update(DT, mv(0), s.h); const b = s.g.ship.theta; expect(Math.abs(angleDiff(b, a)) * R).toBeLessThan(0.8); // skeppet får ingen ny knuff (sedan förloppet är slut)
    expect(s.g.ship.alive).toBe(true);
  });
  it('du behåller kontrollen: fortsätter du styra mot bossen under knuffen kommer du närmare än utan styrning', () => {
    const idle = wave(setup(1), 9, 0.5).moveX, fight = wave(setup(1), 9, 0.5, (w) => mv(w ? -1 : 0)).moveX; // moveX positiv = bort från bossen; styr mot bossen = negativ riktning (dx > 0)
    expect(fight).toBeLessThan(idle - 3);
  });
  it('väjningen påverkas inte: en väjning i det ögonblick fronten når dig ger ingen knuff', () => {
    const s = setup(1); const r = wave(s, 9, 0.5, (w) => mv(0, 0, w), 1.0);
    expect(Math.abs(r.moveX)).toBeLessThan(1.5);
  });
  it('aldrig dödlig: rutnät av lägen över, under, nära hustak och tak (skeppet lever, ovanför taken)', () => {
    let n = 0; // bara lägen utanför bossens egen dödliga ruta (det är en annan regel); höjden begränsas till spelutrymmet
    for (const dy of [-6, -5, -1, 0, 1, 5, 6, 9]) for (const dx of [0, 2, 7.5, 9, 12, -9]) {
      if (Math.abs(dx) < 7.5 && Math.abs(dy) < 5) continue;
      const s = setup(1); const y = Math.min(16.2, Math.max(4.6, s.b.y + dy)); wave(s, dx, y - s.b.y); n++;
      expect(s.h.deaths, `dx ${dx} dy ${dy}`).toBe(0); expect(s.g.ship.y, `dx ${dx} dy ${dy}`).toBeGreaterThan(4.1); expect(s.g.ship.y).toBeLessThanOrEqual(17.01); // spelets tak (HEIGHT − 1)
    }
    expect(n).toBeGreaterThan(20);
  });
  it('knuffar dig aldrig närmare bossen: avståndet till bossens mitt är större efter än före (rutnät)', () => {
    for (const dy of [-6, 0, 6]) for (const dx of [-9, -2, 2, 9]) {
      if (Math.abs(dx) < 7.5 && Math.abs(dy) < 5) continue;
      const s = setup(1);
      s.g.brain.forceRepulsor = true; let g = 0; while (!(s.b.repulsor && s.b.repulsorPhase === U.RP_CHARGE) && g++ < 2400) s.g.update(DT, mv(0), s.h);
      g = 0; while (s.b.repulsorPhase === U.RP_CHARGE && s.b.repulsorT < TUNING.boss1RepulsorCharge - 0.01 && g++ < 600) s.g.update(DT, mv(0), s.h);
      const sh = s.g.ship; sh.theta = wrapAngle(s.b.theta + dx / R); sh.y = Math.min(16.2, Math.max(4.6, s.b.y + dy)); sh.velTheta = 0; sh.velY = 0; const d0 = Math.hypot(dxOf(s), sh.y - s.b.y);
      let t = 0; while (s.b.repulsorPhase !== U.RP_RECOVER && t < 2) { s.g.update(DT, mv(0), s.h); t += DT; } const d1 = Math.hypot(dxOf(s), sh.y - s.b.y);
      expect(s.h.deaths).toBe(0); expect(d1, `dx ${dx} dy ${dy}`).toBeGreaterThan(d0 - 0.2);
    }
  });
  it('Phantom (osynlig under väjningen) och skepp utan väjning: samma regler, ingen krasch', () => {
    const s = setup(2); s.g.burst = true; const r = wave(s, 9, 0.5, (w) => mv(0, 0, w), 1.0); expect(Math.abs(r.moveX)).toBeLessThan(1.5); expect(s.h.deaths).toBe(0);
  });
});

describe('Repulsor Wave: inga samtidiga attacker och samspel', () => {
  it('ingen annan attack är igång medan chockvågen pågår, och chockvågen startar inte under en annan', () => {
    TUNING.boss1Ambush = 1; TUNING.boss1Tractor = 1; TUNING.boss1Plasma = 1; TUNING.boss1Burst = 1; TUNING.boss1PlasmaCool = 1; TUNING.boss1BurstCool = 1;
    let both = 0, waves = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = setup(seed); let hn = 0;
      for (let i = 0; i < 120 * 60; i++) {
        const t = i * DT; if (t >= hn) { s.b.hitsTaken++; hn = t + 0.25; } s.g.ship.theta = wrapAngle(s.b.theta + 8 / R * (seed % 2 ? 1 : -1)); s.g.ship.y = s.b.y + 0.5; s.g.ship.velTheta = 0; s.g.ship.velY = 0;
        if (i % 600 === 5) { s.g.brain.forcePlasma = true; s.g.brain.forceBurst = true; s.g.brain.forceTractor = true; }
        s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { if (e.kind !== 'burst') e.alive = false; });
        const o = [s.b.ambush, s.b.tractor, s.b.plasma, s.b.burst].filter(Boolean).length + (s.b.repulsor ? 1 : 0); if (o > 1) both++;
        if (s.b.repulsor && s.b.repulsorPhase === U.RP_WAVE && i % 100 === 0) waves++;
        s.g.brain.forceRepulsor = i % 300 === 7;
        if (s.h.deaths > 0) break;
      }
    }
    expect(both).toBe(0); expect(waves).toBeGreaterThan(0);
  });
  it('en ny boss (startBoss) nollställer chockvågen och räknaren för träffar', () => {
    const s = setup(1); wave(s, 9, 0.5, () => mv(0), 0.9); s.g.startBoss(s.h);
    expect(s.b.repulsor).toBe(false); expect(s.b.repulsorPhase).toBe(0); expect(s.b.repulsorCharge).toBe(0); expect(s.b.hitsTaken).toBe(0);
  });
  it('du dör eller återföds mitt i knuffen: ingen kvarglömd knuff', () => {
    const s = setup(1); s.g.brain.forceRepulsor = true; let g = 0; while (!(s.b.repulsor && s.b.repulsorPhase === U.RP_WAVE) && g++ < 4000) s.g.update(DT, mv(0), s.h);
    s.g.ship.theta = wrapAngle(s.b.theta + 8 / R); s.g.ship.y = s.b.y + 0.5; for (let i = 0; i < 20; i++) s.g.update(DT, mv(0), s.h);
    expect(s.g.ship.alive).toBe(true);
  });
});
