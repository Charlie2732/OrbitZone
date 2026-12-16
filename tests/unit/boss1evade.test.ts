import { describe, it, expect } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { Boss } from '../../src/boss';
import { Boss1Brain, EVADE_TYPES, type Observation, type BulletLike } from '../../src/boss1movement';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff } from '../../src/world';

// Undanmanövrar (vertikal, diagonal, båge, sidosteg): alla tester kör produktionsvägen (Game + applyProductionConfig) eller hjärnan med samma bedömning.
const DT = 1 / 120;
let hits = 0;
const h = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, gameOver() {}, crystal() {}, bossHit() { hits++; }, bossDied() {} } as unknown as Hooks;
const spam = (g: Game): Input => {
  const toBoss = angleDiff(g.boss.theta, g.ship.theta) >= 0 ? 1 : -1;
  return { moveX: toBoss * (Math.abs(angleDiff(g.boss.theta, g.ship.theta)) * R > 14 ? 1 : 0), moveY: Math.max(-1, Math.min(1, (g.boss.y - g.ship.y) * 0.8)), fire: true, fireDir: toBoss as 1 | -1 } as Input;
};
const mk = (seed: number): Game => { resetTuning(); TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Shield = 0; /* testet mäter hur svår bossen är att träffa via undanmanövrerna: Energy Shield (som medvetet absorberar skott en stund) mäts i boss1shield.test.ts */ const g = new Game(0, true); applyProductionConfig(g); g.bossSeed = seed; g.startBoss(h); g.boss.enter = 0; return g; };

