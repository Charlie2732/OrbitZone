import { describe, it, expect } from 'vitest';
import { makeCityGround, makeCityMaterial, makeCylinder, CYL_LINES } from '../../src/citymaterial';
import { TUNING, resetTuning } from '../../src/tuning';
import { CITY_BASE_Y } from '../../src/city';

describe('bana 1: mark och dimma under staden', () => {
  it('marken är ett enda opakt plan strax under husens fot, med shader (gatljus, dimma, inga linjer)', () => {
    const g = makeCityGround(48);
    expect(g.material.transparent).toBe(false);
    expect(g.position.y).toBeLessThan(CITY_BASE_Y);
    expect(g.position.y).toBeLessThan(-0.6); // under golvglöden (−0,6), som då ligger kvar ovanpå
    expect(g.material.fragmentShader).toContain('gatljus');
    expect(g.material.fragmentShader).not.toContain('fwidth'); // inga rutnätslinjer
  });
  it('husens fasader tonar ut i mörk lila dimma nära marken', () => {
    const mat = makeCityMaterial();
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>#include <begin_vertex>', fragmentShader: '#include <common>#include <color_fragment>#include <roughnessmap_fragment>#include <metalnessmap_fragment>#include <emissivemap_fragment>' };
    (mat.onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
    expect(shader.vertexShader).toContain('vWY');
    expect(shader.fragmentShader).toContain('mörk lila dimma');
  });
  it('cylinderns starka streck: halva styrkan i panelen, samma antal, tonas ut mot botten, tunna streck oförändrade', () => {
    resetTuning();
    expect(TUNING.cityMajorLines).toBe(0.5);
    expect(CYL_LINES).toBe(144);
    const c = makeCylinder(48, 18);
    expect(c.material.uniforms.uMajor.value).toBe(1); // oförändrat tills bana 1 sätter värdet
    expect(c.material.uniforms.uFade.value).toBe(0);
    const f = c.material.fragmentShader;
    expect(f).toContain('major ? 0.3 * uMajor');
    expect(f).toContain(': 0.1;'); // de tunna strecken: samma styrka som förut
  });
});
