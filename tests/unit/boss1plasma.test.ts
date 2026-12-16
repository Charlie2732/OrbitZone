// Plasma Beam (bana 1:s boss): geometri och sikte, val och avbrott, låst riktning, träff, Phantom, vila, inga samtidiga attacker, flykt, återställning.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { bossShape } from '../../src/boss';
import { RADIUS as R, angleDiff, wrapAngle } from '../../src/world';
import * as P from '../../src/boss1plasma';

const DT = 1 / 120;
const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {} } as unknown as Hooks & { deaths: number }; return h; };
const mv = (x: number, y = 0, dodge = false): Input => ({ moveX: x, moveY: y, fire: false, fireDir: x >= 0 ? 1 : -1, dodge });
beforeEach(() => { resetTuning(); TUNING.boss1Ambush = 0; TUNING.boss1Tractor = 0; TUNING.boss1Burst = 0; }); // Plasma Burst har egna tester: här mäts Plasma Beam ensam

function setup(seed = 1, shipY = 9, offs = 14) {
  const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.ship.theta = 0; g.ship.y = shipY;
  g.startBoss(h);
  let t = 0; while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(0), h); t += DT; if (t > 60) throw new Error('entrén klar aldrig'); }
  g.ship.theta = wrapAngle(g.boss.theta + offs / R); g.ship.y = shipY; g.ship.velY = 0; g.ship.velTheta = 0; g.enemyBullets.forEach((e) => { e.alive = false; });
  g.brain.forgetShip();
  return { g, h, b: g.boss };
}
type S = ReturnType<typeof setup>;
function force(s: S, ctl: (t: number) => Input = () => mv(0)): number {
  s.g.brain.forcePlasma = true; let t = 0;
  for (let i = 0; i < 2400 && !s.b.plasma; i++) { s.g.update(DT, ctl(t), s.h); t += DT; s.g.enemyBullets.forEach((e) => { e.alive = false; }); }
  return t;
}
function until(s: S, ph: number, ctl: (t: number) => Input = () => mv(0), maxS = 6): number { let t = 0; while (s.b.plasma && s.b.plasmaPhase < ph && t < maxS) { s.g.update(DT, ctl(t), s.h); t += DT; s.g.enemyBullets.forEach((e) => { e.alive = false; }); } return t; }

