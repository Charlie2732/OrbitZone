// Taktiska attackplatser (bana 1:s boss): sida och höjd varieras, bossen ligger inte kvar i skottlinjen, återhämtning och Phantom respekteras, Burst oftare.
import { describe, it, expect, beforeEach } from 'vitest';
import { Boss } from '../../src/boss';
import { Boss1Brain, type Observation } from '../../src/boss1movement';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff, wrapAngle } from '../../src/world';

const DT = 1 / 120;
const mkO = (o: Partial<Observation> = {}): Observation => ({ theta: 0, y: 10, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 5.8, yHi: 15.5, rx: 4, ry: 1.6, ...o });
const mkB = (theta = 0.5, y = 10): Boss => { const b = new Boss(); b.active = true; b.theta = theta; b.y = y; b.ringTimer = 99; return b; };
beforeEach(() => { resetTuning(); TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Tractor = 0; TUNING.boss1Ambush = 0; });

/** Kör hjärnan 90 s mot en stillastående spelare; mäter var bossen ligger (relativt skeppets nos) och hur länge i sträck i skottlinjen. */
function survey(seed: number): { front: number; behind: number; above: number; below: number; longestIn: number; inLine: number; slots: Set<number> } {
  const br = new Boss1Brain(seed), b = mkB(0.5, 12), o = mkO({ y: 8 });
  let front = 0, behind = 0, above = 0, below = 0, run = 0, longestIn = 0, inLine = 0, n = 0; const slots = new Set<number>();
  for (let i = 0; i < 120 * 90; i++) {
    br.step(DT, DT, b, o, []); n++; slots.add(br.lastSlot);
    const ahead = angleDiff(b.theta, o.theta) * R * o.facing, dy = b.y - o.y;
    if (ahead > 0) front++; else behind++; if (dy > 3) above++; if (dy < -3) below++;
    const line = ahead > 0 && ahead < 34 && Math.abs(dy) < o.ry + 1.0;
    if (line) { run += DT; inLine++; longestIn = Math.max(longestIn, run); } else run = 0;
  }
  return { front: front / n, behind: behind / n, above: above / n, below: below / n, longestIn, inLine: inLine / n, slots };
}

describe('Taktiska attackplatser', () => {
  it('bossen anfaller från båda sidor och från olika höjder (inte bara framifrån, på din höjd)', () => {
    const all = [1, 2, 3, 4].map(survey);
    for (const m of all) { expect(m.behind).toBeGreaterThan(0.1); expect(m.front).toBeGreaterThan(0.2); expect(m.above + m.below).toBeGreaterThan(0.15); expect(m.slots.size).toBeGreaterThanOrEqual(4); }
  });
  it('den ligger inte kvar i skottlinjen länge: i sträck högst ca boss1LineMax + tiden att ta sig därifrån', () => {
    for (const seed of [1, 2, 3, 4]) expect(survey(seed).longestIn).toBeLessThan(TUNING.boss1LineMax + 3.5);
  });
  it('men den ger fortfarande chanser att beskjuta den: i skottlinjen minst 10 % av tiden', () => {
    for (const seed of [1, 2, 3, 4]) expect(survey(seed).inLine).toBeGreaterThan(0.1);
  });
  it('av (boss1Tactics = 0) ligger den som förut framför dig', () => {
    TUNING.boss1Tactics = 0; const m = survey(1); expect(m.behind).toBeLessThan(0.15);
  });
  it('platsen upprepas inte rakt av två gånger i rad', () => {
    const br = new Boss1Brain(5), b = mkB(0.5, 10), o = mkO(); const seen: number[] = [];
    for (let i = 0; i < 120 * 90; i++) { br.step(DT, DT, b, o, []); if (seen[seen.length - 1] !== br.lastSlot) seen.push(br.lastSlot); }
    expect(seen.length).toBeGreaterThan(5); for (let k = 1; k < seen.length; k++) expect(seen[k]).not.toBe(seen[k - 1]);
  });
  it('återhämtningen respekteras: i läget recover byts inte plats och inget nytt beslut tas', () => {
    const br = new Boss1Brain(2), b = mkB(0.5, 10), o = mkO();
    for (let i = 0; i < 240; i++) br.step(DT, DT, b, o, []);
    br['enter']('recover'); const moves = br.tacMoves; let t = 0;
    while (br.mode === 'recover' && t < 3) { br.step(DT, DT, b, o, []); t += DT; }
    expect(br.tacMoves).toBe(moves); expect(t).toBeGreaterThan(0.5);
  });
  it('osynlig spelare (Phantom): bossen söker, tar inga taktiska beslut på en gammal bild och går in i skottlinjen när du syns igen', () => {
    const br = new Boss1Brain(3), b = mkB(0.5, 10), o = mkO();
    for (let i = 0; i < 360; i++) br.step(DT, DT, b, o, []);
    o.visible = false; for (let i = 0; i < 240; i++) br.step(DT, DT, b, o, []);
    expect(br.mode).toBe('search'); const moves = br.tacMoves;
    for (let i = 0; i < 240; i++) br.step(DT, DT, b, o, []); expect(br.tacMoves).toBe(moves);
    o.visible = true; for (let i = 0; i < 120; i++) br.step(DT, DT, b, o, []); expect(br.mode).toBe('reposition');
  });
});

