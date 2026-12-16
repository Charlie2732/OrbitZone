import { describe, it, expect } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { Boss, bossShape } from '../../src/boss';
import { Boss1Brain, EVADE_TYPES, type Observation, type BulletLike } from '../../src/boss1movement';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';

// Regressionstester för rättningarna: (1) rycket bromsar naturligt och återhämtningens fartgräns gäller, (2) alla fyra väjningstyper håller vektoracceleration 40 och säkerhetskontrollerna, (3) bossen avstår när ingen säker manöver finns.
const DT = 1 / 120;
const h = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {} } as unknown as Hooks;
const bot = (g: Game, kind: 'still' | 'strafe' | 'spam', t: number): Input => {
  const toBoss = angleDiff(g.boss.theta, g.ship.theta) >= 0 ? 1 : -1;
  if (kind === 'still') return { moveX: 0, moveY: 0, fire: false, fireDir: 0 } as Input;
  if (kind === 'strafe') return { moveX: Math.floor(t / 1.6) % 2 === 0 ? 1 : -1, moveY: Math.sin(t * 0.9), fire: false, fireDir: 0 } as Input;
  return { moveX: toBoss * (Math.abs(angleDiff(g.boss.theta, g.ship.theta)) * R > 14 ? 1 : 0), moveY: Math.max(-1, Math.min(1, (g.boss.y - g.ship.y) * 0.8)), fire: true, fireDir: toBoss as 1 | -1 } as Input;
};
const mk = (seed: number): Game => { resetTuning(); const g = new Game(0, true); applyProductionConfig(g); g.bossSeed = seed; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Ambush = 0; g.startBoss(h); g.boss.enter = 0; return g; };

describe('rättning: ryck och återhämtning', () => {
  it('rycket slutar på kryssfart och återhämtningens fartgräns gäller efter den naturliga inbromsningen (utan boost)', () => {
    const cruise = TUNING.boss1Speed, limX = cruise * 0.3, limY = cruise * 0.2;
    let entries = 0, maxEntry = 0, lateSteps = 0, lateOver = 0, maxJerk = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const g = mk(seed); let pm = '', from = '', recT = 0, pvT = 0, pvY = 0, pax = 0, pay = 0;
      for (let i = 0; i < 120 * 90; i++) {
        g.update(DT, bot(g, 'strafe', i * DT), h); const b = g.boss;
        const ax = (b.velT - pvT) / DT, ay = (b.velY - pvY) / DT; pvT = b.velT; pvY = b.velY;
        if (b.hp < b.maxHp) b.hp = b.maxHp;
        if (b.mode === 'recover') {
          if (pm !== 'recover') { from = pm; recT = 0; if (from === 'dash') { entries++; maxEntry = Math.max(maxEntry, Math.abs(b.velT)); } }
          recT += DT;
          if (from === 'dash' && recT < 0.25 && i > 5) maxJerk = Math.max(maxJerk, Math.hypot((ax - pax) / DT, (ay - pay) / DT));
          if (recT > 0.6) { lateSteps++; if (Math.abs(b.velT) > limX * 1.1 || Math.abs(b.velY) > limY * 1.1) lateOver++; }
        }
        pax = ax; pay = ay; pm = b.mode;
      }
    }
    expect(entries).toBeGreaterThan(3); // ryck förekommer och följs av återhämtning
    expect(maxEntry).toBeLessThanOrEqual(cruise * 1.05); // rycket slutar på kryssfart, inte på skeppets fart
    expect(lateSteps).toBeGreaterThan(500);
    expect(lateOver).toBe(0); // efter inbromsningen respekteras gränsen (30 % i sidled, 20 % i höjd)
    expect(maxJerk).toBeLessThan(600); // ingen abrupt begränsning
  }, 120000);

  it('bossen väljer inte ryck när skeppet flyr långt bort, och hinner ändå ikapp (flykt-boten)', () => {
    const g = mk(3); let dashes = 0, pm = '', worst = 0;
    for (let i = 0; i < 120 * 60; i++) {
      const toBoss = angleDiff(g.boss.theta, g.ship.theta) >= 0 ? 1 : -1;
      g.update(DT, { moveX: -toBoss, moveY: 0, fire: false, fireDir: 0 } as Input, h);
      const d = Math.abs(angleDiff(g.boss.theta, g.ship.theta)) * R;
      if (g.boss.mode === 'dash' && pm !== 'dash' && d > 24) dashes++;
      if (i > 120 * 15) worst = Math.max(worst, d);
      pm = g.boss.mode;
    }
    expect(dashes).toBe(0);
    expect(worst).toBeLessThan(70);
  }, 60000);
});

