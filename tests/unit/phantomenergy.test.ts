import { describe, it, expect, afterEach } from 'vitest';
import { Game, FILL_GOAL, FIRST_FILL_GOAL, MAX_BOMBS, CRYSTAL_BY_KIND, PERFECT_POWER, OVERFLOW_SCORE, type Hooks, type Reward } from '../../src/entities';
import { TUNING } from '../../src/tuning';

const idle = { moveX: 0, moveY: 0, fire: false };
const hooks = (): Hooks => ({ shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} });
const seeded = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const mk = (seed: number, level = 1, intro = false) => { const g = new Game(6, true); g.startLevel(level); g.firstFillDone = !intro; /* vanliga tester: första belöningen är redan tagen */ g.rewardRng = seeded(seed); g.ship.arrive = 0; g.introHold = 0; return g; };
const flags = { rewardBag: TUNING.rewardBag, crystalDiff: TUNING.crystalDiff, skillBonus: TUNING.skillBonus, perfectPower: TUNING.perfectPower };
const mkB = (seed: number, level = 1) => mk(seed, level, true); // fas B-tester: den första belöningen är kvar att ta ut
afterEach(() => Object.assign(TUNING, flags));

describe('Phantom Energy fas A: blandningspåsen', () => {
  it('standard: påsen är på, övriga balansändringar är avstängda', () => {
    expect(flags).toEqual({ rewardBag: 1, crystalDiff: 0, skillBonus: 0, perfectPower: 1 }); // fas B: Perfect-bonusen är på
  });
  it('varje fullständig påse har exakt BOMB 3, SHIELD 3, WEAPON UP 3, EXTRA LIFE 1 (frön 1–40, 50 påsar var)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = mk(seed), all: Reward[] = [];
      for (let i = 0; i < 500; i++) all.push(g.pickReward());
      for (let b = 0; b < 50; b++) {
        const bag = all.slice(b * 10, b * 10 + 10), n = (k: Reward) => bag.filter((x) => x === k).length;
        expect([n('bomb'), n('shield'), n('weapon'), n('life')]).toEqual([3, 3, 3, 1]);
      }
    }
  });
  it('aldrig samma belöning två gånger i följd, inte heller mellan påsar (frön 1–40)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = mk(seed); let last: Reward | null = null;
      for (let i = 0; i < 500; i++) { const r = g.pickReward(); expect(r).not.toBe(last); last = r; }
    }
  });
  it('samma frö ger samma följd (reproducerbart)', () => {
    const a = mk(7), b = mk(7);
    expect(Array.from({ length: 40 }, () => a.pickReward())).toEqual(Array.from({ length: 40 }, () => b.pickReward()));
  });
  it('maxgränser: påsen hoppar inte över något. Fördelningen är exakt 3/3/3/1 och ingen upprepning även med full bombrad, sköld på och fulla liv (frön 1–40)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = mk(seed); g.bombs = MAX_BOMBS; g.ship.carried = true; g.lives = TUNING.maxLives;
      const all: Reward[] = []; for (let i = 0; i < 200; i++) all.push(g.pickReward());
      for (let i = 1; i < all.length; i++) expect(all[i]).not.toBe(all[i - 1]);
      for (let b = 0; b < 20; b++) { const bag = all.slice(b * 10, b * 10 + 10), n = (k: Reward) => bag.filter((x) => x === k).length; expect([n('bomb'), n('shield'), n('weapon'), n('life')]).toEqual([3, 3, 3, 1]); }
    }
  });
  it('startLevel nollställer påsen och förra belöningen', () => {
    const g = mk(3); g.pickReward(); g.startLevel(1); g.rewardRng = seeded(3);
    const first = g.pickReward(); const h = mk(3);
    expect(first).toBe(h.pickReward());
  });
});

