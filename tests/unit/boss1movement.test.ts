import { describe, it, expect, beforeEach } from 'vitest';
import { Boss } from '../../src/boss';
import { Boss1Brain, movementSignals, type Observation, type BulletLike } from '../../src/boss1movement';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS, angleDiff } from '../../src/world';

beforeEach(() => { resetTuning(); TUNING.boss1Ambush = 0; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; }); // grundrörelsens gränser mäts utan Hyperspeed Ambush och Tractor Beam (egna tester i boss1ambush.test.ts)

const DT = 1 / 120;
const R = RADIUS;
const mkObs = (o: Partial<Observation> = {}): Observation => ({ theta: 0, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6, ...o });
const mkBoss = (theta = 0.3, y = 10): Boss => { const b = new Boss(); b.active = true; b.theta = theta; b.y = y; b.ringTimer = 99; return b; };
const bullet = (o: Partial<BulletLike> = {}): BulletLike => ({ alive: false, theta: 0, y: 10, velTheta: 45 / R, velY: 0, life: 0.8, ...o });
const none: BulletLike[] = [];
/** Kör hjärnan n sekunder (spelets tid = riktig tid). */
function run(br: Boss1Brain, b: Boss, o: Observation, secs: number, bl: BulletLike[] = none, each?: (i: number) => void): void {
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) { br.step(DT, DT, b, o, bl); each?.(i); }
}

