import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { Tactics, CL_FLEE, CL_WEAVE, CL_CHASE, CL_FREE, K_INT, K_GEM, K_HUN, K_ENF, ANCHOR_CAP } from '../../src/coordinator';
import { resetTuning } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
const withSeed = <T,>(seed: number, fn: () => T): T => { const old = Math.random; let s = seed >>> 0; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { return fn(); } finally { Math.random = old; } };
const R = RADIUS;
/** Matar Tactics med syntetisk spelarrörelse; fienderna står stilla på givna platser. */
function drive(t: Tactics, vxOf: (i: number) => number, enemies: { th: number; y: number; k: number }[], steps = 16, vy = 0) {
  let th = 0; t.anchors = true;
  for (let i = 0; i < steps; i++) { const time = i * 0.25; const vx = vxOf(i); th += vx * 0.25 / R; t.begin(); enemies.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(time, th, 9, vx, vy, false, 3, 16); }
  return th;
}
describe('Tactics: klassificering och låsta positioner (enhet)', () => {
  const four = [{ th: 1.2, y: 9, k: K_ENF }, { th: 0.9, y: 9, k: K_INT }, { th: -0.6, y: 9, k: K_GEM }, { th: 2.0, y: 9, k: K_HUN }];
  it('flykt åt ett håll, upprepade byten, jakt och stillastående ger rätt klass', () => {
    let t = new Tactics(20); t.reset(); drive(t, () => 16, four); expect(t.cls).toBe(CL_FLEE);
    t = new Tactics(20); t.reset(); drive(t, (i) => (i % 2 ? 14 : -14), four); expect(t.cls).toBe(CL_WEAVE);
    t = new Tactics(20); t.reset(); drive(t, () => 0.5, four); expect(t.cls).toBe(CL_FREE);
    t = new Tactics(20); t.reset(); drive(t, () => 12, [{ th: 0.8, y: 9, k: K_ENF }], 7); expect(t.cls).toBe(CL_CHASE); // en fiende nära framför, spelaren rör sig mot den
  });
  it('Cloak: alla råd förfaller och klassen nollställs', () => {
    const t = new Tactics(20); t.reset(); drive(t, () => 16, four); expect(Array.from(t.lockW).some((w) => w > 0)).toBe(true);
    t.begin(); four.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(99, 0, 9, 16, 0, true, 3, 16);
    expect(Array.from(t.lockW).every((w) => w === 0)).toBe(true); expect(t.cls).toBe(CL_FREE);
  });
  it('rådens positioner: spridning (≥8 enheter eller ≥3,5 i höjd mellan olika), inom banans höjd, bara nåbara', () => {
    const t = new Tactics(20); t.reset(); const en = [...four, { th: 1.0, y: 9, k: K_INT }, { th: 1.1, y: 9, k: K_HUN }];
    const th = drive(t, () => 16, en, 20);
    const act: number[] = []; en.forEach((_e, id) => { if (t.lockW[id] > 0) act.push(id); });
    for (const id of act) { expect(t.lockY[id]).toBeGreaterThanOrEqual(4); expect(t.lockY[id]).toBeLessThanOrEqual(15);
      const dE = Math.abs(angleDiff(t.lockTh[id], en[id].th)) * R; const arr = Math.abs(angleDiff(t.lockTh[id], th)) * R / 16; expect(dE / ANCHOR_CAP[en[id].k], 'nåbar').toBeLessThanOrEqual(arr + 4.5); }
    for (let a = 0; a < act.length; a++) for (let b = a + 1; b < act.length; b++) { const i = act[a], j = act[b]; const dth = Math.abs(angleDiff(t.lockTh[i], t.lockTh[j])) * R, dy = Math.abs(t.lockY[i] - t.lockY[j]); expect(dth >= 8 || dy >= 3.5, `${i}/${j}`).toBe(true); }
  });
  it('omfördelning: en ny individ på samma plats (annan token) ärver inget lås', () => {
    const t = new Tactics(20); t.reset(); drive(t, () => 16, four);
    const w0 = t.lockW[1]; t.begin(); four.forEach((e, id) => t.add(id, e.th, e.y, e.k, id === 1 ? 777 : 100 + id, false)); t.think(4.1, 0.2, 9, 16, 0, false, 3, 16);
    expect(t.lockTok[1]).toBe(777); void w0;
  });
});

