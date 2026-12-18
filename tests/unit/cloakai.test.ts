import { describe, it, expect } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { RADIUS, angleDiff } from '../../src/world';

const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
const idle = { moveX: 0, moveY: 0, fire: false, bomb: false };
const tick = (g: Game, n: number, dodge = false) => { for (let i = 0; i < n; i++) g.update(1 / 60, { ...idle, dodge } as never, hooks); };

describe('Cloak och AI:ns uppfattade mål', () => {
  it('synlig: AI:n ser exakt det verkliga skeppet', () => {
    const g = new Game(1, true); g.burst = true; tick(g, 30);
    const p = g.perceive(0.37);
    expect(p.theta).toBe(g.ship.theta); expect(p.y).toBe(g.ship.y);
  });
  it('osynlig: läser inte det verkliga läget, söker individuellt kring senast sedda och återupptäcker dig efter en reaktionstid', () => {
    const g = new Game(1, true); g.burst = true; tick(g, 30);
    const seen = { theta: g.ship.theta, y: g.ship.y };
    tick(g, 2, true);
    expect(g.ship.dodgeLeft).toBeGreaterThan(0);
    g.ship.theta += 1.5; g.ship.y = Math.min(20, g.ship.y + 4); // du flyger långt bort medan du är osynlig (får inte avslöjas)
    tick(g, 120);
    const a = { ...g.perceive(0.11) }, b = { ...g.perceive(0.83) };
    for (const p of [a, b]) {
      expect(Math.abs(angleDiff(p.theta, seen.theta)) * RADIUS).toBeLessThan(14); // kring senast sedda, inte vid din nya plats
      expect(Math.abs(angleDiff(p.theta, g.ship.theta))).toBeGreaterThan(1);
    }
    expect(a.theta).not.toBe(b.theta); // olika sökbanor
    g.ship.dodgeLeft = 0; tick(g, 1); // osynligheten tar slut
    expect(Math.abs(angleDiff(g.perceive(0.11).theta, g.ship.theta))).toBeGreaterThan(0.9); // ännu ingen reaktion
    tick(g, 150); // 2,5 s senare har alla återupptäckt dig
    for (const s of [0.11, 0.83, 0.5]) expect(g.perceive(s).theta).toBeCloseTo(g.ship.theta, 5);
  });
  it('Raptor (ingen cloak): AI:n ser alltid det verkliga läget', () => {
    const g = new Game(1, true); g.raptor = true; tick(g, 30); tick(g, 30, true);
    g.ship.theta += 1; tick(g, 5);
    expect(g.perceive(0.4).theta).toBe(g.ship.theta);
  });
});
