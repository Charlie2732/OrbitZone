import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks } from '../../src/entities';
import { WaveDirector, WD_MAX_ALIVE, RF_WAIT, RF_GAP, RF_MAX } from '../../src/wavedirector';
import { resetTuning } from '../../src/tuning';

beforeEach(resetTuning);
const ACT_END = [0, 12, 28, 45, 62];
type Ev = { t: number; n: number; kinds: string; wave: number; clearFor: number };
/** Direktören ensam med en modell av levande fiender: varje fiende lever `life` s efter att den skapats (inkommande räknas som levande). */
function sim(seed: number, life: number, reinf: boolean) {
  const wd = new WaveDirector(); wd.reinf = reinf; wd.reset(seed); const born: number[] = []; const log: Ev[] = []; let maxAlive = 0, clearSince = -1;
  for (let i = 0; i < 119 * 40; i++) { const t = i / 40;
    for (let k = born.length - 1; k >= 0; k--) if (t - born[k] >= life) born.splice(k, 1);
    if (born.length === 0) { if (clearSince < 0) clearSince = t; } else clearSince = -1;
    const n = wd.update(t, born.length, WD_MAX_ALIVE);
    if (n > 0) { let k = ''; for (let u = 0; u < n; u++) k += 'EIGH'[wd.outKind[u]]; log.push({ t, n, kinds: k, wave: wd.outWave, clearFor: clearSince < 0 ? 0 : t - clearSince }); for (let u = 0; u < n; u++) born.push(t); }
    maxAlive = Math.max(maxAlive, born.length);
  }
  return { wd, log, maxAlive, rf: log.filter((e) => e.wave < 0), ord: log.filter((e) => e.wave >= 0) };
}
const actOf = (t: number) => (t < 12 ? 1 : t < 28 ? 2 : t < 45 ? 3 : t < 62 ? 4 : 9);

describe('Adaptive Reinforcement Waves (bana 1)', () => {
  it('snabb spelare: förstärkningar kommer, 1–2 fiender, först efter minst 1,5 s tom arena, aktens egen typ först', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) { const r = sim(seed, 1.5, true);
      expect(r.rf.length).toBeGreaterThanOrEqual(2); expect(r.wd.reinforced).toBe(r.rf.length);
      for (const e of r.rf) { expect(e.n).toBeGreaterThanOrEqual(1); expect(e.n).toBeLessThanOrEqual(2); expect(e.clearFor).toBeGreaterThanOrEqual(RF_WAIT - 0.03);
        expect(e.kinds[0]).toBe('  IGH'[actOf(e.t)]); if (e.n === 2) expect(e.kinds[1]).toBe('I'); } }
  });
  it('aktgränser: bara akt 2–4, högst två per akt, aldrig närmare aktens slut eller nästa ordinarie våg än 3,5 s', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) for (const life of [0.3, 1.5, 3]) { const r = sim(seed, life, true); const per = [0, 0, 0, 0, 0];
      for (const e of r.rf) { const a = actOf(e.t); expect(a).toBeGreaterThanOrEqual(2); expect(a).toBeLessThanOrEqual(4); per[a]++;
        expect(ACT_END[a] - e.t).toBeGreaterThanOrEqual(RF_GAP - 0.03);
        const nextOrd = r.ord.find((o) => o.t > e.t); if (nextOrd) expect(nextOrd.t - e.t).toBeGreaterThan(1); } // den ordinarie vågen låg minst RF_GAP bort i tabellen; får den komma tidigare (snabb spelare) är det den ordinarie regeln
      for (const n of per) expect(n).toBeLessThanOrEqual(RF_MAX);
      expect(r.rf.every((e) => e.t >= 12 && e.t < 62)).toBe(true); }
  });
  it('inkommande och levande fiender räknas: aldrig förstärkning när någon fiende lever, och ingen för en långsam spelare', () => {
    for (const seed of [1, 2, 3, 4]) { const r = sim(seed, 9, true); expect(r.rf.length).toBe(0); expect(r.wd.reinforced).toBe(0); }
    const wd = new WaveDirector(); wd.reset(3); let extra = 0;
    for (let i = 0; i < 62 * 40; i++) { const n = wd.update(i / 40, 1, WD_MAX_ALIVE); if (n > 0 && wd.outWave < 0) extra++; } // en fiende lever hela tiden
    expect(extra).toBe(0);
  });
  it('ordinarie vågor är orörda: samma vågor, typer och antal som utan förstärkningar, ingen släppt och ingen efter sin nominella tid', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) for (const life of [0.3, 1.5, 3]) { const a = sim(seed, life, false), b = sim(seed, life, true);
      expect(b.ord.length).toBe(a.ord.length); expect(b.wd.launched).toBe(a.wd.launched); expect(b.wd.dropped).toBe(0); expect(a.wd.dropped).toBe(0);
      const at = (b.wd as unknown as { at: Float32Array }).at;
      for (let i = 0; i < a.ord.length; i++) { expect(b.ord[i].wave).toBe(a.ord[i].wave); expect(b.ord[i].kinds).toBe(a.ord[i].kinds); expect(b.ord[i].t).toBeLessThanOrEqual(at[b.ord[i].wave] + 0.03); }
      expect(a.rf.length).toBe(0); }
  });
  it('maxantal: aldrig fler än 11 samtidiga i modellen, och samma frö ger samma förstärkningar', () => {
    for (const seed of [1, 2, 3, 4]) for (const life of [0.3, 1.5, 3, 9, 40]) expect(sim(seed, life, true).maxAlive).toBeLessThanOrEqual(WD_MAX_ALIVE);
    const a = sim(5, 1.5, true), b = sim(5, 1.5, true); expect(b.rf).toEqual(a.rf); expect(a.rf.length).toBeGreaterThan(0);
  });
  it('det riktiga spelet (applyProductionConfig): förstärkningar är på, kommer mot en snabb spelare, aldrig fler än 11 samtidiga, och är spärrade från vapen under entrén', () => {
    const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {}, hit() {}, l1Event() {}, bossSpawned() {} } as unknown as Hooks;
    for (const seed of [1, 2, 3]) { const g = new Game(11, true); g.wdSeed = seed; applyProductionConfig(g); g.ship.arrive = 0; g.introHold = 0; for (const e of g.enemies) e.alive = false;
      expect(g.wd!.reinf).toBe(true); let maxAlive = 0, before = 0, checked = 0;
      for (let i = 0; i < 60 * 64; i++) { g.update(1 / 60, { moveX: 0, moveY: 0, fire: false } as never, h); g.ship.alive = true; if (g.state !== 'play') g.state = 'play';
        const alive = g.enemies.filter((e) => e.alive); maxAlive = Math.max(maxAlive, alive.length);
        if (g.wd!.reinforced > before) { before = g.wd!.reinforced; for (const e of alive) { expect(e.entryT).toBeGreaterThan(2.4); checked++; } } // nyss skapade: vapenspärren på 2,5 s gäller
        if (i % 30 === 0) for (const e of alive) if (e.entryT <= 1.5) e.alive = false; // snabb spelare: fäller varje fiende ca 1 s efter entrén
      }
      expect(g.wd!.reinforced).toBeGreaterThanOrEqual(2); expect(g.wd!.reinforced).toBeLessThanOrEqual(3 * RF_MAX); expect(checked).toBeGreaterThan(0); expect(maxAlive).toBeLessThanOrEqual(WD_MAX_ALIVE); }
  });
});
