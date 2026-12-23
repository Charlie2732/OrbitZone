// Grafiksystemets gemensamma källa: EN profil (Low, Medium, High, Ultra eller Auto) som render.ts, main.ts och quality.ts läser.
// Auto är normalläget och betyder "exakt det spelet gjorde innan systemet fanns": varje fält som är null låter den gamla regeln gälla
// (pixeltäthet högst 2, adaptiv sänkning mot 55–58 fps, 4× MSAA, texturnivå efter grafikkort). Produktionsbygget kör alltid Auto.
// De fasta profilerna väljs tills vidare bara i dev-bygget: &grafik=low|medium|high|ultra (och &ultra, &ultra=1.5 som förut).
// Grafikprofilen får aldrig påverka AI, träffytor, spelmekanik eller svårighetsgrad: inget i entities.ts eller hjärnorna läser den här filen.

export type GfxPreset = 'auto' | 'low' | 'medium' | 'high' | 'ultra' | 'custom';
/** Valen i den ordning Options visar dem. Custom är dolt tills dess individuella reglage finns; profilen och lagringen (customGfx) är förberedda. */
export const GFX_CHOICES: GfxPreset[] = ['auto', 'low', 'medium', 'high', 'ultra'];
export const GFX_INFO: Record<GfxPreset, string> = { auto: 'Adapts quality to your computer while you play. Recommended.', low: 'Lowest load: reduced resolution and simpler city.', medium: 'Balanced quality at native resolution.', high: 'High detail: city reflections, ground shadows, extra lighting and sharper textures.', ultra: 'Maximum quality: full display resolution up to 4K and the highest anti-aliasing.', custom: 'Your own settings. Individual controls are not available yet; until then Custom behaves like Auto.' };
export type GfxTier = 'lag' | 'medel' | 'hog';

export interface GfxProfile {
  preset: GfxPreset;
  /** Renderingsskala: multipliceras med skärmens pixeltäthet. null = den gamla regeln (tak 2, sänks av den adaptiva nivån). */
  renderScale: number | null;
  /** Högsta pixeltäthet efter skalning (skydd mot orimligt stora ritytor). */
  maxPixelRatio: number;
  /** Adaptiv kvalitet (quality.ts). Av = effektnivån nedan gäller hela tiden. */
  adaptive: boolean;
  /** FPS-mål för den adaptiva kvaliteten: sänker under fpsLow, höjer över fpsHigh. */
  fpsLow: number; fpsHigh: number;
  /** Fast effektnivå 0,25–1 när adaptiv är av: styr befintliga effekter (partikelmängd, slutsteget, skottspår, bossens effektnivå). */
  effectLevel: number;
  /** Kantutjämning: MSAA-prov i bildkedjan. null = den gamla regeln (4 på dator, 2 på telefon). */
  msaa: number | null;
  /** Texturnivå för stad och framtida modeller. null = väljs efter grafikkort som förut. */
  textureTier: GfxTier | null;
  /** Fiendernas 2048-texturer i stället för 1024. */
  enemyHiTex: boolean;
  /** Högsta anisotropi vid texturfiltrering. null = varje modells gamla värde. */
  anisotropy: number | null;
  /** Modell-LOD: 0 = enklast, 2 = finast. null = som förut. I dag följer bara staden nivån (via textureTier); Phantom och fiender har en enda modell. */
  modelLod: 0 | 1 | 2 | null;
  // De dyrare effekterna: bara High och Ultra har dem. 'off', 'static', 'basic' och 'standard' betyder att ingenting skapas eller ändras (Auto, Low, Medium).
  // shadows: skyskrapornas markskuggor (cityshadows.ts). reflections 'scene': banans miljö i reflexerna. lighting 'local': himmelsljus och kantljus. post 'extended': kraftigare glöd med högre tröskel.
  shadows: 'off' | 'low' | 'high';
  reflections: 'static' | 'scene';
  lighting: 'basic' | 'local';
  post: 'standard' | 'extended';
}

const AUTO: GfxProfile = { preset: 'auto', renderScale: null, maxPixelRatio: 2, adaptive: true, fpsLow: 55, fpsHigh: 58, effectLevel: 1, msaa: null, textureTier: null, enemyHiTex: false, anisotropy: null, modelLod: null, shadows: 'off', reflections: 'static', lighting: 'basic', post: 'standard' };

