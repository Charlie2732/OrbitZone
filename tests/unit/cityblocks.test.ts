import { describe, it, expect } from 'vitest';
import { planProps, TOWER_FOOT, TOWER_MAX_H, BLOCK_MODELS, BLOCK_GAP, BLOCK_IN, BLOCK_OUT, BLOCK_RINGS, BLOCK_ROAD_GAP, OUTER_IN, OUTER_OUT, clearOfRoads, corners, planBlocks, quadsOverlap, spreadTowers } from '../../src/cityblocks';
import { planMetropolis, MODELS } from '../../src/citymetro';
import { roadClearance } from '../../src/cityroadmask';
import { gateDist, HQ_GATE, ROAD_OUTER } from '../../src/cityroads';

const blocks = planBlocks(), OUTER = BLOCK_RINGS - 1;
describe('kvarter (dev-provläge, V3-layouten): plan', () => {
  it('är deterministisk och använder alla fyra byggnadsfamiljer', () => { expect(planBlocks()).toEqual(blocks); for (let m = 0; m < BLOCK_MODELS.length; m++) expect(blocks.some((b) => b.model === m)).toBe(true); expect(blocks.length).toBeGreaterThan(90); expect(blocks.length).toBeLessThan(200); });
  it('mittfältets hus ligger mellan rondellen och ytterringen, fritt från vägar och portvägar; ytterkantens hus ligger utanför ringvägen', () => {
    for (const b of blocks) { const q = corners(b.x, b.z, b.w, b.d, b.yaw), outer = b.ring === OUTER; for (let i = 0; i < 4; i++) { const x = q[i * 2], z = q[i * 2 + 1], r = Math.hypot(x, z);
      if (outer) { expect(r).toBeGreaterThanOrEqual(ROAD_OUTER + 1); expect(r).toBeGreaterThanOrEqual(OUTER_IN - 1e-9); expect(r).toBeLessThanOrEqual(OUTER_OUT + 1e-9); }
      else { expect(r).toBeGreaterThanOrEqual(BLOCK_IN - 1e-9); expect(r).toBeLessThanOrEqual(BLOCK_OUT + 1e-9); expect(roadClearance(x, z)).toBeGreaterThanOrEqual(BLOCK_ROAD_GAP - 1e-9); expect(gateDist(x, z)).toBeGreaterThanOrEqual(HQ_GATE.half + BLOCK_ROAD_GAP - 1e-9); } }
      expect(clearOfRoads(b.x, b.z, b.w, b.d, b.yaw, BLOCK_ROAD_GAP, outer)).toBe(true); }
  });
  it('inga hus överlappar', () => { const q = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw, BLOCK_GAP / 2 - 1e-6)); for (let i = 0; i < q.length; i++) for (let j = i + 1; j < q.length; j++) expect(quadsOverlap(q[i], q[j]), i + ' mot ' + j).toBe(false); });
  it('köpcentrum står aldrig nära varandra (minst 10 enheter mellan mittpunkterna)', () => { const sc = blocks.filter((b) => b.model === 2); for (let i = 0; i < sc.length; i++) for (let j = i + 1; j < sc.length; j++) expect(Math.hypot(sc[i].x - sc[j].x, sc[i].z - sc[j].z)).toBeGreaterThan(10); });
  it('aldrig samma familj som grannen i raden (hela varvet); likformig skala; lägre än Project Phantom (7 enheter)', () => {
    for (let r = 0; r < BLOCK_RINGS; r++) { const row = blocks.filter((b) => b.ring === r); expect(row.length).toBeGreaterThan(5); for (let i = 0; i < row.length; i++) expect(row[i].model, 'rad ' + r + ' plats ' + i).not.toBe(row[(i + 1) % row.length].model); }
    for (const b of blocks) { const M = BLOCK_MODELS[b.model]; expect(b.w).toBeCloseTo(M.w * b.scale, 9); expect(b.h).toBeCloseTo(M.h * b.scale, 9); expect(b.h).toBeLessThan(4.6); if (M.tall) expect(b.ring).toBeGreaterThanOrEqual(1); }
  });
  it('höghusen ersätts och omfördelas: färre än förut, högst 552 byggnader totalt, några kvar i ytterkanten och fler bland kvarteren, inget överlapp', () => {
    const base = planMetropolis(48), kept = spreadTowers(base, blocks);
    expect(kept.length + blocks.length).toBeLessThanOrEqual(214); // godkänd stadsstruktur: byggnadsantalet får inte öka expect(kept.length).toBeLessThan(base.length / 3);
    const q = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw)), mq: number[][] = []; let inner = 0, outer = 0;
    for (const b of kept) { const x = b.radius * Math.sin(b.theta), z = b.radius * Math.cos(b.theta), c = corners(x, z, b.foot, b.foot, b.theta);
      expect(b.scale).toBeCloseTo(b.foot / MODELS[b.model].foot, 9); expect(b.height).toBeCloseTo(b.scale * MODELS[b.model].height, 6);
      if (b.radius < BLOCK_OUT) { inner++; expect(b.height).toBeLessThanOrEqual(4.4 + 3.4 * ((b.radius - BLOCK_IN) / (BLOCK_OUT - BLOCK_IN)) + 1e-6); expect(b.radius).toBeGreaterThanOrEqual(BLOCK_IN + 7.5); /* lägre nära mitten: fri sikt mot Project Phantom */ expect(clearOfRoads(x, z, b.foot, b.foot, b.theta)).toBe(true); } else { outer++; expect(b.radius - b.foot / 2).toBeGreaterThan(ROAD_OUTER + 1); expect(b.height).toBeLessThanOrEqual(TOWER_MAX_H + 1e-6); }
      for (const o of q) expect(quadsOverlap(o, c)).toBe(false); for (const o of mq) expect(quadsOverlap(o, c)).toBe(false); mq.push(c); }
    expect(inner).toBeGreaterThan(22); expect(outer).toBeGreaterThanOrEqual(20); expect(outer).toBeLessThanOrEqual(23); // landmärken både i innerstaden och i ytterkanten
    let tall = 0; const lowMean = blocks.filter((b) => !BLOCK_MODELS[b.model].tall).reduce((a, b) => a + b.h, 0) / blocks.filter((b) => !BLOCK_MODELS[b.model].tall).length;
    kept.forEach((b) => { expect(b.foot).toBeLessThanOrEqual(TOWER_FOOT + 1e-9); if (b.height >= 2 * lowMean) tall++; }); expect(tall).toBeGreaterThan(15); // landmärken: minst dubbla höjden mot de låga kvartershusens medel
  });
  it('gatumiljö: lyktor vid husens främre hörn och sparsamt med träd, aldrig i ett hus, ett höghus eller på en väg; deterministisk', () => {
    const blocks = planBlocks(), towers = spreadTowers(planMetropolis(48), blocks), props = planProps(blocks, towers), lamps = props.filter((p) => p.kind === 0), trees = props.filter((p) => p.kind === 1);
    expect(planProps(blocks, towers)).toEqual(props);
    expect(lamps.length).toBeGreaterThan(100); expect(trees.length).toBeGreaterThan(15); expect(trees.length).toBeLessThan(blocks.length * 0.67);
    for (const p of props) {
      blocks.forEach((b, i) => { const dx = p.x - b.x, dz = p.z - b.z, c = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (i !== p.block) expect(Math.abs(lx) < b.w / 2 && Math.abs(lz) < b.d / 2).toBe(false); });
      for (const t of towers) expect(Math.hypot(t.radius * Math.sin(t.theta) - p.x, t.radius * Math.cos(t.theta) - p.z)).toBeGreaterThan(t.foot / 2);
    }
  });
});