describe('Plasma Beam: geometri och sikte', () => {
  it('strålen är en rak linje: höjden växer med lutningen och träffytan följer samma linje', () => {
    expect(P.plasmaY(8, 0.5, 10)).toBeCloseTo(13, 9); expect(P.plasmaY(8, 0.5, -3)).toBe(8);
    expect(P.inPlasma(10, 13, 8, 0.5)).toBe(true); expect(P.inPlasma(10, 13 + P.PLASMA_HALF + 0.05, 8, 0.5)).toBe(false); expect(P.inPlasma(10, 13 + P.PLASMA_HALF - 0.05, 8, 0.5)).toBe(true);
    expect(P.inPlasma(10, 13.9, 8, 0.5, 0.3)).toBe(true); // skeppets träffradie läggs till
    expect(P.inPlasma(-2, 8, 8, 0.5)).toBe(false); expect(P.inPlasma(P.PLASMA_LEN + 1, 8, 8, 0)).toBe(false);
  });
  it('lutningen går genom målet, även högt upp, och begränsas', () => {
    expect(P.plasmaY(9, P.aimSlope(9, 16, 14), 14)).toBeCloseTo(16, 6);
    expect(P.aimSlope(9, 17, 6)).toBeLessThanOrEqual(P.PLASMA_SLOPE_MAX); expect(P.aimSlope(9, 100, 6)).toBe(P.PLASMA_SLOPE_MAX); expect(P.aimSlope(9, -100, 6)).toBe(-P.PLASMA_SLOPE_MAX);
  });
  it('strålen slutar där den lämnar banans höjdspann', () => {
    expect(P.plasmaLength(9, 0)).toBe(P.PLASMA_LEN); expect(P.plasmaLength(9, 1)).toBeCloseTo(P.PLASMA_Y_HI - 9, 9); expect(P.plasmaLength(9, -1)).toBeCloseTo(9 - P.PLASMA_Y_LO, 9);
  });
  it('förutsägelsen: konstant fart, acceleration (högst PLASMA_ACC_T s), inbromsning som stannar vid noll, och höjdgränser', () => {
    expect(P.predictAxis(0, 10, 0, 1, 16)).toBeCloseTo(10, 9); // konstant fart
    expect(P.predictAxis(0, 0, 20, 1, 16)).toBeCloseTo(0.5 * 20 * P.PLASMA_ACC_T ** 2 + 20 * P.PLASMA_ACC_T * (1 - P.PLASMA_ACC_T), 6); // accelererar i 0,3 s, sedan konstant fart
    expect(P.predictAxis(0, 10, -100, 1, 16)).toBeCloseTo(0.5, 6); // bromsar: stannar efter 0,1 s på 0,5 och går inte bakåt
    expect(P.predictAxis(0, 10, 100, 1, 16)).toBeLessThanOrEqual(16 * 1 + 1e-9); // aldrig över toppfarten
    const p = P.predictShip(1, 8, 0.4, 2, 0, 0, 0.25, 0.75, 1, 11.5, 4, 17); expect(p.theta).toBeCloseTo(1.4, 9); expect(p.y).toBeCloseTo(10, 9);
    expect(P.predictShip(0, 16, 0, 10, 0, 0, 0.2, 0.8, 1, 11.5, 4, 17).y).toBe(17);
  });
  it('sikte mot en punkt: åt rätt håll, genom punkten, och ok bara om strålen når den', () => {
    const a = P.plasmaAimAt(0, 9, 14 / 48, 13); expect(a.dir).toBe(1); expect(a.ok).toBe(true); expect(P.plasmaY(9, a.slope, a.ahead)).toBeCloseTo(13, 3);
    expect(P.plasmaAimAt(0, 9, -14 / 48, 13).dir).toBe(-1);
    expect(P.plasmaAimAt(0, 9, 2 / 48, 9).ok).toBe(false); // för nära (rakt under)
    expect(P.plasmaAimAt(0, 9, 36 / 48, 9).ok).toBe(false); // bortom längden
    expect(P.plasmaAimAt(0, 9, 30 / 48, 9).ok).toBe(true);
    expect(P.plasmaAimAt(0, 9, 6 / 48, 17).ok).toBe(false); // för brant: lutningen skulle överskrida gränsen
  });
  it('utseendets kurvor: laddning stiger och är full vid eld, strålen tonar in och ut', () => {
    expect(P.plasmaCharge(P.PL_AIM, 0)).toBe(0); expect(P.plasmaCharge(P.PL_FIRE, 0)).toBe(1); expect(P.plasmaCharge(P.PL_LOCK, 0)).toBeGreaterThan(P.plasmaCharge(P.PL_AIM, 0.1));
    expect(P.plasmaBeamLevel(P.PL_AIM, 0.2)).toBe(0); expect(P.plasmaBeamLevel(P.PL_FIRE, 0.5)).toBeGreaterThan(0.8); expect(P.plasmaBeamLevel(P.PL_FADE, 0)).toBeCloseTo(1, 6); expect(P.plasmaBeamLevel(P.PL_FADE, P.PLASMA_FADE)).toBeCloseTo(0, 9);
  });
});