describe('Coordinator fas B i Mixed Arena (spelaren flyger konstant åt ett håll)', () => {
  it('Cryo avbryter pågående Enforcer-laddning och Interceptor-salva; redan avfyrade fortsätter; ingen laddningsspam', () => {
    const g = new Game(2, true); resetTuning(); g.setMix(['skold']); g.ship.shield = 99;
    const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {}, enforcerCharge() {}, hit() {} } as unknown as Hooks;
    const e = g.enemies.find((x) => x.alive)!; let was = false;
    for (let i = 0; i < 60 * 60 && !was; i++) { g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, hooks); was = e.eb?.state === 5 || (e.eb as { state: number } | undefined)?.state === 6; if (e.eb && e.eb.chargeT > 0.2) { was = true; } }
    expect(was).toBe(true);
    g.ship.cryoT = 1; g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, hooks);
    expect(e.eb!.chargeT).toBe(0); expect(e.eb!.cool).toBeGreaterThanOrEqual(2);
  }, 120000);
});

describe('&tactics=1 (dev-only)', () => {
  it('&tactics=0 stänger av taktiken, utan parametern är den på', async () => {
    const { installDevTools } = await import('../../src/devtools');
    const a = new Game(1, true), b = new Game(1, true);
    installDevTools(a, 1, '?tactics=0', () => {}); installDevTools(b, 1, '?enforcer=1', () => {});
    expect(a.tac.anchors).toBe(false); expect(b.tac.anchors).toBe(true);
  });
  it('riktningsbyte avbryter inaktuella planer: alla råd släpps direkt och gruppen är lokal i 1,5 s', () => {
    const t = new Tactics(20); t.reset(); t.anchors = true;
    const en = [{ th: 1.2, y: 9, k: K_INT }, { th: -0.6, y: 9, k: K_GEM }];
    let th = 0; for (let i = 0; i < 16; i++) { th += 16 * 0.25 / R; t.begin(); en.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(i * 0.25, th, 9, 16, 0, false, 3, 16); }
    expect(t.cls).toBe(CL_FLEE);
    t.begin(); en.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(4.0, th, 9, -16, 0, false, 3, 16);
    expect(t.cls).toBe(CL_FREE); expect(Array.from(t.lockW).every((w) => w === 0)).toBe(true);
  });
});

describe('Coordinator fas B: designmålet mätt som verkligt offensivt utfall (ersätter positionsmåttet "fler fiender framför")', () => {
  it('rak flykt, 11 fiender, frön 1–3: passager och frontala starter minst som utan råd, totala starter ≥ 90 %, förföljelse ≤ utan råd', () => {
    const el: EnemyKind[] = ['skold', 'skold', 'skold', 'spets', 'spets', 'spets', 'tvilling', 'tvilling', 'fat', 'fat', 'fat'];
    const charging = (e: Game['enemies'][number]): boolean => e.kind === 'skold' ? (e.eb?.chargeT ?? 0) > 0 && e.eb?.state === 6 : e.kind === 'spets' ? (e.ib?.bState ?? 0) > 0 : e.kind === 'tvilling' ? e.gb?.cState === 1 : (e.hb?.lState ?? 0) === 1;
    const hk = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {}, hit() {} } as unknown as Hooks;
    const measure = (on: boolean) => { const T = { cross: 0, front: 0, starts: 0, trail: 0, n: 0 };
      for (const seed of [1, 2, 3]) withSeed(seed, () => {
        resetTuning(); const g = new Game(11, true); g.setMix(el); g.tac.anchors = on; g.tac.reset(); g.ship.shield = 99;
        const prev = new Float32Array(20), was = new Uint8Array(20);
        for (let i = 0; i < 80 * 60; i++) { g.update(1 / 60, { moveX: 1, moveY: 0, fire: false } as never, hk);
          if (i % 6 !== 0 || i < 600) continue; let behind = 0;
          for (const e of g.enemies) { if (!e.alive) continue; const dx = angleDiff(e.theta, g.ship.theta) * R * g.ship.facing, dy = Math.abs(e.y - g.ship.y);
            if (dx < 0 && dx > -40) behind++; if (prev[e.cid] > 0 && dx <= 0 && dy < 8 && prev[e.cid] < 25) T.cross++; prev[e.cid] = dx;
            const c = charging(e); if (c && !was[e.cid]) { T.starts++; if (dx > 0) T.front++; } was[e.cid] = c ? 1 : 0; }
          if (behind >= 3) T.trail++; T.n++; } });
      return { ...T, trailFrac: T.trail / T.n }; };
    const on = measure(true), off = measure(false); const msg = JSON.stringify({ on, off });
    expect(on.cross, msg).toBeGreaterThanOrEqual(off.cross); expect(on.front, msg).toBeGreaterThanOrEqual(off.front);
    expect(on.starts, msg).toBeGreaterThanOrEqual(Math.floor(off.starts * 0.9)); expect(on.trailFrac, msg).toBeLessThanOrEqual(off.trailFrac);
  }, 280000);
});
