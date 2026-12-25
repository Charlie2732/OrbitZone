import { describe, it, expect } from 'vitest';
import { TRAFFIC_LANES_V2, planBodies, CAR_LEN_V2 } from '../../src/citytrafficv2';
import { laneAngles, TRAFFIC_LANES } from '../../src/citytraffic';
import { ROAD } from '../../src/cityroads';

describe('Realistic City Traffic (provläget &stadtrafik=1)', () => {
  it('fyra körfält: ringvägens två är oförändrade, yttervägens två ligger i var sin halva av körbanan (49,8–51,6, mittlinje 50,7)', () => {
    expect(TRAFFIC_LANES_V2.slice(0, 2)).toEqual([...TRAFFIC_LANES]);
    for (const l of TRAFFIC_LANES_V2.slice(0, 2)) expect(Math.abs(l.r - ROAD.ring)).toBeLessThan(ROAD.ringHalf - 0.3);
    const [a, b] = TRAFFIC_LANES_V2.slice(2); expect(a.r).toBeGreaterThan(49.8 + 0.3); expect(a.r).toBeLessThan(50.7 - 0.3); expect(b.r).toBeGreaterThan(50.7 + 0.3); expect(b.r).toBeLessThan(51.6 - 0.3);
  });
  it('högertrafik: det inre körfältet kör medurs (positiv fart), det yttre moturs, på båda vägarna', () => {
    for (const k of [0, 2]) { expect(TRAFFIC_LANES_V2[k].r).toBeLessThan(TRAFFIC_LANES_V2[k + 1].r); expect(TRAFFIC_LANES_V2[k].speed).toBeGreaterThan(0); expect(TRAFFIC_LANES_V2[k + 1].speed).toBeLessThan(0); }
  });
  it('inga överlappningar: alla bilar i ett körfält har samma fart och minst tre billängder emellan, med varierande avstånd', () => {
    TRAFFIC_LANES_V2.forEach((l, li) => { const a = laneAngles(l.cars, 71 + li * 13), gaps = a.map((v, i) => ((a[(i + 1) % a.length] - v + Math.PI * 4) % (Math.PI * 2)) * l.r);
      expect(Math.min(...gaps)).toBeGreaterThan(CAR_LEN_V2 * 3); expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1); });
  });
  it('en kaross per bil, mitt mellan fram- och bakljus, samma plan varje gång och två modeller', () => {
    const p = planBodies(TRAFFIC_LANES_V2, 2), n = TRAFFIC_LANES_V2.reduce((s, l) => s + l.cars, 0); expect(p.length).toBe(n); expect(planBodies(TRAFFIC_LANES_V2, 2)).toEqual(p);
    expect(p.some((c) => c.model === 0)).toBe(true); expect(p.some((c) => c.model === 1)).toBe(true);
    TRAFFIC_LANES_V2.forEach((l, li) => { const head = laneAngles(l.cars, 71 + li * 13), mine = p.filter((c) => c.lane === li); mine.forEach((c, i) => expect((head[i] - c.a) * l.r * Math.sign(l.speed)).toBeCloseTo(CAR_LEN_V2 / 2, 6)); });
  });
});