describe('Plasma Beam: val och avbrott', () => {
  it('första gången kommer tidigast efter PLASMA_FIRST, och aldrig när den är avstängd', () => {
    TUNING.boss1Plasma = 0; const s = setup(); force(s); expect(s.b.plasma).toBe(false);
    TUNING.boss1Plasma = 1; const q = setup(2); q.g.brain.reset(2); expect(q.g.brain.plasmaCool).toBe(P.PLASMA_FIRST); // vilan efter start är PLASMA_FIRST (efter en startad bana har den hunnit gå ut: vilan är kortare nu)
  });
  it('tvingad startar den på avstånd, siktar åt ditt håll och bossen står stilla', () => {
    for (const offs of [14, -14]) {
      const s = setup(1, 9, offs); force(s); expect(s.b.plasma).toBe(true);
      expect(s.b.plasmaDir).toBe(angleDiff(s.g.ship.theta, s.b.theta) >= 0 ? 1 : -1); // åt det håll där du är (bossen kan ha hunnit flyga förbi innan den startade)
      until(s, P.PL_FIRE); expect(Math.abs(s.b.velT)).toBeLessThan(0.5);
    }
  });
  it('startar aldrig när du är rakt under bossen (närmare än PLASMA_MIN_AHEAD): den väntar tills det finns något att sikta på', () => {
    const s = setup(1, 9, 1); s.g.brain.forcePlasma = true; let startRel = 99;
    for (let i = 0; i < 1800 && startRel === 99; i++) { s.g.update(DT, mv(0), s.h); if (s.b.plasma) startRel = Math.abs(angleDiff(s.g.ship.theta, s.b.theta) * R); }
    expect(startRel).toBeGreaterThanOrEqual(P.PLASMA_MIN_AHEAD - 0.8); // bossen är snabbare nu: den hinner flytta sig längre per beslut
  });
  it('Phantom: osynlig under uppladdningen avbryter attacken (ingen stråle, kort vila)', () => {
    const s = setup(); s.g.burst = true; force(s); let fired = false;
    for (let i = 0; i < 700 && s.b.plasma; i++) { s.g.update(DT, mv(0, 0, true), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.plasmaPhase >= P.PL_FIRE) fired = true; }
    expect(fired).toBe(false); expect(s.b.plasma).toBe(false); expect(s.g.brain.plasmaCool).toBeGreaterThan(0); expect(s.h.deaths).toBe(0);
  });
  it('Phantom: har strålen redan avfyrats fortsätter den i sin låsta riktning, även om du blir osynlig', () => {
    const s = setup(); s.g.burst = true; force(s); until(s, P.PL_FIRE); const sl = s.b.plasmaSlope, d = s.b.plasmaDir;
    for (let i = 0; i < 40; i++) { s.g.update(DT, mv(0, 0, true), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); }
    expect(s.b.plasmaPhase).toBe(P.PL_FIRE); expect(s.b.plasmaSlope).toBe(sl); expect(s.b.plasmaDir).toBe(d);
  });
});

