// Bana 1:s boss: tefatet (public/models/boss1ufo.glb). Ett enda mesh med bakad textur; lamporna och energikällan är ljusa fläckar i texturen.
// De styrs därför i materialet (onBeforeCompile): varje lampa har ett eget värde (fx.lamps[i]) och energikällan ett (fx.core).
// Bossens AI kan senare skriva direkt i dem (setLamp, setLamps, setCore, fx.tint) utan att röra något annat.
import * as THREE from 'three';

/** Lamporna runt tefatet: vinkeln (radianer, runt modellens lodräta axel, atan2(z, x)) för var och en, uppmätt på modellen. Index 0 = den längst åt "väst". */
export const LAMP_ANGLES: number[] = [-179.9, -167.1, -154.1, -140.5, -125.2, -109, -89.9, -70.9, -54.6, -39.7, -26, -12.8, 0.1, 12.9, 26.4, 40.1, 54.9, 70.9, 90, 109, 125, 139.7, 153.4, 167.3].map((d) => (d * Math.PI) / 180);
export const LAMP_COUNT = LAMP_ANGLES.length;
/** Modellens mått (i modellens egna enheter, diametern är 1,9): lampringen och energikällan. */
export const BOSS1_MODEL = { diameter: 1.9, lampY: -0.185, lampR: 0.88, coreY: -0.324, coreR: 0.44, top: 0.336, bottom: -0.339 };

export interface Boss1UfoFx {
  /** Varje lampas ljusstyrka: 0 = släckt, 1 = normal, över 1 = starkt (bloom). */
  lamps: Float32Array;
  /** Energikällans ljusstyrka under tefatet (samma skala). */
  core: number;
  /** Färg på glöden (standard blå). */
  tint: THREE.Color;
  setLamp(i: number, level: number): void;
  setLamps(level: number | ((i: number) => number)): void;
  setCore(level: number): void;
  /** Skriver värdena till materialet. Anropas av ritaren varje bildruta. */
  apply(gain: number): void;
}

const GLSL_ANGLES = LAMP_ANGLES.map((a) => a.toFixed(5)).join(', ');

/**
 * Gör modellens material redo: lamporna och energikällan styrs av uniformer, och skrovet får riktiga reflexer (en egen miljökarta, så att den globala miljöstyrkan inte ändras).
 * Returnerar reglagen. Materialet delas av hela modellen (en enda mesh).
 */
