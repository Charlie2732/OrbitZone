import { describe, it, expect, beforeEach } from 'vitest';
import { Game, HUNTER_CHARGE, type Hooks } from '../../src/entities';
import { resetTuning } from '../../src/tuning';
import { RADIUS } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
const log: string[] = [];
const hooks: Hooks = { shot() {}, enemyShot(k) { log.push(k); }, enemyKilled() {}, shipKilled() {}, enemyCharge() { log.push('ladda'); } };
beforeEach(() => { resetTuning(); log.length = 0; });

describe('jägaren', () => {
  it('finns bara på bana 2', () => {
    const g = new Game(11, true);
    expect(g.enemies.some((e) => e.alive && e.kind === 'jagare')).toBe(false);
    g.startLevel(2); g.stageTime = 50; // fas 2 i manuset: jägaren är med
    const alive = g.enemies.filter((e) => e.alive);
    expect(alive.length).toBe(4);
    expect(alive.every((e) => e.kind === 'jagare')).toBe(true);
  });
  it('laddar en sekund framför spelaren och skjuter sedan rakt fram mot den', () => {
    const g = new Game(1, true);
    g.startLevel(2); g.stageTime = 50; // fas 2 i manuset: jägaren är med
    const e = g.enemies[0];
    e.waiting = false; e.theta = 18 / RADIUS; e.y = g.ship.y; e.dir = -1; e.fireTimer = 0;
    g.update(1 / 120, none, hooks);
    expect(log).toEqual(['ladda']);
    expect(e.dir).toBe(-1);
    for (let i = 0; i < (HUNTER_CHARGE - 0.05) * 120; i++) g.update(1 / 120, none, hooks);
    expect(log).toEqual(['ladda']);
    for (let i = 0; i < 12; i++) g.update(1 / 120, none, hooks);
    expect(log).toEqual(['ladda', 'spjut']);
    const b = g.enemyBullets.find((x) => x.alive)!;
    expect(b.velY).toBe(0);
    expect(b.velTheta).toBeLessThan(0);
  });
  it('flyr ifrån spelaren efter skottet', () => {
    const g = new Game(1, true);
    g.startLevel(2); g.stageTime = 50; // fas 2 i manuset: jägaren är med
    const e = g.enemies[0];
    e.waiting = false; e.theta = 22 / RADIUS; e.y = g.ship.y; e.dir = -1; e.fireTimer = 0;
    for (let i = 0; i < 1.1 * 120; i++) g.update(1 / 120, none, hooks);
    const at = e.theta;
    for (let i = 0; i < 1.5 * 120; i++) g.update(1 / 120, none, hooks);
    expect(e.dir).toBe(1);
    expect((e.theta - at) * RADIUS).toBeGreaterThan(10);
  });
  it('vänder och anfaller igen och igen när du jagar den', () => {
    const g = new Game(1, true);
    g.startLevel(2); g.stageTime = 50; // fas 2 i manuset: jägaren är med
    const e = g.enemies[0];
    e.waiting = false; e.theta = 22 / RADIUS; e.y = g.ship.y; e.dir = -1; e.fireTimer = 0;
    for (let i = 0; i < 20 * 120; i++) {
      const dx = Math.atan2(Math.sin(e.theta - g.ship.theta), Math.cos(e.theta - g.ship.theta));
      g.update(1 / 120, { moveX: Math.sign(dx), moveY: 0, fire: false }, hooks);
    }
    expect(log.filter((k) => k === 'spjut').length).toBeGreaterThanOrEqual(3);
  });
  it('kommer in och anfaller av sig själv', () => {
    const g = new Game(1, true);
    g.startLevel(2); g.stageTime = 50; // fas 2 i manuset: jägaren är med
    for (let i = 0; i < 20 * 120; i++) g.update(1 / 120, none, hooks);
    expect(log).toContain('spjut');
  });
  it("en i taget anfaller, resten väntar utom bild; stannar du kvar sticker den och nästa kommer", () => {
    const g = new Game(11, true);
    g.startLevel(2); g.stageTime = 50; // fas 2 i manuset: jägaren är med
    let visits = 0, before = 0; // samma jägare kan lottas igen, så besöken räknas, inte vilka som kom
    let max = 0;
    for (let i = 0; i < 30 * 120; i++) {
      g.update(1 / 120, none, hooks);
      g.fills = 0; // krigsskeppen ger kristaller; här gäller det första rundan
      const busy = g.enemies.filter((e) => e.alive && e.kind === 'jagare' && !e.waiting);
      max = Math.max(max, busy.length);
      if (busy.length > before) visits++;
      before = busy.length;
      for (const e of g.enemies) if (e.alive && e.waiting && i > 0) expect(Math.acos(Math.cos(e.theta - g.ship.theta)) * RADIUS).toBeGreaterThan(40);
    }
    expect(max).toBe(1);
    expect(visits).toBeGreaterThan(1);
    expect(log.filter((k) => k === "spjut").length).toBeGreaterThanOrEqual(3);
  });
});
