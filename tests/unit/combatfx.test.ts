import { describe, it, expect } from 'vitest';
import { EXPLOSION_FX, MAX_PARTICLES } from '../../src/particles';

describe('Combat Feedback fas B (bara utseende)', () => {
  it('Interceptorns egen explosionsprofil, ingen större gnistmängd än den gamla (40) och poolens tak är oförändrat', () => {
    expect(Object.keys(EXPLOSION_FX).sort()).toEqual(['spets']);
    for (const fx of Object.values(EXPLOSION_FX)) expect(fx.sparks).toBeLessThanOrEqual(40);
    expect(MAX_PARTICLES).toBe(6000);
    expect(EXPLOSION_FX.spets.along).toBeGreaterThan(EXPLOSION_FX.spets.across); // Interceptor: riktade fragment
  });
});