describe('bosshjärnan: rörelse', () => {
  it('samma frö ger exakt samma rörelse, olika frön ger olika', () => {
    const go = (seed: number): number[] => {
      const br = new Boss1Brain(seed), b = mkBoss(), o = mkObs(), out: number[] = [];
      run(br, b, o, 20, none, (i) => { if (i % 120 === 0) out.push(b.theta, b.y); });
      return out;
    };
    expect(go(7)).toEqual(go(7));
    expect(go(7)).not.toEqual(go(8));
  });

  it('aldrig NaN, aldrig över fart- eller accelerationsgränsen, aldrig utanför höjdgränserna, och inga hopp', () => {
    const br = new Boss1Brain(3), b = mkBoss(), o = mkObs();
    let maxV = 0, maxA = 0, maxStep = 0, prevV = 0, prevT = b.theta, prevY = b.y, bad = 0;
    const lim = Math.max(TUNING.boss1DashAccel, TUNING.boss1DashBrake, TUNING.boss1EvadeAccel, TUNING.boss1Accel * 1.45) + 1;
    run(br, b, o, 120, none, (i) => {
      o.theta = Math.sin(i / 120 / 3) * 1.2; o.velTheta = (Math.cos(i / 120 / 3) * 1.2) / 3; o.y = 10 + 3 * Math.sin(i / 120 / 2); // spelaren slingrar runt
      if (!Number.isFinite(b.theta) || !Number.isFinite(b.y) || !Number.isFinite(b.velT) || !Number.isFinite(b.velY)) bad++;
      maxV = Math.max(maxV, Math.abs(b.velT)); maxA = Math.max(maxA, Math.abs(b.velT - prevV) / DT);
      maxStep = Math.max(maxStep, Math.abs(angleDiff(b.theta, prevT)) * R, Math.abs(b.y - prevY));
      prevV = b.velT; prevT = b.theta; prevY = b.y;
      expect(b.y).toBeGreaterThanOrEqual(o.yLo - 1e-9); expect(b.y).toBeLessThanOrEqual(o.yHi + 1e-9);
    });
    expect(bad).toBe(0);
    expect(maxV).toBeLessThanOrEqual(TUNING.boss1Dash + 0.5);
    expect(maxA).toBeLessThanOrEqual(lim);
    expect(maxStep).toBeLessThanOrEqual((TUNING.boss1Dash + 0.5) * DT);
  });

  it('reaktionstiden hålls: bossens bild av skeppet följer först efter ca 0,22 s', () => {
    const br = new Boss1Brain(1), b = mkBoss(), o = mkObs();
    run(br, b, o, 3);
    o.theta = 0.5;
    run(br, b, o, 0.15);
    expect(br.bTheta).toBeCloseTo(0, 5); // ingenting hänt än
    run(br, b, o, 0.2);
    expect(br.bTheta).toBeCloseTo(0.5, 5); // efter 0,35 s har den sett det
  });

  it('under slow motion räknas reaktionstiden i riktig tid, och rörelsen i spelets tid', () => {
    const br = new Boss1Brain(1), b = mkBoss(), o = mkObs(), ts = 0.25;
    for (let i = 0; i < 360; i++) br.step(DT * ts, DT, b, o, none);
    o.theta = 0.5;
    for (let i = 0; i < 18; i++) br.step(DT * ts, DT, b, o, none); // 0,15 s riktig tid
    expect(br.bTheta).toBeCloseTo(0, 5);
    for (let i = 0; i < 24; i++) br.step(DT * ts, DT, b, o, none); // totalt 0,35 s riktig tid
    expect(br.bTheta).toBeCloseTo(0.5, 5);
    let maxStep = 0, prev = b.theta;
    for (let i = 0; i < 600; i++) { br.step(DT * ts, DT, b, o, none); maxStep = Math.max(maxStep, Math.abs(angleDiff(b.theta, prev)) * R); prev = b.theta; }
    expect(maxStep).toBeLessThanOrEqual((TUNING.boss1Dash + 0.5) * DT * ts);
  });

  it('rycket håller sina värden: från stillastående, framåt och åt motsatt håll', () => {
    for (const v0 of [0, 9, -9]) {
      const br = new Boss1Brain(1), b = mkBoss(0, 10), o = mkObs({ theta: 1.5 }); // skeppet långt bort
      run(br, b, o, 1);
      b.velT = v0;
      br['dashDir'] = 1; br['enter']('dash');
      let t = 0, vmax = 0, amax = 0, dist = 0, prevV = b.velT, prevT = b.theta;
      while (br.mode === 'dash' && t < 4) {
        br.step(DT, DT, b, o, none); t += DT;
        vmax = Math.max(vmax, b.velT); amax = Math.max(amax, Math.abs(b.velT - prevV) / DT);
        dist += angleDiff(b.theta, prevT) * R; prevV = b.velT; prevT = b.theta;
      }
      expect(br.mode).toBe('recover'); // rycket tog slut av sig självt
      expect(t).toBeLessThan(2.2);
      expect(vmax).toBeLessThanOrEqual(TUNING.boss1Dash + 0.3);
      expect(vmax).toBeGreaterThan(TUNING.boss1Dash * 0.9); // nådde toppfarten
      expect(amax).toBeLessThanOrEqual(TUNING.boss1DashAccel + 1);
      expect(dist).toBeGreaterThan(5); expect(dist).toBeLessThan(26);
    }
  });

  it('rycket från 9 enh/s tar knappt en sekund och 14–21 enheter (planens ideala 14 plus rycklängdens tröghet)', () => {
    const br = new Boss1Brain(1), b = mkBoss(0, 10), o = mkObs({ theta: 1.5 });
    run(br, b, o, 1);
    b.velT = 9; br['dashDir'] = 1; br['holdFor'] = 0.2; br['enter']('dash'); br['holdFor'] = 0.2;
    const t0 = b.theta; let t = 0;
    while (br.mode === 'dash' && t < 4) { br.step(DT, DT, b, o, none); t += DT; }
    const dist = angleDiff(b.theta, t0) * R;
    expect(t).toBeGreaterThan(0.7); expect(t).toBeLessThan(1.3);
    expect(dist).toBeGreaterThan(14); expect(dist).toBeLessThan(21);
  });

  it('under återhämtning är rörelsen begränsad, den väjer inte, och den varar (1,2–1,6 s) x boss1Recover/1,4', () => {
    TUNING.boss1Evade = 1;
    const br = new Boss1Brain(2), b = mkBoss(0.3, 10), o = mkObs({ theta: 0.3 - 14 / R });
    br.aimAware = false;
    run(br, b, o, 2);
    br['enter']('recover');
    const bl = [bullet({ alive: true, theta: b.theta - 33 / R, y: b.y })];
    let t = 0, vmax = 0;
    while (br.mode === 'recover' && t < 3) {
      if (t > 0.5) vmax = Math.max(vmax, Math.hypot(b.velT, b.velY)); // de första 0,5 s går åt till att bromsa från kryssfart
      bl[0].theta += (45 / R) * DT; bl[0].life -= DT; if (bl[0].life <= 0) { bl[0].alive = true; bl[0].life = 0.8; bl[0].theta = b.theta - 33 / R; }
      br.step(DT, DT, b, o, bl); t += DT;
    }
    const rs = TUNING.boss1Recover / 1.4; expect(t).toBeGreaterThanOrEqual(1.2 * rs - 0.02); expect(t).toBeLessThanOrEqual(1.6 * rs + 0.02); // återhämtningen är kortare med de nya balansvärdena (0,9 s)
    expect(vmax).toBeLessThanOrEqual(TUNING.boss1Speed * 0.3 + 0.5);
    expect(br.evades).toBe(0);
  });
});