describe('överflödiga belöningar blir en poängbonus', () => {
  const spinWith = (g: Game, h: Hooks, reward: Reward) => { // fyller mätaren med en kristall; påsen ger den givna belöningen
    g.pickReward = () => reward; g.crystalPoints = FILL_GOAL - 1;
    const c = g.crystals[0]; c.alive = true; c.theta = g.ship.theta; c.y = g.ship.y; c.life = 5; c.velTheta = 0; c.velY = 0; c.value = 0;
    const before = g.score; g.update(1 / 120, { ...idle } as never, h); return g.score - before;
  };
  it('BOMB på full bombrad: ingen extra bomb, +OVERFLOW_SCORE poäng (och kristallens egna), ingen POWER', () => {
    const g = mk(1), h = hooks(); g.bombs = MAX_BOMBS; const power = TUNING.crystalValue;
    const d = spinWith(g, h, 'bomb');
    expect(g.bombs).toBe(MAX_BOMBS); expect(g.roulette.bonus).toBe(OVERFLOW_SCORE); expect(d).toBe(OVERFLOW_SCORE + TUNING.crystalScore);
    expect(g.crystalPoints).toBe(FILL_GOAL - 1 + power - FILL_GOAL); expect(g.fills).toBe(1); // ingen ny fyllning av bonusen
  });
  it('SHIELD med sköld på och LIFE på max liv ger också poängbonus; annars ingen bonus', () => {
    const g = mk(2), h = hooks(); g.ship.carried = true; expect(spinWith(g, h, 'shield')).toBe(OVERFLOW_SCORE + TUNING.crystalScore);
    const k = mk(3); k.lives = TUNING.maxLives; expect(spinWith(k, h, 'life')).toBe(OVERFLOW_SCORE + TUNING.crystalScore);
    const n = mk(4); n.bombs = 1; expect(spinWith(n, h, 'bomb')).toBe(TUNING.crystalScore); expect(n.roulette.bonus).toBe(0); expect(n.bombs).toBe(2);
  });
  it('en dragen belöning förbrukas alltid ur påsen, och ingen kedja av snurr uppstår av bonusen', () => {
    const g = mk(5), h = hooks(); g.bombs = MAX_BOMBS; g.ship.carried = true; g.lives = TUNING.maxLives; const f = g.fills;
    for (let i = 0; i < 6; i++) { g.crystalPoints = 0; g.update(1 / 120, { ...idle } as never, h); }
    expect(g.fills).toBe(f);
  });
});

describe('kristallvärden och skicklighetsbonusar (bakom flaggor, av som standard)', () => {
  it('av: alla fiender ger crystalValue, oavsett combo', () => {
    const g = mk(1); g.combo = 8;
    for (const k of ['skold', 'spets', 'tvilling', 'fat'] as const) expect(g.crystalValueFor(k)).toBe(TUNING.crystalValue);
  });
  it('crystalDiff: Enforcer 30, Interceptor 35, Gemini 40, Hunter 45; övriga typer oförändrade', () => {
    TUNING.crystalDiff = 1; const g = mk(1); g.combo = 1;
    expect(CRYSTAL_BY_KIND).toEqual({ skold: 30, spets: 35, tvilling: 40, fat: 45 });
    expect([g.crystalValueFor('skold'), g.crystalValueFor('spets'), g.crystalValueFor('tvilling'), g.crystalValueFor('fat')]).toEqual([30, 35, 40, 45]);
    expect(g.crystalValueFor('halvmane')).toBe(TUNING.crystalValue);
  });
  it('skillBonus: combo x1–2 ingen bonus, x3–4 +10 %, x5 och högre +20 %', () => {
    TUNING.crystalDiff = 1; TUNING.skillBonus = 1; const g = mk(1);
    const at = (c: number) => { g.combo = c; return g.crystalValueFor('fat'); };
    expect([at(1), at(2), at(3), at(4), at(5), at(8)]).toEqual([45, 45, Math.round(49.5), Math.round(49.5), 54, 54]);
  });
  it('värdet bestäms när fienden besegras och följer med kristallen till upplockningen; POWER-gränsen är 500', () => {
    TUNING.crystalDiff = 1; TUNING.skillBonus = 1;
    const g = mk(2); const h = hooks();
    const e = g.enemies.find((x) => x.alive)!; e.kind = 'fat'; e.theta = g.ship.theta + 0.5; e.y = g.ship.y;
    g.combo = 4; g.comboT = 1; // killen höjer combot till 5: +20 %
    (g as unknown as { killEnemy(e: unknown, h: Hooks): void }).killEnemy(e, h);
    const c = g.crystals.find((x) => x.alive)!;
    expect(c.value).toBe(54); expect(c.life).toBe(TUNING.crystalLife);
    c.theta = g.ship.theta; c.y = g.ship.y; g.crystalPoints = 0;
    g.update(1 / 120, { ...idle } as never, h);
    expect(g.crystalPoints).toBe(54); expect(FILL_GOAL).toBe(500);
  });
  it('bomb-kills ger fortfarande inga kristaller', () => {
    TUNING.crystalDiff = 1; const g = mk(2); const e = g.enemies.find((x) => x.alive)!;
    for (const c of g.crystals) c.alive = false;
    (g as unknown as { killEnemy(e: unknown, h: Hooks, b: boolean): void }).killEnemy(e, hooks(), true);
    expect(g.crystals.some((c) => c.alive)).toBe(false);
  });
});

