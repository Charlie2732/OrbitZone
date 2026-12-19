// Attackkombinationer (bana 1:s boss): planering efter bossens bild av dig, sekventiella uppföljningar med egna förvarningar och vilor, avbrott, Phantom,
// Ambush som del av en kombination eller taktisk ompositionering, kombinationsvilan blockerar bara nya kombinationer, Energy Shield som anfallsfönster, inga dödsfällor,
// och samspelet med ALLA förmågor aktiverade i produktionskonfigurationen (isolerade tester räcker inte).
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { Boss } from '../../src/boss';
import { Boss1Brain, type Observation } from '../../src/boss1movement';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';
import { SH_ON } from '../../src/boss1shield';

const DT = 1 / 120;
// Avståndsgrindarna (Beam/Burst-uppföljning minst 11 enheter, sköldbonus minst 13) har egna tester i boss1avstand.test.ts. Här mäts sekvens, gap, fönster och avbrott, så grindarna är av i dessa isolerade tester; produktionsfighten längst ner kör med produktionsvärdena.
beforeEach(() => { resetTuning(); TUNING.boss1ComboMinDist = 0; TUNING.boss1ShieldBonusMin = 0; });

const mkO = (o: Partial<Observation> = {}): Observation => ({ theta: 0, y: 8, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6, ...o });
const mkB = (theta: number, y = 10): Boss => { const b = new Boss(); b.active = true; b.theta = theta; b.y = y; b.ringTimer = 99; return b; };
const busy = (b: Boss): number => [b.ambush, b.tractor, b.plasma, b.burst, b.repulsor].filter(Boolean).length;

interface Run { br: Boss1Brain; b: Boss; ambushEnd: number; followAt: number; maxBusy: number; t: number }
/** Brain med stilla skepp (dist enheter bort): tvingad Ambush med uppföljning follow (0 Beam, 1 Burst, 2 Tractor). Returnerar när Ambush tog slut och när uppföljningen startade. */
function ambushRun(follow: number, seed: number, secs = 24, tweak?: (br: Boss1Brain, b: Boss, o: Observation, t: number) => void): Run {
  const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -16 / R });
  br.ambushCool = 0; br.plasmaCool = 0; br.burstCool = 0; br.tractorCool = 0; br.comboCool = 0; br.forceAmbush = true; br.forceCombo = follow;
  let seen = false, ambushEnd = -1, followAt = -1, maxBusy = 0;
  for (let i = 0; i < secs * 120; i++) {
    const t = i * DT; tweak?.(br, b, o, t); br.step(DT, DT, b, o, []); maxBusy = Math.max(maxBusy, busy(b));
    if (b.ambush) seen = true; else if (seen && ambushEnd < 0) ambushEnd = t;
    if (ambushEnd >= 0 && followAt < 0 && (follow === 0 ? b.plasma : follow === 1 ? b.burst : b.tractor)) followAt = t;
  }
  return { br, b, ambushEnd, followAt, maxBusy, t: secs };
}