/** De fasta profilerna. Värdena är startvärden för granskning, inte uppmätta eller godkända balanspunkter. */
export const GFX_PRESETS: Record<GfxPreset, GfxProfile> = {
  auto: AUTO,
  low: { ...AUTO, preset: 'low', renderScale: 0.8, maxPixelRatio: 1, adaptive: false, effectLevel: 0.45, msaa: 2, textureTier: 'lag', anisotropy: 2, modelLod: 0 },
  medium: { ...AUTO, preset: 'medium', renderScale: 1, maxPixelRatio: 1.5, adaptive: false, effectLevel: 0.7, msaa: 4, textureTier: 'medel', anisotropy: 4, modelLod: 1 },
  high: { ...AUTO, preset: 'high', renderScale: 1, maxPixelRatio: 2, adaptive: false, effectLevel: 1, msaa: 4, textureTier: 'hog', enemyHiTex: true, anisotropy: 8, modelLod: 2, shadows: 'low', reflections: 'scene', lighting: 'local', post: 'extended' },
  custom: { ...AUTO, preset: 'custom' }, // grund för egna inställningar: Auto plus de fält som sparats (customGfx)
  ultra: { ...AUTO, preset: 'ultra', renderScale: 1, maxPixelRatio: 4, adaptive: false, effectLevel: 1, msaa: 8, textureTier: 'hog', enemyHiTex: true, anisotropy: 16, modelLod: 2, shadows: 'high', reflections: 'scene', lighting: 'local', post: 'extended' },
};

const KEY = 'phantomstrike.gfx', KEY_CUSTOM = 'phantomstrike.gfx.custom';
const isPreset = (v: unknown): v is GfxPreset => typeof v === 'string' && Object.prototype.hasOwnProperty.call(GFX_PRESETS, v);
/** Det sparade valet (Options). Saknas lagring eller värde: Auto. */
export function storedGfx(): GfxPreset { try { const v = localStorage.getItem(KEY); return isPreset(v) ? v : 'auto'; } catch { return 'auto'; } }
/** Sparar valet. Det gäller från nästa gång spelet laddas (profilen läses en gång vid start, eftersom bildkedjan och texturerna skapas då). */
export function saveGfx(p: GfxPreset): void { try { localStorage.setItem(KEY, p); } catch { /* utan lagring gäller valet inte nästa gång */ } }
function storedCustom(): string | null { try { return localStorage.getItem(KEY_CUSTOM); } catch { return null; } }
/** Custom: Auto plus sparade fält (JSON). Okända fält och fel typ ignoreras, så en trasig lagring ger Auto. */
export function customGfx(json: string | null): GfxProfile {
  const p: GfxProfile = { ...GFX_PRESETS.custom };
  const num = (v: unknown): boolean => typeof v === 'number' && isFinite(v), ok: Record<string, (v: unknown) => boolean> = { renderScale: (v) => v === null || num(v), msaa: (v) => v === null || num(v), anisotropy: (v) => v === null || num(v), modelLod: (v) => v === null || v === 0 || v === 1 || v === 2, maxPixelRatio: num, fpsLow: num, fpsHigh: num, effectLevel: num, adaptive: (v) => typeof v === 'boolean', enemyHiTex: (v) => typeof v === 'boolean', textureTier: (v) => v === null || v === 'lag' || v === 'medel' || v === 'hog', shadows: (v) => v === 'off' || v === 'low' || v === 'high', reflections: (v) => v === 'static' || v === 'scene', lighting: (v) => v === 'basic' || v === 'local', post: (v) => v === 'standard' || v === 'extended' };
  try { const o = json ? JSON.parse(json) as Record<string, unknown> : null; if (o && typeof o === 'object') for (const k of Object.keys(ok)) if (k in o && ok[k](o[k])) (p as unknown as Record<string, unknown>)[k] = o[k]; } catch { /* Auto */ }
  return p;
}

/** Väljer profil: det sparade valet (Options), och i dev-bygget går adressraden före (&grafik=low|medium|high|ultra|auto, &ultra, &ultra=1.5). */
export function pickGfx(search: string, dev: boolean, stored: GfxPreset = 'auto', custom: string | null = null): GfxProfile {
  let p: GfxProfile = stored === 'custom' ? customGfx(custom) : GFX_PRESETS[stored];
  if (!dev) return p;
  const q = new URLSearchParams(search), g = q.get('grafik');
  if (q.has('ultra')) { const ss = Math.min(2, Math.max(1, Number(q.get('ultra')) || 1)); p = { ...GFX_PRESETS.ultra, renderScale: ss }; }
  else if (g === 'low' || g === 'medium' || g === 'high' || g === 'ultra' || g === 'auto') p = GFX_PRESETS[g];
  return p;
}

export const GFX: GfxProfile = pickGfx(typeof location !== 'undefined' ? location.search : '', import.meta.env.DEV === true, storedGfx(), storedCustom());

/** Anisotropi för en textur: profilens tak om det finns, annars modellens gamla värde; aldrig över grafikkortets gräns. */
export function gfxAniso(old: number, max: number): number { return Math.min(GFX.anisotropy ?? old, max); }
