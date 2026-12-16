// Tractor Beam (bana 1:s boss): geometri och dragkraft, val och avbrott, faser, flykt för alla skepp, ring/laser frysta, samspel med Ambush, återställning.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { bossShape } from '../../src/boss';
import { RADIUS as R, HEIGHT, angleDiff } from '../../src/world';
import * as T from '../../src/boss1tractor';

const DT = 1 / 120;
const mkH = (): Hooks & { deaths: number } => { const h = { deaths: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {} }; return h as never; };
const mv = (x: number, y = 0, dodge = false): Input => ({ moveX: x, moveY: y, fire: false, fireDir: x >= 0 ? 1 : -1, dodge });
beforeEach(() => { resetTuning(); TUNING.boss1Ambush = 0; });

type Kind = 'plain' | 'phantom' | 'raptor' | 'skepp2';
function setup(seed = 1, shipY = 7, kind: Kind = 'plain') {
  const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = seed; g.ship.theta = 0; g.ship.y = shipY;
  if (kind === 'raptor') g.raptor = true; if (kind === 'skepp2') g.skepp2 = true;
  g.startBoss(h);
  let t = 0; while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(0), h); t += DT; if (t > 60) throw new Error('entrén klar aldrig'); }
  g.enemyBullets.forEach((e) => { e.alive = false; }); g.ship.y = shipY; g.ship.velY = 0; g.ship.velTheta = 0;
  return { g, h, b: g.boss };
}
function force(s: ReturnType<typeof setup>): void { s.g.brain.forceTractor = true; s.b.ringTimer = 8; for (let i = 0; i < 2400 && !s.b.tractor; i++) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); } }
/** Kör tills fasen börjar (eller tar slut). */
function untilPhase(s: ReturnType<typeof setup>, ph: number, ctl: (t: number) => Input = () => mv(0), maxS = 12): number {
  let t = 0; while (s.b.tractor && s.b.tractorPhase < ph && t < maxS) { s.g.update(DT, ctl(t), s.h); t += DT; } return t;
}
const dxOf = (s: ReturnType<typeof setup>): number => angleDiff(s.g.ship.theta, s.b.theta) * R;
const hOf = (s: ReturnType<typeof setup>): number => s.b.y - bossShape().ry - s.g.ship.y;

describe('Tractor Beam: geometri och dragkraft', () => {
  it('strålens mått: konen växer nedåt, och området där kraften verkar är exakt konen', () => {
    expect(T.coneHalf(0)).toBeCloseTo(T.TRACTOR_W0, 9); expect(T.coneHalf(T.TRACTOR_LEN)).toBeCloseTo(T.TRACTOR_W0 + T.TRACTOR_WK * T.TRACTOR_LEN, 9);
    expect(T.inCone(0, 1)).toBe(true); expect(T.inCone(T.coneHalf(4) + 0.01, 4)).toBe(false); expect(T.inCone(0, -0.1)).toBe(false); expect(T.inCone(0, T.TRACTOR_LEN + 0.1)).toBe(false);
    const o = { vx: 0, vy: 0 };
    for (const [dx, h] of [[T.coneHalf(4) + 0.01, 4], [0, -1], [0, T.TRACTOR_LEN + 0.5], [9, 3]]) { T.pullVelocity(dx, h, 1, 16, 11.5, o); expect(o.vx).toBe(0); expect(o.vy).toBe(0); }
  });
  it('dragkraften pekar mot mitten och uppåt, växer mot tefatet och tonar mjukt ut mot konens kant', () => {
    const o = { vx: 0, vy: 0 };
    T.pullVelocity(1.5, 6, 1, 16, 11.5, o); expect(o.vx).toBeLessThan(0); expect(o.vy).toBeGreaterThan(0);
    T.pullVelocity(-1.5, 6, 1, 16, 11.5, o); expect(o.vx).toBeGreaterThan(0);
    T.pullVelocity(0, 6, 1, 16, 11.5, o); const far = o.vy; T.pullVelocity(0, 1.5, 1, 16, 11.5, o); expect(o.vy).toBeGreaterThan(far);
    const w = T.coneHalf(4); T.pullVelocity(w * 0.99, 4, 1, 16, 11.5, o); const edge = Math.hypot(o.vx, o.vy); T.pullVelocity(w * 0.3, 4, 1, 16, 11.5, o); expect(edge).toBeLessThan(Math.hypot(o.vx, o.vy) * 0.2);
  });
  it('taket: dragkraften är alltid klart under skeppets egen toppfart, även vid dubbel styrka och med andra skeppsfarter', () => {
    const o = { vx: 0, vy: 0 };
    for (const [A, V] of [[16, 11.5], [8, 6], [30, 14], [4, 1]]) for (const k of [0.3, 1, 2]) for (let dx = -6; dx <= 6; dx += 0.5) for (let h = 0.1; h < T.TRACTOR_LEN; h += 0.4) {
      T.pullVelocity(dx, h, k, A, V, o); expect(Math.abs(o.vx)).toBeLessThanOrEqual(T.PULL_LAT_CAP * A + 1e-9); expect(o.vy).toBeLessThanOrEqual(T.PULL_UP_CAP * V + 1e-9);
    }
  });
  it('höjdutrymmet följer tefatets verkliga träffyta', () => {
    const ry = bossShape().ry;
    expect(T.tractorMaxShipY(15.4, ry)).toBeCloseTo(15.4 - ry - T.TRACTOR_H0 - T.TRACTOR_MARGIN, 9);
    expect(T.tractorMaxShipY(15.4, ry * 2)).toBeLessThan(T.tractorMaxShipY(15.4, ry)); // ett större tefat kräver mer plats
  });
  it('utseendets kurvor: laddning bara under förvarningen, full under strålen', () => {
    expect(T.tractorCharge(T.TR_POS, 1)).toBe(0); expect(T.tractorCharge(T.TR_CHARGE, 0)).toBe(0); expect(T.tractorCharge(T.TR_CHARGE, T.TRACTOR_WARN)).toBeCloseTo(1, 9); expect(T.tractorCharge(T.TR_BEAM, 0)).toBe(1); expect(T.tractorCharge(T.TR_RECOVER, 0)).toBe(0);
  });
});

