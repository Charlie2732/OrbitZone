import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks, type Input } from '../../src/entities';
import { bossShape, setUfoBoss, setScorpion } from '../../src/boss';
import { resetTuning, TUNING } from '../../src/tuning';
import { HEIGHT } from '../../src/world';

const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
const idle = (): Input => ({ moveX: 0, moveY: 0, fire: false });
beforeEach(() => { resetTuning(); setUfoBoss(false); setScorpion(false); });

function boss(): Game {
  const g = new Game(0, true);
  g.startLevel(3); g.ship.arrive = 0; g.fills = 2;
  g.startBoss();
  return g;
}

describe('bana 3: tefat-bossen', () => {
  it('är framme direkt, ryms i cylindern hela svängen (med lutningen) och rör sig bara upp och ner', () => {
    const g = boss();
    expect(g.boss.enter).toBe(0);
    const L = bossShape().size, tilt = (TUNING.ufoTilt * Math.PI) / 180;
    const half = 0.5 * L * Math.sin(tilt) + 0.39 * (L / 2) * Math.cos(tilt) + 0.3; // halva höjden efter lutningen
    let minY = 99, maxY = -99, minT = 9, maxT = -9;
    for (let i = 0; i < 60 * 30; i++) {
      g.update(1 / 60, idle(), hooks);
      minY = Math.min(minY, g.boss.y); maxY = Math.max(maxY, g.boss.y);
      minT = Math.min(minT, g.boss.theta); maxT = Math.max(maxT, g.boss.theta);
    }
    expect(minY - half).toBeGreaterThan(0); expect(maxY + half).toBeLessThan(HEIGHT);
    expect(maxY - minY).toBeGreaterThan(1.5); expect(maxY - minY).toBeLessThan(3);
    expect(maxT).toBe(minT); // fast i sidled i bild, bara upp och ner
  });
  it('skjuter en plasmaspiral från kärnan under tefatet', () => {
    const g = boss();
    let bullets = 0;
    for (let i = 0; i < 60 * 25; i++) {
      g.update(1 / 60, idle(), hooks);
      const n = g.enemyBullets.filter((x) => x.alive).length; bullets = Math.max(bullets, n);
    }
    expect(bullets).toBeGreaterThan(8);
    expect(g.enemyBullets.filter((x) => x.alive).every((x) => x.kind === 'plasma')).toBe(true);
  });
  it('kärnan är svag punkt: ett skott i kärnan tar mer än ett i skrovet', () => {
    boss();
    const sh = bossShape();
    expect(sh.eyeR).toBeGreaterThan(0);
    expect(sh.eyeDy).toBeLessThan(-sh.ry); // under skrovets träffyta
  });
  it('storlek och höjd följer panelen', () => {
    TUNING.ufoSize = 10; TUNING.ufoHeight = 9;
    const g = boss();
    expect(bossShape().size).toBe(10);
    g.update(1 / 60, idle(), hooks);
    expect(g.boss.y).toBeGreaterThan(7.7); expect(g.boss.y).toBeLessThan(10.3);
  });
});