describe('bosshjärnan: väjning', () => {
  const setup = (evade: number) => {
    TUNING.boss1Evade = evade;
    const br = new Boss1Brain(5), b = mkBoss(0.3, 10), o = mkObs({ theta: 0.3 - 14 / R }); // skeppet 14 enheter bakom bossen: den står lugnt på sin plats
    br.aimAware = false; // här testas bara skotten
    run(br, b, o, 2);
    for (let i = 0; i < 120 * 12 && !(br.mode === 'hover' && Math.abs(b.velT) < 0.8 && Math.abs(b.velY) < 0.5); i++) br.step(DT, DT, b, o, none); // bossen är ofta mitt i ett platsbyte efter 2 s: skotten ska möta den på dess plats (väjning mitt i ett byte har egna tester)
    return { br, b, o };
  };
  const fly = (b: Boss, bu: BulletLike, ahead: number): void => { bu.alive = true; bu.life = 0.8; bu.theta = b.theta - ahead / R; bu.y = b.y; };

  it('väjchansen bedöms en gång per hotande skott (även om skottet syns i många bildrutor)', () => {
    const { br, b, o } = setup(0); // chans 0: väjer aldrig, men bedömningen sker ändå en gång
    const bu = bullet(); fly(b, bu, 33);
    run(br, b, o, 0.7, [bu], () => { bu.theta += (45 / R) * DT; bu.life -= DT; });
    expect(br.judgedCount).toBe(1);
    expect(br.evades).toBe(0);
  });

  it('med 100 % chans väjer den ett skott från långt håll, men högst en gång per vilotid (2,5 s)', () => {
    const { br, b, o } = setup(1);
    const bu = bullet(), bu2 = bullet();
    fly(b, bu, 33);
    run(br, b, o, 0.7, [bu, bu2], () => { bu.theta += (45 / R) * DT; bu.life -= DT; });
    expect(br.evades).toBe(1);
    expect(br.evadeRest).toBeGreaterThan(1.5);
    // ett nytt skott medan den vilar: bedöms (en gång) men väjs inte
    const before = br.judgedCount;
    fly(b, bu2, 33);
    run(br, b, o, 0.9, [bu, bu2], () => { bu2.theta += (45 / R) * DT; bu2.life -= DT; });
    expect(br.judgedCount).toBe(before + 1);
    expect(br.evades).toBe(1);
  });

  it('ett skott på nära håll hinner den inte väja för (omöjligt, så den försöker inte)', () => {
    const { br, b, o } = setup(1);
    const bu = bullet(); fly(b, bu, 9);
    run(br, b, o, 0.3, [bu], () => { bu.theta += (45 / R) * DT; bu.life -= DT; });
    expect(br.evades).toBe(0);
  });

  it('ett skott som ändå skulle missa är inget hot och bedöms inte', () => {
    const { br, b, o } = setup(1);
    const bu = bullet(); fly(b, bu, 33); bu.y = b.y + 6;
    run(br, b, o, 0.7, [bu], () => { bu.theta += (45 / R) * DT; bu.life -= DT; });
    expect(br.judgedCount).toBe(0); expect(br.evades).toBe(0);
  });

  it('en väjning är mjuk: flyttar den minst en träffyta i höjdled utan ryck, och leder sedan till återhämtning', () => {
    const { br, b, o } = setup(1);
    const bu = bullet(); fly(b, bu, 33);
    const y0 = b.y; let moved = 0, jump = 0, prev = b.y, sawEvade = false, sawRecover = false;
    run(br, b, o, 1.6, [bu], () => {
      bu.theta += (45 / R) * DT; bu.life -= DT;
      moved = Math.max(moved, Math.abs(b.y - y0)); jump = Math.max(jump, Math.abs(b.y - prev)); prev = b.y;
      if (br.mode === 'evade') sawEvade = true; if (br.mode === 'recover') sawRecover = true;
    });
    expect(sawEvade).toBe(true); expect(sawRecover).toBe(true);
    expect(moved).toBeGreaterThan(1.8);
    expect(jump).toBeLessThan(0.12);
  });

  it('poolplatser som återanvänds känns igen som nya skott (life ökar), så bedömningen börjar om', () => {
    const { br, b, o } = setup(0);
    const bu = bullet(); fly(b, bu, 33); bu.life = 0.05; // gammalt skott nästan slut
    run(br, b, o, 0.05, [bu]);
    br['judged'][0] = 1; br['reactAt'][0] = 123;
    bu.life = 0.79; // samma plats används av ett nytt skott
    run(br, b, o, 0.05, [bu]);
    expect(br['judged'][0]).toBe(0);
    expect(br['reactAt'][0]).not.toBe(123);
  });

  it('en plats som dör och återanvänds mellan två titt-tillfällen (hopp i läge) räknas också som nytt skott', () => {
    const { br, b, o } = setup(0);
    const bu = bullet(); fly(b, bu, 33); bu.life = 0.8;
    run(br, b, o, 0.05, [bu]);
    br['judged'][0] = 1;
    bu.theta += 10 / R; // helt annat läge, samma life
    run(br, b, o, 0.05, [bu]);
    expect(br['judged'][0]).toBe(0);
  });
});