describe('Tractor Beam: val och avbrott', () => {
  it('första gången kommer tidigast efter TRACTOR_FIRST, och aldrig av sig själv när den är avstängd', () => {
    expect(new Game(0, false).brain.tractorCool).toBe(T.TRACTOR_FIRST);
    TUNING.boss1Tractor = 0; const s = setup(); let any = false;
    for (let i = 0; i < 120 * 40; i++) { s.g.update(DT, mv(0), s.h); if (s.b.tractor) any = true; }
    expect(any).toBe(false);
  });
  it('flyger du nära taket väljs den inte (inte ens tvingad)', () => {
    const s = setup(1, 14.5); s.g.brain.forceTractor = true; s.b.ringTimer = 8; let any = false;
    for (let i = 0; i < 120 * 6; i++) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); s.b.ringTimer = 8; if (s.b.tractor) any = true; }
    expect(any).toBe(false);
  });
  it('finns plats väljs den (tvingad) och bossen lägger sig rakt ovanför skeppet', () => {
    const s = setup(); force(s); expect(s.b.tractor).toBe(true);
    untilPhase(s, T.TR_CHARGE);
    expect(Math.abs(dxOf(s))).toBeLessThan(2.5); expect(hOf(s)).toBeGreaterThan(2.5); expect(hOf(s)).toBeLessThan(T.TRACTOR_H0 + 1.5);
  });
  it('osynlig före strålen avbryter attacken: ingen dragkraft någonsin, och lång vila', () => {
    const s = setup(2, 7, 'phantom'); force(s); s.g.burst = true; let pulled = 0, i = 0;
    while (s.b.tractor && i < 1200) { s.g.update(DT, mv(0, 0, true), s.h); pulled = Math.max(pulled, s.b.tractorPull); i++; }
    expect(s.b.tractor).toBe(false); expect(pulled).toBe(0); expect(s.g.brain.tractorCool).toBeGreaterThan(0);
  });
  it('byter du höjd mycket under förvarningen avbryts attacken innan strålen tänds', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_CHARGE); expect(s.b.tractorPhase).toBe(T.TR_CHARGE);
    let beam = false, i = 0;
    while (s.b.tractor && i < 1200) { s.g.update(DT, mv(0, 1), s.h); if (s.b.tractorPhase >= T.TR_BEAM) beam = true; i++; } // du stiger rakt upp
    expect(beam).toBe(false); expect(s.b.tractor).toBe(false);
  });
  it('en spelare som rör sig lugnt åt sidan följs: bossen hänger med under laddningen och strålen tänds', () => {
    for (const seed of [1, 2, 3]) {
      const s = setup(seed); force(s); untilPhase(s, T.TR_CHARGE); let beam = false, i = 0, maxRel = 0;
      while (s.b.tractor && i < 120 * 12) { s.g.update(DT, mv(0.3), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.tractorPhase === T.TR_BEAM) beam = true; maxRel = Math.max(maxRel, Math.abs(dxOf(s))); i++; }
      expect(beam).toBe(true); expect(maxRel).toBeLessThan(T.TRACTOR_ABORT_X + 4);
    }
  });
  it('bossen följer med upp till rycktoppfarten och går inte snabbare än så', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_CHARGE); let maxV = 0, i = 0;
    while (s.b.tractor && i < 120 * 6) { s.g.update(DT, mv(1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); maxV = Math.max(maxV, Math.abs(s.b.velT)); i++; }
    expect(maxV).toBeLessThanOrEqual(TUNING.boss1Dash + 0.5);
  });
  it('tappar den dig verkligen (60 enheter bort under laddningen) avbryter den innan strålen tänds', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_CHARGE); s.g.ship.theta += 60 / R; let beam = false, i = 0;
    while (s.b.tractor && i < 120 * 8) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.tractorPhase >= T.TR_BEAM) beam = true; i++; }
    expect(beam).toBe(false); expect(s.b.tractor).toBe(false); expect(s.g.brain.tractorCool).toBeGreaterThan(0);
  });
  it('bossen bromsar färdigt innan strålen tänds och står sedan helt still under hela strålen', () => {
    for (const seed of [1, 2, 3]) {
      const s = setup(seed); force(s); untilPhase(s, T.TR_CHARGE); let i = 0;
      while (s.b.tractor && s.b.tractorPhase < T.TR_BEAM && i < 120 * 12) { s.g.update(DT, mv(0.3), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++; }
      if (s.b.tractorPhase !== T.TR_BEAM) continue;
      expect(Math.abs(s.b.velT)).toBeLessThan(0.4); expect(Math.abs(s.b.velY)).toBeLessThan(0.4);
      const th0 = s.b.theta, y0 = s.b.y; let drift = 0, j = 0;
      while (s.b.tractorPhase === T.TR_BEAM && j < 120 * 5) { s.g.update(DT, mv(1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); drift = Math.max(drift, Math.abs(angleDiff(s.b.theta, th0)) * R, Math.abs(s.b.y - y0)); j++; }
      expect(drift).toBeLessThan(0.3);
    }
  });
  it('förvarningen är full och synlig under hela den extra väntan, som är högst TRACTOR_WAIT_MAX + bromstiden', () => {
    const s = setup(2); force(s); untilPhase(s, T.TR_CHARGE); let tIn = 0, minCharge = 1, i = 0;
    while (s.b.tractor && s.b.tractorPhase === T.TR_CHARGE && i < 120 * 12) { s.g.update(DT, mv(0.6), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.tractorPhase === T.TR_CHARGE) { tIn += DT; if (s.b.tractorT >= T.TRACTOR_WARN) minCharge = Math.min(minCharge, s.b.tractorCharge); } i++; }
    expect(minCharge).toBeGreaterThan(0.99); expect(tIn).toBeLessThan(T.TRACTOR_WARN + T.TRACTOR_WAIT_MAX + T.TRACTOR_BRAKE_MAX + 0.2);
  });
});