describe('rättning: undanmanövrar håller vektorgränsen och säkerhetskraven', () => {
  it('alla fyra typerna: vektoracceleration (höjd och sida) högst boss1EvadeAccel, och aldrig in i skeppets ruta', () => {
    const EA = TUNING.boss1EvadeAccel, sh = bossShape(); const seen: Record<string, number> = {}; let worst = 0, minMargin = 1e9, steps = 0;
    for (const [kind, seeds, slow] of [['spam', [1, 2, 3, 4], 1], ['still', [1, 2, 3], 1], ['spam', [5, 6], 0.3]] as const) for (const seed of seeds) {
      const g = mk(seed); g.timeScale = slow; let pvT = 0, pvY = 0, lastType = '', pev = 0;
      for (let i = 0; i < 120 * (slow === 1 ? 90 : 40); i++) {
        g.update(DT * slow, bot(g, kind, i * DT), h); const b = g.boss, dt = DT * slow;
        const ax = (b.velT - pvT) / dt, ay = (b.velY - pvY) / dt, frozen = b.velT === pvT && b.velY === pvY; pvT = b.velT; pvY = b.velY;
        if (b.hp < b.maxHp) b.hp = b.maxHp;
        if (g.brain.evades !== pev) { pev = g.brain.evades; lastType = g.brain.lastEvade.type; seen[lastType] = (seen[lastType] ?? 0) + 1; }
        if (b.mode === 'evade' && i > 5 && !frozen) { steps++; worst = Math.max(worst, Math.hypot(ax, ay)); const s = g.ship; minMargin = Math.min(minMargin, Math.max(Math.abs(angleDiff(b.theta, s.theta) * R) - sh.rx, Math.abs(b.y - s.y) - sh.ry)); }
      }
    }
    for (const ty of EVADE_TYPES) expect(seen[ty] ?? 0).toBeGreaterThan(0);
    expect(steps).toBeGreaterThan(5000);
    expect(worst).toBeLessThanOrEqual(EA);
    expect(minMargin).toBeGreaterThan(0.5); // skeppets mittpunkt kommer aldrig in i bossens rektangel under en väjning
  }, 120000);

  it('den vertikala reservmanövern: finns ingen säker väg (skeppets ruta i vägen) avstår bossen i stället för att väja', () => {
    let abstained = 0, evades = 0, minInside = 1e9;
    for (let seed = 1; seed <= 24; seed++) {
      resetTuning(); TUNING.boss1Evade = 1; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0;
      const br = new Boss1Brain(seed), b = new Boss(); b.active = true; b.ringTimer = 99; b.theta = 0.3; b.y = 13.95;
      const o: Observation = { theta: 0.3 - 1 / R, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6 }; // skeppet rakt under bossen, på rutans kant
      br.aimAware = false;
      const boxX = o.rx + 2.6, boxY = o.ry + 2.2;
      const bu: BulletLike = { alive: true, theta: b.theta - 33 / R, y: b.y + 0.4, velTheta: 45 / R, velY: 0, life: 0.8 }; // skottet kommer lite ovanför: väjning nedåt = rakt in i rutan
      for (let i = 0; i < 120 * 2; i++) {
        bu.theta += (45 / R) * DT; bu.life -= DT; br.step(DT, DT, b, o, i < 60 ? [bu] : []);
        const dx = Math.abs(angleDiff(b.theta, o.theta)) * R, dy = Math.abs(b.y - o.y);
        if (dx < boxX) minInside = Math.min(minInside, dy - boxY);
      }
      abstained += br.abstained; evades += br.evades;
    }
    expect(abstained).toBeGreaterThan(0);
    expect(minInside).toBeGreaterThan(-0.7); // aldrig djupt inne i rutan (spärren i vanlig rörelse tillåter bara kanten)
    void evades;
  });
});
