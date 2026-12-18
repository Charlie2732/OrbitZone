import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Game, FILL_GOAL, MAX_BOMBS, type Hooks, type Reward } from '../../src/entities';
import { TUNING } from '../../src/tuning';

// Phantom Energy fas A: blandningspåsen är standard (se phantomenergy.test.ts). De här testerna mäter den gamla viktade slumpen och de oförändrade belöningarna, så de kör med rewardBag = 0.
beforeAll(() => { TUNING.rewardBag = 0; });
afterAll(() => { TUNING.rewardBag = 1; });

const idle = { moveX: 0, moveY: 0, fire: false };
const mk = (level = 1, raptor = false) => {
  const log: Reward[] = []; let broke = 0, lost = 0;
  const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { lost++; }, roulette(r) { log.push(r); }, shieldBroke() { broke++; } };
  const g = new Game(0, false); g.raptor = raptor; g.startLevel(level); g.firstFillDone = true; /* testar den vanliga rouletten; den första belöningen testas i phantomenergy.test.ts */ g.ship.arrive = 0; g.introHold = 0;
  return { g, hooks, log, broke: () => broke, lost: () => lost };
};
const run = (g: Game, hooks: Hooks, s: number, input: object = idle) => { for (let i = 0; i < Math.round(s * 60); i++) g.update(1 / 60, { ...input } as never, hooks); };
/** Fyller mätaren med en kristall så att rouletten startar; r styr slumpen. */
const fill = (g: Game, hooks: Hooks, r: number) => {
  g.pickReward = ((orig) => () => orig.call(g, r))(g.pickReward);
  g.crystalPoints = FILL_GOAL - 1;
  const c = g.crystals[0]; c.alive = true; c.theta = g.ship.theta; c.y = g.ship.y; c.life = 5; c.velTheta = 0; c.velY = 0;
  g.update(1 / 60, { ...idle } as never, hooks);
};

describe('roulett: vikter och undantag', () => {
  it('chanserna följer tuning (livet är ca 1 av 10) och bara det som går att få kommer', () => {
    const { g } = mk();
    const n = 10000, count: Record<string, number> = { bomb: 0, shield: 0, weapon: 0, life: 0 };
    for (let i = 0; i < n; i++) count[g.pickReward((i + 0.5) / n)]++;
    expect(count.life / n).toBeCloseTo(0.1, 2);
    expect(count.bomb / n).toBeCloseTo(0.3, 2);
  });
  it('full bombrad: ingen BOMB. Sköld redan på: ingen SHIELD. Fulla liv: ingen EXTRA LIFE', () => {
    const { g } = mk();
    g.bombs = MAX_BOMBS; g.ship.carried = true; g.lives = TUNING.maxLives;
    for (let i = 0; i < 200; i++) expect(g.pickReward(i / 200)).toBe('weapon');
    g.ship.carried = false;
    const seen = new Set(Array.from({ length: 200 }, (_, i) => g.pickReward(i / 200)));
    expect(seen.has('bomb')).toBe(false); expect(seen.has('life')).toBe(false); expect(seen.has('shield')).toBe(true);
  });
});

