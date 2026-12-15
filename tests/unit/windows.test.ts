import { describe, it, expect } from 'vitest';
import { makeCityMaterial } from '../../src/citymaterial';
import { TUNING, resetTuning } from '../../src/tuning';

describe('bana 1: blinkande fönster', () => {
  it('andel och hastighet finns i panelen med rimliga standardvärden (15 %, normal takt)', () => {
    resetTuning();
    expect(TUNING.windowBlink).toBeCloseTo(0.15, 5);
    expect(TUNING.windowBlinkSpeed).toBe(1);
  });
  it('stadens material har tid, andel och takt som uniforms, och shadern har blinkandet', () => {
    const mat = makeCityMaterial();
    const u = mat.userData.windowUniforms;
    expect(Object.keys(u).sort()).toEqual(['uAlert', 'uBlink', 'uBlinkSpeed', 'uTime']);
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>#include <begin_vertex>', fragmentShader: '#include <common>#include <color_fragment>#include <roughnessmap_fragment>#include <metalnessmap_fragment>#include <emissivemap_fragment>' };
    (mat.onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
    expect(shader.uniforms.uBlink).toBe(u.uBlink);
    expect(shader.fragmentShader).toContain('uBlink');
    expect(shader.fragmentShader).toContain('trasig lampa');
  });
  it('husen har neonkanter och färgvariation i shadern, men inga skyltar (ingen ny geometri)', () => {
    const mat = makeCityMaterial();
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>#include <begin_vertex>', fragmentShader: '#include <common>#include <color_fragment>#include <roughnessmap_fragment>#include <metalnessmap_fragment>#include <emissivemap_fragment>' };
    (mat.onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
    expect(shader.fragmentShader).not.toContain('neonskylt');
    expect(shader.fragmentShader).toContain('neonkanter längs taket och husets lodräta hörn');
    expect(shader.fragmentShader).toContain('variation i husens mörka färg');
  });
});
