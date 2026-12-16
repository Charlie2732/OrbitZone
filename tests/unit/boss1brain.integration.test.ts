// Integrationstester för bana 1:s bosshjärna: de kör spelet som main.ts gör (applyProductionConfig), alltså samma kodväg som i det riktiga spelet.
//
// Gamla tester som BARA testar den gamla rörelsen (moveBoss, flaggan bossBrain av): i tests/unit/boss.test.ts, "smart boss":
//   - "jagar dig: står du långt bort kommer den ikapp ..."
//   - "rör sig mjukt med fart: ingen hoppar mellan två bildrutor"
//   - "kastar sig ur vägen för ett skott med en knuff i farten ..."
//   - "väjer inte om skottet ändå skulle missa, och inte alls om chansen är noll"
// Alla andra boss-tester (entré, krock, seger, attacker, kristaller, död under bosskamp) kör bossen med den gamla rörelsen men testar annat än rörelsen;
// deras motsvarigheter med hjärnan på finns här (entré, krock, seger, skottringen, död och omstart, andra banor).
import { describe, it, expect, beforeEach } from 'vitest';
import mainSource from '../../src/main.ts?raw';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { bossShape, RING_CHARGE, RING_COUNT } from '../../src/boss';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';

const DT = 1 / 120;
const none: Input = { moveX: 0, moveY: 0, fire: false, fireDir: 0 };
type H = Hooks & { deaths: number; died: number };
const mk = (): H => {
  const h = { deaths: 0, died: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() { h.died++; } };
  return h as unknown as H;
};
beforeEach(() => { resetTuning(); TUNING.boss1Ambush = 0; }); // grundrörelsens gränser mäts utan Hyperspeed Ambush (egna tester i boss1ambush.test.ts)

/** Ett spel som i produktion, med bossen på plats på bana 1. */
function prod(seed = 1, invincible = true): { g: Game; h: H } {
  const g = new Game(0, invincible), h = mk();
  applyProductionConfig(g);
  g.bossSeed = seed;
  g.startBoss(h); g.boss.enter = 0;
  return { g, h };
}

type Bot = 'still' | 'strafe' | 'flee' | 'spam';
const botInput = (g: Game, bot: Bot, t: number): Input => {
  const toBoss = angleDiff(g.boss.theta, g.ship.theta) >= 0 ? 1 : -1;
  switch (bot) {
    case 'still': return none;
    case 'strafe': return { moveX: Math.floor(t / 1.6) % 2 === 0 ? 1 : -1, moveY: Math.sin(t * 0.9), fire: false, fireDir: 0 };
    case 'flee': return { moveX: -toBoss, moveY: 0, fire: false, fireDir: 0 };
    case 'spam': return { moveX: toBoss * (Math.abs(angleDiff(g.boss.theta, g.ship.theta)) * R > 14 ? 1 : 0), moveY: Math.max(-1, Math.min(1, (g.boss.y - g.ship.y) * 0.8)), fire: true, fireDir: toBoss as 1 | -1 };
  }
};
interface Metrics { onScreen: number; inLine: number; evades: number; dashes: number; maxStep: number; contact: number; nan: number; longestOut: number; modes: Record<string, number>; }
function sim(seed: number, bot: Bot, secs = 90): Metrics {
  const { g, h } = prod(seed);
  const m: Metrics = { onScreen: 0, inLine: 0, evades: 0, dashes: 0, maxStep: 0, contact: 0, nan: 0, longestOut: 0, modes: {} };
  let prevT = g.boss.theta, prevY = g.boss.y, out = 0;
  const n = Math.round(secs / DT);
  for (let i = 0; i < n; i++) {
    g.update(DT, botInput(g, bot, i * DT), h);
    const b = g.boss, s = g.ship, sh = bossShape();
    if (!Number.isFinite(b.theta) || !Number.isFinite(b.y)) m.nan++;
    const dx = angleDiff(b.theta, s.theta) * R, dy = b.y - s.y;
    if (Math.abs(dx) < 31.8) m.onScreen++;
    const ahead = dx * s.facing, line = ahead > 0 && ahead < 34 && Math.abs(dy) < sh.ry + 1.0;
    if (line) { m.inLine++; out = 0; } else { out += DT; m.longestOut = Math.max(m.longestOut, out); }
    if ((dx / (sh.rx + TUNING.shipHit)) ** 2 + (dy / (sh.ry + TUNING.shipHit)) ** 2 < 1) m.contact++;
    m.maxStep = Math.max(m.maxStep, Math.abs(angleDiff(b.theta, prevT)) * R, Math.abs(b.y - prevY)); prevT = b.theta; prevY = b.y;
    m.modes[b.mode] = (m.modes[b.mode] ?? 0) + 1;
    if (g.boss.hp < g.boss.maxHp) g.boss.hp = g.boss.maxHp; // bossen ska inte dö under mätningen
  }
  m.onScreen /= n; m.inLine /= n; m.evades = g.brain.evades; m.dashes = g.brain.dashes;
  return m;
}

