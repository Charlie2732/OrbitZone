// Skeppsmodellerna från public/models/ (Phantom = Phantom_MarkII_Game.glb). Laddas en gång och ritas som en vanlig mesh
// (inte som voxlar). Nosen pekar längs +x i den färdiga gruppen, precis som i voxelskeppen.
import * as THREE from 'three';
import { phantomCloak, CLOAK_NOISE } from './cloak';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Rotation som lägger modellens nos längs +x, uppåt längs +y (radianer, Euler XYZ). Hittas genom att titta på modellen. */
export const MODEL_ROT: [number, number, number] = [0, Math.PI, 0];
/** Spelarskeppets modell. ?skepp=2 väljer testskeppet skepp2.glb; annars Phantom (klinga). */
export type ShipModelId = 'klinga' | 'skepp2';
/**
 * Per modell: fil, motorernas avstånd ut från mitten som andel av längden (uppmätt på modellens akter) och om de gröna
 * neonlinjerna i texturen ska glöda. Båda ligger med nosen längs -x i filen, så MODEL_ROT gäller båda.
 */
export type ShipModelDef = { file: string; engineSide: number; neon: boolean; blue?: boolean; engineY?: number; light?: boolean; flameSize?: number; magenta?: boolean; energy?: boolean; tilt?: number; wraith?: boolean; rot?: [number, number, number]; purple?: boolean; teal?: boolean };
/**
 * Mark II (C7): statisk mask över gravitationskärnorna, en gång vid laddning. Kärnorna sitter innanför vingarna bakom kupan
 * (uppmätt ur GLB:n: triangelcentra med turkos emissive vid x 0,3–0,72, |z| 0,04–0,26, y −0,16–0,12 i filens koordinater; nosen mot −x).
 * Trianglarna ritas i UV-rymden på en 1024-canvas (vit = kärna). Emissive-texturen är mörk utanför de turkosa detaljerna, så bara kärnans ljus pulserar.
 */
