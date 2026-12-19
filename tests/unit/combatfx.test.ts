import { describe, it, expect } from 'vitest';
import { Game, HIT_FLASH, HIT_FLASH_GAP } from '../../src/entities';
import { EXPLOSION_FX, MAX_PARTICLES } from '../../src/particles';

const idle = { moveX: 0, moveY: 0, fire: false };
describe('Combat Feedback fas B (bara utseende)', () => {
  it('träffreaktionen utlöses på en träff, räknas ned, och nästa kan komma först efter HIT_FLASH + HIT_FLASH_GAP (inget stroboskop)', () => {
    const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, hit() {}, armorHit() {} } as never;
    const g = new Game(30, true); g.startLevel(1); g.ship.arrive = 0; g.introHold = 0; g.invincible = true;
    for (let i = 0; i < 12; i++) g.update(1 / 60, { ...idle } as never, hooks);
    for (const e of g.enemies) e.alive = false;
    const e = g.enemies[0]; e.alive = true; e.waiting = false; e.kind = 'skold'; e.hp = 2;
    const shoot = () => { g.ship.fireCooldown = 0; e.theta = g.ship.theta + g.ship.facing * 9 / 48; e.y = g.ship.y; g.update(1 / 120, { ...idle, fire: true } as never, hooks); for (const b of g.bullets) if (b.alive) { b.theta = e.theta; b.y = e.y; } e.velTheta = 0; e.velY = 0; g.update(1 / 1200, { ...idle } as never, hooks); for (const b of g.bullets) b.alive = false; };
    shoot(); expect(e.hitFlash).toBeGreaterThan(0); expect(e.hitFlash).toBeLessThanOrEqual(HIT_FLASH);
    const first = e.flashGap; expect(first).toBeCloseTo(HIT_FLASH + HIT_FLASH_GAP, 2);
    shoot(); expect(e.flashGap).toBeLessThanOrEqual(first); // andra träffen direkt efter: ingen ny reaktion
    for (let i = 0; i < 60; i++) { e.velTheta = 0; e.velY = 0; g.update(1 / 120, { ...idle } as never, hooks); } // 0,5 s
    expect(e.hitFlash).toBe(0); expect(e.flashGap).toBeLessThanOrEqual(0);
    g.visualFx = false; e.hp = 2; shoot(); expect(e.hitFlash).toBe(0); // &fxgammal: av
  });
  it('fyra egna explosionsprofiler, ingen större gnistmängd än den gamla (40) och poolens tak är oförändrat', () => {
    expect(Object.keys(EXPLOSION_FX).sort()).toEqual(['fat', 'skold', 'spets', 'tvilling']);
    for (const fx of Object.values(EXPLOSION_FX)) expect(fx.sparks).toBeLessThanOrEqual(40);
    expect(MAX_PARTICLES).toBe(6000);
    expect(EXPLOSION_FX.spets.along).toBeGreaterThan(EXPLOSION_FX.spets.across); // Interceptor: riktade fragment
    expect(EXPLOSION_FX.skold.speed).toBeLessThan(EXPLOSION_FX.fat.speed); // tung mot aggressiv
  });
});