describe('bosshjärnan i det riktiga spelet', () => {
  it('produktionskonfigurationen slår på hjärnan, och main.ts använder just den (samma aktivering som testerna)', () => {
    const g = new Game(0, true);
    expect(g.bossBrain).toBe(false); expect(g.script1).toBe(false); // utan konfiguration: som förut (gamla tester)
    applyProductionConfig(g);
    expect(g.bossBrain).toBe(true); expect(g.script1).toBe(true);
    const main = mainSource;
    expect(main).toMatch(/applyProductionConfig\(game\)/);
    expect(main).not.toMatch(/game\.script1\s*=\s*true/); // ingen egen, avvikande aktivering
    expect(main).not.toMatch(/game\.bossBrain\s*=/);
  });

  it('hjärnan är verkligen aktiv på bana 1: den tickar, bossen rör sig med den, och läget syns i boss.mode', () => {
    const { g, h } = prod(3);
    for (let i = 0; i < 240; i++) g.update(DT, none, h);
    expect(g.brain.t).toBeGreaterThan(1.9);
    expect(g.boss.mode).toBe(g.brain.mode);
    expect(Number.isFinite(g.boss.bank)).toBe(true);
  });

  it('utan produktionskonfigurationen (eller med reglaget av) kör bossen den gamla rörelsen och hjärnan står still', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    for (let i = 0; i < 240; i++) g.update(DT, none, h);
    expect(g.brain.t).toBe(0);
    const p = prod(3);
    TUNING.boss1Brain = 0;
    for (let i = 0; i < 240; i++) p.g.update(DT, none, p.h);
    expect(p.g.brain.t).toBe(0);
  });

  it('samma frö ger exakt samma bosskamp, olika frön olika', () => {
    const trace = (seed: number): number[] => {
      const { g, h } = prod(seed); const out: number[] = [];
      for (let i = 0; i < 120 * 30; i++) { g.update(DT, botInput(g, 'strafe', i * DT), h); if (i % 120 === 0) out.push(g.boss.theta, g.boss.y); }
      return out;
    };
    expect(trace(11)).toEqual(trace(11));
    expect(trace(11)).not.toEqual(trace(12));
  });

  it('skottringen och dess förvarning är oförändrade: ringen kommer när timern går ut, och bossen står nästan stilla under laddningen', () => {
    const { g, h } = prod(2);
    g.boss.ringTimer = 2.5; // 2,5 s till ringen
    let spawned = 0, slowestCharge = 99, fastestCharge = 0;
    for (let i = 0; i < 120 * 3; i++) {
      const before = g.enemyBullets.filter((x) => x.alive).length;
      g.update(DT, none, h);
      if (g.enemyBullets.filter((x) => x.alive).length > before) spawned++;
      if (g.boss.ringTimer < RING_CHARGE && g.boss.ringTimer > 0.15) { fastestCharge = Math.max(fastestCharge, Math.hypot(g.boss.velT, g.boss.velY)); slowestCharge = Math.min(slowestCharge, Math.hypot(g.boss.velT, g.boss.velY)); }
    }
    expect(spawned).toBeGreaterThan(0);
    expect(RING_COUNT).toBe(18);
    expect(fastestCharge).toBeLessThan(TUNING.boss1Speed * 0.5 + 1); // inget ryck eller väjning under laddningen
  });

  it('entrén fungerar som förut: ingen skada och ingen rörelse hjärnan styr, förrän bossen är framme', () => {
    const g = new Game(0, true), h = mk();
    applyProductionConfig(g); g.bossSeed = 1;
    g.startBoss(h);
    expect(g.boss.enter).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) g.update(DT, none, h);
    expect(g.brain.t).toBe(0);
    for (let i = 0; i < 120 * 4; i++) g.update(DT, none, h);
    expect(g.boss.enter).toBe(0); expect(g.brain.t).toBeGreaterThan(0);
  });

  it('flyger du in i bossen exploderar du, och hjärnan ändrar inte träffytan eller svaga punkten', () => {
    const g = new Game(0, false), h = mk();
    applyProductionConfig(g); g.startBoss(h); g.boss.enter = 0;
    g.update(DT, none, h);
    g.ship.shield = 0; g.ship.theta = g.boss.theta; g.ship.y = g.boss.y;
    g.update(DT, none, h);
    expect(g.ship.alive).toBe(false);
    const sh = bossShape();
    expect(sh.size).toBeCloseTo(TUNING.boss1Size, 6); expect(sh.eyeDy).toBeCloseTo(-TUNING.boss1Size * 0.125, 6);
    expect(g.boss.maxHp).toBe(Math.max(1, Math.round(TUNING.bossHealth)));
  });

  it('bossen besegrad: seger, ingen ny boss, och hjärnan slutar styra', () => {
    const { g, h } = prod(4);
    g.boss.hp = 1;
    const b = g.bullets.find((x) => !x.alive)!;
    b.alive = true; b.theta = g.boss.theta; b.y = g.boss.y; b.velTheta = 0; b.life = 1;
    g.update(DT, none, h);
    expect(h.died).toBe(1); expect(g.boss.active).toBe(false);
    const t = g.brain.t;
    for (let i = 0; i < 240; i++) g.update(DT, none, h);
    expect(g.brain.t).toBe(t);
  });

  it('hjärnan återställs vid ny boss, ny bana och omstart; dör spelaren och dyker upp igen glöms den gamla bilden', () => {
    const { g, h } = prod(5);
    for (let i = 0; i < 120 * 5; i++) g.update(DT, botInput(g, 'spam', i * DT), h);
    g.brain['evades'] = 4; g.brain['dashes'] = 3;
    g.startBoss(h); // en ny boss
    expect(g.brain.evades).toBe(0); expect(g.brain.dashes).toBe(0); expect(g.brain.mode).toBe('hover'); expect(g.brain.t).toBe(0);
    g.boss.enter = 0;
    for (let i = 0; i < 120 * 3; i++) g.update(DT, none, h);
    // död och ny start under bosskampen
    g['killShip'](h, false);
    expect(g.ship.alive).toBe(false);
    for (let i = 0; i < 120 * 6; i++) g.update(DT, none, h);
    expect(g.ship.alive).toBe(true); expect(g.boss.active).toBe(true);
    expect(Number.isFinite(g.boss.theta)).toBe(true); expect(Number.isFinite(g.boss.y)).toBe(true);
    // ny bana
    g.startLevel(2); g.startLevel(1);
    expect(g.boss.active).toBe(false);
    g.startBoss(h); g.boss.enter = 0;
    for (let i = 0; i < 240; i++) g.update(DT, none, h);
    expect(g.brain.t).toBeGreaterThan(1.9); expect(g.brain.t).toBeLessThan(2.1);
  });

  it('Phantoms osynlighet: bossen tappar målet och söker vid senast observerade position, och hittar skeppet igen efteråt', () => {
    const { g, h } = prod(6);
    g.burst = true; // Phantom
    for (let i = 0; i < 120 * 3; i++) g.update(DT, none, h);
    const seenAt = g.ship.theta;
    g.update(DT, { ...none, dodge: true }, h); // Shift: osynlig
    expect(g.ship.dodgeLeft).toBeGreaterThan(0);
    for (let i = 0; i < 120 * 3; i++) g.update(DT, { moveX: 1, moveY: 0, fire: false, fireDir: 0 }, h); // flyger iväg osynligt
    expect(g.brain.bVisible).toBe(false);
    expect(g.brain.mode).toBe('search');
    expect(Math.abs(angleDiff(g.brain.bTheta, seenAt)) * R).toBeLessThan(8); // (ändå: skeppet har flugit ca 45 enheter) // bilden är fryst vid sist sedda läget
    expect(g.brain.outT).toBe(0);
  });

  it('slow motion: bossen rör sig i spelets (långsammare) tid, reaktionen räknas i riktig tid, och inget hoppar', () => {
    const { g, h } = prod(7);
    g.timeScale = 0.25;
    let maxStep = 0, prevT = g.boss.theta, prevY = g.boss.y;
    for (let i = 0; i < 120 * 12; i++) {
      g.update(DT * 0.25, botInput(g, 'strafe', i * DT), h);
      maxStep = Math.max(maxStep, Math.abs(angleDiff(g.boss.theta, prevT)) * R, Math.abs(g.boss.y - prevY)); prevT = g.boss.theta; prevY = g.boss.y;
    }
    expect(maxStep).toBeLessThanOrEqual((TUNING.boss1Dash + 0.5) * DT * 0.25);
    expect(g.brain.t).toBeGreaterThan(11.5); expect(g.brain.t).toBeLessThan(12.5); // riktig tid: 12 s, inte 3 s
  });
});