export function buildCoreMask(geo: THREE.BufferGeometry): THREE.CanvasTexture {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 2;
  const p = geo.getAttribute('position'), uv = geo.getAttribute('uv'), idx = geo.getIndex();
  const n = idx ? idx.count : p.count;
  for (let t = 0; t < n; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, d = idx ? idx.getX(t + 2) : t + 2;
    const x = (p.getX(a) + p.getX(b) + p.getX(d)) / 3, y = (p.getY(a) + p.getY(b) + p.getY(d)) / 3, z = Math.abs(p.getZ(a) + p.getZ(b) + p.getZ(d)) / 3;
    const core = !(x < CORE_BOX.x0 || x > CORE_BOX.x1 || z < CORE_BOX.z0 || z > CORE_BOX.z1 || y < CORE_BOX.y0 || y > CORE_BOX.y1);
    const nose = x < NOSE_BOX.x1 && z < NOSE_BOX.z1; // C7.2: nosens kanaler i maskens gröna kanal (kärnor i röda)
    const wing = !core && !nose && z > WING_Z0; // D3.1: vingarnas små turkosa markeringar (de halvmåneformade yttervingarna) i maskens blå kanal; själva glöden begränsas till de lysande texlarna av luminansgrinden i shadern
    if (!core && !nose && !wing) continue;
    g.fillStyle = g.strokeStyle = core ? '#f00' : nose ? '#0f0' : '#00f';
    g.beginPath(); g.moveTo(uv.getX(a) * S, uv.getY(a) * S); g.lineTo(uv.getX(b) * S, uv.getY(b) * S); g.lineTo(uv.getX(d) * S, uv.getY(d) * S); g.closePath(); g.fill(); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; // GLTF-UV: flipY av
  return tex;
}
export const NOSE_BOX = { x1: -0.4, z1: 0.2 };
export const WING_Z0 = 0.3; // uppmätt: de lysande vingmarkeringarna ligger vid |z| 0,4–0,6 (främre vid x 0–0,2, bakre spetsar vid x ≈ 0,8)
export const CORE_BOX = { x0: 0.3, x1: 0.72, z0: 0.04, z1: 0.26, y0: -0.16, y1: 0.12 };

/** Delar för Mark II:s kärnpuls: lägger till kärnans emissive (maskerad) som ett extra, per bildruta styrt värde i det befintliga materialet. */
export function coreMaterial(m: THREE.MeshStandardMaterial, mask: THREE.Texture, uChan: { value: number }, uCore: { value: number }, uNose: { value: number }, uGlow: { value: number }, uNoseGlow: { value: number }, uZap?: { value: number }, uZapT?: { value: number }, uHyperSurface?: { value: THREE.Vector3 }, uHyperSurfaceLight = false, uOdPulse?: { value: THREE.Vector3 }, odStyle = 1, uOdFlow?: { value: THREE.Vector2 }): void {
  const prev = m.onBeforeCompile;
  const enMask = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'models/Phantom_MarkII_Energy_wide.png'); enMask.flipY = false; enMask.anisotropy = 8; // laddas en gång per material (inte vid varje omkompilering)
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying float vZx;' + String.fromCharCode(10) + 'void main() {').replace('#include <begin_vertex>', '#include <begin_vertex>' + String.fromCharCode(10) + 'vZx = position.x;'); // modellens lokala längdaxel (nos vid -x, bak vid +x) för Overdrive-svepet, som går från nosen till motorerna (intensitet 2,0)
    shader.uniforms.uCoreMask = { value: mask }; shader.uniforms.uChan = uChan; shader.uniforms.uCorePulse = uCore; shader.uniforms.uNose = uNose; shader.uniforms.uCoreGlow = uGlow; shader.uniforms.uNoseGlow = uNoseGlow; shader.uniforms.uZap = uZap ?? { value: 0 }; shader.uniforms.uZapT = uZapT ?? { value: 0 };
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform sampler2D uCoreMask; uniform float uCorePulse; uniform float uChan; uniform float uNose; uniform float uCoreGlow; uniform float uNoseGlow; uniform float uZap; uniform float uZapT; varying float vZx;\nvoid main() {').replace('#include <opaque_fragment>', '{ vec3 mk = texture2D(uCoreMask, vEmissiveMapUv).rgb; float cm = mk.r; float cl = dot(texture2D(emissiveMap, vEmissiveMapUv).rgb, vec3(0.33)); vec3 cc = vec3(0.02, 0.85, 0.78) * (1.0 + 1.6 * cl); float gate = smoothstep(0.1, 0.35, cl); outgoingLight = mix(outgoingLight, cc * uCoreGlow, clamp(cm, 0.0, 1.0) * gate); outgoingLight = mix(outgoingLight, cc * uNoseGlow, clamp(mk.g + mk.b, 0.0, 1.0) * smoothstep(0.1, 0.35, cl)); if (uZap > 0.002) { float zs = (0.95 + vZx) / 1.9; float zd = zs - uZapT; float zb = zd < 0.0 ? exp(zd * 3.2) : exp(-zd * zd * 160.0); float zl = dot(outgoingLight, vec3(0.33)); outgoingLight += vec3(0.04, 0.95, 0.85) * (0.12 + 0.9 * zl) * zb * uZap * 2.0; } }\n#include <opaque_fragment>').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  { vec3 em = texture2D(emissiveMap, vEmissiveMapUv).rgb; vec3 mk2 = texture2D(uCoreMask, vEmissiveMapUv).rgb; float eg = smoothstep(0.1, 0.35, dot(em, vec3(0.33))); totalEmissiveRadiance = totalEmissiveRadiance * uChan + em * mk2.r * eg * uCorePulse + em * (mk2.g + mk2.b) * uNose; }');
    { // dynamiska energikanaler: Overdrive-vågens rena turkosa, additiva påslag, men bara där den separata masktexturen (modellens befintliga kanaler breddade på modellens yta) har en kanal; skrovets material är orört
      shader.uniforms.uEnMask = { value: enMask }; shader.uniforms.uEnergy = energyU;
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform sampler2D uEnMask; uniform float uEnergy;' + String.fromCharCode(10) + 'void main() {').replace('if (uZap > 0.002) {', '{ float ek = smoothstep(0.05, 0.6, dot(texture2D(uEnMask, vEmissiveMapUv).rgb, vec3(0.33))); outgoingLight += vec3(0.04, 0.95, 0.85) * ek * uEnergy; } if (uZap > 0.002) {');
    }
    if (uHyperSurface && (import.meta.env.DEV || uHyperSurfaceLight)) { // ordinarie: bara Surface Light; Surface V1 finns bara i dev-bygget
      // Hypershift surface candidate: uses the actual Phantom mesh, not a second shell.
      // vCl is the local model position already supplied by glowWraith; nose = -X.
      shader.uniforms.uHyperSurface = uHyperSurface;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 uHyperSurface;\nvoid main() {')
        .replace('if (uZap > 0.002) {', `
          if (uHyperSurface.x > 0.001) {
            float hsT = uHyperSurface.z;
            float hsX = clamp((vCl.x + 0.95) / 1.90, 0.0, 1.0);
            float hsFront = mix(-0.15, 1.15, uHyperSurface.y);
            float hsD = hsFront - hsX;
            float hsReveal = smoothstep(-0.10, 0.08, hsD);
            float hsFlash = (1.0 - smoothstep(0.0, 0.13, abs(hsD))) *
                            (1.0 - smoothstep(0.78, 1.0, uHyperSurface.y));

            // Broad, asymmetric liquid interference. No thin contours, detached lines,
            // high frequency noise, new texture reads or animated geometry.
            float hsWarp = sin(vCl.z * 6.0 + vCl.y * 8.0 + hsT * 2.4);
            float hsA = sin(vCl.x * 6.4 + vCl.z * 4.5 + hsWarp * 1.4 - hsT * 4.0);
            float hsB = sin(vCl.x * 3.8 - vCl.z * 8.2 + vCl.y * 6.0 - hsT * 2.7 + hsA * 0.7);
            float hsFlow = 0.62 * hsA + 0.38 * hsB;
            float hsBody = smoothstep(-0.18, 0.58, hsFlow);
            float hsGlint = smoothstep(0.48, 0.90, hsFlow);

            // Reuse existing light and emissive luminance gate, retaining the PBR detail
            // and protecting the original turquoise emissive channels.
            float hsLum = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
            float hsProtect = 1.0 - 0.95 * gate;
            float hsEnergy = uHyperSurface.x * hsProtect * hsReveal;
${uHyperSurfaceLight ? `            // Surface Light: preserve the silver material between luminous concentrations.
            // Broad low-level radiance plus saturated, mobile highlights, not an albedo tint.
            // Reuse the same three sine waves, existing gate, body, glint and sweep.
            float hsHot = hsEnergy * (0.10 * hsBody +
                          1.08 * hsGlint * (0.68 + 0.32 * hsLum) + 0.82 * hsFlash);
            float hsLocal = clamp(hsEnergy * (0.65 * hsGlint + 0.60 * hsFlash), 0.0, 0.85);
            // Compress the underlying achromatic highlight only where the ruby emission
            // is intense, rather than washing the entire grey hull pink.
            outgoingLight *= 1.0 - 0.50 * hsLocal;
            outgoingLight += vec3(0.98, 0.025, 0.068) * hsHot;` : `            vec3 hsRuby = outgoingLight * vec3(1.0, 0.30, 0.39) +
                          vec3(0.56, 0.018, 0.051) * (0.45 + 0.55 * hsLum);
            float hsMix = clamp(hsEnergy * (0.78 * hsBody + 0.35 * hsFlash), 0.0, 0.86);
            outgoingLight = mix(outgoingLight, hsRuby, hsMix);
            outgoingLight += vec3(0.78, 0.032, 0.080) * hsEnergy *
                             (0.24 * hsGlint * (0.40 + 0.60 * hsLum) + 0.46 * hsFlash);`}
          }
          if (uZap > 0.002) {
        `);
    }
  };
  if (uOdPulse && (import.meta.env.DEV || odStyle === 4)) { // ordinarie: bara Reactor Surge (4); varianterna 1–3 finns bara i dev-bygget // Overdrive: filmisk aktiveringspuls (bara dev, &odpulse=1). Ett eget tillägg i samma materialkrok; övriga block är orörda.
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      base.call(m, shader, r);
      shader.uniforms.uOdPulse = uOdPulse;
      if (odStyle === 4) { // Reactor Surge (&odpulse=4): Reactor Ignitions aktivering (V2) plus breda energiflöden från aktern mot nosen under hela den aktiva tiden. uOdFlow = (aktiv nivå, tid).
        // Kanalmasken som Overdrive redan läser varje bildruta återanvänds (ek lyfts ut ur sitt block): ingen extra texturläsning.
        const EK = '{ float ek = smoothstep(';
        if (!shader.fragmentShader.includes(EK)) throw new Error('Reactor Surge: kanalmaskens läsning hittades inte');
        shader.uniforms.uOdFlow = uOdFlow ?? { value: new THREE.Vector2(0, 0) };
        shader.fragmentShader = shader.fragmentShader.replace(EK, 'float ek = 0.0; { ek = smoothstep(').replace('void main() {', 'uniform vec3 uOdPulse; uniform vec2 uOdFlow;' + String.fromCharCode(10) + 'void main() {').replace('if (uZap > 0.002) {', `
          if (uOdPulse.x + uOdPulse.z + uOdFlow.x > 0.001) {
            float opX = clamp((vCl.x + 0.95) / 1.90, 0.0, 1.0); // 0 = nosen, 1 = aktern
            float opF = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
            float opL = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
            float opS = smoothstep(0.5, 1.0, opX);
            float opE = opX - mix(1.12, -0.12, uOdPulse.y);
            float opR = smoothstep(-0.07, 0.03, opE);
            float opEdge = exp(-opE * opE / 0.004) * (1.0 - smoothstep(0.8, 1.0, uOdPulse.y));
            float opA = uOdPulse.x * opS * (0.22 + 0.95 * ek + 0.5 * opL + 0.4 * opF * opF)
                      + uOdPulse.z * opR * (1.5 * ek + 0.28 * opL + 0.32 * opF * opF + 0.55 * opEdge * (0.3 + opL)); // exakt V2:s aktivering
            float opT = uOdFlow.y;
            float opW = sin(opX * 6.5 + opT * 7.5 + 1.4 * sin(vCl.z * 5.0 + opT * 1.1)); // breda vågor: ungefär en våglängd över skrovet, från aktern mot nosen
            float opP = smoothstep(0.05, 0.85, 0.5 + 0.5 * opW);
            float opB = uOdFlow.x * (ek * (0.25 + 1.7 * opP) + opP * (0.10 + 0.24 * opL + 0.55 * opF * opF));
            outgoingLight *= 1.0 - 0.22 * uOdFlow.x * (1.0 - ek) * (1.0 - opP); // djupare metall i vågdalarna: kontrasten bär effekten, inte en ljusare helhet
            outgoingLight += vec3(0.03, 0.88, 0.80) * min(opA + opB, 1.35);
          }
          if (uZap > 0.002) {`);
        return;
      }
      if (import.meta.env.DEV && odStyle === 3) { // Reactor Overload (&odpulse=3): Reactor Ignitions aktivering plus en aktiv fas med överladdade kanaler och levande energiflöden. uOdFlow = (aktiv nivå, tid).
        // Kanalmasken som Overdrive redan läser varje bildruta återanvänds (ek lyfts ut ur sitt block): ingen extra texturläsning.
        const EK = '{ float ek = smoothstep(';
        if (!shader.fragmentShader.includes(EK)) throw new Error('Reactor Overload: kanalmaskens läsning hittades inte');
        shader.uniforms.uOdFlow = uOdFlow ?? { value: new THREE.Vector2(0, 0) };
        shader.fragmentShader = shader.fragmentShader.replace(EK, 'float ek = 0.0; { ek = smoothstep(').replace('void main() {', 'uniform vec3 uOdPulse; uniform vec2 uOdFlow;' + String.fromCharCode(10) + 'void main() {').replace('if (uZap > 0.002) {', `
          if (uOdPulse.x + uOdPulse.z + uOdFlow.x > 0.001) {
            float opX = clamp((vCl.x + 0.95) / 1.90, 0.0, 1.0); // 0 = nosen, 1 = aktern
            float opF = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
            float opL = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
            float opS = smoothstep(0.5, 1.0, opX);
            float opE = opX - mix(1.12, -0.12, uOdPulse.y);
            float opR = smoothstep(-0.07, 0.03, opE);
            float opEdge = exp(-opE * opE / 0.004) * (1.0 - smoothstep(0.8, 1.0, uOdPulse.y));
            float opA = uOdPulse.x * opS * (0.25 + 1.0 * ek + 0.5 * opL + 0.4 * opF * opF)
                      + uOdPulse.z * opR * (1.6 * ek + 0.28 * opL + 0.32 * opF * opF + 0.8 * opEdge * (0.3 + opL));
            float opT = uOdFlow.y;
            float opW = sin(opX * 20.0 + opT * 8.5 + 2.6 * sin(vCl.z * 7.0 + opT * 1.3)); // energipulser som löper från aktern mot nosen
            float opP = smoothstep(0.45, 0.95, 0.5 + 0.5 * opW); // lokala koncentrationer, inte jämn ljusning
            float opQ = 0.5 + 0.5 * sin(opX * 8.0 - vCl.z * 11.0 + opT * 3.7); // långsammare variation över panelerna
            float opB = uOdFlow.x * (ek * (0.45 + 1.05 * opP) + opP * opQ * (0.30 * opL + 0.38 * opF * opF));
            outgoingLight *= 1.0 - 0.10 * uOdFlow.x * (1.0 - ek) * (1.0 - opP); // något djupare metall mellan flödena: kontrast i stället för ljusare skrov
            outgoingLight += vec3(0.03, 0.88, 0.80) * min(opA + opB, 1.4);
          }
          if (uZap > 0.002) {`);
        return;
      }
      if (import.meta.env.DEV && odStyle === 2) { // Reactor Ignition (&odpulse=2): uOdPulse = (uppladdning i aktern, urladdningens front 0–1, urladdningens nivå). Urladdningen går genom de befintliga energikanalerna (uEnMask) och panelerna.
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 uOdPulse;' + String.fromCharCode(10) + 'void main() {').replace('if (uZap > 0.002) {', `
          if (uOdPulse.x + uOdPulse.z > 0.001) {
            float opX = clamp((vCl.x + 0.95) / 1.90, 0.0, 1.0); // 0 = nosen, 1 = aktern
            float opK = smoothstep(0.05, 0.6, dot(texture2D(uEnMask, vEmissiveMapUv).rgb, vec3(0.33))); // skrovets energikanaler
            float opF = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
            float opL = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
            float opS = smoothstep(0.5, 1.0, opX); // reaktorn och akterpartiet
            float opE = opX - mix(1.12, -0.12, uOdPulse.y);
            float opR = smoothstep(-0.07, 0.03, opE); // det urladdningen redan nått
            float opEdge = exp(-opE * opE / 0.004) * (1.0 - smoothstep(0.8, 1.0, uOdPulse.y)); // urladdningens skarpa front
            float opA = uOdPulse.x * opS * (0.22 + 0.95 * opK + 0.5 * opL + 0.4 * opF * opF)
                      + uOdPulse.z * opR * (1.5 * opK + 0.28 * opL + 0.32 * opF * opF + 0.55 * opEdge * (0.3 + opL));
            outgoingLight += vec3(0.03, 0.88, 0.80) * min(opA, 1.25);
          }
          if (uZap > 0.002) {`);
        return;
      }
      if (import.meta.env.DEV) shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 uOdPulse;' + String.fromCharCode(10) + 'void main() {').replace('if (uZap > 0.002) {', `
          if (uOdPulse.x > 0.001) {
            float opX = clamp((vCl.x + 0.95) / 1.90, 0.0, 1.0); // 0 = nosen, 1 = aktern
            float opD = opX - mix(1.22, -0.22, uOdPulse.y) + 0.045 * sin(vCl.z * 9.0 + uOdPulse.z * 9.0) + 0.025 * sin(vCl.y * 15.0 - uOdPulse.z * 6.0); // fronten går från aktern till nosen och böljar över skrovet
            float opBand = exp(-opD * opD / 0.010); // själva energifronten
            float opWake = smoothstep(0.0, 0.06, opD) * exp(-opD / 0.26); // avklingande efterglöd bakom fronten
            float opF = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0); // metallreflex i släpljus
            float opL = clamp(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0); // följer skrovets egna ljusa paneler och kanter
            outgoingLight += vec3(0.05, 0.90, 0.82) * (opBand * (0.22 + 0.95 * opL + 0.55 * opF * opF) + opWake * (0.05 + 0.30 * opL)) * uOdPulse.x;
          }
          if (uZap > 0.002) {`);
    };
  }
  m.customProgramCacheKey = () => (uHyperSurface ? (uHyperSurfaceLight ? 'phantomwraith-core-hypershift-surface-light-v1' : 'phantomwraith-core-hypershift-surface-v1') : 'phantomwraith-core') + (uOdPulse ? (odStyle === 4 ? '-odpulse4' : odStyle === 3 ? '-odpulse3' : odStyle === 2 ? '-odpulse2' : '-odpulse') : '');
}

/** Wraith-skrovets färgton (dev-färgväljaren i panelen; vitt = GLB:ns egen basfärg). */
export const WRAITH_TUNE = { mkTint: '#5a5a5a' };
/** Mark II:s dynamiska energikanaler: nivån på de breda kanalernas additiva energi (sätts per bildruta i render.ts: 0 stilla, tänds i flygning). */
export const energyU = { value: 0 };
/** Phantom Mark II (standard-Phantom): Game-modellen med 30 000 trianglar; High-modellen ligger i referens/models/ (laddas inte av spelet). Motorutloppen uppmätta ur geometrin: bakkanten x = +0,95 i filen (0,5 av längden 1,902), två utlopp på z = ±0,19 (0,10 av längden), y ≈ 0; radie ca 0,06. Samma Phantom-beteende som klinga. */
export const MARKII_MODEL: ShipModelDef = { file: 'Phantom_MarkII_Game.glb', engineSide: 0.1, engineY: -0.002, neon: false, wraith: true, teal: true, flameSize: 0.62, tilt: 15 };
export const SHIP_MODELS: Record<ShipModelId, ShipModelDef> = {
  klinga: MARKII_MODEL, // Phantom = Mark II (Phantom_MarkII_Game.glb, 30 000 trianglar); den gamla phantom4-modellen är borttagen
  skepp2: { file: 'skepp2.glb', engineSide: 0.104, neon: true }, // motorerna på z = ±0,198 av längden 1,905
};

/**
 * Phantom Wraith (Phantom_Wraith_Reference_Game.glb): behåller GLB:ns egna PBR-material (basfärg, normal, metall/råhet), emissive-textur och emissive-styrka oförändrade; bara osynlighetsskuggan läggs till.
 */
export function glowWraith(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCloak = phantomCloak.uCloak;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vCl;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCl = position;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vCl; uniform float uCloak;' + CLOAK_NOISE + 'void main() {').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (clPiece(vCl) < clThr(uCloak)) discard;');
  };
  m.customProgramCacheKey = () => 'phantomwraith';
}

/** Motorerna i den färdiga gruppen, som andel av skeppets längd (x) och bredd (z) från mitten. */
export const MODEL_ENGINES: { x: number; y: number; z: number }[] = [];

/**
 * Laddar modellen, vrider den rätt, centrerar den och skalar så att längden (x) blir `length` världsenheter.
 * Returnerar en grupp med origo i skeppets mitt.
 */
export async function loadShipModel(url: string, length: number, tilt = 0, rot: [number, number, number] = MODEL_ROT): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const inner = gltf.scene;
  inner.rotation.set(...rot);
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const k = length / size.x;
  const pivot = new THREE.Group();
  inner.position.sub(centre);
  const wrap = new THREE.Group();
  wrap.add(inner);
  wrap.scale.setScalar(k);
  wrap.rotation.x = tilt;
  pivot.add(wrap);
  pivot.userData.wrap = wrap; // lutningen kan ändras i efterhand (dev: Wraith-reglaget)
  pivot.userData.size = size.clone().multiplyScalar(k); // x = längd, y = höjd, z = spännvidd
  return pivot;
}

/**
 * Laddar en modell med en enda mesh och returnerar dess geometri och material, så att många kopior kan ritas
 * som en InstancedMesh. Geometrin centreras och skalas så att den bredaste sidan i x/z blir 1 (diameter 1).
 */
export async function loadInstancedModel(url: string, rotation: [number, number, number] = [0, 0, 0]): Promise<{ geometry: THREE.BufferGeometry; material: THREE.Material }> {
  const gltf = await new GLTFLoader().loadAsync(url);
  let mesh: THREE.Mesh | null = null;
  gltf.scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
  if (!mesh) throw new Error('Ingen mesh i ' + url);
  const m = mesh as THREE.Mesh;
  const geometry = m.geometry.clone();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const centre = box.getCenter(new THREE.Vector3());
  geometry.translate(-centre.x, -centre.y, -centre.z);
  geometry.rotateX(rotation[0]); geometry.rotateY(rotation[1]); geometry.rotateZ(rotation[2]); // nosen längs +x, ytan mot kameran (+z)
  geometry.computeBoundingBox();
  const sz = geometry.boundingBox!.getSize(new THREE.Vector3());
  const k = 1 / Math.max(sz.x, sz.y, sz.z);
  geometry.scale(k, k, k);
  return { geometry, material: m.material as THREE.Material };
}
