import { describe, it, expect } from 'vitest';
import { stormAmount } from '../../src/storm';

describe('sandstormen', () => {
  it('väntar i början, drar in, drar förbi och kommer igen', () => {
    expect(stormAmount(0, 45)).toBe(0);
    expect(stormAmount(14, 45)).toBe(0);
    expect(stormAmount(20, 45)).toBe(1);
    expect(stormAmount(40, 45)).toBe(0);
    expect(stormAmount(65, 45)).toBe(1);
  });
});