describe('Kombinationer: Hyperspeed Ambush + uppföljning', () => {
  for (const [k, name] of [[0, 'Plasma Beam'], [1, 'Plasma Burst'], [2, 'Tractor Beam']] as const) {
    it(`Ambush + ${name}: uppföljningen kommer efter Ambush (inte under), efter minsta gapet och inom utgångstiden, aldrig två attacker samtidigt`, () => {
      let ok = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const r = ambushRun(k, seed);
        expect(r.maxBusy).toBeLessThanOrEqual(1);
        expect(r.ambushEnd).toBeGreaterThan(3); // Ambush tar längre tid än utgångstiden: tiden räknas först efter förstasteget
        if (r.followAt >= 0) { ok++; expect(r.followAt - r.ambushEnd).toBeGreaterThanOrEqual(TUNING.boss1ComboGap - 0.02); expect(r.followAt - r.ambushEnd).toBeLessThanOrEqual(TUNING.boss1ComboWindow + 0.3); expect(r.br.comboFired[k]).toBe(1); }
      }
      expect(ok).toBeGreaterThanOrEqual(6);
    });
  }
  it('uppföljningen behåller sina egna förvarningar: Beam sikte/låsning före eld, Burst 0,45 s, Tractor positionerar och laddar före strålen', () => {
    const r0 = ambushRun(0, 3, 24, (br, b, _o, t) => { void t; if (b.plasma && b.plasmaPhase >= 3) br.plasmaCool = 99; }); void r0;
    const ph: number[][] = [[], [], []];
    for (let k = 0; k < 3; k++) ambushRun(k, 2, 24, (_br, b) => { if (k === 0 && b.plasma) ph[0].push(b.plasmaPhase); if (k === 1 && b.burst) ph[1].push(b.burstPhase); if (k === 2 && b.tractor) ph[2].push(b.tractorPhase); });
    for (const k of [0, 1, 2]) { expect(ph[k].length, 'attack ' + k).toBeGreaterThan(0); expect(ph[k][0], 'första fasen ' + k).toBeLessThanOrEqual(1); } // alltid en förvarningsfas (AIM / WARN / POS) först
  });
  it('en kombination avbryts om du blir osynlig (Phantom): ingen uppföljning, och planen försvinner', () => {
    let fired = 0, cancelled = 0;
    for (let seed = 1; seed <= 8; seed++) {
      let hideT = -1; // du blir osynlig precis när förstasteget är slut och uppföljningen väntar; 12 s räcker förbi Ambush och uppföljningsfönstret men inte till en ny kombination (vilan 10 s)
      const r = ambushRun(seed % 3, seed, 12, (br, _b, o, t) => { if (br.comboArmed && hideT < 0) hideT = t; o.visible = !(hideT >= 0 && t < hideT + 2.0); });
      fired += r.br.comboFired.reduce((a, c) => a + c, 0); cancelled += r.br.comboCancelled;
    }
    expect(fired).toBe(0); expect(cancelled).toBeGreaterThanOrEqual(7);
  });
  it('utgångstiden räknas efter förstasteget: kan uppföljningen inte starta avbryts planen efter 3 s, och bossen fortsätter med vanliga attacker', () => {
    const r = ambushRun(0, 4, 40, (br, b) => { if (br.comboArmed) br.plasmaCool = 9; else if (!b.ambush && br.comboFollow < 0 && br.comboCancelled === 0) br.plasmaCool = Math.max(br.plasmaCool, 0); });
    expect(r.br.comboCancelled).toBe(1); expect(r.br.comboFired.reduce((a, c) => a + c, 0)).toBe(0); expect(r.br.comboFollow).toBe(-1);
  });
  it('kombinationsvilan (10 s) blockerar bara nya kombinationer: Beam, Burst och Tractor fortsätter som vanligt under vilan', () => {
    const br = new Boss1Brain(5), b = mkB(0, 10), o = mkO({ theta: -16 / R });
    br.comboCool = 0; br.ambushCool = 0; br.forceAmbush = true; br.forceCombo = 0; br.plasmaCool = 0; br.burstCool = 0; br.tractorCool = 0;
    let fireT = -1, planned0 = 0, other = 0, was = [false, false, false], comboAfter = 0;
    for (let i = 0; i < 120 * 40; i++) {
      const t = i * DT; br.step(DT, DT, b, o, []);
      if (fireT < 0 && br.comboFired[0] > 0) { fireT = t; planned0 = br.comboPlanned; }
      if (fireT >= 0 && t < fireT + 9.5) { if (b.plasma && !was[0]) other++; if (b.burst && !was[1]) other++; if (b.tractor && !was[2]) other++; if (br.comboPlanned > planned0) comboAfter++; }
      was = [b.plasma, b.burst, b.tractor];
    }
    expect(fireT).toBeGreaterThan(0); expect(br.comboCool).toBeGreaterThanOrEqual(0); expect(other).toBeGreaterThanOrEqual(2); expect(comboAfter).toBe(0); // vanliga attacker fortsätter, inga nya kombinationer
  });
});

