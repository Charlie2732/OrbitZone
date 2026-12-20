import { describe, expect, it } from 'vitest';
import { Game, type Hooks, type Input } from '../../src/entities';
import { Particles, MAX_PARTICLES } from '../../src/particles';

const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
const still = (): Input => ({ moveX: 0, moveY: 0, fire: false });

/** Färgen på de senast skapade gnistorna (ringbuffertens första platser räcker eftersom poolen är ny). */
function sparks(mode: number, q = 1) {
  const p = new Particles(); p.emitHitSparks(0, 5, q, 1, mode);
  const n = Math.max(2, Math.round(7 * q));
  return { n, cols: Array.from({ length: n }, (_, i) => [p.color[i * 3], p.color[i * 3 + 1], p.color[i * 3 + 2]]), life: Array.from({ length: n }, (_, i) => p.maxLife[i]) };
}

describe('Phantom Plasma Impact (D3.6)', () => {
  it('skottet bär sitt vapenläge från avfyringen (inte spelarens aktuella läge)', () => {
    const g = new Game(0, false); g.burst = true;
    const fire = () => { g.ship.fireCooldown = 0; g.update(1 / 120, { ...still(), fire: true }, hooks); };
    fire(); const normal = g.bullets.filter((b) => b.alive).map((b) => b.mode); expect(normal.every((m) => m === 0)).toBe(true);
    g.weaponT = 5; g.ship.fireCooldown = 0; g.update(1 / 120, { ...still(), fire: true }, hooks);
    expect(g.bullets.filter((b) => b.alive && b.mode === 1).length).toBe(3);
    g.burstT = 3; g.ship.fireCooldown = 0; g.update(1 / 120, { ...still(), fire: true }, hooks);
    expect(g.bullets.filter((b) => b.alive && b.mode === 2).length).toBe(3);
    g.burstT = 0; g.weaponT = 0; g.update(1 / 120, still(), hooks); // läget slutar gälla, men redan avfyrade skott behåller sitt
    expect(g.bullets.some((b) => b.alive && b.mode === 2)).toBe(true);
  });
  it('andra skepp har inget läge (gamla gnistfärgen)', () => {
    const g = new Game(0, false); g.burst = false; g.ship.fireCooldown = 0; g.update(1 / 120, { ...still(), fire: true }, hooks);
    expect(g.bullets.find((b) => b.alive)!.mode).toBe(-1);
  });
  it('gnistorna är turkosa per läge: nästan ingen röd, mest grön och blå, ljus kärna var tredje', () => {
    const mean = (mode: number, core: boolean) => { const p = new Particles(); p.emitHitSparks(0, 5, 1, 60, mode); const n = Math.round(7 * 60); let r = 0, g = 0, b = 0, c = 0; for (let i = 0; i < n; i++) if ((i % 3 === 0) === core) { r += p.color[i * 3]; g += p.color[i * 3 + 1]; b += p.color[i * 3 + 2]; c++; } return [r / c, g / c, b / c]; };
    for (const m of [0, 1, 2]) { const body = mean(m, false), core = mean(m, true); expect(body[1]).toBeGreaterThan(body[0] * 10); expect(body[2]).toBeGreaterThan(body[0] * 8); expect(core[2]).toBeGreaterThan(body[2]); expect(core[0]).toBeLessThan(1); }
    expect(mean(1, false)[1]).toBeGreaterThan(mean(0, false)[1]); // Weapon Up något intensivare cyan
    const od = mean(2, false), nm = mean(0, false); expect(od[1] / od[2]).toBeGreaterThan(nm[1] / nm[2]); // Overdrive: mer grön än blå = blågrön plasma
  });
  it('antal och livslängd är som förut (och oförändrade vid låg kvalitet), och utan läge används den gamla färgen', () => {
    for (const q of [1, 0.25]) { const a = sparks(0, q), b = sparks(-1, q); expect(a.n).toBe(b.n); expect(a.life.every((l, i) => Math.abs(l - b.life[i]) < 0.4)).toBe(true); }
    const old = sparks(-1); expect(old.cols[0][0]).toBeGreaterThan(3); // gamla orange/röda gnistor
    expect(MAX_PARTICLES).toBe(6000);
  });
});