describe('undanmanövrar: variation och rörelsekvalitet', () => {
  it('alla fyra typer används, ingen dominerar och samma typ upprepas inte många gånger i rad', () => {
    const cnt: Record<string, number> = {}; let total = 0, run = 0, maxRun = 0, last = '';
    for (const seed of [1, 2, 3, 4]) {
      const g = mk(seed); let prev = 0;
      for (let i = 0; i < 120 * 90; i++) {
        g.update(DT, spam(g), h); if (g.boss.hp < g.boss.maxHp) g.boss.hp = g.boss.maxHp;
        if (g.brain.evades !== prev) { prev = g.brain.evades; const ty = g.brain.lastEvade.type; total++; cnt[ty] = (cnt[ty] ?? 0) + 1; run = ty === last ? run + 1 : 1; last = ty; maxRun = Math.max(maxRun, run); }
      }
    }
    expect(total).toBeGreaterThan(30);
    for (const ty of EVADE_TYPES) expect(cnt[ty] ?? 0).toBeGreaterThan(0);
    for (const ty of EVADE_TYPES) expect((cnt[ty] ?? 0) / total).toBeLessThan(0.55);
    expect(maxRun).toBeLessThanOrEqual(3);
  }, 60000);

  it('under en väjning håller sig fart och acceleration inom gränserna, och in- och utgången är mjuka', () => {
    const cruise = TUNING.boss1Speed; let vy = 0, vx = 0, acc = 0, dA = 0, jerk = 0, evSteps = 0;
    for (const seed of [1, 2, 3]) {
      const g = mk(seed); let pvT = 0, pvY = 0, pax = 0, pay = 0, pm = '';
      for (let i = 0; i < 120 * 90; i++) {
        g.update(DT, spam(g), h); const b = g.boss;
        const ax = (b.velT - pvT) / DT, ay = (b.velY - pvY) / DT, frozen = b.velT === pvT && b.velY === pvY; // frusen bildruta (träffstopp) räknas inte
        if (i > 5 && !frozen) {
          if (b.mode === 'evade') { evSteps++; vy = Math.max(vy, Math.abs(b.velY)); vx = Math.max(vx, Math.abs(b.velT)); acc = Math.max(acc, Math.hypot(ax, ay)); jerk = Math.max(jerk, Math.hypot((ax - pax) / DT, (ay - pay) / DT)); }
          if (b.mode !== pm && (b.mode === 'evade' || pm === 'evade')) dA = Math.max(dA, Math.hypot(ax - pax, ay - pay));
        }
        pvT = b.velT; pvY = b.velY; pax = ax; pay = ay; pm = b.mode;
      }
    }
    expect(evSteps).toBeGreaterThan(100);
    expect(vy).toBeLessThanOrEqual(cruise * 1.2); // toppfarten i höjd är oförändrad
    expect(vx).toBeLessThanOrEqual(cruise * 1.15);
    expect(acc).toBeLessThanOrEqual(TUNING.boss1EvadeAccel * 1.4);
    expect(dA).toBeLessThan(8); // inget accelerationshopp när väjningen börjar eller slutar
    expect(jerk).toBeLessThan(1500);
  }, 60000);

  it('bossen väjer fortfarande undan: minst 90 % av skotten den väljer att väja för missar', () => {
    let n = 0, ok = 0, chances = 0, abstain = 0, late = 0;
    for (let seed = 1; seed <= 150; seed++) { // fler frön än förut: bossen avstår från de väjningar som inte hinner (rörelsemängd), så fler försök krävs för samma antal genomförda
      resetTuning(); TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Evade = 1;
      const br = new Boss1Brain(seed), b = new Boss(); b.active = true; b.theta = 0.3; b.y = 10 + ((seed % 5) - 2) * 0.8; b.ringTimer = 99;
      const o: Observation = { theta: 0.3 - 14 / R, y: b.y, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6 };
      br.aimAware = false;
      for (let i = 0; i < 240; i++) br.step(DT, DT, b, o, []);
      const bu: BulletLike = { alive: true, theta: b.theta - 33 / R, y: b.y + ((seed % 3) - 1) * 0.4, velTheta: 45 / R, velY: 0, life: 0.8 };
      let hit = false; const ev0 = br.evades;
      for (let i = 0; i < 144; i++) { bu.theta += (45 / R) * DT; bu.life -= DT; br.step(DT, DT, b, o, [bu]); const dx = Math.abs(angleDiff(b.theta, bu.theta)) * R; if (dx < 1.0 && Math.abs(b.y - bu.y) < 1.6) hit = true; if (dx < 1.0) break; }
      if (br.evades > ev0) { n++; if (!hit) ok++; }
      chances += br.evadeChances; abstain += br.evadeAbstain; late += br.evadeLate;
    }
    expect(n).toBeGreaterThan(40);
    expect(abstain / Math.max(1, chances)).toBeLessThan(0.6); // den får inte nå 90 % genom att knappt väja: de allra flesta väjchanser ska ändå genomföras (taktiken är på: bossen är ofta mitt i ett platsbyte när skottet kommer)
    expect(late).toBeLessThan(chances);
    expect(ok / n).toBeGreaterThanOrEqual(0.9);
  }, 60000);

  it('bossen blir inte svårare att träffa: träffar mot en skjutande spelare ligger kvar på referensnivån (354 per 90 s)', () => {
    let tot = 0;
    for (const seed of [1, 2, 3]) { const g = mk(seed); hits = 0; for (let i = 0; i < 120 * 90; i++) { g.update(DT, spam(g), h); if (g.boss.hp < g.boss.maxHp) g.boss.hp = g.boss.maxHp; } tot += hits; }
    expect(tot / 3).toBeGreaterThan(300);
  }, 60000);

  it('väjningarna ökar inte systematiskt: antal per 90 s ligger nära referensen (ca 8–11)', () => {
    let tot = 0;
    for (const seed of [1, 2, 3, 4, 5]) { const g = mk(seed); for (let i = 0; i < 120 * 90; i++) { g.update(DT, spam(g), h); if (g.boss.hp < g.boss.maxHp) g.boss.hp = g.boss.maxHp; } tot += g.brain.evades; }
    expect(tot / 5).toBeGreaterThan(5); expect(tot / 5).toBeLessThan(15);
  }, 60000);

  it('Phantom: bossens bild av skeppet förblir frusen medan det är osynligt (och manövrarna avslöjar inget)', () => {
    resetTuning(); TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0;
    const br = new Boss1Brain(3), b = new Boss(); b.active = true; b.theta = 0.3; b.y = 10; b.ringTimer = 99;
    const o: Observation = { theta: 0.3 - 14 / R, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6 };
    for (let i = 0; i < 240; i++) br.step(DT, DT, b, o, []);
    o.visible = false; const seen = br.bTheta;
    for (let i = 0; i < 120 * 4; i++) { o.theta -= (12 / R) * DT; br.step(DT, DT, b, o, []); }
    expect(Math.abs(angleDiff(br.bTheta, seen))).toBeLessThan(0.02); // bossen vet inte att skeppet flyttat sig
    expect(br.mode).toBe('search');
  });

  it('attacklås: ingen väjning medan en attack har låst rörelsen', () => {
    resetTuning(); TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Evade = 1;
    const br = new Boss1Brain(3), b = new Boss(); b.active = true; b.theta = 0.3; b.y = 10; b.ringTimer = 99;
    const o: Observation = { theta: 0.3 - 14 / R, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6 };
    br.aimAware = false;
    for (let i = 0; i < 240; i++) br.step(DT, DT, b, o, []);
    br.lock();
    const bu: BulletLike = { alive: true, theta: b.theta - 33 / R, y: b.y, velTheta: 45 / R, velY: 0, life: 0.8 };
    for (let i = 0; i < 240; i++) { bu.theta += (45 / R) * DT; br.step(DT, DT, b, o, [bu]); }
    expect(br.evades).toBe(0);
  });

  it('slow motion och vågsömmen (theta nära ±π): alla värden ändliga och väjningarna slutar', () => {
    for (const ts of [1, 0.3]) {
      const g = mk(2); g.timeScale = ts; g.boss.theta = 3.1; g.ship.theta = 3.1 - 14 / R; let ev = 0;
      for (let i = 0; i < 120 * 40; i++) { g.update(DT * ts, spam(g), h); const b = g.boss; for (const v of [b.theta, b.y, b.velT, b.velY, b.bank, b.pitch, b.yaw]) expect(Number.isFinite(v)).toBe(true); if (b.mode === 'evade') ev++; if (g.boss.hp < g.boss.maxHp) g.boss.hp = g.boss.maxHp; }
      expect(g.brain.evades).toBeGreaterThan(0); expect(ev).toBeLessThan(120 * 40 * 0.5);
    }
  }, 60000);
});