describe('Tractor Beam: förloppet', () => {
  it('faserna 1→2→3→4→5, förvarning ca 1,5 s utan dragkraft, strålen högst 4 s, och bossen är sårbar hela tiden', () => {
    const s = setup(); force(s); const seen: number[] = []; const tPh: Record<number, number> = {}; let pullBeforeBeam = 0, ghost = false, i = 0;
    while (s.b.tractor && i < 120 * 20) {
      const ph = s.b.tractorPhase; if (seen[seen.length - 1] !== ph) seen.push(ph); tPh[ph] = (tPh[ph] ?? 0) + DT;
      if (ph < T.TR_BEAM) pullBeforeBeam = Math.max(pullBeforeBeam, s.b.tractorPull); if (s.b.ghost) ghost = true;
      s.g.update(DT, mv(0, 0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++;
      if (s.b.tractorPhase === T.TR_BEAM && s.g.ship.y > s.b.y - 2) s.g.ship.y = s.b.y - 6; // den här testen mäter faserna, inte att skeppet dras in
    }
    expect(seen).toEqual([1, 2, 3, 4, 5]); expect(pullBeforeBeam).toBe(0); expect(ghost).toBe(false);
    expect(tPh[2]).toBeGreaterThan(T.TRACTOR_WARN - 0.05); expect(tPh[2]).toBeLessThan(T.TRACTOR_WARN + 0.1); expect(tPh[3]).toBeLessThanOrEqual(T.TRACTOR_BEAM + 0.1);
    expect(s.g.brain.tractorCool).toBeGreaterThan(TUNING.boss1TractorCool * 0.6);
  });
  it('ring och laser är frysta under hela attacken (inga samtidiga attacker)', () => {
    const s = setup(); force(s); const r0 = s.b.ringTimer, l0 = s.b.laserTimer; let i = 0;
    while (s.b.tractor && i < 120 * 15) { s.g.update(DT, mv(0, -0.2), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.tractor) { expect(s.b.ringTimer).toBeGreaterThanOrEqual(r0 - 1e-9); expect(s.b.laserTimer).toBeGreaterThanOrEqual(l0 - 1e-9); } i++; }
  });
  it('strålen drar skeppet uppåt mot tefatet utan att något teleporteras, och skeppet passerar aldrig taket', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_BEAM); let maxY = 0, maxStep = 0, py = s.g.ship.y, pth = s.g.ship.theta, i = 0;
    while (s.b.tractorPhase === T.TR_BEAM && i < 120 * 6) { s.g.update(DT, mv(0), s.h); maxY = Math.max(maxY, s.g.ship.y); maxStep = Math.max(maxStep, Math.hypot(s.g.ship.y - py, angleDiff(s.g.ship.theta, pth) * R)); py = s.g.ship.y; pth = s.g.ship.theta; i++; if (s.h.deaths) break; }
    expect(maxY).toBeLessThanOrEqual(HEIGHT - 1 + 1e-9); expect(maxStep).toBeLessThan((T.PULL_UP + T.PULL_LAT) * DT * 1.2);
    expect(s.g.ship.y).toBeGreaterThan(7.5); // dras uppåt (eller död av krocken)
  });
  it('passivt dör du av krocken med tefatet (strålen själv skadar inte, krocken följer de vanliga reglerna)', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_BEAM); const d0 = s.h.deaths; let i = 0, inConeBeforeDeath = false;
    while (s.b.tractor && !s.h.deaths && i < 120 * 8) { s.g.update(DT, mv(0), s.h); if (T.inCone(dxOf(s), hOf(s)) && hOf(s) > 2.2) inConeBeforeDeath = true; i++; }
    expect(inConeBeforeDeath).toBe(true); expect(s.h.deaths).toBeGreaterThan(d0);
  });
  it('återställs vid ny boss: inga kvarglömda flaggor eller dragkraft', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_BEAM); s.g.startBoss(s.h);
    expect(s.g.boss.tractor).toBe(false); expect(s.g.boss.tractorPull).toBe(0); expect(s.g.boss.tractorPhase).toBe(0); expect(s.g.boss.tractorCharge).toBe(0);
  });
  it('determinism: samma frö ger samma bana', () => {
    const run = () => { const s = setup(5); force(s); const xs: number[] = []; for (let i = 0; i < 600; i++) { s.g.update(DT, mv(0), s.h); xs.push(s.b.theta, s.b.y); } return xs; };
    expect(run()).toEqual(run());
  });
});