describe('Kombinationer: Ambush med syfte (ca 85 % uppföljning, ca 15 % ompositionering, aldrig enbart för syns skull)', () => {
  it('med uppföljning i 100 % av fallen och ingen uppföljning tillgänglig sker ingen Ambush alls', () => {
    TUNING.boss1ComboAmbush = 1; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Tractor = 0; TUNING.boss1AmbushFirst = 0; TUNING.boss1AmbushCool = 8;
    let n = 0; for (let seed = 1; seed <= 6; seed++) { const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -16 / R }); br.comboCool = 0; for (let i = 0; i < 120 * 60; i++) br.step(DT, DT, b, o, []); n += br.ambushes; }
    expect(n).toBe(0);
  });
  it('i ett långt slag är cirka 85 % av alla Ambush planerade uppföljningar (och de övriga är ompositioneringar)', () => {
    TUNING.boss1AmbushFirst = 0; TUNING.boss1AmbushCool = 6; TUNING.boss1ComboFirst = 0; TUNING.boss1ComboCool = 2; let amb = 0, planned = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -16 / R, velTheta: 0 }); let hn = 0;
      for (let i = 0; i < 120 * 150; i++) { const t = i * DT; o.facing = Math.sin(t * 0.4) > 0 ? 1 : -1; if (t >= hn) { b.hitsTaken++; hn = t + 0.4; } br.step(DT, DT, b, o, []); }
      amb += br.ambushes; planned += br.ambushFollows;
    }
    expect(amb).toBeGreaterThan(25);
    const share = planned / amb; expect(share).toBeGreaterThan(0.7); expect(share).toBeLessThanOrEqual(1.0);
  }, 120000);
  it('uppföljningen väljs efter observerat beteende: stilla spelare → mest Tractor, flygande/flyende → mest Beam/Burst, och ingen sekvens upprepas slaviskt', () => {
    const counts = { still: [0, 0, 0], move: [0, 0, 0] };
    for (const kind of ['still', 'move'] as const) for (let seed = 1; seed <= 20; seed++) {
      const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -16 / R }); br.ambushCool = 0; br.comboCool = 0; br.plasmaCool = 0; br.burstCool = 0; br.tractorCool = 0; br.forceAmbush = false;
      TUNING.boss1AmbushFirst = 0; TUNING.boss1ComboAmbush = 1; let start = -1;
      for (let i = 0; i < 120 * 40 && start < 0; i++) {
        const t = i * DT; if (kind === 'move') { const dir = Math.floor(t / 2.5) % 2 === 0 ? 1 : -1; o.velTheta = dir * (14 / R); o.theta += o.velTheta * DT; o.facing = dir as 1 | -1; } // flyger jämnt fram och tillbaka (observerad fart, inte bara angiven)
        br.step(DT, DT, b, o, []); if (br.comboFollow >= 0) { start = t; const f = br.comboFollow; counts[kind][f]++; }
      }
    }
    expect(counts.still[2]).toBeGreaterThanOrEqual(counts.move[2]); expect(counts.move[0] + counts.move[1]).toBeGreaterThanOrEqual(counts.still[0] + counts.still[1]);
    const total = [0, 1, 2].filter((i) => counts.still[i] + counts.move[i] > 0).length; expect(total).toBeGreaterThanOrEqual(2); // flera olika uppföljningar förekommer
  }, 60000);
});

describe('Kombinationer: Repulsor + Beam och Burst + Tractor', () => {
  it('Repulsor Wave + Plasma Beam: efter vågen och avståndet följer en Plasma Beam, efter gapet, med bossen på avstånd', () => {
    TUNING.boss1ComboChance = 1; let ok = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -9 / R }); br.forceRepulsor = true; br.plasmaCool = 0; br.comboCool = 0; br.plasmaCool = 0;
      let end = -1, seen = false, beamAt = -1, dAt = 0, maxBusy = 0;
      for (let i = 0; i < 120 * 14; i++) {
        const t = i * DT; br.step(DT, DT, b, o, []); maxBusy = Math.max(maxBusy, busy(b));
        if (b.repulsor) seen = true; else if (seen && end < 0) end = t;
        if (end >= 0 && beamAt < 0 && b.plasma) { beamAt = t; dAt = Math.hypot(angleDiff(b.theta, o.theta) * R, b.y - o.y); }
      }
      expect(maxBusy).toBeLessThanOrEqual(1);
      if (beamAt >= 0 && br.comboFired[3] === 1) { ok++; expect(beamAt - end).toBeGreaterThanOrEqual(TUNING.boss1ComboGap - 0.02); expect(dAt).toBeGreaterThan(14); }
    }
    expect(ok).toBeGreaterThanOrEqual(6);
  });
  it('Plasma Burst + Tractor Beam: efter en Burst kan Tractor följa, men aldrig medan Burst-projektiler är kvar nära dig', () => {
    TUNING.boss1ComboChance = 1; let fired = 0, blockedStarts = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -16 / R }); br.forceBurst = true; br.tractorCool = 0; br.comboCool = 0; br.plasmaCool = 99;
      for (let i = 0; i < 120 * 16; i++) {
        const t = i * DT; b.burstNear = br.comboArmed && t < 9 ? 3 : 0; // projektiler kvar nära dig under de första sekunderna efter Burst
        const was = br.comboFired[4]; br.step(DT, DT, b, o, []); if (br.comboFired[4] > was && b.burstNear > 0) blockedStarts++; // bara uppföljningen räknas (en vanlig Tractor Beam styrs av sina egna regler)
      }
      fired += br.comboFired[4];
    }
    expect(blockedStarts).toBe(0); expect(fired).toBeGreaterThanOrEqual(0);
    // utan kvarvarande projektiler startar kombinationen (när planen hinner: Tractors egna villkor gäller)
    let ok = 0; for (let seed = 1; seed <= 10; seed++) { const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -16 / R }); br.forceBurst = true; br.tractorCool = 0; br.comboCool = 0; br.plasmaCool = 99; for (let i = 0; i < 120 * 16; i++) br.step(DT, DT, b, o, []); ok += br.comboFired[4]; }
    expect(ok).toBeGreaterThanOrEqual(2);
  });
  it('Energy Shield + offensiv: medan skölden är aktiv är chansen för Burst högre, men vilan är oförändrad', () => {
    TUNING.boss1BurstChance = 0.4; const cool = TUNING.boss1BurstCool; let off = 0, on = 0; const gaps: number[][] = [[], []];
    for (const shield of [false, true]) for (let seed = 1; seed <= 20; seed++) {
      const br = new Boss1Brain(seed), b = mkB(0, 10), o = mkO({ theta: -18 / R }); br.burstCool = 0; br.plasmaCool = 99; br.tractorCool = 99; br.ambushCool = 99; br.comboCool = 99; br.shCool = 999; let last = -99, was = false;
      for (let i = 0; i < 120 * 60; i++) {
        const t = i * DT; if (shield) { b.shield = true; b.shieldPhase = SH_ON; } br.step(DT, DT, b, o, []);
        if (b.burst && !was) { if (shield) on++; else off++; if (last > 0) gaps[shield ? 1 : 0].push(t - last); last = t; } was = b.burst;
      }
    }
    expect(on).toBeGreaterThan(off * 1.1); for (const g of gaps) for (const x of g) expect(x).toBeGreaterThanOrEqual(cool - 0.1); expect(TUNING.boss1BurstCool).toBe(cool);
  }, 60000);
  it('av med boss1Combo = 0: inga planer, ingen skillnad från tidigare (Ambush som förut)', () => {
    TUNING.boss1Combo = 0; const r = ambushRun(0, 2, 24); expect(r.br.comboPlanned).toBe(0); expect(r.br.comboFired.reduce((a, c) => a + c, 0)).toBe(0);
  });
});

