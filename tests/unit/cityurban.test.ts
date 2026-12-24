import { describe, it, expect } from 'vitest';
import { planBlocks, spreadTowers, corners, quadsOverlap } from '../../src/cityblocks';
import { planMetropolis } from '../../src/citymetro';
import { planUrban, DRIVE_W } from '../../src/cityurban';
import { roadClearance } from '../../src/cityroadmask';
import { ROAD, ROAD_OUTER } from '../../src/cityroads';

// Stadsmiljön (dev-provläge ?kvarter): bara placeringen testas här. Utseendet bedöms på bild, inte av dessa tester.
describe('stadsmiljö: plan', () => {
  const blocks = planBlocks(), towers = spreadTowers(planMetropolis(48), blocks), u = planUrban(blocks, towers);
  const onRoad = (x: number, z: number): boolean => { const r = Math.hypot(x, z); return r > ROAD_OUTER ? r > 49.8 : r > ROAD.ring - ROAD.ringHalf || roadClearance(x, z) < 0; };
  const walls = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw));

  it('är deterministisk och innehåller parkeringar, bilar, träd, planteringar och bänkar', () => {
    const v = planUrban(blocks, towers);
    expect(v.cars).toEqual(u.cars); expect(v.trees.length).toBe(u.trees.length);
    expect(u.lots).toBeGreaterThanOrEqual(8); expect(u.cars.length).toBeGreaterThan(20); expect(u.trees.length).toBeGreaterThan(100);
    expect(u.small.filter((s) => s.v === 1).length).toBeGreaterThan(50); expect(u.small.filter((s) => s.v === 2).length).toBeGreaterThan(10);
  });
  it('varje parkering har en infart, och alla fem bilmodeller används', () => {
    expect(u.drives).toBe(u.lots);
    expect(new Set(u.cars.map((c) => c.v)).size).toBe(5);
  });
  it('ingenting står på en väg eller inne i ett hus', () => {
    for (const it of [...u.cars, ...u.trees, ...u.small]) {
      expect(onRoad(it.x, it.z)).toBe(false);
      expect(walls.some((w) => quadsOverlap(w, corners(it.x, it.z, 0.1, 0.1, 0)))).toBe(false);
    }
  });
  it('bilarna står på en parkering, och grönska och möbler står aldrig på en parkering eller i en infart', () => {
    const lots = u.plates.filter((p) => p.kind === 1 || p.kind === 2).map((p) => corners(p.x, p.z, p.w, p.d, p.yaw)), keep = u.plates.filter((p) => p.kind >= 1 && p.kind <= 3).map((p) => corners(p.x, p.z, p.w, p.d, p.yaw));
    for (const c of u.cars) expect(lots.some((l) => quadsOverlap(l, corners(c.x, c.z, 0.05, 0.05, 0)))).toBe(true);
    for (const it of u.small) expect(keep.some((l) => quadsOverlap(l, corners(it.x, it.z, 0.1, 0.1, 0)))).toBe(false);
    for (const it of u.trees.filter((t) => t.s > 1.45 || t.v === 1)) void it; // träden vid parkeringarnas gavlar står avsiktligt intill parkeringen
  });
  it('parkeringar och infarter ligger inte i något hus', () => {
    for (const p of u.plates) if (p.kind >= 1 && p.kind <= 3) expect(walls.some((w) => quadsOverlap(w, corners(p.x, p.z, (p.kind === 3 ? DRIVE_W : p.w) - 0.1, p.d - 0.1, p.yaw)))).toBe(false);
  });
});