describe('Perfect-bonus (+25 POWER, bakom flagga)', () => {
  const perfect = (g: Game, h: Hooks) => { // en räddning som godkänts: vilotiden är slut och skeppet väjer
    g.ship.dodgeLeft = 0.5; g.ship.cloak = true; g.ship.judged = false; g.ship.slowRest = 0; g.alwaysSlow = true;
    g.update(1 / 120, { ...idle } as never, h);
  };
  it('av: ingen POWER', () => { TUNING.perfectPower = 0; const g = mk(1), h = hooks(); g.crystalPoints = 0; perfect(g, h); expect(g.ship.saves).toBe(1); expect(g.crystalPoints).toBe(0); });
  it('på (standard i fas B): +25 POWER en gång per räddning (ingen dubbelräkning medan väjningen pågår)', () => {
    TUNING.perfectPower = 1; const g = mk(1), h = hooks(); g.crystalPoints = 0;
    perfect(g, h);
    expect(g.crystalPoints).toBe(PERFECT_POWER); expect(g.perfectCount).toBe(1);
    for (let i = 0; i < 20; i++) g.update(1 / 120, { ...idle } as never, h);
    expect(g.crystalPoints).toBe(PERFECT_POWER);
  });
  it('på: fyller bonusen mätaren startar rouletten', () => {
    TUNING.perfectPower = 1; const g = mk(1), h = hooks(); g.crystalPoints = FILL_GOAL - 10;
    perfect(g, h);
    expect(g.fills).toBe(1); expect(g.roulette.t).toBeGreaterThanOrEqual(0);
  });
});

