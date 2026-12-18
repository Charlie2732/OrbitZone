import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks } from '../../src/entities';
import { WaveDirector, WD_MAX_ALIVE, WD_BOSS } from '../../src/wavedirector';
import { resetTuning } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';

beforeEach(resetTuning);
const KIND = ['skold', 'spets', 'tvilling', 'fat'];
const hooks = (ev: string[] = []) => ({ shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {}, hit() {}, l1Event(n: string) { ev.push(n); }, bossSpawned() {} }) as unknown as Hooks;

/** Kör direktören ensam med en modell av levande fiender: spelaren dödar var `kill` sekund en fiende (null = aldrig). */
function sim(seed: number, kill: number | null) {
  const wd = new WaveDirector(); wd.reset(seed); let alive = 0, lastKill = 0, maxAlive = 0; const log: { t: number; kinds: string; n: number }[] = []; let empty = 0, maxEmpty = 0;
  for (let i = 0; i < 119 * 20; i++) { const t = i / 20;
    if (kill && alive > 0 && t - lastKill >= kill) { alive--; lastKill = t; }
    const n = wd.update(t, alive, WD_MAX_ALIVE);
    if (n > 0) { let k = ''; for (let u = 0; u < n; u++) k += 'EIGH'[wd.outKind[u]]; log.push({ t, kinds: k, n }); alive += n; }
    maxAlive = Math.max(maxAlive, alive); if (alive === 0 && t > 3 && t < 60) { empty += 0.05; maxEmpty = Math.max(maxEmpty, empty); } else empty = 0;
  }
  return { log, maxAlive, maxEmpty, wd };
}

describe('Wave Director (bana 1)', () => {
  it('aktföljd: Enforcer först, sedan Interceptor, Gemini, Hunter; ingen typ före sin akt', () => {
    const { log } = sim(1, 3); const first: Record<string, number> = {};
    for (const w of log) for (const c of w.kinds) if (first[c] === undefined) first[c] = w.t;
    expect(Object.keys(first).length).toBe(4);
    expect(first.E).toBeLessThan(5); expect(first.I).toBeGreaterThanOrEqual(9); expect(first.G).toBeGreaterThanOrEqual(26); expect(first.H).toBeGreaterThanOrEqual(43);
    expect(log.filter((w) => w.t < 9).every((w) => w.kinds.split('').every((c) => c === 'E'))).toBe(true);
  });
  it('aldrig fler än 11 samtidiga, och aktens tak respekteras även för en långsam spelare (ingen ansamling)', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) { const s = sim(seed, null); expect(s.maxAlive).toBeLessThanOrEqual(WD_MAX_ALIVE); expect(s.maxAlive).toBeLessThanOrEqual(11); }
    const slow = sim(7, 30); expect(slow.maxAlive).toBeLessThanOrEqual(11);
  });
  it('snabb spelare får nästa grupp tidigare, men aldrig före gruppens tidigaste tid', () => {
    const fast = sim(3, 0.4), slow = sim(3, 12);
    const tf = fast.log.find((w) => w.kinds === 'I' || w.kinds[0] === 'I')!.t, ts = slow.log.find((w) => w.kinds[0] === 'I')!.t;
    expect(tf).toBeLessThanOrEqual(ts); expect(tf).toBeGreaterThanOrEqual(9);
    expect(fast.maxEmpty, 'tom bana vid mycket snabb spelare (aktgränser hålls)').toBeLessThan(8);
  });
  it('seedad variation: samma frö ger samma tabell, olika frön ger olika tider men samma typer och antal', () => {
    const a = sim(5, 3).log, b = sim(5, 3).log, c = sim(6, 3).log;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(JSON.stringify(a)).not.toBe(JSON.stringify(c));
    expect(a.length).toBeGreaterThanOrEqual(15); expect(c.length).toBeGreaterThanOrEqual(15);
  });
  it('återställning: reset ger samma start igen, och skipTo hoppar över redan skedda vågor', () => {
    const wd = new WaveDirector(); wd.reset(9); wd.update(1.6, 0, 11); wd.update(7, 0, 11); expect(wd.next).toBeGreaterThan(0); wd.reset(9); expect(wd.next).toBe(0);
    wd.skipTo(60); expect(wd.next).toBeGreaterThanOrEqual(9); expect(wd.next).toBeLessThan(wd.n);
  });
});

