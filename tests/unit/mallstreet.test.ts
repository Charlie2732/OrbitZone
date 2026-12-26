import { describe, it, expect, afterAll } from 'vitest';
import { planBlocks, diversifyBlocks, trimBlocks, spreadTowers, corners, onMallStreet } from '../../src/cityblocks';
import { planMetropolis } from '../../src/citymetro';
import { planUrban } from '../../src/cityurban';
import { planGreen } from '../../src/citygreen';
import { setMallStreet, roadClearance } from '../../src/cityroadmask';
import { MALL_STREET } from '../../src/cityroads';
import { TrafficNet, NET } from '../../src/citytrafficnet';
import { laneAngles } from '../../src/citytraffic';

// Dev-provläget &mall=1: huvudinfarten till Horizon Bay Mall
describe('Horizon Bay Mall: huvudinfart (provläget &mall=1)', () => {
  afterAll(() => setMallStreet(false));
  const base = planBlocks(), all = trimBlocks(diversifyBlocks(base)), allT = spreadTowers(planMetropolis(55), base);
  const bq = (b: (typeof all)[0]): number[] => corners(b.x, b.z, b.w, b.d, b.yaw), tq = (t: (typeof allT)[0]): number[] => corners(t.radius * Math.sin(t.theta), t.radius * Math.cos(t.theta), t.foot, t.foot, t.theta);
  const blocks = all.filter((b) => !onMallStreet(bq(b))), towers = allT.filter((t) => !onMallStreet(tq(t)));
  it('exakt två kvartershus och tre höghus tas bort: 183 byggnader, övriga står kvar', () => {
    expect(all.length - blocks.length).toBe(2); expect(allT.length - towers.length).toBe(3);

    for (const b of blocks) expect(all).toContain(b); for (const t of towers) expect(allT).toContain(t);
  });
  it('inget hus, höghus, träd, parkering eller parkerad bil står på gatan', () => {
    setMallStreet(true);
    const on = (x: number, z: number, m: number): boolean => Math.abs(x) < MALL_STREET.half + m && z > 19 && z < MALL_STREET.z1;
    const quadOn = (q: number[], m: number): boolean => { let a = 1e9, b = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < 8; i += 2) { a = Math.min(a, q[i]); b = Math.max(b, q[i]); z0 = Math.min(z0, q[i + 1]); z1 = Math.max(z1, q[i + 1]); } return a < MALL_STREET.half + m && b > -MALL_STREET.half - m && z1 > 19 && z0 < MALL_STREET.z1; };
    for (const b of blocks) expect(quadOn(bq(b), 0)).toBe(false); for (const t of towers) expect(quadOn(tq(t), 0)).toBe(false);
    const u = planUrban(blocks, towers), removed = diversifyBlocks(base).filter((b) => !all.some((o) => o.x === b.x && o.z === b.z)), g = planGreen(u, blocks, towers, removed);
    for (const p of [...u.trees, ...u.cars, ...u.small, ...g.trees, ...g.small]) expect(on(p.x, p.z, 0.05), `${p.x.toFixed(2)} ${p.z.toFixed(2)}`).toBe(false);
    for (const p of [...u.plates, ...g.plates]) if (p.kind >= 1 && p.kind <= 3) expect(quadOn(corners(p.x, p.z, p.w, p.d, p.yaw), -0.05)).toBe(false);
    expect(roadClearance(0, 30)).toBeLessThan(0); setMallStreet(false); expect(roadClearance(0, 30)).toBeGreaterThan(0);
  });
  it('trafiken använder gatan i båda riktningarna utan överlapp, hopp eller stillastående (10 min, 21/30/60 fps)', () => {
    for (const fps of [21, 30, 60]) { const n = new TrafficNet(laneAngles(16, 71), true, [laneAngles(16, 84), laneAngles(22, 97)]), dt = 1 / fps; expect(n.cars.length).toBe(54); /* ringens innerfält, ringens ytterfält och yttervägens innerfält */ let minD = 1e9, maxStill = 0, jump = 0;
      const px = n.cars.map((c) => c.x), pz = n.cars.map((c) => c.z);
      for (let i = 0; i < 600 * fps; i++) { n.step(dt);
        n.cars.forEach((c, j) => { jump = Math.max(jump, Math.hypot(c.x - px[j], c.z - pz[j])); px[j] = c.x; pz[j] = c.z; maxStill = Math.max(maxStill, c.still); });
        for (let a = 0; a < n.cars.length; a++) for (let b = a + 1; b < n.cars.length; b++) minD = Math.min(minD, Math.hypot(n.cars[a].x - n.cars[b].x, n.cars[a].z - n.cars[b].z)); }
      expect(minD).toBeGreaterThan(NET.carLen); expect(jump).toBeLessThan(5.9 * dt * 1.3 + 0.02); expect(maxStill).toBeLessThan(20);
      expect(n.turns[4]).toBeGreaterThan(8); expect(n.turns[5]).toBeGreaterThan(8); expect(n.cars.length).toBe(54); }
  }, 60000);
});