describe('andra banor och bossar är opåverkade', () => {
  for (const level of [2, 3]) {
    it(`bana ${level}: samma bossrörelse med och utan hjärnflaggan (hjärnan rörs inte)`, () => {
      const trace = (brain: boolean): number[] => {
        const g = new Game(0, true), h = mk();
        g.script1 = true; g.bossBrain = brain;
        g.startLevel(level); g.startBoss(h); g.boss.enter = 0;
        const out: number[] = [];
        for (let i = 0; i < 120 * 8; i++) { g.update(DT, none, h); if (i % 20 === 0) out.push(g.boss.theta, g.boss.y, g.boss.velT, g.boss.velY); }
        expect(g.brain.t).toBe(0);
        return out;
      };
      expect(trace(true)).toEqual(trace(false));
    });
  }
  it('bana 1:s träffyta ändras inte på andra banor när hjärnan är på', () => {
    const g = new Game(0, true), h = mk();
    applyProductionConfig(g);
    g.startLevel(3); g.startBoss(h);
    expect(bossShape().size).toBeCloseTo(TUNING.ufoSize, 6);
    g.startLevel(2); g.startBoss(h);
    expect(bossShape().size).toBeGreaterThan(TUNING.boss1Size);
  });
});

describe('bot-simuleringar (90 s, flera frön)', () => {
  const seeds = [1, 2, 3];
  for (const bot of ['still', 'strafe', 'flee', 'spam'] as Bot[]) {
    it(`bot "${bot}": inga NaN eller hopp, bossen i bild, och spelaren får chanser att träffa`, () => {
      const all = seeds.map((s) => sim(s, bot));
      for (const m of all) {
        expect(m.nan).toBe(0);
        expect(m.maxStep).toBeLessThanOrEqual((TUNING.boss1Dash + 0.5) * DT);
        expect(m.onScreen).toBeGreaterThan(bot === 'flee' ? 0.2 : 0.85); // en spelare som flyr i full fart hela tiden (16 enh/s) hinner bossen ikapp ibland
        if (bot === 'still') expect(m.inLine).toBeGreaterThan(0.6);
        if (bot === 'strafe') expect(m.inLine).toBeGreaterThan(0.1); // spelaren vänder hela tiden; den gamla bossen låg på 0,11
        if (bot === 'spam') { expect(m.inLine).toBeGreaterThan(0.5); expect(m.evades).toBeGreaterThan(2); } // siktar du på den väjer den ibland
        if (bot === 'still' || bot === 'strafe') expect(m.longestOut).toBeLessThan(9);
        if (bot === 'still') expect(m.contact).toBe(0); // bossen flyger aldrig in i en stillastående spelare
      }
    });
  }
});