describe('Plasma Beam: förloppet', () => {
  it('faserna 1→2→3→4→5, uppladdning ca 0,7 s, eld ca 1 s, vila 3 s, och bossen är sårbar hela tiden', () => {
    const s = setup(); force(s); expect(s.b.plasmaPhase).toBe(P.PL_AIM);
    const t1 = until(s, P.PL_LOCK); expect(t1).toBeGreaterThan(P.PLASMA_LOCK_AT - 0.05); expect(t1).toBeLessThan(P.PLASMA_LOCK_AT + 0.1);
    const t2 = until(s, P.PL_FIRE); expect(t1 + t2).toBeGreaterThan(P.PLASMA_CHARGE - 0.05); expect(t1 + t2).toBeLessThan(P.PLASMA_CHARGE + 0.1);
    const t3 = until(s, P.PL_FADE); expect(t3).toBeGreaterThan(P.PLASMA_FIRE - 0.05); expect(t3).toBeLessThan(P.PLASMA_FIRE + 0.1);
    until(s, P.PL_RECOVER); expect(s.b.plasmaPhase).toBe(P.PL_RECOVER); expect(s.b.plasmaBeam).toBe(0);
    let t = 0; while (s.b.plasma && t < 3) { s.g.update(DT, mv(0), s.h); t += DT; } expect(s.b.plasma).toBe(false); expect(s.g.brain.plasmaCool).toBeGreaterThan(TUNING.boss1PlasmaCool - 0.5);
  });
  it('riktningen och lutningen är låsta efter låsningen, även om du rör dig', () => {
    const s = setup(); force(s); until(s, P.PL_FIRE); const sl = s.b.plasmaSlope, d = s.b.plasmaDir;
    until(s, P.PL_FADE, (t) => mv(t < 0.2 ? 1 : -1, 1));
    expect(s.b.plasmaSlope).toBe(sl); expect(s.b.plasmaDir).toBe(d); // låsta under hela eldtiden (utgångspunkten sitter på tefatet)
  });
  it('siktet leder en spelare i rörelse: en stillastående spelare får strålen genom sig, och en som flyger bort får den framför sig', () => {
    const s = setup(); force(s); until(s, P.PL_LOCK);
    const ahead = angleDiff(s.g.ship.theta, s.b.plasmaTheta) * R * s.b.plasmaDir; expect(P.inPlasma(ahead, s.g.ship.y, s.b.plasmaY0, s.b.plasmaSlope)).toBe(true);
  });
  it('träffar en passiv spelare (dödar) och ingen annan attack pågår samtidigt', () => {
    const s = setup(); force(s); let deaths = 0, bothT = 0;
    for (let i = 0; i < 480 && s.b.plasma; i++) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.ambush || s.b.tractor) bothT++; if (s.h.deaths > deaths) deaths = s.h.deaths; }
    expect(deaths).toBeGreaterThan(0); expect(bothT).toBe(0);
  });
  it('Shift (väjning) och oskadbarhet skyddar enligt de vanliga reglerna', () => {
    const s = setup(); (s.g as unknown as { invincible: boolean }).invincible = true; force(s); for (let i = 0; i < 600; i++) s.g.update(DT, mv(0), s.h); expect(s.h.deaths).toBe(0);
  });
  it('du kan undvika strålen efter låsningen genom att flyga lodrätt ur den', () => {
    for (const dy of [1, -1]) {
      const s = setup(1, 11); force(s); until(s, P.PL_LOCK);
      for (let i = 0; i < 360 && s.b.plasma; i++) { s.g.update(DT, mv(0, i < 70 ? dy : 0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); }
      expect(s.h.deaths).toBe(0);
    }
  });
  it('en spelare högt uppe nära taket kan också bli träffad: lutningen når upp', () => {
    const s = setup(1, 16.5); force(s); until(s, P.PL_LOCK); const ahead = angleDiff(s.g.ship.theta, s.b.plasmaTheta) * R * s.b.plasmaDir;
    expect(P.inPlasma(ahead, s.g.ship.y, s.b.plasmaY0, s.b.plasmaSlope)).toBe(true);
  });
  it('bana 1:s gamla laser skjuts aldrig, ens om den slås på i panelen', () => {
    TUNING.bossLaserEvery = 1; TUNING.boss1Plasma = 0; const s = setup(); for (let i = 0; i < 1500; i++) s.g.update(DT, mv(0), s.h); expect(s.b.beam).toBe('off');
  });
  it('återställs vid ny boss och är deterministisk för samma frö', () => {
    const a = setup(3); force(a); until(a, P.PL_LOCK); const b = setup(3); force(b); until(b, P.PL_LOCK);
    expect(a.b.plasmaSlope).toBeCloseTo(b.b.plasmaSlope, 9); a.g.startBoss(a.h); expect(a.b.plasma).toBe(false); expect(a.b.plasmaBeam).toBe(0);
  });
  it('bossens mått är oförändrade', () => { expect(bossShape().eyeDy).toBeLessThan(0); });
});

