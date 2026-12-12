import { describe, it, expect } from 'vitest';
import { Game } from '../../src/entities';
import { TUNING } from '../../src/tuning';

const idle = { moveX: 0, moveY: 0, fire: false };
function setup(burst: boolean): { g: Game; shots: () => number; starts: () => number; hooks: never } {
  let shots = 0, starts = 0;
  const hooks = { shot() { shots++; }, enemyShot() {}, enemyKilled() {}, shipKilled() {}, burst() { starts++; } } as never;
  const g = new Game(30, true); g.burst = burst; g.startLevel(1); g.ship.arrive = 0;
  for (let i = 0; i < 12; i++) g.update(1 / 60, { ...idle } as never, hooks);
  for (const e of g.enemies) e.alive = false;
  return { g, shots: () => shots, starts: () => starts, hooks };
}
const run = (g: Game, hooks: never, seconds: number, input: object) => { for (let i = 0; i < Math.round(60 * seconds); i++) g.update(1 / 60, { ...input } as never, hooks); };

describe('Phantom: överdrift (V / X)', () => {
  it('ger mycket fler skott under överdriften än utan', () => {
    const plain = setup(true);
    const s0 = plain.shots(); run(plain.g, plain.hooks, 2, { ...idle, fire: true });
    const withoutBurst = plain.shots() - s0;
    const b = setup(true);
    b.g.update(1 / 60, { ...idle, power: true } as never, b.hooks);
    expect(b.starts()).toBe(1);
    const s1 = b.shots(); run(b.g, b.hooks, 2, { ...idle, fire: true });
    expect(b.shots() - s1).toBeGreaterThan(withoutBurst * (TUNING.burstMul * 0.8));
  });
  it('tar slut efter burstTime, laddar om sig själv och kan inte användas under laddningen', () => {
    const { g, starts, hooks } = setup(true);
    g.update(1 / 60, { ...idle, power: true } as never, hooks);
    expect(g.burstT).toBeGreaterThan(0);
    run(g, hooks, TUNING.burstTime + 0.5, idle);
    expect(g.burstT).toBe(0);
    g.update(1 / 60, { ...idle, power: true } as never, hooks); // fortfarande laddning
    expect(starts()).toBe(1);
    run(g, hooks, TUNING.burstCooldown + 1, idle);
    g.update(1 / 60, { ...idle, power: true } as never, hooks);
    expect(starts()).toBe(2);
  });
  it('gör ingenting på skepp utan överdrift, och kostar ingen bomb', () => {
    const o = setup(false);
    o.g.update(1 / 60, { ...idle, power: true } as never, o.hooks);
    expect(o.starts()).toBe(0);
    const { g, hooks } = setup(true);
    const bombs = g.bombs;
    g.update(1 / 60, { ...idle, power: true } as never, hooks);
    expect(g.bombs).toBe(bombs);
  });
});
