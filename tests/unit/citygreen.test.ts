import { describe, it, expect } from 'vitest';
import { planBlocks, diversifyBlocks, trimBlocks, spreadTowers, corners, quadsOverlap } from '../../src/cityblocks';
import { planMetropolis } from '../../src/citymetro';
import { planUrban } from '../../src/cityurban';
import { planGreen, QUAY_R, RING_R } from '../../src/citygreen';
import { roadClearance } from '../../src/cityroadmask';
import { ROAD_OUTER } from '../../src/cityroads';

describe('Urban Landscaping (provläget &stadgron=1)', () => {
  const base = planBlocks(), all = diversifyBlocks(base), blocks = trimBlocks(all), removed = all.filter((b) => !blocks.some((o) => o.x === b.x && o.z === b.z));
  const towers = spreadTowers(planMetropolis(55), base), u = planUrban(blocks, towers), g = planGreen(u, blocks, towers, removed);
  it('är deterministisk, måttlig i mängd och gör parker av de sju fria tomterna', () => {
    expect(planGreen(u, blocks, towers, removed)).toEqual(g); expect(removed.length).toBe(7); expect(g.parks).toBeGreaterThanOrEqual(5);
    expect(g.trees.length).toBeGreaterThan(80); expect(g.trees.length).toBeLessThanOrEqual(146); // aldrig fler träd än den godkända versionen
    for (const p of g.trees) { expect(p.s).toBeGreaterThan(1.1); expect(p.s).toBeLessThan(2.1); }
  });
  it('inget träd står i ett hus, på en parkering eller infart, eller på en väg', () => {
    const bq = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw)), occ = u.plates.filter((p) => p.kind >= 1 && p.kind <= 3).map((p) => corners(p.x, p.z, p.w, p.d, p.yaw));
    for (const t of g.trees) { const q = corners(t.x, t.z, 0.15, 0.15, 0), r = Math.hypot(t.x, t.z);
      expect(bq.some((o) => quadsOverlap(o, q))).toBe(false); expect(occ.some((o) => quadsOverlap(o, q))).toBe(false);
      if (r < ROAD_OUTER) expect(roadClearance(t.x, t.z)).toBeGreaterThan(0.05); else { expect(r).toBeGreaterThan(ROAD_OUTER + 0.25); expect(r).toBeLessThan(49.78 - 0.3); } } // aldrig i en körbana
    const quay = g.trees.filter((p) => Math.abs(Math.hypot(p.x, p.z) - QUAY_R) < 0.01).map((p) => Math.atan2(p.x, p.z)).sort((a, b) => a - b); expect(quay.length).toBeGreaterThan(20); for (let i = 1; i < quay.length; i++) { const n = (quay[i] - quay[i - 1]) / (Math.PI * 2 / 48); expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-6); } // allén har jämna avstånd
    expect(g.trees.some((p) => Math.abs(Math.hypot(p.x, p.z) - RING_R) < 0.01)).toBe(true);
  });
});