describe('Tractor Beam: alla skepp kan flyga loss', () => {
  const kinds: Kind[] = ['plain', 'phantom', 'raptor', 'skepp2'];
  const ctls: Record<string, (t: number) => Input> = {
    'rakt ut åt höger': () => mv(1), 'rakt ut åt vänster': () => mv(-1), 'ner': () => mv(0, -1), 'ner och åt sidan': () => mv(1, -1),
  };
  for (const kind of kinds) for (const [name, ctl] of Object.entries(ctls)) {
    it(`${kind}: ${name} tar dig ur strålen utan att du dör`, () => {
      for (const seed of [1, 2, 3]) {
        const s = setup(seed, 7, kind); force(s); untilPhase(s, T.TR_BEAM); const d0 = s.h.deaths; let free = false, i = 0;
        while (s.b.tractorPhase === T.TR_BEAM && i < 120 * 5) { s.g.update(DT, ctl(i * DT), s.h); if (!T.inCone(dxOf(s), hOf(s))) { free = true; break; } i++; }
        expect(s.h.deaths).toBe(d0); expect(free).toBe(true);
      }
    });
  }
  it('flyger du in i strålen från sidan och sedan rakt ut igen kommer du loss utan att dö', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_BEAM); s.g.ship.theta += 1 / R * T.TRACTOR_W0 * 0.8; const d0 = s.h.deaths; let free = false;
    for (let i = 0; i < 120 * 4; i++) { s.g.update(DT, mv(1), s.h); if (!T.inCone(dxOf(s), hOf(s))) { free = true; break; } }
    expect(free).toBe(true); expect(s.h.deaths).toBe(d0);
  });
  it('Shift (väjning) stoppar dragningen i sidled medan den pågår (men dragkraften är på före och efter)', () => {
    const s = setup(); force(s); untilPhase(s, T.TR_BEAM); s.g.ship.theta += 1.5 / R; s.g.ship.velTheta = 0;
    for (let i = 0; i < 12; i++) s.g.update(DT, mv(0), s.h);
    const before = dxOf(s); s.g.update(DT, mv(0, 0, true), s.h); expect(s.g.ship.dodgeLeft).toBeGreaterThan(0); expect(s.b.tractorPull).toBeGreaterThan(0.01);
    const x0 = s.g.ship.theta; for (let i = 0; i < 40; i++) s.g.update(DT, mv(0), s.h);
    expect(s.g.ship.dodgeLeft).toBeGreaterThan(0); expect(Math.abs(angleDiff(s.g.ship.theta, x0)) * R).toBeLessThan(0.02); // utan väjning hade 1,5 enheter sidoavstånd dragit mot mitten
    expect(Math.abs(before)).toBeGreaterThan(0.5);
  });
});