describe('Plasma Burst under naturlig rörelse', () => {
  const mkH = (): Hooks => ({ shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() {} } as unknown as Hooks);
  const mv = (x: number): Input => ({ moveX: x, moveY: 0, fire: false, fireDir: x >= 0 ? 1 : -1, dodge: false });
  it('kommer ofta (minst 8 på 90 s mot en stilla spelare) och bossen rör sig under attacken', () => {
    TUNING.boss1Burst = 1; const g = new Game(0, false), h = mkH(); applyProductionConfig(g); g.bossSeed = 1; g.ship.theta = 0; g.ship.y = 9; g.startBoss(h);
    let t = 0; while (g.boss.enter > 0 || t < 6) { g.update(DT, mv(0), h); t += DT; }
    g.ship.theta = wrapAngle(g.boss.theta + 14 / R); g.ship.facing = -1; g.brain.forgetShip(); let starts = 0, was = false, moved = 0;
    for (let i = 0; i < 120 * 90; i++) { g.update(DT, mv(0), h); g.boss.hp = g.boss.maxHp; g.ship.alive = true; if (g.boss.burst && !was) starts++; was = g.boss.burst; if (g.boss.burst) moved = Math.max(moved, Math.abs(g.boss.velT) + Math.abs(g.boss.velY)); }
    expect(starts).toBeGreaterThanOrEqual(8); expect(moved).toBeGreaterThan(1);
  });
});

describe('Stridsavstånd', () => {
  it('önskat sidoavstånd per läge ligger i tuning-intervallen (hover 18–22, pursue 16–20, reposition 18–24, flank 18–22, retreat 24–28)', () => {
    const want: Record<string, [number, number]> = { hover: [18, 22], pursue: [16, 20], reposition: [18, 24], flank: [18, 22], retreat: [24, 28] };
    for (const [m, [lo, hi]] of Object.entries(want)) for (let seed = 1; seed <= 20; seed++) {
      const br = new Boss1Brain(seed); br['enter'](m as never); const d = Math.abs(br['slotDist']); expect(d).toBeGreaterThanOrEqual(lo); expect(d).toBeLessThanOrEqual(hi);
    }
    expect(TUNING.boss1RetreatAt).toBe(13); expect(TUNING.boss1MinDist).toBe(13);
  });
  it('i vanlig strid håller bossen ca 13–31 enheter i sidled (mjukt, utanför ryck, väjning, återhämtning och sök)', () => {
    let n = 0, near = 0, far = 0;
    for (const seed of [1, 2, 3, 4]) {
      const br = new Boss1Brain(seed), b = mkB(0.9, 12), o = mkO({ y: 8 });
      for (let i = 0; i < 120 * 60; i++) {
        br.step(DT, DT, b, o, []);
        if (!['hover', 'pursue', 'reposition', 'retreat'].includes(br.mode) || i < 120 * 5) continue;
        const dx = Math.abs(angleDiff(b.theta, o.theta)) * R, dy = Math.abs(b.y - o.y); if (dy < 3.5) { n++; if (dx < 10) near++; if (dx > 33) far++; } // jämsides i höjd (sidbyten över dig sker 4,6 ovanför eller under och räknas inte)
      }
    }
    expect(n).toBeGreaterThan(1000); expect(near / n).toBeLessThan(0.1); expect(far / n).toBeLessThan(0.02);
  });
  it('bossen jagar inte för fort när den redan ligger på önskat avstånd: ingen uppsnabbning under 24 enheter', () => {
    const br = new Boss1Brain(2), b = mkB(0.4, 8), o = mkO({ theta: 0, y: 8 }); // 19 enheter bort
    let vmax = 0; for (let i = 0; i < 120 * 4; i++) { br.step(DT, DT, b, o, []); if (Math.abs(angleDiff(b.theta, o.theta)) * R < 24) vmax = Math.max(vmax, Math.abs(b.velT)); }
    expect(vmax).toBeLessThanOrEqual(TUNING.boss1Speed + 1.5);
  });
});
