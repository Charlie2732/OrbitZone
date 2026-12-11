import { describe, it, expect, beforeEach } from 'vitest';
import { Game, MOON_MAX, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS, angleDiff } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
const log: string[] = [];
const hooks: Hooks = { shot() {}, enemyShot(k) { log.push(k); }, enemyKilled() {}, shipKilled() {}, enemyCharge() { log.push('ladda'); } };
beforeEach(() => { resetTuning(); log.length = 0; });
const run = (g: Game, s: number) => { for (let i = 0; i < s * 60; i++) g.update(1 / 60, none, hooks); };
const alive = (g: Game) => g.enemies.filter((e) => e.alive && e.kind === 'halvmane');
// halvmånarna kommer först efter två tefatsvärmar och jägaren i bana 3:s turordning, så testerna väntar tills de är framme
const untilMoons = (g: Game, n = 1) => { for (let i = 0; i < 60 * 180 && alive(g).length < n; i++) g.update(1 / 60, none, hooks); };

describe('halvmånen (bana 3)', () => {
  it('finns bara på bana 3 och kommer två i taget, båda framifrån, en uppe och en nere', () => {
    const g = new Game(5, true);
    run(g, 1);
    expect(alive(g).length).toBe(0);
    g.startLevel(3);
    untilMoons(g);
    expect(alive(g).length).toBe(2);
    for (const e of alive(g)) expect(angleDiff(e.theta, g.ship.theta) * g.ship.facing).toBeGreaterThan(0); // framför
    const ys = alive(g).map((e) => e.y).sort((a, b) => a - b);
    expect(ys[1] - ys[0]).toBeGreaterThan(6);
  });
  it('högst två samtidigt, och aldrig bakom spelaren', () => {
    const g = new Game(50, true);
    g.startLevel(3);
    let most = 0;
    for (let i = 0; i < 60 * 40; i++) { g.update(1 / 60, none, hooks); most = Math.max(most, alive(g).length); for (const e of alive(g)) expect(angleDiff(e.theta, g.ship.theta) * g.ship.facing).toBeGreaterThan(0); }
    expect(most).toBe(MOON_MAX);
  });
  it('håller avstånd till spelaren (panelens värde) när de flugit in', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    let min = 999;
    for (let i = 0; i < 60 * 30; i++) {
      g.update(1 / 60, none, hooks);
      if (i > 60 * 12) for (const e of alive(g)) min = Math.min(min, Math.abs(angleDiff(e.theta, g.ship.theta)) * RADIUS);
    }
    expect(min).toBeGreaterThan(TUNING.moonDistance * 0.8);
  });
  it('tål tre träffar', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    untilMoons(g);
    const e = alive(g)[0];
    expect(e.hp).toBe(TUNING.moonHp);
    expect(TUNING.moonHp).toBe(3);
    const hit = () => { const b = g.bullets.find((x) => !x.alive)!; b.alive = true; b.theta = e.theta; b.y = e.y; b.velTheta = 0; b.velY = 0; b.life = 1; g.update(1 / 600, none, hooks); };
    hit();
    expect(e.alive).toBe(true);
    hit();
    expect(e.alive).toBe(true);
    hit();
    expect(e.alive).toBe(false); // tål tre träffar
  });
  it('skjuter en åt gången, uppe och sedan nere, med pausen emellan, och bara den som är näst på tur laddar', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    untilMoons(g);
    let t = 0, spawned = -1;
    const times: number[] = [], ys: number[] = [];
    for (let i = 0; i < 60 * 14 && times.length < 4; i++) {
      g.update(1 / 60, none, hooks);
      t += 1 / 60;
      if (spawned < 0 && alive(g).length) spawned = t;
      // högst en laddar åt gången
      expect(alive(g).filter((e) => e.charge > 0).length).toBeLessThanOrEqual(1);
      const fresh = g.enemyBullets.filter((b) => b.alive && b.kind === 'boll' && b.age < 0.03); // de som just avfyrats
      if (fresh.length >= 3 && (times.length === 0 || t - times[times.length - 1] > 0.5)) {
        expect(fresh.length).toBe(TUNING.moonShots); // panelens antal skott per solfjäder
        times.push(t);
        const origin = fresh[0];
        ys.push(alive(g).reduce((best, e) => (Math.hypot(angleDiff(e.theta, origin.theta) * RADIUS, e.y - origin.y) < Math.hypot(angleDiff(best.theta, origin.theta) * RADIUS, best.y - origin.y) ? e : best)).y);
      }
    }
    expect(times.length).toBe(4);
    for (let k = 1; k < 4; k++) expect(times[k] - times[k - 1]).toBeGreaterThan(TUNING.moonPause - 0.15);
    for (let k = 1; k < 4; k++) expect(times[k] - times[k - 1]).toBeLessThan(TUNING.moonPause + 0.2);
    expect(ys[0]).toBeGreaterThan(ys[1]); // översta, sedan nedersta
    expect(ys[2]).toBeGreaterThan(ys[1]); // och så runt igen
    expect(ys[3]).toBeLessThan(ys[2]);
  });
  it('hoppar över en som dött i turordningen', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    untilMoons(g, 2);
    g.enemies[0].alive = false; // den översta dör
    let first = 0;
    for (let i = 0; i < 60 * 8 && !first; i++) {
      g.update(1 / 60, none, hooks);
      const bolls = g.enemyBullets.filter((b) => b.alive && b.kind === 'boll');
      if (bolls.length >= 3) { first = 1; const o = bolls[0]; const best = alive(g).reduce((b, e) => (Math.hypot(angleDiff(e.theta, o.theta) * RADIUS, e.y - o.y) < Math.hypot(angleDiff(b.theta, o.theta) * RADIUS, b.y - o.y) ? e : b)); expect(best).toBe(g.enemies[1]); }
    }
    expect(first).toBe(1);
  });
  it('inga halvmånar när fiender är avstängda', () => {
    const g = new Game(0, true);
    g.startLevel(3);
    run(g, 10);
    expect(alive(g).length).toBe(0);
  });
});