describe('bosshjärnan: siktmedvetenhet', () => {
  const aimed = (facing: 1 | -1) => ({ br: new Boss1Brain(8), b: mkBoss(14 / R, 10), o: mkObs({ theta: 0, y: 10, facing }) });
  it('ligger skeppet i skottlinje mot bossen väjer den ibland (35 % per period), men aldrig före reaktionstiden', () => {
    TUNING.boss1Evade = 1;
    const { br, b, o } = aimed(1);
    run(br, b, o, 0.4);
    expect(br.evades).toBe(0); // för tidigt: siktet har inte legat där tillräckligt länge
    run(br, b, o, 20); // bossen lämnar skottlinjen oftare nu, så siktet ligger kvar kortare perioder: längre tid för samma krav
    expect(br.aimEvades).toBeGreaterThanOrEqual(2);
    expect(br.aimEvades).toBe(br.evades); // inga skott fanns: alla väjningar var siktmedvetenhet
  });
  it('med chans 0, eller med siktmedvetenheten av, väjer den inte för siktet', () => {
    TUNING.boss1Evade = 0;
    const a = aimed(1); run(a.br, a.b, a.o, 20); expect(a.br.evades).toBe(0);
    TUNING.boss1Evade = 1;
    const c = aimed(1); c.br.aimAware = false; run(c.br, c.b, c.o, 20); expect(c.br.aimEvades).toBe(0);
  });
  it('en väjning ur siktet är mjuk och tar bossen ur skottlinjen (minst en träffyta)', () => {
    TUNING.boss1Evade = 1;
    const { br, b, o } = aimed(1);
    let jump = 0, prev = b.y, far = 0;
    run(br, b, o, 6, none, () => { jump = Math.max(jump, Math.abs(b.y - prev)); prev = b.y; far = Math.max(far, Math.abs(b.y - o.y)); });
    expect(far).toBeGreaterThan(o.ry + 0.8);
    expect(jump).toBeLessThan(0.12);
  });
});

