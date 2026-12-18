import { describe, it, expect, afterEach } from 'vitest';
import { Game } from '../../src/entities';
import { TUNING } from '../../src/tuning';

const idle = { moveX: 0, moveY: 0, fire: false };
function withSeed<T>(seed: number, fn: () => T): T {
  const orig = Math.random; let s = seed >>> 0 || 1;
  Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  try { return fn(); } finally { Math.random = orig; }
}
afterEach(() => { TUNING.raptorWuRate = 9; });
function mk(raptor: boolean, wu: boolean, pierce: boolean, enemies = 0) {
  let shots = 0, kills = 0;
  const hooks = { shot() { shots++; }, enemyShot() {}, enemyKilled() { kills++; }, shipKilled() {}, burst() {} } as never;
  const g = new Game(enemies, true); g.raptor = raptor; g.pierce = raptor; g.burst = !raptor; g.startLevel(1); g.ship.arrive = 0; g.introHold = 0;
  g.invincible = true; for (let i = 0; i < 12; i++) g.update(1 / 60, { ...idle } as never, hooks);
  if (wu) g.weaponT = 99;
  if (pierce) g.burstT = 99;
  return { g, hooks, shots: () => shots, kills: () => kills };
}
const run = (g: Game, hooks: never, sec: number, fire = true, each?: () => void) => { for (let i = 0; i < sec * 120; i++) { g.update(1 / 120, { ...idle, fire } as never, hooks); each?.(); } };

