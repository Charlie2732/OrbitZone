import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeCitySky, CITY_SKY_RADIUS } from '../../src/citysky';
import { TUNING, resetTuning } from '../../src/tuning';

describe('bana 1: himmel', () => {
  it('är en kupol med shader innanför kamerans bortre plan, utan ljuskällor, som följer kameran', () => {
    const s = makeCitySky();
    expect(CITY_SKY_RADIUS).toBeLessThan(500);
    expect((s.mesh as unknown as { isLight?: boolean }).isLight).toBeUndefined();
    s.update(3, new THREE.Vector3(1, 2, 3), 0.4);
    expect(s.mesh.material.uniforms.uGlow.value).toBe(0.4);
    expect(s.mesh.position.toArray()).toEqual([1, 2, 3]);
    expect(s.mesh.material.uniforms.uTime.value).toBe(3);
  });
  it('shadern har gradient, rosa/lila glöd vid horisonten och tindrande stjärnor mest högst upp', () => {
    const f = makeCitySky().mesh.material.fragmentShader;
    expect(f).toContain('nästan svart');
    expect(f).toContain('ljus från staden');
    expect(f).toContain('tindrar svagt');
    expect(f).toContain('smoothstep(0.08, 0.7, h)'); // fler stjärnor uppåt
  });
  it('glöden är 30 % svagare som standard och finns i panelen; himlen är mörkare där skeppet flyger', () => {
    resetTuning();
    expect(TUNING.citySkyGlow).toBe(0.7);
    const f = makeCitySky().mesh.material.fragmentShader;
    expect(f).toContain('shipBand');
    expect(f).toContain('uGlow');
    expect(f).toContain('stars(d, 70.0, 0.05, 0.14)'); // stjärnorna är oförändrade
  });
});