describe('bosshjärnan: osynlig spelare (Phantom)', () => {
  it('bossen söker vid senast sedda läget och använder aldrig den verkliga positionen, och hittar skeppet igen efter reaktionstiden', () => {
    const br = new Boss1Brain(4), b = mkBoss(0.3, 10), o = mkObs({ theta: 0 });
    run(br, b, o, 4);
    o.visible = false; o.theta = 2; o.velTheta = 0.3; // skeppet flyger iväg osynligt
    run(br, b, o, 2.5);
    expect(br.bVisible).toBe(false);
    expect(br.mode).toBe('search');
    expect(Math.abs(angleDiff(b.theta, 0)) * R).toBeLessThan(26); // kvar vid det gamla läget
    expect(Math.abs(angleDiff(b.theta, 2)) * R).toBeGreaterThan(40);
    o.visible = true;
    run(br, b, o, 0.1);
    expect(br.bVisible).toBe(false); // inte omedelbart
    run(br, b, o, 0.4);
    expect(br.bVisible).toBe(true); expect(br.bTheta).toBeCloseTo(2, 2);
    run(br, b, o, 0.4);
    expect(br.mode).not.toBe('search');
  });

  it('ur skottlinjen-räknaren går inte upp medan skeppet är osynligt (ingen ompositionering mot en gissad plats)', () => {
    const br = new Boss1Brain(4), b = mkBoss(0.3, 10), o = mkObs({ theta: 0 });
    run(br, b, o, 2);
    o.visible = false;
    run(br, b, o, 5);
    expect(br.outT).toBe(0);
  });
});

describe('bosshjärnan: hinner ikapp', () => {
  it('flyger skeppet iväg i 16 enh/s kommer bossen ikapp och håller sig inom bild (inte kvar på 9 enh/s)', () => {
    const br = new Boss1Brain(3), b = mkBoss(0.3, 10), o = mkObs({ theta: 0, facing: -1, velTheta: -16 / R });
    let worst = 0;
    run(br, b, o, 40, none, (i) => { o.theta -= (16 / R) * DT; if (i > 120 * 15) worst = Math.max(worst, Math.abs(angleDiff(b.theta, o.theta)) * R); });
    expect(worst).toBeLessThan(34);
  });
});

describe('bosshjärnan: cylinderns vinkelsöm och spelutrymme', () => {
  it('fungerar över ±π: boss vid π−0,1 och skepp vid −π+0,1 beter sig som vilket annat par som helst', () => {
    const br = new Boss1Brain(9), b = mkBoss(Math.PI - 0.1, 10), o = mkObs({ theta: -Math.PI + 0.1 });
    let maxStep = 0, prev = b.theta, worst = 0;
    run(br, b, o, 25, none, (i) => {
      maxStep = Math.max(maxStep, Math.abs(angleDiff(b.theta, prev)) * R); prev = b.theta;
      expect(Math.abs(b.theta)).toBeLessThanOrEqual(Math.PI + 1e-9);
      if (i > 600) worst = Math.max(worst, Math.abs(angleDiff(b.theta, o.theta)) * R);
    });
    expect(maxStep).toBeLessThanOrEqual((TUNING.boss1Dash + 0.5) * DT);
    expect(worst).toBeLessThan(30); // håller sig nära skeppet, åt rätt håll runt sömmen
  });

  it('håller sig utanför skeppets ruta när skeppet står still (rakt igenom sker aldrig)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const br = new Boss1Brain(seed), b = mkBoss(0.2, 10.5), o = mkObs({ theta: 0, y: 10 });
      let minSep = 99;
      run(br, b, o, 90, none, () => {
        const dx = Math.abs(angleDiff(b.theta, o.theta)) * R, dy = Math.abs(b.y - o.y);
        if (dy < o.ry + 1.2) minSep = Math.min(minSep, dx); // på samma höjd som skeppet
      });
      expect(minSep).toBeGreaterThan(o.rx + 0.8);
    }
  });

  it('en stillastående spelare får regelbundet bossen i skottlinjen: bossen lämnar skottlinjen taktiskt men återvänder: aldrig mer än ca 11 s i sträck utanför, och minst 15 % av tiden i linje', () => {
    for (const seed of [1, 2, 3, 4]) {
      const br = new Boss1Brain(seed), b = mkBoss(0.5, 15), o = mkObs({ theta: 0, y: 8 });
      let outRun = 0, longest = 0, inLine = 0, n = 0;
      run(br, b, o, 90, none, () => {
        const ahead = angleDiff(b.theta, o.theta) * R * o.facing, line = ahead > 0 && ahead < 34 && Math.abs(b.y - o.y) < o.ry + 1.0;
        if (line) { outRun = 0; inLine++; } else { outRun += DT; longest = Math.max(longest, outRun); }
        n++;
      });
      expect(longest).toBeLessThan(12); // 6 s (boss1OutMax) + vägen tillbaka
      expect(inLine / n).toBeGreaterThan(0.15);
    }
  });
});