describe('Raptor WEAPON UP-testvariant (raptorWuRate)', () => {
  it('standard 9 skott/s med WEAPON UP; raptorWuRate=0 ger gamla 6; utan WEAPON UP alltid 6', () => {
    expect(TUNING.raptorWuRate).toBe(9);
    TUNING.raptorWuRate = 0; const a = mk(true, true, false); run(a.g, a.hooks, 4); expect(a.shots()).toBeGreaterThanOrEqual(23); expect(a.shots()).toBeLessThanOrEqual(25);
    TUNING.raptorWuRate = 9;
    const b = mk(true, true, false); run(b.g, b.hooks, 4); expect(b.shots()).toBeGreaterThanOrEqual(35); expect(b.shots()).toBeLessThanOrEqual(37);
    const c = mk(true, false, false); run(c.g, c.hooks, 4); expect(c.shots()).toBeLessThanOrEqual(25); // grundvapnet opåverkat
  });
  it('skadan per skott är oförändrad: grund 0,667, WEAPON UP 1,0, med Pierce ×2 (Enforcer/Hunter dör på en träff med WEAPON UP + Pierce)', () => {
    TUNING.raptorWuRate = 9;
    const base = mk(true, false, false); base.g.update(1 / 120, { ...idle, fire: true } as never, base.hooks);
    expect(base.g.bullets.find((b) => b.alive)!.dmg).toBeCloseTo(1 / 1.5, 6);
    const wu = mk(true, true, true); wu.g.update(1 / 120, { ...idle, fire: true } as never, wu.hooks);
    const b = wu.g.bullets.find((x) => x.alive)!; expect(b.dmg).toBeCloseTo(1, 6); expect(b.pierce).toBe(true); expect(b.dmg * TUNING.pierceDamage).toBeGreaterThanOrEqual(2);
  });
  it('Interceptor och Gemini dör på ett skott även med Raptors skada < 1; Enforcer och Hunter tål två skadepoäng (3 grundskott, 2 med WEAPON UP, 1 med WEAPON UP + Pierce)', () => {
    const need: Record<string, number> = {};
    for (const kind of ['spets', 'tvilling', 'skold', 'fat'] as const) for (const mode of ['base', 'wu', 'wupierce'] as const) {
      const t = mk(true, mode !== 'base', mode === 'wupierce', 30); const g = t.g; for (const e of g.enemies) e.alive = false;
      const e = g.enemies[0]; e.alive = true; e.waiting = false; e.kind = kind; g.ship.shield = 99;
      let fired = 0;
      for (let k = 0; k < 8 && t.kills() === 0; k++) {
        e.theta = g.ship.theta + g.ship.facing * 9 / 48; e.y = g.ship.y; g.ship.fireCooldown = 0;
        g.update(1 / 120, { ...idle, fire: true } as never, t.hooks);
        for (const bl of g.bullets) if (bl.alive) { bl.theta = e.theta; bl.y = e.y; } // skottet läggs rakt på fienden: mäter bara träfftåligheten, inte väjning eller sikte
        g.update(1 / 1200, { ...idle } as never, t.hooks);
        for (const bl of g.bullets) bl.alive = false; // ett skott per försök
        fired++;
      }
      expect(t.kills()).toBe(1); need[kind + ':' + mode] = fired;
    }
    expect([need['spets:base'], need['tvilling:base'], need['spets:wu'], need['tvilling:wupierce']]).toEqual([1, 1, 1, 1]);
    expect([need['skold:base'], need['skold:wu'], need['skold:wupierce']]).toEqual([3, 2, 1]);
    expect([need['fat:base'], need['fat:wu'], need['fat:wupierce']]).toEqual([3, 2, 1]);
  });
  it('Phantoms Overdrive aktiverar burstMul (2,9×) i spelkoden', () => {
    const a = mk(false, false, false); run(a.g, a.hooks, 3); const base = a.shots();
    const b = mk(false, false, false); b.g.burstT = 99; run(b.g, b.hooks, 3);
    expect(TUNING.burstMul).toBe(2.9); expect(b.shots() / base).toBeGreaterThan(2.6); expect(b.shots() / base).toBeLessThan(3.2);
  });
  it('projektilpoolen räcker: högst antal levande skott med 9/s och Pierce är långt under 128', () => {
    TUNING.raptorWuRate = 9; const t = mk(true, true, true); let max = 0;
    run(t.g, t.hooks, 10, true, () => { let n = 0; for (const b of t.g.bullets) if (b.alive) n++; if (n > max) max = n; });
    expect(max).toBeLessThan(20); expect(max).toBeGreaterThan(4);
    console.log('MAX levande skott 9/s + Pierce:', max);
  });
  it('bosskamp: teoretisk kortaste tid (kroppsträffar, skott/s × skada) är rimlig', () => {
    const hp = TUNING.bossHealth;
    const t = (rate: number, dmg: number) => hp / (rate * dmg);
    const rows = { 'nu 6/s': t(6, 1), 'ny 9/s': t(9, 1), 'nu+Pierce': t(6, 2), 'ny+Pierce': t(9, 2) };
    console.log('Boss 150 liv, tid i s (alla skott i kroppen):', JSON.stringify(rows));
    expect(rows['ny+Pierce']).toBeGreaterThan(5); // ingen kamp kortare än 5 s även om varje skott träffar
  });
  it('jämförelse med fasta frön: kills på 40 s, nuvarande WEAPON UP mot 9/s (med och utan Pierce)', () => {
    const out: string[] = [];
    for (const pierce of [false, true]) {
      const tot = { 6: 0, 9: 0 } as Record<number, number>; const shotsT = { 6: 0, 9: 0 } as Record<number, number>;
      for (const rate of [0, 9]) for (const seed of [1, 2, 3, 4]) {
        TUNING.raptorWuRate = rate;
        withSeed(seed, () => {
          const t = mk(true, true, pierce, 11); const g = t.g;
          for (let i = 0; i < 40 * 120; i++) {
            let best: { y: number } | null = null, d = 1e9;
            for (const e of g.enemies) if (e.alive && !e.waiting) { const dx = Math.abs(((e.theta - g.ship.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI); const dd = dx * 48 + Math.abs(e.y - g.ship.y); if (dd < d) { d = dd; best = e; } }
            g.update(1 / 120, { moveX: 0, moveY: best ? Math.sign(best.y - g.ship.y) : 0, fire: true } as never, t.hooks);
          }
          tot[rate === 0 ? 6 : 9] += t.kills(); shotsT[rate === 0 ? 6 : 9] += t.shots();
        });
      }
      out.push(`${pierce ? 'WEAPON UP + Pierce' : 'WEAPON UP'}: kills 6/s=${tot[6]}, 9/s=${tot[9]}; skott 6/s=${shotsT[6]}, 9/s=${shotsT[9]}`);
    }
    console.log(out.join('\n'));
    expect(out.length).toBe(2);
  }, 180000);
});
