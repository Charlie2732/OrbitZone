// Bana 1: vägnätet i stadens mitt (ritas i markens shader, se cityroads.ts).
import { describe, it, expect } from 'vitest';
import { ROAD, ROAD_OUTER } from '../../src/cityroads';
import { planMetropolis } from '../../src/citymetro';

describe('stadens vägnät', () => {
  const plan = planMetropolis(48);
  it('ryms innanför byggnadsraderna med marginal (ingen väg under ett hus)', () => {
    const inner = Math.min(...plan.map((b) => b.radius - b.foot / 2));
    expect(ROAD_OUTER + 1).toBeLessThan(inner);
  });
  it('rondellen, armarna och ringen hänger ihop (överlappar) så att kanterna kan döljas vid korsningarna', () => {
    expect(ROAD.armIn).toBeLessThan(ROAD.hub + ROAD.hubHalf); // armen börjar inne i rondellens väg
    expect(ROAD.armOut).toBeGreaterThan(ROAD.ring - ROAD.ringHalf); // och slutar inne i ringen
    expect(ROAD.swirlFrom).toBeLessThan(ROAD.swirlTo); expect(ROAD.swirlFrom).toBeLessThan(ROAD.armOut); expect(ROAD.swirlTo).toBeGreaterThan(ROAD.armIn); // vridningen pågår längs armens synliga sträcka (rondellen ligger nu utanför vridningens början)
    expect(ROAD.swirlTo).toBeLessThanOrEqual(ROAD.armOut);
  });
  it('vägarna är smalare än avståndet mellan rondell och ring, och lagom svängda', () => {
    expect(ROAD.armHalf * 2).toBeLessThan(ROAD.ring - ROAD.hub);
    expect(ROAD.sweep).toBeGreaterThan(0); expect(ROAD.sweep).toBeLessThan(Math.PI / 4); // armen får inte svänga in i nästa arm (fyrfaldig symmetri)
  });
});

// @ts-ignore node-typer finns inte i projektet, men testet körs i vitest (node)
import { readFileSync } from 'node:fs';
import { roadSample, buildRoadMaskData, roadMaskBuilder, decodeMaskPng, detailSample, roadClearance, MASK_EXT, MASK_SIZE } from '../../src/cityroadmask';

describe('stadens vägmask (förberäknad)', () => {
  const S = 128, data = buildRoadMaskData(S), step = (MASK_EXT * 2) / S;
  const at = (x: number, z: number): number[] => { const i = Math.min(S - 1, Math.max(0, Math.floor((x + MASK_EXT) / step))), j = Math.min(S - 1, Math.max(0, Math.floor((z + MASK_EXT) / step))), o = (j * S + i) * 4; return [data[o], data[o + 1], data[o + 2], data[o + 3]]; };
  it('kanttexlarna är noll (clamp ger ingen väg utanför masken) och marken utanför vägarna är tom', () => {
    for (let k = 0; k < S; k++) for (const [i, j] of [[k, 0], [k, S - 1], [0, k], [S - 1, k]]) { const o = (j * S + i) * 4; expect([data[o], data[o + 1], data[o + 2], data[o + 3]]).toEqual([0, 0, 0, 0]); }
    expect(at(ROAD.ring + 2.5, 0)[0]).toBe(0);
  });
  it('vägbana på ytterringen och i rondellen, tomt mellan dem utanför armarna', () => {
    expect(roadSample(ROAD.ring, 0, 0.1)[0]).toBeGreaterThan(0.6);
    expect(roadSample(0, ROAD.hub, 0.1)[0]).toBeGreaterThan(0.6);
    // tomt: mellan rondell och ring, 45° från armarna
    let empty = 0; for (let a = 0; a < 360; a += 5) { const r = 22, th = (a * Math.PI) / 180; if (roadSample(r * Math.sin(th), r * Math.cos(th), 0.1)[0] < 0.01) empty++; } expect(empty).toBeGreaterThan(50);
  });
  it('kanterna lyser vid vägens kant: cyan innanför ytterringen, magenta utanför; maskens fyra kanaler är begränsade till 0..1', () => {
    const inner = roadSample(ROAD.ring - ROAD.ringHalf, 0.0001, 0.1), outer = roadSample(ROAD.ring + ROAD.ringHalf, 0.0001, 0.1);
    expect(inner[1]).toBeGreaterThan(0.8); expect(inner[2]).toBeLessThan(0.1); expect(outer[2]).toBeGreaterThan(0.8); expect(outer[1]).toBeLessThan(0.1);
    for (let k = 0; k < 400; k++) { const v = roadSample((k % 20) * 4 - 40, Math.floor(k / 20) * 4 - 40, 0.1); for (const c of v) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1); } }
  });
  it('fyrfaldig symmetri: samma värde vridet 90 grader', () => {
    const a = roadSample(10, 18, 0.1), b = roadSample(18, -10, 0.1); for (let k = 0; k < 4; k++) expect(a[k]).toBeCloseTo(b[k], 5);
  });
  it('byggs i korta tidsskivor: ingen enskild skiva (5 ms) blockerar länge, och resultatet blir detsamma som att bygga allt på en gång', () => {
    const b = roadMaskBuilder(128); let slices = 0, worst = 0; for (;;) { const t0 = performance.now(); const done = b.step(1); worst = Math.max(worst, performance.now() - t0); slices++; if (done) break; }
    expect(worst).toBeLessThan(200); expect(slices).toBeGreaterThan(0);
    const all = buildRoadMaskData(128); expect(b.data.length).toBe(all.length); expect(b.data.every((v, i) => v === all[i])).toBe(true);
  });
});

describe('förgenererad vägmask (public/city/roadmask.png)', () => {
  it('PNG:n är bit för bit samma data som koden bygger (ingen färgrymd, gamma eller premultiplicering): kör scripts/citytex/buildroadmask.mjs om den här testen fallerar', async () => {
    const f = readFileSync('public/city/roadmask.png'), m = await decodeMaskPng(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer), want = buildRoadMaskData(MASK_SIZE);
    expect(m.size).toBe(MASK_SIZE); expect(m.data.length).toBe(want.length);
    let diff = 0; for (let i = 0; i < want.length; i++) if (m.data[i] !== want[i]) diff++;
    expect(diff).toBe(0);
  }, 30000);
  it('detaljerna rör inte vägarna: ingen detalj närmare än DETAIL_GAP från vägytan (utom plattan i rondellen), och inget när vägen själv sätter värdet', () => {
    let bad = 0; for (let k = 0; k < 4000; k++) { const x = (k % 80) - 39.5, z = Math.floor(k / 80) - 24.5; if (Math.hypot(x, z) < 8.5) continue; const o = [0, 0, 0, 0]; detailSample(x, z, o); if (roadClearance(x, z) < 0.3 && (o[0] > 0.01 || o[1] > 0.01 || o[2] > 0.01)) bad++; }
    expect(bad).toBe(0);
  });
});
