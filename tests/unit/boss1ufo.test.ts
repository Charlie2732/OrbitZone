import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { Game, type Hooks } from '../../src/entities';
import { bossShape } from '../../src/boss';
import { resetTuning, TUNING } from '../../src/tuning';
import { LAMP_ANGLES, LAMP_COUNT, prepareBoss1Ufo, idlePattern, type Boss1UfoState } from '../../src/boss1ufo';

beforeEach(resetTuning);
const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} } as unknown as Hooks;
const fxOf = () => prepareBoss1Ufo(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), null, 1);
const st = (o: Partial<Boss1UfoState> = {}): Boss1UfoState => ({ time: 1, out: 1, rage: false, hit: false, charge: 0, ...o });

describe('bana 1:s boss: tefatet, träffyta', () => {
  it('en platt ellips efter skivan, med energikällan under mitten som svag punkt', () => {
    const g = new Game(0, true); g.startLevel(1); g.startBoss();
    const sh = bossShape();
    expect(sh.size).toBe(TUNING.boss1Size);
    expect(sh.rx).toBeGreaterThan(sh.ry * 2); // bred och låg, inte rund
    expect(sh.eyeDx).toBe(0); // energikällan sitter i mitten
    expect(sh.eyeDy).toBeLessThan(0); // under mitten
    expect(Math.abs(sh.eyeDy) + sh.eyeR).toBeLessThanOrEqual(sh.ry + 0.3); // och inom skivans höjd
  });
  it('storleken följer boss1Size, och bossarna på bana 2 och 3 har sina egna mått', () => {
    const g = new Game(0, true); g.startLevel(1); g.startBoss();
    const small = bossShape().rx; TUNING.boss1Size = 12; expect(bossShape().rx).toBeGreaterThan(small);
    g.startLevel(2); g.startBoss();
    expect(bossShape().size).not.toBe(TUNING.boss1Size);
    g.startLevel(3); g.startBoss();
    expect(bossShape().size).toBe(TUNING.ufoSize);
  });
  it('skottringen utgår från energikällan under tefatet', () => {
    const g = new Game(0, true); g.startLevel(1); g.startBoss(); g.boss.enter = 0; g.boss.ringTimer = 0.001;
    g.ship.arrive = 0;
    g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, hooks);
    const b = g.enemyBullets.filter((x) => x.alive);
    expect(b.length).toBeGreaterThan(5);
    const sh = bossShape();
    for (const x of b) expect(Math.abs(x.y - (g.boss.y + sh.eyeDy))).toBeLessThan(0.5);
  });
});

describe('tefatets lampor och energikälla (styrs av AI:n senare)', () => {
  it('24 lampor runt hela tefatet, i ordning och ungefär jämnt fördelade', () => {
    expect(LAMP_COUNT).toBe(24);
    for (let i = 1; i < LAMP_COUNT; i++) {
      const gap = ((LAMP_ANGLES[i] - LAMP_ANGLES[i - 1]) * 180) / Math.PI;
      expect(gap).toBeGreaterThan(10); expect(gap).toBeLessThan(20);
    }
  });
  it('varje lampa och energikällan går att styra för sig, och går aldrig under 0', () => {
    const fx = fxOf();
    fx.setLamps(1); fx.setLamp(5, 3); fx.setLamp(6, -2); fx.setLamp(99, 5); fx.setCore(-1);
    expect(fx.lamps[5]).toBe(3); expect(fx.lamps[6]).toBe(0); expect(fx.lamps[4]).toBe(1); expect(fx.core).toBe(0);
    fx.setLamps((i) => (i % 2 ? 2 : 0));
    expect([fx.lamps[0], fx.lamps[1]]).toEqual([0, 2]);
  });
  it('standardmönstret: släckt nere i revan, träff och laddning lyser starkare, ljuset springer runt ringen', () => {
    const fx = fxOf(), sum = () => fx.lamps.reduce((a, b) => a + b, 0);
    idlePattern(fx, st({ out: 0 })); expect(sum()).toBe(0); expect(fx.core).toBe(0);
    idlePattern(fx, st()); const base = sum(), core = fx.core;
    idlePattern(fx, st({ hit: true })); expect(sum()).toBeGreaterThan(base);
    idlePattern(fx, st({ charge: 1 })); expect(sum()).toBeGreaterThan(base); expect(fx.core).toBeGreaterThan(core);
    idlePattern(fx, st({ time: 1 })); const a = Array.from(fx.lamps);
    idlePattern(fx, st({ time: 2 })); expect(Array.from(fx.lamps)).not.toEqual(a);
  });
});