describe('Wave Director i spelet (riktiga banan)', () => {
  const mk = (seed: number) => { const g = new Game(11, true); g.wdSeed = seed; applyProductionConfig(g); g.reset(); g.invincible = true; return g; };
  it('entréer utanför synfältet, begränsningar, händelser i ordning och bossen kommer entydigt vid 126 s', () => {
    const g = mk(2), ev: string[] = []; const h = hooks(ev); g.viewArc = () => 0.8; g.onScreen = (th) => Math.abs(angleDiff(th, g.ship.theta)) < 0.8 * 0.92;
    let maxAlive = 0, visibleSpawn = 0, bossAt = -1; const seen = new Set<unknown>();
    for (let i = 0; i < 130 * 60; i++) {
      g.update(1 / 60, { moveX: Math.sin(i / 60 * 0.4) > 0 ? 1 : -1, moveY: 0, fire: true } as never, h);
      let alive = 0; for (const e of g.enemies) { if (!e.alive) continue; alive++; if (!seen.has(e) && e.entryT > 2.4 && g.onScreen(e.theta) && !(g.stageTime > 66.9 && g.stageTime < 67.3)) visibleSpawn++; if (e.entryT > 2.4) seen.add(e); }
      maxAlive = Math.max(maxAlive, alive); if (g.boss.active && bossAt < 0) bossAt = g.stageTime;
      for (const e of g.enemies) if (e.alive && e.entryT <= 0) seen.delete(e);
    }
    expect(maxAlive).toBeLessThanOrEqual(11); expect(visibleSpawn, 'fiender skapade synligt i bild').toBe(0);
    expect(ev.indexOf('alert')).toBeGreaterThanOrEqual(0); expect(ev.indexOf('alert')).toBeLessThan(ev.indexOf('heavy')); expect(ev.indexOf('heavy')).toBeLessThan(ev.indexOf('quiet')); expect(ev.indexOf('quiet')).toBeLessThan(ev.indexOf('warning'));
    expect(bossAt).toBeGreaterThanOrEqual(WD_BOSS - 0.05); expect(bossAt).toBeLessThan(WD_BOSS + 0.1);
  }, 120000);
  it('nya fiender har ingen vapenstart under entrén (entryT), men inget generellt förbud efteråt', () => {
    const g = mk(4); const h = hooks(); let early = 0, late = 0;
    const hk = { ...h, enemyShot() { /* räknas nedan */ } } as Hooks;
    for (let i = 0; i < 60 * 40; i++) { g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, hk); for (const e of g.enemies) if (e.alive) { if (e.entryT > 0 && ((e.eb?.chargeT ?? 0) > 0 || (e.ib?.bState ?? 0) > 0 || e.gb?.cState === 1 || e.hb?.lState === 1)) early++; else if ((e.eb?.chargeT ?? 0) > 0 || (e.ib?.bState ?? 0) > 0 || e.gb?.cState === 1 || e.hb?.lState === 1) late++; } }
    expect(early).toBe(0); expect(late, 'vapen startar efter entrén').toBeGreaterThan(0);
  }, 120000);
  it('Mixed Arena och ?fiendetyp påverkas inte: ingen direktör där', () => {
    const g = new Game(3, true); g.setMix(['skold', 'spets', 'fat']); expect(g.wd).toBeNull();
    for (let i = 0; i < 600; i++) g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, hooks());
    expect(g.enemies.filter((e) => e.alive).length).toBe(3);
  });
});
void KIND; void RADIUS;
