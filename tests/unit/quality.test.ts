import { describe, it, expect } from 'vitest';
import { Quality, MIN_LEVEL } from '../../src/quality';

const run = (q: Quality, ms: number, seconds: number) => {
  for (let t = 0; t < seconds; t += ms / 1000) q.update(ms / 1000);
};

describe('adaptiv kvalitet', () => {
  it('ligger kvar på 1 vid 60 fps', () => {
    const q = new Quality(); run(q, 16.6, 20);
    expect(q.level).toBe(1);
  });
  it('sjunker vid låg fps och stannar på golvet', () => {
    const q = new Quality(); run(q, 33, 30);
    expect(q.level).toBeCloseTo(MIN_LEVEL);
  });
  it('sänker inom ~5 s efter uppvärmningen', () => {
    const q = new Quality(); run(q, 25, 7);
    expect(q.level).toBeLessThan(0.6);
  });
  it('återhämtar sig när fps blir bra', () => {
    const q = new Quality(); run(q, 33, 10);
    const low = q.level;
    run(q, 16.6, 60);
    expect(q.level).toBeGreaterThan(low);
  });
});