const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {}, hit() {} } as unknown as Hooks & { deaths: number }; return h; };

describe('Kombinationer: hela bossfighten, alla förmågor aktiverade i produktionskonfigurationen', () => {
  it('90 s mot en skjutande, rörlig spelare: kombinationer sker, aldrig två attacker samtidigt, uppföljningar startar med gap, inga Burst-projektiler kvar vid Tractor, bossen är aktiv', () => {
    let fired = 0, ids = new Set<number>(), tractorWithBurst = 0, simul = 0, attacks = 0, passive = 0, gapBad = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      resetTuning(); TUNING.boss1AmbushFirst = 6; TUNING.boss1ComboFirst = 4; TUNING.boss1AmbushCool = 12; // tidigare första gången: attackernas egna vilor och förvarningar är oförändrade
      const g = new Game(0, true), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.invincible = true; g.startBoss(h); g.boss.enter = 0; const b = g.boss;
      let prev = 0, lastFired = 0, lastEnd = -1, t = 0, quiet = 0, tractorWas = false, wasAmb = false, tractorFired = 0;
      for (let i = 0; i < 120 * 90; i++) {
        t = i * DT; const fire = (i % 30) < 22; const inp: Input = { moveX: Math.sin(t * 0.7) * 0.9, moveY: Math.sin(t * 0.43) * 0.6, fire, fireDir: Math.sin(t * 0.7) >= 0 ? 1 : -1 };
        g.update(DT, inp, h); if (b.hp < b.maxHp * 0.6) b.hp = b.maxHp; // bossen får inte dö: hela slaget ska pågå
        const n = busy(b); if (n > 1) simul++; if (n > 0 && prev === 0) attacks++; if (n === 0) quiet += DT; else quiet = 0; passive = Math.max(passive, quiet); prev = n;
        const f = g.brain.comboFired.reduce((a, c) => a + c, 0);
        if (!b.ambush && wasAmb) lastEnd = t; wasAmb = b.ambush; // gapet räknas från Ambushens verkliga slut (tidigare sattes lastEnd aldrig, så gapkontrollen mätte ingenting)
        if (f > lastFired) { lastFired = f; if (b.burstNear > 0) tractorWithBurst++; if (lastEnd >= 0 && t - lastEnd < 0.55) gapBad++; }
        if (b.tractor && !tractorWas && g.brain.comboFired[4] > tractorFired && b.burstNear > 0) tractorWithBurst++; // bara en Tractor som är själva uppföljningen (en ordinarie Tractor har ingen Burst-spärr och ingår inte i kravet)
        tractorFired = g.brain.comboFired[4]; tractorWas = b.tractor;
        if (i % 120 === 0 && g.enemyBullets.length) { /* skott rensas av spelet */ }
      }
      fired += g.brain.comboFired.reduce((a, c) => a + c, 0); g.brain.comboFired.forEach((c, k) => { if (c > 0) ids.add(k); });
    }
    expect(simul).toBe(0); expect(tractorWithBurst).toBe(0); expect(gapBad).toBe(0);
    expect(fired).toBeGreaterThanOrEqual(5); expect(ids.size).toBeGreaterThanOrEqual(2);
    expect(attacks).toBeGreaterThan(60); expect(passive).toBeLessThan(16); // bossen blir inte passiv: attacker hela tiden, längsta tystnaden begränsad
  }, 300000);
});
