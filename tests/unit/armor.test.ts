import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
const none = { moveX: 0, moveY: 0, fire: false, fireDir: 0 as const };
function setup() {
  const c = { kills: 0, armor: 0 };
  const hooks = { shot() {}, enemyShot() {}, enemyKilled() { c.kills++; }, shipKilled() {}, armorHit() { c.armor++; } } as unknown as Hooks;
  TUNING.enemySpeed = 0; TUNING.enemyDodge = 0;
  const g = new Game(1, true); g.setMix(['skold']); g.ship.shield = 99;
  for (let i = 0; i < 3; i++) g.update(1 / 120, none, hooks);
  return { g, c, hooks };
}
/** Ett spelarskott rakt i fienden. Fienden fryses (ingen AI-rörelse mellan skotten). */
function hitWith(g: Game, kind: EnemyKind, hooks: Hooks, dmg = 1, pierce = false): void {
  const e = g.enemies.find((x) => x.alive)!;
  e.kind = kind; e.velTheta = 0; e.velY = 0;
  const b = g.bullets.find((x) => !x.alive)!;
  b.alive = true; b.theta = e.theta; b.y = e.y; b.velTheta = 0; b.velY = 0; b.life = 1; b.dmg = dmg; b.pierce = pierce; b.hits.length = 0;
  g.update(1 / 600, none, hooks);
}
describe('Differentierad tålighet på bana 1', () => {
  for (const [kind, hits] of [['skold', 2], ['fat', 2], ['spets', 1], ['tvilling', 1]] as [EnemyKind, number][]) {
    it(`${kind}: ${hits} normala träff(ar) krävs, ingen dödsbelöning före sista träffen`, () => {
      const { g, c, hooks } = setup();
      const e = g.enemies.find((x) => x.alive)!; e.kind = kind; e.hp = 0;
      const score0 = g.score;
      for (let i = 1; i < hits; i++) { hitWith(g, kind, hooks); expect(c.kills, 'död för tidigt').toBe(0); expect(g.score).toBe(score0); expect(c.armor).toBe(i); expect(e.alive).toBe(true); }
      hitWith(g, kind, hooks);
      expect(c.kills).toBe(1); expect(g.score).toBeGreaterThan(score0); expect(c.armor).toBe(hits - 1);
    });
  }
  it('respawn ger full tålighet (en skadad fiende som förstörs av bomb kommer tillbaka med två liv)', () => {
    const { g, c, hooks } = setup();
    hitWith(g, 'skold', hooks); expect(g.enemies.find((x) => x.alive)!.hp).toBeCloseTo(1);
    const e = g.enemies.find((x) => x.alive)!;
    (g as unknown as { killEnemy(e: unknown, h: Hooks, b: boolean): void }).killEnemy(e, hooks, true);
    expect(c.kills).toBe(1);
    for (let i = 0; i < 400; i++) g.update(1 / 60, none, hooks);
    const r = g.enemies.find((x) => x.alive && x.kind === 'skold')!;
    expect(r.hp).toBe(2);
    hitWith(g, 'skold', hooks); expect(c.kills).toBe(1); hitWith(g, 'skold', hooks); expect(c.kills).toBe(2);
  });
  it('Raptors delade skada: tre skott à 1/1,5 fäller Enforcer (samma skada per sekund som Phantom), två gör det inte', () => {
    const { g, c, hooks } = setup(); const d = 1 / TUNING.raptorFireMul;
    hitWith(g, 'skold', hooks, d); hitWith(g, 'skold', hooks, d); expect(c.kills).toBe(0);
    hitWith(g, 'skold', hooks, d); expect(c.kills).toBe(1);
  });
  it('pierce-skott (dubbel skada) fäller Enforcer och Hunter på en träff', () => {
    for (const k of ['skold', 'fat'] as EnemyKind[]) { const { g, c, hooks } = setup(); hitWith(g, k, hooks, 1, true); expect(c.kills, k).toBe(1); }
  });
  it('Interceptor och Gemini ger aldrig pansarträff', () => {
    for (const k of ['spets', 'tvilling'] as EnemyKind[]) { const { g, c, hooks } = setup(); hitWith(g, k, hooks); expect(c.armor, k).toBe(0); expect(c.kills, k).toBe(1); }
  });
  it('bana 2 (annan bana) är oförändrad: sköldskytten dör på en träff', () => {
    const c = { kills: 0, armor: 0 };
    const hooks = { shot() {}, enemyShot() {}, enemyKilled() { c.kills++; }, shipKilled() {}, armorHit() { c.armor++; } } as unknown as Hooks;
    const g = new Game(1, true); g.startLevel(2); g.ship.shield = 99; g.ship.arrive = 0;
    const e = g.enemies[0]; e.alive = true; e.kind = 'skold'; e.theta = g.ship.theta + 0.5; e.y = g.ship.y; e.velTheta = 0; e.velY = 0; e.hp = 0;
    const b = g.bullets.find((x) => !x.alive)!; b.alive = true; b.theta = e.theta; b.y = e.y; b.velTheta = 0; b.velY = 0; b.life = 1; b.dmg = 1; b.pierce = false;
    g.update(1 / 600, none, hooks);
    expect(c.armor).toBe(0); expect(c.kills).toBe(1);
  });
});