describe('Fas B: första belöningen', () => {
  const pick = (g: Game, h: Hooks, value = TUNING.crystalValue) => { const c = g.crystals.find((x) => !x.alive)!; c.alive = true; c.theta = g.ship.theta; c.y = g.ship.y; c.life = 5; c.velTheta = 0; c.velY = 0; c.value = value; g.update(1 / 120, { ...idle } as never, h); };
  it('målet är 300 före första belöningen och 500 efteråt', () => {
    const g = mkB(1); expect(g.fillGoal()).toBe(300); g.firstFillDone = true; expect(g.fillGoal()).toBe(500); expect(FIRST_FILL_GOAL).toBe(300);
    const k = mkB(1, 3); expect(k.fillGoal()).toBe(500); // bana 3–4 oförändrade
  });
  it('fyllning vid 300 ger alltid WEAPON UP (frön 1–30), och nästa fyllning kräver 500', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = mkB(seed), h = hooks(); g.crystalPoints = 299; pick(g, h);
      expect(g.fills).toBe(1); expect(g.roulette.reward).toBe('weapon'); expect(g.weaponT).toBeGreaterThan(0); expect(g.fillGoal()).toBe(500);
      g.crystalPoints = 460; pick(g, h); expect(g.fills).toBe(1); // 490: 500 ej nått
      pick(g, h); expect(g.fills).toBe(2);
    }
  });
  it('överskjutande POWER sparas till nästa mätare', () => {
    const g = mkB(2), h = hooks(); g.crystalPoints = 290; pick(g, h, 30); // 320 -> fyller 300, 20 kvar
    expect(g.fills).toBe(1); expect(g.crystalPoints).toBe(20);
  });
  it('första belöningen tar en WEAPON UP-plats ur första påsen: 9 platser (BOMB 3, SHIELD 3, WEAPON UP 2, LIFE 1), ingen WEAPON UP direkt efter, ingen upprepning (frön 1–40)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = mkB(seed), h = hooks(); g.crystalPoints = 299; pick(g, h);
      const bag: Reward[] = []; for (let i = 0; i < 9; i++) bag.push(g.pickReward());
      const n = (k: Reward) => bag.filter((x) => x === k).length;
      expect([n('bomb'), n('shield'), n('weapon'), n('life')]).toEqual([3, 3, 2, 1]);
      expect(bag[0]).not.toBe('weapon');
      let last: Reward = 'weapon'; for (const r of bag) { expect(r).not.toBe(last); last = r; }
      const nxt = g.pickReward(); expect(nxt).not.toBe(last); // nästa påse: ingen upprepning över gränsen
    }
  });
  it('död återaktiverar inte den snabba första belöningen', () => {
    const g = mkB(3), h = hooks(); g.crystalPoints = 299; pick(g, h); expect(g.firstFillDone).toBe(true);
    g.crystalPoints = 0; (g as unknown as { killShip(h: Hooks, a?: boolean): void }).killShip(h, false); g.reset();
    expect(g.fillGoal()).toBe(500); expect(g.firstFillDone).toBe(true);
  });
  it('ny spelomgång (bana 1) återställer den; bana 2 efter bana 1 gör det inte', () => {
    const g = mkB(4), h = hooks(); g.crystalPoints = 299; pick(g, h);
    g.startLevel(2); expect(g.fillGoal()).toBe(500);
    g.startLevel(1); expect(g.fillGoal()).toBe(300);
  });
  it('kristallernas livslängd är 5 s, värdet 30, och de försvinner efter 5 s', () => {
    expect(TUNING.crystalLife).toBe(5); expect(TUNING.crystalValue).toBe(30);
    const g = mkB(5), h = hooks(); for (const c of g.crystals) c.alive = false;
    const e = g.enemies.find((x) => x.alive)!; e.theta = g.ship.theta + 2; e.y = g.ship.y;
    (g as unknown as { killEnemy(e: unknown, h: Hooks): void }).killEnemy(e, h);
    const c = g.crystals.find((x) => x.alive)!; expect(c.life).toBe(5);
    g.ship.theta += 1.5; // långt bort
    for (let i = 0; i < 120 * 5.2; i++) { g.update(1 / 120, { ...idle } as never, h); if (!c.alive) break; }
    expect(c.alive).toBe(false);
  });
  it('Perfect-bonusen utlöses inte dubbelt (en räddning, en bonus) och bomb-kills ger inga kristaller', () => {
    const g = mkB(6), h = hooks(); g.crystalPoints = 0; g.ship.dodgeLeft = 0.5; g.ship.cloak = true; g.ship.judged = false; g.ship.slowRest = 0;
    for (let i = 0; i < 30; i++) g.update(1 / 120, { ...idle } as never, h);
    expect(g.perfectCount).toBeLessThanOrEqual(1);
    for (const c of g.crystals) c.alive = false; const e = g.enemies.find((x) => x.alive)!;
    (g as unknown as { killEnemy(e: unknown, h: Hooks, b: boolean): void }).killEnemy(e, h, true);
    expect(g.crystals.some((c) => c.alive)).toBe(false);
  });
});
