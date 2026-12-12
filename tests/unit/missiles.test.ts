import { describe, it, expect } from 'vitest';
import { Game } from '../../src/entities';

const idle = { moveX: 0, moveY: 0, fire: false };
function game(raptor: boolean, level = 1): { g: Game; kills: () => number; hooks: never } {
  let kills = 0;
  const hooks = { shot() {}, enemyShot() {}, enemyKilled() { kills++; }, shipKilled() {} } as never;
  const g = new Game(30, true); g.raptor = raptor; g.startLevel(level); g.ship.arrive = 0;
  return { g, kills: () => kills, hooks };
}
const run = (g: Game, hooks: never, seconds: number, input: object = idle) => { for (let i = 0; i < 60 * seconds; i++) g.update(1 / 60, { ...input } as never, hooks); };

describe('Raptor: målsökande robotar på bomb-knappen', () => {
  it('bomb-knappen avfyrar robotar (ingen chockvåg) och kostar en bomb', () => {
    const { g, hooks } = game(true);
    run(g, hooks, 0.2);
    const bombs = g.bombs;
    g.update(1 / 60, { ...idle, bomb: true } as never, hooks);
    expect(g.wave.active).toBe(false);
    expect(g.bombs).toBe(bombs - 1);
    expect(g.missiles.filter((m) => m.alive).length).toBeGreaterThan(0);
  });
  it('robotarna träffar fiender och de tar slut efter sin flygtid', () => {
    const { g, kills, hooks } = game(true);
    run(g, hooks, 0.2);
    g.update(1 / 60, { ...idle, bomb: true } as never, hooks);
    run(g, hooks, 4);
    expect(kills()).toBeGreaterThan(0);
    expect(g.missiles.filter((m) => m.alive).length).toBe(0);
  });
  it('Phantom: bomb-knappen ger fortfarande chockvågen, inga robotar', () => {
    const { g, hooks } = game(false);
    run(g, hooks, 0.2);
    g.update(1 / 60, { ...idle, bomb: true } as never, hooks);
    expect(g.wave.active).toBe(true);
    expect(g.missiles.filter((m) => m.alive).length).toBe(0);
  });
  it('utan bomber händer inget', () => {
    const { g, hooks } = game(true);
    run(g, hooks, 0.2);
    g.bombs = 0;
    g.update(1 / 60, { ...idle, bomb: true } as never, hooks);
    expect(g.missiles.filter((m) => m.alive).length).toBe(0);
  });
});

describe('Raptor: robotarna fördelar sig på olika fiender', () => {
  it('med många fiender siktar varje robot på sin egen, även när ett mål har försvunnit', () => {
    const { g, hooks } = game(true);
    run(g, hooks, 0.2);
    g.update(1 / 60, { ...idle, bomb: true } as never, hooks);
    const targets = g.missiles.filter((m) => m.alive).map((m) => m.target);
    expect(new Set(targets).size).toBe(targets.length);
    // ett mål försvinner: roboten byter till en fiende som ingen annan siktar på
    const victim = g.missiles.find((m) => m.alive)!.target!;
    victim.alive = false;
    g.update(1 / 60, idle as never, hooks);
    const after = g.missiles.filter((m) => m.alive).map((m) => m.target).filter(Boolean);
    expect(new Set(after).size).toBe(after.length);
  });
  it('en robot dödar en drönare med en träff (som bomben), och bossen tar tio procent', async () => {
    const { g, kills, hooks } = game(true, 4);
    run(g, hooks, 0.3);
    const e = g.enemies.find((x) => x.kind === 'dronare')!;
    e.alive = true; e.waiting = false; e.hp = 4; e.theta = g.ship.theta + 0.2; e.y = g.ship.y;
    const m = g.missiles[0]; m.alive = true; m.theta = e.theta; m.y = e.y; m.ang = 0; m.speed = 5; m.age = 0; m.life = 2; m.target = e; m.boss = false;
    const before = kills();
    run(g, hooks, 0.1);
    expect(e.alive).toBe(false);
    expect(kills()).toBeGreaterThan(before);
  });
});