describe('Tractor Beam: samspel med Hyperspeed Ambush', () => {
  it('de har egna vilor och startar aldrig varandra medan någon pågår', () => {
    TUNING.boss1Ambush = 1; const s = setup(); s.g.brain.forceTractor = true; s.b.ringTimer = 8;
    for (let i = 0; i < 2400 && !s.b.tractor; i++) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); }
    expect(s.b.tractor).toBe(true); expect(s.b.ambush).toBe(false);
    s.g.brain.forceAmbush = true; let both = false, i = 0;
    while (s.b.tractor && i < 120 * 15) { s.g.update(DT, mv(0, -0.1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.ambush) both = true; i++; }
    expect(both).toBe(false);
    expect(s.g.brain.ambushCool).toBeDefined(); expect(s.g.brain.tractorCool).toBeGreaterThan(0);
  });
  it('Tractor väntar medan Ambush är redo att väljas (högst TRACTOR_YIELD s), så att den inte trängs undan', () => {
    TUNING.boss1Ambush = 1;
    for (const seed of [1, 2, 3]) {
      const s = setup(seed); s.g.brain.ambushCool = 0; s.g.brain.tractorCool = 0; s.b.ringTimer = 8; let tractorEarly = false;
      for (let i = 0; i < 120 * 4.5; i++) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.tractor && !s.b.ambush && s.g.brain.ambushes === 0 && s.g.brain.ambushReadyT < T.TRACTOR_YIELD) tractorEarly = true; if (s.b.ambush) break; }
      expect(tractorEarly).toBe(false);
    }
  });
});