describe('bosshjärnan: förberedelse för traktorstrålen', () => {
  it('stationAbove ger en plats ovanför skeppet, men säger nej när det inte finns höjd', () => {
    const br = new Boss1Brain(1), b = mkBoss(), o = mkObs({ y: 8 });
    run(br, b, o, 1);
    expect(br.stationAbove(o)).toBe(true);
    expect(br.stationY).toBeCloseTo(8 + o.ry + 3.2, 5); expect(br.stationTheta).toBeCloseTo(0, 3);
    o.y = 14; run(br, b, o, 1);
    expect(br.stationAbove(o)).toBe(false);
  });

  it('lock() stoppar besluten och bromsar mjukt, canStartAttack stämmer, release() leder till återhämtning', () => {
    const br = new Boss1Brain(1), b = mkBoss(), o = mkObs();
    run(br, b, o, 3);
    b.velT = 8;
    br.lock();
    expect(br.canStartAttack(b)).toBe(false);
    let maxStep = 0, prev = b.theta;
    run(br, b, o, 2, none, () => { maxStep = Math.max(maxStep, Math.abs(angleDiff(b.theta, prev)) * R); prev = b.theta; });
    expect(br.mode).toBe('lock');
    expect(Math.abs(b.velT)).toBeLessThan(0.5);
    expect(maxStep).toBeLessThan(9 * DT);
    br.release();
    expect(br.mode).toBe('recover');
    run(br, b, o, 2);
    expect(['hover', 'pursue', 'reposition', 'retreat', 'flank', 'dash', 'evade', 'recover']).toContain(br.mode); // den vanliga rörelsen är igång igen (snabbare beslut: den hinner också ryckas eller återhämta sig)
    br['mode'] = 'hover'; expect(br.canStartAttack(b)).toBe(true); // ingen skottring att vänta på längre
    br['mode'] = 'recover'; expect(br.canStartAttack(b)).toBe(false);
  });
});

describe('lampsignaler för rörelsen', () => {
  const mkFx = () => { const f = { lamps: new Float32Array(24).fill(0.5), core: 1, setCore(v: number) { f.core = v; } }; return f; };
  const ang = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2 - Math.PI);
  it('ryck ger starkare lampor, och återhämtning dämpar energikällan', () => {
    const a = mkFx(), d = mkFx(), r = mkFx();
    movementSignals(a, ang, 'hover', 0, 0, 1, 0, 1);
    movementSignals(d, ang, 'dash', 18, 0, 1, 0, 1);
    movementSignals(r, ang, 'recover', 0, 0, 1, 0, 1);
    expect(a.lamps.reduce((s, v) => s + v, 0)).toBeCloseTo(12, 3);
    expect(d.lamps.reduce((s, v) => s + v, 0)).toBeGreaterThan(14);
    expect(r.core).toBeLessThan(0.5);
  });
  it('skottringens förvarning (charge) har företräde: rörelsesignalerna försvinner och energikällan dämpas inte', () => {
    const d = mkFx(), r = mkFx();
    movementSignals(d, ang, 'dash', 18, 0, 1, 1, 1);
    movementSignals(r, ang, 'recover', 0, 0, 1, 1, 1);
    expect(d.lamps.every((v) => Math.abs(v - 0.5) < 1e-6)).toBe(true);
    expect(r.core).toBeCloseTo(1, 5);
  });
});
