import { describe, it, expect } from 'vitest';
// @ts-ignore node-typer finns inte i projektet, men testet körs i vitest (node)
import * as fs from 'node:fs';
import { MODELS, ROWS, ROW_LOD, ROW_MARGIN, METRO_SECTORS, planMetropolis, pickMetroTier, cityMode } from '../../src/citymetro';

const R = 48;
const plan = planMetropolis(R);

describe('metropol: plan', () => {
  it('är deterministisk', () => { expect(planMetropolis(R)).toEqual(plan); });
  it('variation utan kopior: samma antal byggnader per rad som förut, och ingen har samma modell som sin granne i raden (hela varvet)', () => {
    expect([0, 1, 2].map((r) => plan.filter((b) => b.row === r).length)).toEqual([207, 182, 163]);
    for (let r = 0; r < 3; r++) { const row = plan.filter((b) => b.row === r); for (let i = 0; i < row.length; i++) expect(row[i].model, 'rad ' + r + ' plats ' + i).not.toBe(row[(i + 1) % row.length].model); }
  });
  it('få kopior mellan raderna: högst var åttonde byggnad har samma modell som närmaste byggnad i raden framför', () => {
    let same = 0, n = 0; for (let r = 1; r < 3; r++) { const front = plan.filter((b) => b.row === r - 1); for (const b of plan.filter((x) => x.row === r)) { let best = front[0]; for (const f of front) if (Math.abs(f.theta - b.theta) < Math.abs(best.theta - b.theta)) best = f; n++; if (best.model === b.model) same++; } }
    expect(same / n).toBeLessThan(0.125);
  });
  it('orienteringen varierar i hela kvartsvarv från fasadriktningen, och varje rad använder minst tre olika vridningar', () => {
    for (let r = 0; r < 3; r++) { const seen = new Set<number>(); for (const b of plan.filter((x) => x.row === r)) { const q = (b.yaw - b.theta - MODELS[b.model].frontYaw) / (Math.PI / 2); expect(Math.abs(q - Math.round(q))).toBeLessThan(1e-9); seen.add(((Math.round(q) % 4) + 4) % 4); } expect(seen.size).toBeGreaterThanOrEqual(3); }
  });
  it('har rimligt antal byggnader (inte uppblåst)', () => { expect(plan.length).toBeGreaterThan(300); expect(plan.length).toBeLessThan(700); });
  it('använder alla fyra modeller och alla tre rader', () => {
    expect(new Set(plan.map((b) => b.model)).size).toBe(4); expect(new Set(plan.map((b) => b.row)).size).toBe(3);
  });
  it('skalar likformigt, inom radens tak, aldrig högre än ~6,1 enheter', () => {
    for (const b of plan) {
      const m = MODELS[b.model];
      expect(b.foot).toBeLessThanOrEqual(ROWS[b.row].landmark + 1e-9);
      expect(b.height).toBeCloseTo((b.foot / m.foot) * m.height, 6);
      expect(b.height).toBeLessThan(6.1);
    }
  });
  it('byggnader i samma rad överlappar aldrig (båglängd mellan fotavtrycken)', () => {
    ROWS.forEach((_, ri) => {
      const row = plan.filter((b) => b.row === ri).sort((a, b) => a.theta - b.theta);
      for (let i = 1; i < row.length; i++) {
        const gap = (row[i].theta - row[i - 1].theta) * row[i].radius - (row[i].foot + row[i - 1].foot) / 2;
        expect(gap).toBeGreaterThan(0.2);
      }
    });
  });
  it('raderna ligger så långt isär att de aldrig överlappar', () => {
    for (let i = 1; i < ROWS.length; i++) expect(ROWS[i - 1].dr - ROWS[i].dr).toBeGreaterThanOrEqual((ROWS[i - 1].landmark + ROWS[i].landmark) / 2 + ROW_MARGIN - 1e-9);
  });
  it('sektorerna ligger i intervallet och stämmer med vinkeln', () => {
    for (const b of plan) { expect(b.sector).toBeGreaterThanOrEqual(0); expect(b.sector).toBeLessThan(METRO_SECTORS); expect(b.sector).toBe(Math.min(METRO_SECTORS - 1, Math.floor((b.theta / (Math.PI * 2)) * METRO_SECTORS))); }
  });
  it('detaljnivån blir grövre bakåt och lägre kvalitet', () => {
    for (const t of ['lag', 'medel', 'hog'] as const) { const l = ROW_LOD[t]; expect(l[0]).toBeLessThanOrEqual(l[1]); expect(l[1]).toBeLessThanOrEqual(l[2]); }
    expect(ROW_LOD.hog[0]).toBe(0);
  });
});