describe('roulett: full POWER-mätare på bana 1 och 2', () => {
  for (const level of [1, 2]) {
    it(`bana ${level}: BOMB ger +1 bomb, rouletten snurrar rouletteSpin och stannar`, () => {
      const { g, hooks, log } = mk(level); g.bombs = 1;
      fill(g, hooks, 0);
      expect(g.roulette.reward).toBe('bomb'); expect(g.bombs).toBe(2); expect(g.fills).toBe(1);
      expect(log).toEqual([]); // snurrar än
      run(g, hooks, TUNING.rouletteSpin + 0.1);
      expect(log).toEqual(['bomb']);
    });
  }
  it('SHIELD: ringen bärs tills en träff, som inte kostar liv; sedan en kort frist', () => {
    const { g, hooks, broke, lost } = mk(); fill(g, hooks, 0.45);
    expect(g.roulette.reward).toBe('shield'); expect(g.ship.carried).toBe(true);
    const lives = g.lives;
    const b = g.enemyBullets[0]; b.alive = true; b.kind = 'klot'; b.theta = g.ship.theta; b.y = g.ship.y; b.velTheta = 0; b.velY = 0; b.life = 9;
    g.update(1 / 60, { ...idle } as never, hooks);
    expect(broke()).toBe(1); expect(g.ship.carried).toBe(false); expect(g.lives).toBe(lives); expect(lost()).toBe(0); expect(g.ship.alive).toBe(true);
    const b2 = g.enemyBullets[1]; b2.alive = true; b2.kind = 'klot'; b2.theta = g.ship.theta; b2.y = g.ship.y; b2.velTheta = 0; b2.velY = 0; b2.life = 9;
    g.update(1 / 60, { ...idle } as never, hooks); // fristen
    expect(g.lives).toBe(lives);
    run(g, hooks, TUNING.shieldGrace + 0.1);
    const b3 = g.enemyBullets[2]; b3.alive = true; b3.kind = 'klot'; b3.theta = g.ship.theta; b3.y = g.ship.y; b3.velTheta = 0; b3.velY = 0; b3.life = 9;
    g.update(1 / 60, { ...idle } as never, hooks);
    expect(g.lives).toBe(lives - 1); expect(lost()).toBe(1); // utan sköld kostar nästa träff ett liv
  });
  it('EXTRA LIFE: +1 liv men aldrig över max', () => {
    const { g, hooks } = mk(); fill(g, hooks, 0.99);
    expect(g.roulette.reward).toBe('life'); expect(g.lives).toBe(4);
    g.lives = TUNING.maxLives;
    for (let i = 0; i < 100; i++) expect(g.pickReward(i / 100)).not.toBe('life');
  });
  it('bana 3 påverkas inte: fylld mätare ger fortfarande bomb och ingen roulett', () => {
    const { g, hooks } = mk(3); g.bombs = 1; fill(g, hooks, 0.99);
    expect(g.roulette.t).toBe(-1); expect(g.bombs).toBe(2);
  });
});

describe('WEAPON UP', () => {
  const shoot = (g: Game, hooks: Hooks) => { g.update(1 / 60, { ...idle, fire: true } as never, hooks); return g.bullets.filter((b) => b.alive); };
  it('Phantom: tre skott i solfjäder (mitten rakt, sidoskotten upp och ner), tidsbegränsat', () => {
    const { g, hooks } = mk(); fill(g, hooks, 0.7); // 0.3+0.3 = 0.6 av 100 -> WEAPON UP
    expect(g.roulette.reward).toBe('weapon'); expect(g.weaponT).toBeCloseTo(TUNING.weaponUpTime, 1);
    g.bullets.forEach((b) => (b.alive = false));
    const bl = shoot(g, hooks);
    expect(bl.length).toBe(3);
    const vy = bl.map((b) => b.velY).sort((a, b) => a - b);
    expect(vy[0]).toBeLessThan(-0.5); expect(Math.abs(vy[1])).toBeLessThan(0.5); expect(vy[2]).toBeGreaterThan(0.5);
    run(g, hooks, TUNING.weaponUpTime + 0.5);
    expect(g.weaponT).toBe(0);
    g.bullets.forEach((b) => (b.alive = false));
    expect(shoot(g, hooks).length).toBe(1);
  });
  it('Raptor: en tredje kanon i mitten, och skadan följer med', () => {
    const { g, hooks } = mk(1, true); fill(g, hooks, 0.7);
    g.bullets.forEach((b) => (b.alive = false));
    const [b] = shoot(g, hooks);
    expect(b.gunCount).toBe(3);
    expect(b.dmg).toBeCloseTo((1 / TUNING.raptorFireMul) * TUNING.weaponUpRaptorDmg);
    g.weaponT = 0; g.bullets.forEach((x) => (x.alive = false)); g.ship.fireCooldown = 0;
    expect(shoot(g, hooks)[0].gunCount).toBe(2);
  });
});
