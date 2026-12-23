import { describe, expect, it } from 'vitest';
import { GFX, GFX_CHOICES, GFX_PRESETS, customGfx, pickGfx } from '../../src/graphics';
import { Quality } from '../../src/quality';

const OFF = ['off', 'static', 'basic', 'standard'];
const fx = (p: { shadows: string; reflections: string; lighting: string; post: string }) => [p.shadows, p.reflections, p.lighting, p.post];

describe('grafikprofilen', () => {
  it('Auto är normalläget: de gamla reglerna gäller (inga fasta värden), FPS-målet är 55/58 och inga dyrare effekter', () => {
    const a = pickGfx('', true);
    expect(a.preset).toBe('auto');
    expect([a.renderScale, a.msaa, a.textureTier, a.anisotropy, a.modelLod]).toEqual([null, null, null, null, null]);
    expect([a.adaptive, a.fpsLow, a.fpsHigh, a.enemyHiTex, a.maxPixelRatio]).toEqual([true, 55, 58, false, 2]);
    expect(fx(a)).toEqual(OFF);
    const q = new Quality(); expect([q.lowFps, q.highFps, q.level]).toEqual([55, 58, 1]);
    expect(GFX.preset).toBe('auto'); // utan sparat val och utan adressparametrar
  });
  it('Options visar Auto, Low, Medium, High och Ultra (Custom är dolt tills reglagen finns); utan sparat val gäller Auto', () => {
    expect(GFX_CHOICES).toEqual(['auto', 'low', 'medium', 'high', 'ultra']);
    expect(pickGfx('', false).preset).toBe('auto');
  });
  it('det sparade valet gäller i alla byggen; utanför dev-bygget ignoreras adressraden', () => {
    expect(pickGfx('', false, 'high')).toBe(GFX_PRESETS.high);
    expect(pickGfx('?grafik=low&ultra', false, 'medium')).toBe(GFX_PRESETS.medium);
    for (const s of ['?ultra', '?ultra=2', '?grafik=low', '?grafik=ultra']) expect(pickGfx(s, false).preset).toBe('auto');
  });
  it('dev: adressraden går före det sparade valet; &ultra ger Ultra med supersampling 1–2; okända värden ändrar inget', () => {
    expect(pickGfx('?grafik=low', true, 'ultra')).toBe(GFX_PRESETS.low);
    expect(pickGfx('?grafik=auto', true, 'ultra')).toBe(GFX_PRESETS.auto);
    expect(pickGfx('?ultra', true).renderScale).toBe(1);
    expect(pickGfx('?ultra=1.5', true).renderScale).toBe(1.5);
    expect(pickGfx('?ultra=9', true).renderScale).toBe(2);
    expect(pickGfx('?grafik=fel', true).preset).toBe('auto');
    expect(pickGfx('?grafik=fel', true, 'high').preset).toBe('high');
  });
  it('dyrare effekter körs bara i High och Ultra, aldrig i Auto, Low eller Medium', () => {
    for (const k of ['auto', 'low', 'medium', 'custom'] as const) expect(fx(GFX_PRESETS[k])).toEqual(OFF);
    expect(fx(GFX_PRESETS.high)).toEqual(['low', 'scene', 'local', 'extended']);
    expect(fx(GFX_PRESETS.ultra)).toEqual(['high', 'scene', 'local', 'extended']);
  });
  it('profilerna är ordnade: varje steg uppåt sänker ingenting', () => {
    const o = [GFX_PRESETS.low, GFX_PRESETS.medium, GFX_PRESETS.high, GFX_PRESETS.ultra], tier = { lag: 0, medel: 1, hog: 2 };
    for (let i = 1; i < o.length; i++) for (const k of ['maxPixelRatio', 'effectLevel', 'msaa', 'anisotropy', 'modelLod'] as const) expect(o[i][k]!).toBeGreaterThanOrEqual(o[i - 1][k]!);
    for (let i = 1; i < o.length; i++) expect(tier[o[i].textureTier!]).toBeGreaterThanOrEqual(tier[o[i - 1].textureTier!]);
    for (const p of o) expect(p.adaptive).toBe(false);
  });
  it('Custom: Auto plus sparade fält; trasig lagring och okända fält ger Auto', () => {
    const base = { ...GFX_PRESETS.auto, preset: 'custom' };
    expect(customGfx(null)).toEqual(base); expect(customGfx('{inte json')).toEqual(base); expect(customGfx('{"okant": 5, "msaa": "fel"}')).toEqual(base);
    const c = customGfx('{"msaa": 8, "renderScale": 1.5, "shadows": "low", "adaptive": false}');
    expect([c.preset, c.msaa, c.renderScale, c.shadows, c.adaptive]).toEqual(['custom', 8, 1.5, 'low', false]);
    expect(pickGfx('', false, 'custom', '{"msaa": 8}').msaa).toBe(8);
  });
});