export function prepareBoss1Ufo(root: THREE.Object3D, env: THREE.Texture | null, envIntensity: number, anisotropy = 1): Boss1UfoFx {
  const uniforms = {
    uLamp: { value: new Float32Array(LAMP_COUNT) },
    uCore: { value: 1 },
    uTint: { value: new THREE.Color(0.02, 0.32, 1) },
    uGain: { value: 1 },
  };
  const fx: Boss1UfoFx = {
    lamps: uniforms.uLamp.value,
    core: 1,
    tint: uniforms.uTint.value,
    setLamp(i, level) { if (i >= 0 && i < LAMP_COUNT) this.lamps[i] = Math.max(0, level); },
    setLamps(level) { for (let i = 0; i < LAMP_COUNT; i++) this.lamps[i] = Math.max(0, typeof level === 'function' ? level(i) : level); },
    setCore(level) { this.core = Math.max(0, level); },
    apply(gain) { uniforms.uCore.value = this.core; uniforms.uGain.value = gain; },
  };
  fx.setLamps(1);
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || !m.isMeshStandardMaterial) return;
    m.color.setRGB(0.68, 0.76, 0.92); // skrovet lite kallare, mot gunmetal med blå reflexer
    for (const t of [m.map, m.normalMap, m.metalnessMap]) if (t) { t.anisotropy = anisotropy; t.needsUpdate = true; } // skarpare textur i sneda vinklar (var 1 = suddig och grynig)
    if (env) { m.envMap = env; m.envMapIntensity = envIntensity; } // metalliska reflexer, bara på den här modellen
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vObj; uniform float uLamp[${LAMP_COUNT}]; uniform float uCore; uniform vec3 uTint; uniform float uGain;
const float LA[${LAMP_COUNT}] = float[${LAMP_COUNT}](${GLSL_ANGLES});`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
float domeM = (1.0 - smoothstep(0.02, 0.05, diffuseColor.r)) * smoothstep(0.03, 0.08, diffuseColor.b) * step(0.0, vObj.y - 0.02); // kupolens mörkblå glas (ovanför skivan)
roughnessFactor = mix(roughnessFactor, 0.04, domeM); // blankt glas: skarpa reflexer`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 c = diffuseColor.rgb;
  float core = smoothstep(0.22, 0.42, c.r) * smoothstep(0.42, 0.62, c.b); // vita kärnor
  float halo = smoothstep(0.28, 0.42, c.b) * (1.0 - smoothstep(0.10, 0.22, c.r)); // blå ringar runt dem
  float g = max(core, halo * 0.75);
  float rad = length(vObj.xz);
  float k = 0.35; // små blå detaljer på skrovet
  if (vObj.y < -0.22 && rad < 0.5) k = uCore * mix(0.55, 1.5, 1.0 - smoothstep(0.1, 0.3, rad)); // energikällan under: koncentrerad, starkast i mitten, svagare i de yttre ringarna
  else if (vObj.y < -0.10 && vObj.y > -0.30 && rad > 0.7) { // lampringen: närmaste lampa styr
    float a = atan(vObj.z, vObj.x), best = 9.0; int bi = 0;
    for (int i = 0; i < ${LAMP_COUNT}; i++) { float d = abs(atan(sin(a - LA[i]), cos(a - LA[i]))); if (d < best) { best = d; bi = i; } }
    k = uLamp[bi];
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004, 0.02, 0.09), domeM * 0.85); // djupt mörkblått glas
  vec3 lampBase = mix(vec3(0.02, 0.04, 0.09), vec3(0.01, 0.22, 1.0), clamp(k, 0.0, 1.0)); // släckt = mörkt glas, tänd = elektriskt blå (den bakade vita kärnan tonas bort)
  diffuseColor.rgb = mix(diffuseColor.rgb, lampBase, g * 0.92);
  vec3 hot = mix(uTint, vec3(0.35, 0.7, 1.0), core * 0.35);
  if (vObj.y < -0.22 && rad < 0.5) hot = mix(uTint, vec3(0.7, 0.9, 1.0), 0.55); // energikällan: glödhet mitt, blå kant
  totalEmissiveRadiance += g * k * uGain * hot;
}`);
    };
    m.customProgramCacheKey = () => 'boss1ufo';
    m.needsUpdate = true;
  });
  return fx;
}

/** Läget som lampmönstret behöver. */
export interface Boss1UfoState {
  /** Sekunder (ritarens klocka). */
  time: number;
  /** 0 = nere i revan … 1 = framme (under entrén tänds lamporna först när den är framme). */
  out: number;
  rage: boolean;
  /** Bossfas (0–2, bana 1): styr lampjaktens fart och kärnans puls. Utan fas gäller den gamla arg-flaggan (rage). */
  phase?: number;
  /** Blinkar vid träff (bossens flash > 0). */
  hit: boolean;
  /** 0–1: laddar inför en attack (lamporna tänds mot full styrka och energikällan växer). */
  charge: number;
}

/**
 * Standardmönstret tills AI:n tar över: lamporna andas lugnt och ett ljus springer runt ringen (fortare när bossen är arg),
 * energikällan pulserar. Träff: alla lampor blinkar starkt. Laddning: lamporna och energikällan stiger.
 */
export function idlePattern(fx: Boss1UfoFx, s: Boss1UfoState): void {
  const ph = s.phase ?? (s.rage ? 2 : 0), speed = ph >= 2 ? 9 : ph === 1 ? 7 : 5, head = s.time * speed, e = s.out * s.out;
  const hit = s.hit ? 1.8 : 0;
  fx.setLamps((i) => {
    const d = (((head - i) % LAMP_COUNT) + LAMP_COUNT) % LAMP_COUNT;
    const run = Math.pow(Math.max(0, 1 - d / 5), 2);
    return e * (0.5 + 0.2 * Math.sin(s.time * 1.6 + i * 0.5) + 1.1 * run + 1.2 * s.charge + hit);
  });
  fx.setCore(e * (1.7 + (ph === 1 ? 0.75 : 0.5) * Math.sin(s.time * (ph >= 2 ? 4.4 : ph === 1 ? 3.2 : 2.2)) + 1.6 * s.charge + hit * 0.6));
}
