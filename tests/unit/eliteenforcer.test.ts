import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, ELITE_HP, ELITE_MAX, ELITE_FROM, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;
const idle = { moveX: 0, moveY: 0, fire: false };
/** Det riktiga spelets uppställning (Wave Director finns) och därefter en testarena, som dev-länkarna gör. */
const arena = (list: EnemyKind[]): Game => { TUNING.enemyDodge = 0; const g = new Game(list.length, true); applyProductionConfig(g); g.setMix(list); g.ship.arrive = 0; g.introHold = 0; g.ship.theta = 0; g.ship.y = 10; return g; };
/** Antal normala grundskott (skada 1) som behövs för att förstöra fienden på plats 0. */
function hitsToKill(g: Game): number {
  const e = g.enemies[0], ph = e.phase; let n = 0;
  for (let i = 0; i < 8; i++) {
    e.theta = 6 / RADIUS; e.y = 10; e.velTheta = 0; e.velY = 0;
    const b = g.bullets.find((x) => !x.alive)!; b.alive = true; b.theta = e.theta; b.y = e.y; b.velTheta = 0; b.velY = 0; b.life = 1; b.dmg = 1; n++;
    g.update(1 / 120, idle as never, hooks);
    if (!e.alive || e.phase !== ph) return n;
  }
  return 99;
}

describe('Elite Enforcer (bana 1)', () => {
  it('tålighet: Interceptor 1, Gemini 1, Hunter 2, Enforcer 2 och Elite Enforcer 3 normala träffar', () => {
    expect(ELITE_HP).toBe(3);
    expect(hitsToKill(arena(['spets']))).toBe(1);
    expect(hitsToKill(arena(['tvilling']))).toBe(1);
    expect(hitsToKill(arena(['fat']))).toBe(2);
    const elite = arena(['skold']); expect(elite.enemies[0].elite).toBe(true); expect(elite.enemies[0].hp).toBe(3); expect(hitsToKill(elite)).toBe(3);
    const plain = arena(['skold']); plain.eliteOn = false; plain.setMix(['skold']); plain.ship.arrive = 0; plain.introHold = 0; plain.ship.theta = 0; plain.ship.y = 10;
    expect(plain.enemies[0].elite).toBe(false); expect(hitsToKill(plain)).toBe(2);
  });
  it('testarenor med Wave Director: Enforcers blir Elite direkt (ingen väntan på 80 s), högst två, och bara Enforcers', () => {
    const g = arena(new Array<EnemyKind>(11).fill('skold'));
    expect(g.wd).not.toBeNull(); // samma läge som i webbläsaren: Wave Director finns även i arenan
    expect(g.enemies.filter((e) => e.alive && e.elite).length).toBe(ELITE_MAX);
    const mix = arena(['skold', 'spets', 'tvilling', 'fat', 'skold', 'skold']);
    expect(mix.enemies.filter((e) => e.alive && e.elite).every((e) => e.kind === 'skold')).toBe(true);
    expect(mix.enemies.filter((e) => e.alive && e.elite).length).toBe(ELITE_MAX);
    for (let i = 0; i < 60 * 30; i++) { g.update(1 / 60, { moveX: 1, moveY: 0, fire: true } as never, hooks); g.ship.alive = true; expect(g.enemies.filter((e) => e.alive && e.elite).length).toBeLessThanOrEqual(ELITE_MAX); } // även när förstörda återkommer
  });
  it('riktiga bana 1: ingen Elite före 80 s, därefter förekommer de, aldrig fler än två samtidigt och aldrig fler fiender än förut', () => {
    let seen = 0;
    for (const seed of [1, 2, 3]) {
      const g = new Game(11, true); g.wdSeed = seed; applyProductionConfig(g); g.ship.arrive = 0; g.introHold = 0;
      for (let i = 0; i < 60 * 118; i++) {
        const t = i / 60; g.update(1 / 60, { moveX: Math.sin(t * 0.4) > 0 ? 1 : -1, moveY: Math.sin(t), fire: true } as never, hooks); g.ship.alive = true;
        let n = 0, alive = 0; for (const e of g.enemies) if (e.alive) { alive++; if (e.elite) { n++; expect(e.kind).toBe('skold'); } }
        if (n > 0) { seen++; expect(g.stageTime).toBeGreaterThanOrEqual(ELITE_FROM); }
        expect(n).toBeLessThanOrEqual(ELITE_MAX); expect(alive).toBeLessThanOrEqual(11);
      }
    }
    expect(seen).toBeGreaterThan(0);
  }, 60000);
  it('en Game utan produktionsinställningen har ingen Elite (övriga tester är opåverkade)', () => {
    const g = new Game(11, true); g.setMix(new Array<EnemyKind>(11).fill('skold'));
    expect(g.eliteOn).toBe(false); expect(g.enemies.some((e) => e.elite)).toBe(false);
  });
});
