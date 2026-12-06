import { describe, it, expect } from 'vitest';
import { wrapAngle, angleDiff, localToWorld, modelUnit, RADIUS } from '../../src/world';
import { TUNING } from '../../src/tuning';

describe('world', () => {
  it('wrapAngle håller vinkeln i -π..π', () => {
    expect(wrapAngle(Math.PI * 2)).toBeCloseTo(0);
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(-Math.PI);
    expect(wrapAngle(-Math.PI * 2.5)).toBeCloseTo(-Math.PI / 2);
  });
  it('angleDiff tar kortaste vägen över sömmen', () => {
    expect(angleDiff(0.1, Math.PI * 2 - 0.1)).toBeCloseTo(0.2);
    expect(angleDiff(-3.0, 3.0)).toBeCloseTo(2 * Math.PI - 6.0);
  });
  it('ett helt varv ger samma position', () => {
    const a = [0, 0, 0], b = [0, 0, 0];
    localToWorld(1.2, 5, 1, 0, 0, 0, a);
    localToWorld(1.2 + Math.PI * 2, 5, 1, 0, 0, 0, b);
    expect(b[0]).toBeCloseTo(a[0]); expect(b[2]).toBeCloseTo(a[2]);
  });
  it('mitten ligger på cylinderns radie', () => {
    const p = [0, 0, 0];
    localToWorld(0.7, 3, 1, 0, 0, 0, p);
    expect(Math.hypot(p[0], p[2])).toBeCloseTo(RADIUS);
    expect(p[1]).toBe(3);
  });
});

describe('modellskala', () => {
  it('modelScale skalar avstånd mellan kuber, men inte banans radie', () => {
    const one = [0, 0, 0], two = [0, 0, 0];
    TUNING.modelScale = 1;
    localToWorld(0, 5, 1, 4, 3, 0, one, 0, modelUnit());
    TUNING.modelScale = 2;
    localToWorld(0, 5, 1, 4, 3, 0, two, 0, modelUnit());
    TUNING.modelScale = 1;
    expect(two[0]).toBeCloseTo(one[0] * 2);
    expect(two[1] - 5).toBeCloseTo((one[1] - 5) * 2);
    const mid = [0, 0, 0];
    localToWorld(0, 5, 1, 0, 0, 0, mid, 0, modelUnit() * 2);
    expect(Math.hypot(mid[0], mid[2])).toBeCloseTo(RADIUS);
  });
});
