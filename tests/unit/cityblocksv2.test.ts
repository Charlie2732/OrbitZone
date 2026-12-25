import { describe, it, expect } from 'vitest';
import { planBlocks, diversifyBlocks, trimBlocks, corners, quadsOverlap, BLOCK_MODELS, BLOCK_MODELS_V2, blockModelIndex } from '../../src/cityblocks';

describe('Building Diversity V2 (provläget &husv2=1)', () => {
  const old = planBlocks(), v2 = diversifyBlocks(old);
  const count = (i: number): number => v2.filter((b) => blockModelIndex(b) === i).length;
  it('ersätter dubbletter utan att ändra antalet: 21/22 företagshus, 19/19 bostäder, 18/19 kontor, 19 köpcentrum', () => {
    expect(v2.length).toBe(old.length); expect(v2.length).toBe(137);
    expect([count(0), count(1), count(2), count(3), count(4), count(5), count(6)]).toEqual([18, 19, 19, 21, 19, 19, 22]);
  });
  it('behåller läge, vridning, rad och familj, och den nya foten ryms i den gamla tomten', () => {
    v2.forEach((b, i) => { const o = old[i]; expect([b.x, b.z, b.yaw, b.ring, b.model]).toEqual([o.x, o.z, o.yaw, o.ring, o.model]); expect(b.w).toBeLessThanOrEqual(o.w + 1e-9); expect(b.d).toBeLessThanOrEqual(o.d + 1e-9);
      if (!b.variant) expect(b).toEqual(o); else { const M = BLOCK_MODELS_V2[blockModelIndex(b) - BLOCK_MODELS.length]; expect(b.w / b.d).toBeCloseTo(M.w / M.d, 9); expect(b.h / b.w).toBeCloseTo(M.h / M.w, 9); expect(b.h).toBeLessThan(5.5); } });
  });
  it('ändrar inte den ursprungliga planen och är deterministisk', () => { expect(planBlocks()).toEqual(old); expect(diversifyBlocks(old)).toEqual(v2); expect(old.some((b) => b.variant)).toBe(false); });
  it('Final Polish (&husv2=2): sju hus färre (ett per modell), högst 190 byggnader med höghus och Project Phantom, inga överlapp', () => {
    const t = trimBlocks(v2), n = (i: number): number => t.filter((b) => blockModelIndex(b) === i).length;
    expect([n(0), n(1), n(2), n(3), n(4), n(5), n(6)]).toEqual([17, 18, 18, 20, 18, 18, 21]); expect(t.length + 57 + 1).toBe(188);
    for (const b of t) expect(v2).toContainEqual(b);
    const q = t.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw)); for (let i = 0; i < q.length; i++) for (let k = i + 1; k < q.length; k++) expect(quadsOverlap(q[i], q[k])).toBe(false);
  });
});