describe('Tractor Beam: opportunistisk variant (du flyger själv in under tefatet)', () => {
  /** Håller skeppet h under tefatets undersida och dx åt sidan tills attacken startat (eller tiden är slut). */
  function under1(seed: number, h: number, dx: number, kind: Kind, maxS: number, shipY = 7) {
    const s = setup(seed, shipY, kind); s.g.brain.tractorCool = 0; s.b.ringTimer = 8; let t = 0;
    const place = (): void => { s.g.ship.theta = s.b.theta + dx / R; s.g.ship.y = h > 8 ? s.b.y - bossShape().ry - h : Math.max(4.3, s.b.y - bossShape().ry - h); s.g.ship.velY = 0; s.g.ship.velTheta = 0; }; // aldrig under skeppets lägsta höjd (annars krasch i staden)
    while (!s.b.tractor && t < maxS) { place(); s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); s.b.ringTimer = Math.max(s.b.ringTimer, 8); s.b.laserTimer = Math.max(s.b.laserTimer, 8); t += DT; }
    return { s, place, started: s.b.tractor };
  }
  /** Som under1, men tar nästa frö om bossen i stället valde den vanliga varianten (30 % av gångerna väljer motanfallet bort och den vanliga logiken får chansen): testerna gäller motanfallet. */
  function under(seed: number, h: number, dx: number, kind: Kind = 'plain', maxS = 9, shipY = 7) {
    let r = under1(seed, h, dx, kind, maxS, shipY);
    for (let k = 1; k < 12 && r.started && !r.s.b.tractorStrong; k++) r = under1(seed + 100 * k, h, dx, kind, maxS, shipY);
    return r;
  }
  it('flyger du in under tefatet (2–7 enheter, nära mitten) startar motanfallet utan positionering, med stark dragkraft', () => {
    for (const seed of [1, 2, 3]) { const { s, started } = under(seed, 4.5, 0.5); expect(started).toBe(true); expect(s.b.tractorStrong).toBe(true); expect(s.b.tractorPhase).toBe(T.TR_CHARGE); }
  });
  it('förvarningen är ca 0,4 s: full laddning efter 0,4 s men inte efter 0,15 s, och ingen dragkraft före strålen', () => {
    const { s, place } = under(1, 4.5, 0.5); let c03 = -1, c075 = -1, pullEarly = 0, i = 0;
    while (s.b.tractor && s.b.tractorPhase === T.TR_CHARGE && i < 120 * 4) { place(); if (s.b.tractorT >= 0.15 && c03 < 0) c03 = s.b.tractorCharge; if (s.b.tractorT >= 0.39 && c075 < 0) c075 = s.b.tractorCharge; pullEarly = Math.max(pullEarly, s.b.tractorPull); s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++; }
    expect(c03).toBeLessThan(0.7); expect(c075).toBeGreaterThan(0.99); expect(pullEarly).toBe(0);
  });
  it('startar inte om du är för långt ner (8,5) eller vid sidan (4,5 enheter)', () => {
    for (const [h, dx] of [[8.5, 0], [4.5, 4.5]]) { const { s } = under(1, h, dx, 'plain', 4); expect(s.b.tractorStrong).toBe(false); }
  });
  it('osynlig med Phantom startar den inte', () => {
    const s = setup(1, 7, 'phantom'); s.g.burst = true; s.g.brain.tractorCool = 0; s.b.ringTimer = 8; let strong = false;
    for (let i = 0; i < 120 * 5; i++) { s.g.ship.theta = s.b.theta; s.g.ship.y = s.b.y - bossShape().ry - 4.5; s.g.update(DT, mv(0, 0, true), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); s.b.ringTimer = Math.max(s.b.ringTimer, 8); if (s.b.tractorStrong) strong = true; }
    expect(strong).toBe(false);
  });
  it('ingen tidsvila: när du kommit loss och flyger in under tefatet igen utlöses motanfallet direkt', () => {
    const u = under(2, 4.5, 0.5); const s = u.s; let i = 0;
    while (s.b.tractor && s.b.tractorPhase < T.TR_BEAM && i < 120 * 14) { u.place(); s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++; }
    while (s.b.tractor && i < 120 * 20) { if (s.g.ship.y > s.b.y - 2) s.g.ship.y = s.b.y - 6; s.g.update(DT, mv(1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++; }
    expect(s.b.tractor).toBe(false); expect(s.g.brain.tractorCool).toBeLessThan(TUNING.boss1TractorCool * 0.6); // ingen vanlig vila påförd
    let again = false; for (let j = 0; j < 120 * 3; j++) { u.place(); s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (s.b.tractorStrong) again = true; }
    expect(again).toBe(true); // ingen tidsbaserad vila blockerar den nya passagen
  });
  it('greppet: kommer du in i full fart tar strålen din rörelsemängd (farten är nästan borta efter 0,3 s trots full input), och du kommer ändå loss med aktiv styrning', () => {
    for (const kind of ['plain', 'raptor', 'skepp2', 'phantom'] as const) {
      const u = under(1, 3, 0, kind); let i = 0;
      while (u.s.b.tractor && u.s.b.tractorPhase < T.TR_BEAM && i < 120 * 8) { u.place(); u.s.g.update(DT, mv(0), u.s.h); u.s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++; }
      expect(u.s.b.tractorPhase).toBe(T.TR_BEAM);
      const sh = u.s.g.ship; sh.velTheta = 16 / R; let free = false, j = 0, v03 = 99; const d0 = u.s.h.deaths;
      while (u.s.b.tractorPhase === T.TR_BEAM && j < 120 * 5) { u.s.g.update(DT, mv(1), u.s.h); if (j === 36) v03 = Math.abs(sh.velTheta * R); if (!T.inCone(angleDiff(sh.theta, u.s.b.theta) * R, u.s.b.y - bossShape().ry - sh.y)) { free = true; break; } j++; }
      expect(v03).toBeLessThan(11); expect(free).toBe(true); expect(u.s.h.deaths).toBe(d0);
    }
  });
  it('begränsad förföljelse: flyr du fort bort under uppladdningen hänger den inte med utan avbryter', () => {
    const { s } = under(1, 4.5, 0.5); let maxV = 0, i = 0;
    while (s.b.tractor && i < 120 * 6) { s.g.update(DT, mv(1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); if (i >= 60) maxV = Math.max(maxV, Math.abs(s.b.velT)); i++; } // farten mäts efter 0,5 s: de första tiondelarna bromsar bort den fart bossen hade innan (kryssfarten är nu 12)
    expect(s.b.tractor).toBe(false); expect(maxV).toBeLessThanOrEqual(T.TRACTOR_OPP_CHASE_V + 0.5);
  });
  it('uppdraget (5 enh/s) är starkare än den vanliga dragningen, sidodragningen minst lika stark, och båda ligger alltid under skeppets toppfart', () => {
    const o1 = { vx: 0, vy: 0 }, o2 = { vx: 0, vy: 0 };
    T.pullVelocity(1.2, 4, 1, 16, 11.5, o1, false); T.pullVelocity(1.2, 4, 1, 16, 11.5, o2, true);
    expect(o2.vy).toBeGreaterThan(o1.vy); expect(Math.abs(o2.vx)).toBeGreaterThanOrEqual(Math.abs(o1.vx) * 0.99);
    for (const [A, V] of [[16, 11.5], [8, 6], [30, 14]]) for (const k of [0.3, 1, 2]) for (let dx = -6; dx <= 6; dx += 0.5) for (let h = 0.1; h < T.TRACTOR_LEN; h += 0.4) {
      T.pullVelocity(dx, h, k, A, V, o2, true); expect(Math.abs(o2.vx)).toBeLessThanOrEqual(T.PULL_LAT_CAP_STRONG * A + 1e-9); expect(o2.vy).toBeLessThanOrEqual(T.PULL_UP_CAP_STRONG * V + 1e-9);
    }
  });
  const kinds: Kind[] = ['plain', 'phantom', 'raptor', 'skepp2'];
  const ctls: Record<string, () => Input> = { 'ut åt höger och ned': () => mv(1, -1), 'ut åt vänster och ned': () => mv(-1, -1) }; // 5 enh/s rakt upp motverkas bara av att du styr nedåt (11,5 enh/s) och åt sidan: enbart sidled räcker inte // nedåt prövas inte: på den här höjden (ca 5) är marken nära och att dyka in i staden är vanlig krasch
  for (const kind of kinds) for (const [name, ctl] of Object.entries(ctls)) for (const react of [0, 0.25]) {
    it(`${kind}: ${name} tar dig ur den starka strålen från närmaste tillåtna position (2,2 under, mitt under), även om du reagerar ${react} s efter att strålen tänds`, () => {
      for (const seed of [1, 2, 3]) {
        const { s, place, started } = under(seed, 2.2, 0, kind, 9, 12); expect(started).toBe(true); // högt upp: det finns plats att styra nedåt
        let i = 0; while (s.b.tractor && s.b.tractorPhase < T.TR_BEAM && i < 120 * 8) { place(); s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++; }
        expect(s.b.tractorPhase).toBe(T.TR_BEAM);
        const d0 = s.h.deaths; let free = false, j = 0;
        while (s.b.tractorPhase === T.TR_BEAM && j < 120 * 5) { s.g.update(DT, j * DT < react ? mv(0) : ctl(), s.h); if (!T.inCone(dxOf(s), hOf(s))) { free = true; break; } j++; }
        expect(s.h.deaths).toBe(d0); expect(free).toBe(true);
      }
    });
  }
});

describe('Tractor Beam: förutsägande motanfall (du flyger fort förbi under tefatet)', () => {
  /** Skeppet pendlar under tefatet (±14 enheter) på given fart; returnerar start/stråle/träff. `react` anropas varje tick med läget och kan ersätta indata. */
  function pendel(seed: number, speed: number, kind: Kind = 'plain', secs = 60, react?: (s: ReturnType<typeof setup>, strongPhase: number, dir: number) => Input | null) {
    const s = setup(seed, 5, kind); let dir = 1, starts = 0, beams = 0, caught = 0, wt = false, wb = false;
    for (let i = 0; i < 120 * secs; i++) {
      const dxb = angleDiff(s.g.ship.theta, s.b.theta) * R; if (dxb > 14) dir = -1; if (dxb < -14) dir = 1;
      if (kind === 'phantom') s.g.burst = true;
      const own = react ? react(s, s.b.tractorStrong ? s.b.tractorPhase : 0, dir) : null;
      s.g.update(DT, own ?? { moveX: dir * speed, moveY: Math.max(-1, Math.min(1, (5 - s.g.ship.y) * 1.5)), fire: false, fireDir: 1 }, s.h);
      s.g.enemyBullets.forEach((e) => { e.alive = false; }); s.b.ringTimer = Math.max(s.b.ringTimer, 4); s.b.laserTimer = 8; s.b.hp = s.b.maxHp;
      const act = s.b.tractor && s.b.tractorStrong;
      if (act && !wt) starts++;
      if (act && s.b.tractorPhase === T.TR_BEAM && !wb) { beams++; if (T.inCone(angleDiff(s.g.ship.theta, s.b.theta) * R, s.b.y - bossShape().ry - s.g.ship.y)) caught++; }
      wt = act; wb = s.b.tractorPhase === T.TR_BEAM;
    }
    return { starts, beams, caught, s };
  }
  for (const [name, sp] of [['full fart', 1], ['tre fjärdedelar', 0.75], ['halv fart', 0.5]] as const) {
    it(`fångar dig vid ${name} när du flyger fram och tillbaka under tefatet: strålen tänds när du är i konen (riktmärke 60 %)`, () => {
      let starts = 0, beams = 0, caught = 0;
      for (const seed of [1, 2, 3, 4]) { const r = pendel(seed, sp); starts += r.starts; beams += r.beams; caught += r.caught; }
      expect(starts).toBeGreaterThanOrEqual(8); expect(beams).toBeGreaterThanOrEqual(starts * 0.6); expect(caught).toBeGreaterThanOrEqual(beams * 0.6);
    });
  }
  it('du kan lura den: vänder du eller bromsar under förvarningen tänds strålen inte på dig', () => {
    let fooled = 0, tried = 0;
    for (const seed of [1, 2, 3, 4]) {
      const r = pendel(seed, 1, 'plain', 60, (s, ph, dir) => (ph === T.TR_CHARGE ? { moveX: -dir, moveY: Math.max(-1, Math.min(1, (5 - s.g.ship.y) * 1.5)), fire: false, fireDir: 1 } : null));
      tried += r.starts; fooled += r.starts - r.caught;
    }
    expect(tried).toBeGreaterThanOrEqual(4); expect(fooled).toBeGreaterThanOrEqual(tried * 0.6);
  });
  it('du kan lura den med höjdändring: stiger du kraftigt under förvarningen träffar strålen inte', () => {
    let fooled = 0, tried = 0;
    for (const seed of [1, 2, 3, 4]) {
      const r = pendel(seed, 1, 'plain', 60, (_s, ph, dir) => (ph === T.TR_CHARGE ? { moveX: dir, moveY: 1, fire: false, fireDir: 1 } : null));
      tried += r.starts; fooled += r.starts - r.caught;
    }
    expect(tried).toBeGreaterThanOrEqual(4); expect(fooled).toBeGreaterThanOrEqual(tried * 0.6);
  });
  it('kontinuerlig pendling i full fart: nästan varje passage fångas, utan dödsfall och utan att du fastnar (varje fångst varar kort när du styr bort)', () => {
    for (const seed of [1, 2]) { const r = pendel(seed, 1, 'plain', 60); expect(r.starts).toBeGreaterThanOrEqual(18); expect(r.s.h.deaths).toBe(0); }
  });
  it('osynlig med Phantom förutsägs ingen passage', () => {
    for (const seed of [1, 2]) { const r = pendel(seed, 1, 'phantom', 40, () => ({ moveX: 1, moveY: 0, fire: false, fireDir: 1, dodge: true })); expect(r.starts).toBe(0); }
  });
  it('startar inte mot ett skepp som flyger bort från tefatet', () => {
    const s = setup(1, 5); let strong = false;
    for (let i = 0; i < 120 * 12; i++) { s.g.ship.y = Math.max(4.3, s.b.y - bossShape().ry - 4.5); const dx = angleDiff(s.g.ship.theta, s.b.theta) * R; s.g.update(DT, mv(dx >= 0 ? 1 : -1), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); s.b.ringTimer = Math.max(s.b.ringTimer, 4); if (s.b.tractorStrong) strong = true; }
    expect(strong).toBe(false);
  });
});

describe('Tractor Beam: motanfallets dragkraft hela vägen upp till tefatet', () => {
  it('uppdraget avtar inte nära tefatet (ingen utfasning) och ligger under 85 % (upp) och 80 % (sidled) av skeppets toppfart', () => {
    const o = { vx: 0, vy: 0 }, V = 11.5, A = 16;
    let prev = -1; for (const h of [7, 5, 3, 2, 1.5, 1, 0.5, 0.1]) { T.pullVelocity(0.5, h, 1, A, V, o, true); expect(o.vy).toBeGreaterThan(0); expect(o.vy).toBeGreaterThanOrEqual(prev - 1e-9); prev = o.vy; } // växer jämnt mot tefatet
    for (const h of [1.5, 3, 5]) for (const dx of [0.3, 1, 2]) { T.pullVelocity(dx, h, 1, A, V, o, true); expect(o.vy).toBeLessThanOrEqual(0.85 * V + 1e-9); expect(Math.abs(o.vx)).toBeLessThanOrEqual(0.8 * A + 1e-9); }
  });
  /** Ett motanfall som precis tänts på ett skepp 1,5 enheter under tefatet (närmaste tillåtna läge), rakt under. */
  function nearBeam(kind: Kind) {
    for (let k = 0; k < 12; k++) {
      const s = setup(1 + 100 * k, 7, kind); s.b.laserTimer = 8; let t = 0, placeN = 0;
      const place = (): void => { s.g.ship.theta = s.b.theta; s.g.ship.y = Math.max(4.3, s.b.y - bossShape().ry - 1.5); s.g.ship.velY = 0; s.g.ship.velTheta = 0; placeN++; };
      while (!s.b.tractor && t < 9) { place(); s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); s.b.laserTimer = 8; t += DT; }
      if (!s.b.tractorStrong) continue;
      let i = 0; while (s.b.tractor && s.b.tractorPhase < T.TR_BEAM && i < 120 * 8) { place(); s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); i++; }
      if (s.b.tractorPhase === T.TR_BEAM && s.h.deaths === 0) return s;
    }
    throw new Error('fick inget motanfall');
  }
  for (const kind of ['plain', 'phantom', 'raptor', 'skepp2'] as const) {
    for (const react of [0, 0.25]) {
      it(`${kind}: fångad nära tefatet kommer du loss med aktiv styrning (${react} s reaktionstid)`, () => {
        const s = nearBeam(kind), d0 = s.h.deaths; let free = false, j = 0;
        while (s.b.tractorPhase === T.TR_BEAM && j < 120 * 5 && s.h.deaths === d0) { s.g.update(DT, j * DT < react ? mv(0) : mv(1, -1), s.h); if (!T.inCone(dxOf(s), hOf(s))) { free = true; break; } j++; }
        expect(s.h.deaths).toBe(d0); expect(free).toBe(true);
      });
    }
    it(`${kind}: styr du inte dras du hela vägen in i tefatet och dör genom vanliga krockregeln`, () => {
      const s = nearBeam(kind), d0 = s.h.deaths; let j = 0;
      while (s.h.deaths === d0 && j < 120 * 5) { s.g.update(DT, mv(0), s.h); s.g.enemyBullets.forEach((e) => { e.alive = false; }); j++; }
      expect(s.h.deaths).toBe(d0 + 1);
    });
  }
});