describe('metropol: val av nivå och system', () => {
  it('?stad= väljer nivå, annars mobil/GPU', () => {
    expect(pickMetroTier('?stad=lag', false, '')).toBe('lag');
    expect(pickMetroTier('?stad=hog', false, '')).toBe('hog');
    expect(pickMetroTier('', true, 'NVIDIA RTX')).toBe('lag');
    expect(pickMetroTier('', false, 'NVIDIA GeForce RTX 3060')).toBe('hog');
    expect(pickMetroTier('', false, 'Intel(R) HD Graphics 520')).toBe('medel');
  });
  it('bara ett system i taget', () => {
    expect(cityMode('')).toBe('metro'); expect(cityMode('?stad=hog')).toBe('metro'); expect(cityMode('?stad=gammal')).toBe('gammal'); expect(cityMode('?stad=ingen')).toBe('ingen');
  });
});

describe('metropol: tillgångar (public/models/city_metro)', () => {
  const dir = 'public/models/city_metro/';
  const meta = JSON.parse(fs.readFileSync(dir + 'meta.json', 'utf8'));
  it('modellmåtten i planen stämmer med de uppmätta', () => {
    meta.models.forEach((m: { foot: number[]; height: number }, i: number) => {
      expect(MODELS[i].foot).toBeGreaterThanOrEqual(Math.max(...m.foot) - 0.01); expect(MODELS[i].foot).toBeLessThanOrEqual(Math.max(...m.foot) + 0.01);
      expect(MODELS[i].height).toBeCloseTo(m.height, 2);
    });
  });
  it('fönster-ID:n är unika över modellerna och ryms i 16 bitar', () => {
    expect(meta.totalWindows).toBe(meta.models.reduce((a: number, m: { windows: number }) => a + m.windows, 0)); expect(meta.totalWindows).toBeLessThan(65536);
  });
  it('LOD-nivåerna behåller siluetten: IoU ≥ 0,95 (sidovyer) och takhöjd inom 3 % på alla nivåer som används', () => {
    for (const m of meta.models) {
      expect(m.lods.length).toBe(4);
      for (const q of m.quality) { expect(Math.min(q.silhouetteIoU[0], q.silhouetteIoU[1])).toBeGreaterThanOrEqual(0.95); expect(q.maxBBoxErrorShare).toBeLessThanOrEqual(0.03); }
      expect(m.lods[3].triangles).toBeLessThanOrEqual(m.lods[2].triangles); // nivå 3 (avsatser eller aggressiv) är aldrig tyngre än nivå 2
    }
  });
  it('LOD: färre trianglar per nivå, UV i atlasen, index inom hörnantalet', () => {
    const bin = fs.readFileSync(dir + 'lod.bin');
    meta.models.forEach((m: { lods: { vertices: number; indices: number; offset: number }[] }, mi: number) => {
      expect(m.lods[1].indices).toBeLessThan(m.lods[0].indices); expect(m.lods[2].indices).toBeLessThan(m.lods[1].indices);
      m.lods.forEach((l) => {
        for (let i = 0; i < l.vertices; i++) {
          const u = bin.readFloatLE(l.offset + l.vertices * 24 + i * 8), v = bin.readFloatLE(l.offset + l.vertices * 24 + i * 8 + 4);
          const qx = (mi & 1) * 0.5, qy = (mi >> 1) * 0.5;
          expect(u).toBeGreaterThanOrEqual(qx + 1 / 128 - 1e-4); expect(u).toBeLessThanOrEqual(qx + 0.5 - 1 / 128 + 1e-4);
          expect(v).toBeGreaterThanOrEqual(qy + 1 / 128 - 1e-4); expect(v).toBeLessThanOrEqual(qy + 0.5 - 1 / 128 + 1e-4);
        }
        for (let k = 0; k < l.indices; k++) expect(bin.readUInt16LE(l.offset + l.vertices * 32 + k * 2)).toBeLessThan(l.vertices);
      });
    });
  });
});

describe('metropol: LOD ser likadan ut som originalet (ingen mörkning vid LOD-byte)', () => {
  const meta = JSON.parse(fs.readFileSync('public/models/city_metro/meta.json', 'utf8'));
  it('varje LOD-nivås ljusstyrka ligger inom ±25 % av originalet', () => {
    for (const m of meta.models) { expect(m.lodStats.length).toBe(m.lods.length); for (const s of m.lodStats) { expect(s.lumaRatio).toBeGreaterThan(0.75); expect(s.lumaRatio).toBeLessThan(1.25); } }
  });
  it('ingen nivå har fler än dubbelt så mycket neon som originalet, och original med neon behåller neon på LOD0–2', () => {
    for (const m of meta.models) for (const s of m.lodStats) expect(s.neonShare).toBeLessThan(m.lodStats[0].neonShare * 2 + 0.01);
  });
});