describe('turordningen (bana 3)', () => {
  it('tefat, tefat, jägaren och sist halvmånarna: en sort i taget', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    const order: string[] = [];
    let swarm = false, hunter = false;
    for (let i = 0; i < 60 * 180 && !order.includes('halvmane'); i++) {
      g.update(1 / 60, none, hooks);
      const t = g.enemies.some((e) => e.alive && e.kind === 'tefat'), h = g.enemies.some((e) => e.alive && e.kind === 'jagare' && !e.waiting);
      if (t && !swarm) order.push('tefat');
      if (h && !hunter) order.push('jagare');
      if (alive(g).length) order.push('halvmane');
      if (h) expect(t).toBe(false); // jägaren kommer aldrig samtidigt som en svärm
      swarm = t; hunter = h;
    }
    expect(order).toEqual(['tefat', 'tefat', 'jagare', 'halvmane']);
  });
});

describe('halvmånerna sinsemellan', () => {
  it('går aldrig in i varandra', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    let min = 999;
    for (let i = 0; i < 60 * 40; i++) {
      g.update(1 / 60, none, hooks);
      const m = alive(g);
      for (let a = 0; a < m.length; a++) for (let b = a + 1; b < m.length; b++) min = Math.min(min, Math.hypot(angleDiff(m[a].theta, m[b].theta) * RADIUS, m[a].y - m[b].y));
    }
    expect(min).toBeGreaterThan(4); // halvmånen är ca 3 enheter bred, så de rör aldrig vid varandra
  });
});

describe('tefatet (bana 3)', () => {
  const tefat = (g: Game) => g.enemies.filter((e) => e.alive && e.kind === 'tefat');
  it('kommer i svärmar om 4–6 framifrån, högst sex samtidigt, och skjuter inte', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    let most = 0, first = 0;
    const sizes = new Set<number>();
    for (let i = 0; i < 60 * 60; i++) {
      g.update(1 / 60, none, hooks);
      const n = tefat(g).length;
      if (n && !first) { first = n; for (const e of tefat(g)) expect(angleDiff(e.theta, g.ship.theta) * g.ship.facing).toBeGreaterThan(0); }
      if (n) sizes.add(n);
      most = Math.max(most, n);
    }
    expect(first).toBeGreaterThanOrEqual(4);
    expect(first).toBeLessThanOrEqual(6);
    expect(most).toBeLessThanOrEqual(6);
    expect(log.filter((k) => k !== 'boll' && k !== 'ladda' && k !== 'spjut')).toEqual([]); // inga egna skott (boll = halvmånen, spjut = jägaren)
  });
  it('dör av en träff', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    for (let i = 0; i < 60 * 8 && !tefat(g).length; i++) g.update(1 / 60, none, hooks);
    const e = tefat(g)[0];
    const b = g.bullets.find((x) => !x.alive)!; b.alive = true; b.theta = e.theta; b.y = e.y; b.velTheta = 0; b.velY = 0; b.life = 1;
    g.update(1 / 600, none, hooks);
    expect(e.alive).toBe(false);
  });
  it('flyger mot spelaren i sicksack och snurrar', () => {
    const g = new Game(5, true);
    g.startLevel(3);
    for (let i = 0; i < 60 * 8 && !tefat(g).length; i++) g.update(1 / 60, none, hooks);
    const e = tefat(g)[0];
    const d0 = Math.abs(angleDiff(g.ship.theta, e.theta)) * RADIUS, spin0 = e.travel, ys: number[] = [];
    for (let i = 0; i < 60; i++) { g.update(1 / 60, none, hooks); ys.push(e.y); }
    expect(Math.abs(angleDiff(g.ship.theta, e.theta)) * RADIUS).toBeLessThan(d0 - 5);
    expect(e.travel - spin0).toBeGreaterThan(15);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.5);
  });
  it('inga tefat när fiender är avstängda', () => {
    const g = new Game(0, true);
    g.startLevel(3);
    for (let i = 0; i < 60 * 15; i++) g.update(1 / 60, none, hooks);
    expect(tefat(g).length).toBe(0);
  });
});