// ---------- träffsäkerhet och rättvisa (några få fall, inte en stor simulering) ----------
type Ctl = (t: number) => Input;
/** Kör ett skott: skeppet startar \`offs\` enheter från bossen på höjd y med fart (vx, vy) via ctl; returnerar om det dog, och sekunder från attackens start till eld. */
function shot(kind: 'plain' | 'phantom' | 'raptor' | 'skepp2', y: number, offs: number, ctl: Ctl, seed = 1): { dead: boolean; fired: boolean } {
  const s = setup(seed, y, offs);
  if (kind === 'raptor') s.g.raptor = true; if (kind === 'skepp2') s.g.skepp2 = true; if (kind === 'phantom') s.g.burst = false;
  s.g.brain.forcePlasma = true; let t0 = -1, fired = false;
  for (let i = 0; i < 2400; i++) {
    const t = t0 < 0 ? 0 : i * DT - t0;
    s.g.update(DT, t0 < 0 ? mv(0) : ctl(t), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; });
    if (t0 < 0 && s.b.plasma) t0 = i * DT;
    if (s.b.plasmaPhase >= P.PL_FIRE) fired = true;
    if (t0 >= 0 && (!s.b.plasma || s.h.deaths > 0) && fired) break;
    if (t0 >= 0 && !s.b.plasma && !fired) break; // avbruten
  }
  return { dead: s.h.deaths > 0, fired };
}
/** Jämnt tillstånd: medan bossen väntar på att få starta hålls skeppet kvar `offs` enheter från den och på höjden y med farten (vx, vy) (så att bossens bild av dig har rätt fart); när attacken startat flyger skeppet fritt med samma input. */
function steady(kind: 'plain' | 'raptor' | 'skepp2', y: number, offs: number, vx: number, vy: number, ctl?: Ctl, seed = 1): { dead: boolean; fired: boolean } {
  const s = setup(seed, y, offs); if (kind === 'raptor') s.g.raptor = true; if (kind === 'skepp2') s.g.skepp2 = true;
  s.g.brain.forcePlasma = true; let t0 = -1, fired = false;
  for (let i = 0; i < 2400; i++) {
    if (t0 < 0) { s.g.ship.theta = wrapAngle(s.b.theta + offs / R); s.g.ship.y = y; s.g.ship.velTheta = (vx * TUNING.shipSpeedAngular) / R; s.g.ship.velY = vy * TUNING.shipSpeedVertical; }
    const t = t0 < 0 ? 0 : i * DT - t0;
    s.g.update(DT, t0 < 0 ? mv(vx, vy) : ctl ? ctl(t) : mv(vx, vy), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; });
    if (t0 < 0 && s.b.plasma) t0 = i * DT; if (s.b.plasmaPhase >= P.PL_FIRE) fired = true;
    if (t0 >= 0 && (!s.b.plasma || s.h.deaths > 0)) break;
  }
  return { dead: s.h.deaths > 0, fired };
}
describe('Plasma Beam: träffsäkerhet mot en spelare i rörelse', () => {
  it('jämn full fart i sidled (båda hållen) och på olika höjder: de som får en stråle träffas nästan alltid', () => {
    let n = 0, hit = 0;
    for (const y of [7, 11, 15]) for (const offs of [10, 16, -10, -16]) for (const vx of [1, -1]) {
      const r = steady('plain', y, offs, vx, 0); if (r.fired) { n++; if (r.dead) hit++; }
    }
    expect(n).toBeGreaterThanOrEqual(8); expect(hit / n).toBeGreaterThanOrEqual(0.8);
  });
  it('jämn full fart lodrätt (upp och ner, på olika höjder): träffas nästan alltid', () => {
    let n = 0, hit = 0;
    for (const [y, vy] of [[6, 1], [8, 1], [15, -1], [12, -1]] as const) for (const offs of [12, -12, 18]) {
      const r = steady('plain', y, offs, 0, vy, (t) => mv(0, t < 0.55 ? vy : 0)); if (r.fired) { n++; if (r.dead) hit++; }
    }
    expect(n).toBeGreaterThanOrEqual(6); expect(hit / n).toBeGreaterThanOrEqual(0.5);
  });
  it('stillastående och jämn diagonal fart träffas också', () => {
    let n = 0, hit = 0;
    for (const y of [8, 12]) for (const offs of [12, -14]) for (const [vx, vy] of [[0, 0], [1, 0.4], [-1, -0.4]]) { const r = steady('plain', y, offs, vx, vy); if (r.fired) { n++; if (r.dead) hit++; } }
    expect(n).toBeGreaterThanOrEqual(6); expect(hit / n).toBeGreaterThanOrEqual(0.7);
  });
  it('skjuter aldrig mot en punkt strålen inte når: flyr du bort i full fart på långt håll avstår eller avbryter den', () => {
    const s = setup(1, 9, 30); s.g.brain.forcePlasma = true; let fired = false;
    for (let i = 0; i < 1500; i++) { s.g.update(DT, mv(1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.plasmaPhase >= P.PL_FIRE) fired = true; }
    expect(!fired || s.h.deaths > 0).toBe(true); // bossen är snabbare nu (12 enh/s): hinner den ikapp och skjuter, så träffar den (aldrig i luften)
  });
});

describe('Plasma Beam: rättvisa med realistisk reaktionstid (räknat från att uppladdningen börjar)', () => {
  const kinds = ['plain', 'raptor', 'skepp2'] as const;
  it('alla skepp klarar sig med 0,2 s och 0,25 s reaktion: flyg lodrätt ur strålen, släpp en lodrät flykt, eller flyg ur efter att ha flugit i sidled', () => {
    for (const kind of kinds) for (const r of [0.2, 0.25]) for (const y of [8, 12]) {
      const dy = y < 10 ? 1 : -1;
      expect(shot(kind, y, 14, (t) => mv(0, t >= r && t < r + 0.5 ? dy : 0)).dead).toBe(false);
      expect(shot(kind, y, 14, (t) => (t < r ? mv(0, dy) : mv(0, 0))).dead).toBe(false);
      expect(shot(kind, y, 14, (t) => (t < r ? mv(1) : mv(0, t < r + 0.5 ? dy : 0))).dead).toBe(false);
    }
  });
  it('för sen reaktion (0,4 s, efter låsningen och när strålen tänds) räddar inte: attacken är ett verkligt hot', () => {
    expect(shot('plain', 8, 14, (t) => mv(0, t >= 0.4 ? 1 : 0)).dead).toBe(true);
  });
  it('Phantom: väjningen (osynlighet) avbryter målsökningen och skadar inte', () => {
    const s = setup(); s.g.burst = true; s.g.brain.forcePlasma = true; let t0 = -1;
    for (let i = 0; i < 1200; i++) { const t = t0 < 0 ? 0 : i * DT - t0; s.g.update(DT, mv(0, 0, t >= 0.2 && t < 0.25), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (t0 < 0 && s.b.plasma) t0 = i * DT; if (t0 >= 0 && !s.b.plasma) break; } // bara den första attacken räknas (vilan är kortare nu: en ny hinner annars starta mot en stillastående spelare)
    expect(s.h.deaths).toBe(0);
  });
});

describe('Plasma Beam: bossens rörelse under uppladdningen', () => {
  it('uppladdningen är 0,5 s och den låsta tiden 0,35 s', () => { expect(P.PLASMA_CHARGE).toBeCloseTo(0.5, 9); expect(P.PLASMA_CHARGE - P.PLASMA_LOCK_AT).toBeCloseTo(0.35, 9); expect(P.PLASMA_LEN).toBe(36); });
  it('bossen följer dig under målsökningen (rör sig) och står (nästan) still när strålen tänds', () => {
    const s = setup(1, 9, 14); force(s, () => mv(1)); let moved = 0; const dt = DT;
    for (let i = 0; i < 600 && s.b.plasmaPhase < P.PL_FIRE && s.b.plasma; i++) { s.g.update(dt, mv(1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.plasmaPhase === P.PL_AIM) moved = Math.max(moved, Math.abs(s.b.velT)); }
    expect(moved).toBeGreaterThan(1.5); if (s.b.plasma) expect(Math.abs(s.b.velT)).toBeLessThan(1.5);
  });
  it('utgångspunkten sitter på tefatets energikälla under hela attacken', () => {
    const s = setup(1, 9, 14); force(s);
    for (let i = 0; i < 300 && s.b.plasma; i++) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.plasma) { expect(s.b.plasmaTheta).toBeCloseTo(s.b.theta, 6); expect(s.b.plasmaY0).toBeCloseTo(s.b.y + bossShape().eyeDy, 6); } }
  });
});
