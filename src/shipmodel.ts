// Skeppsmodellerna från public/models/ (Phantom = phantom4.glb). Laddas en gång och ritas som en vanlig mesh
// (inte som voxlar). Nosen pekar längs +x i den färdiga gruppen, precis som i voxelskeppen.
import * as THREE from 'three';
import { phantomCloak, CLOAK_NOISE } from './cloak';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Rotation som lägger modellens nos längs +x, uppåt längs +y (radianer, Euler XYZ). Hittas genom att titta på modellen. */
export const MODEL_ROT: [number, number, number] = [0, Math.PI, 0];
/** Spelarskeppets modell. ?skepp=2 väljer skepp2.glb och ?skepp=3 Raptor (x09.glb) (bara utseendet: samma rörelse, vapen och storlek som Klinga). */
export type ShipModelId = 'klinga' | 'skepp2' | 'jakt';
/**
 * Per modell: fil, motorernas avstånd ut från mitten som andel av längden (uppmätt på modellens akter) och om de gröna
 * neonlinjerna i texturen ska glöda. Båda ligger med nosen längs -x i filen, så MODEL_ROT gäller båda.
 */
export type ShipModelDef = { file: string; engineSide: number; neon: boolean; blue?: boolean; engineY?: number; light?: boolean; flameSize?: number; magenta?: boolean; energy?: boolean; tilt?: number; wraith?: boolean; rot?: [number, number, number]; purple?: boolean; teal?: boolean };
/** Phantom: Wraith Edition (dev-only A/B, `?wraith`): Phantom_Wraith_Reference_Game.glb, 20 000 trianglar, egen PBR och emissive (bevaras oförändrat). Samma Phantom-beteende som klinga (väljs bara för utseendet). */
export const WRAITH_MODEL: ShipModelDef = { file: 'Phantom_Wraith_Reference_Game.glb', engineSide: 0.2, engineY: 0, neon: false, wraith: true, purple: true, flameSize: 0.7, tilt: 20 }; // tilt 40°: vänder skeppets ovansida mot kameran (som referensbilden); uppmätt genom att titta, se CLAUDE.md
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
    if (!core && !nose) continue;
    g.fillStyle = g.strokeStyle = core ? '#f00' : '#0f0';
    g.beginPath(); g.moveTo(uv.getX(a) * S, uv.getY(a) * S); g.lineTo(uv.getX(b) * S, uv.getY(b) * S); g.lineTo(uv.getX(d) * S, uv.getY(d) * S); g.closePath(); g.fill(); g.stroke();
  }
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; // GLTF-UV: flipY av
  return tex;
}
export const NOSE_BOX = { x1: -0.4, z1: 0.2 };
export const CORE_BOX = { x0: 0.3, x1: 0.72, z0: 0.04, z1: 0.26, y0: -0.16, y1: 0.12 };

/** Delar för Mark II:s kärnpuls: lägger till kärnans emissive (maskerad) som ett extra, per bildruta styrt värde i det befintliga materialet. */
export function coreMaterial(m: THREE.MeshStandardMaterial, mask: THREE.Texture, uChan: { value: number }, uCore: { value: number }, uNose: { value: number }, uGlow: { value: number }, uNoseGlow: { value: number }): void {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.uniforms.uCoreMask = { value: mask }; shader.uniforms.uChan = uChan; shader.uniforms.uCorePulse = uCore; shader.uniforms.uNose = uNose; shader.uniforms.uCoreGlow = uGlow; shader.uniforms.uNoseGlow = uNoseGlow;
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform sampler2D uCoreMask; uniform float uCorePulse; uniform float uChan; uniform float uNose; uniform float uCoreGlow; uniform float uNoseGlow;\nvoid main() {').replace('#include <opaque_fragment>', '{ vec2 mk = texture2D(uCoreMask, vEmissiveMapUv).rg; float cm = mk.r; float cl = dot(texture2D(emissiveMap, vEmissiveMapUv).rgb, vec3(0.33)); vec3 cc = vec3(0.02, 0.85, 0.78) * (1.0 + 1.6 * cl); float gate = smoothstep(0.02, 0.14, cl); outgoingLight = mix(outgoingLight, cc * uCoreGlow, clamp(cm, 0.0, 1.0) * gate); outgoingLight = mix(outgoingLight, cc * uNoseGlow, clamp(mk.g, 0.0, 1.0) * smoothstep(0.1, 0.35, cl)); }\n#include <opaque_fragment>').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance = totalEmissiveRadiance * uChan + texture2D(emissiveMap, vEmissiveMapUv).rgb * texture2D(uCoreMask, vEmissiveMapUv).r * uCorePulse + texture2D(emissiveMap, vEmissiveMapUv).rgb * texture2D(uCoreMask, vEmissiveMapUv).g * uNose;');
  };
  m.customProgramCacheKey = () => 'phantomwraith-core';
}

/** Wraith-skrovets färgton (dev-färgväljaren i panelen; vitt = GLB:ns egen basfärg). */
export const WRAITH_TUNE = { tint: '#ffffff', mkTint: '#5a5a5a' };
/** Phantom Mark II (dev-only A/B, ?markii / ?markiihigh): 30 000 respektive 65 000 trianglar. Motorutloppen uppmätta ur geometrin: bakkanten x = +0,95 i filen (0,5 av längden 1,902), två utlopp på z = ±0,19 (0,10 av längden), y ≈ 0; radie ca 0,06. Samma Phantom-beteende som klinga. */
export const MARKII_MODEL: ShipModelDef = { file: 'Phantom_MarkII_Game.glb', engineSide: 0.1, engineY: -0.002, neon: false, wraith: true, teal: true, flameSize: 0.62, tilt: 15 };
export const MARKII_HIGH_FILE = 'Phantom_MarkII_High.glb';
export const SHIP_MODELS: Record<ShipModelId, ShipModelDef> = {
  // Phantom = phantom4.glb: nosen längs -x som de andra. Två motorkapslar bak på z = ±0,118 av längden 0,96; ingen motorlåga utan ett rosa energisken (energy).
  klinga: { file: 'phantom4.glb', engineSide: 0.123, engineY: 0.008, neon: false, magenta: true, energy: true },
  skepp2: { file: 'skepp2.glb', engineSide: 0.104, neon: true }, // motorerna på z = ±0,198 av längden 1,905
  // jakt = Raptor, modellen x09.glb: nosen längs -x; två runda utblås på z = ±0,144 och y = −0,082, radie 0,06 (längden 1,903, uppmätt på användarens bakifrånbild, spännvidd 1,605); blå motorlåga som är lika tjock som utblåset, ljusa detaljer i texturen glöder
  jakt: { file: 'x09.glb', engineSide: 0.0757, engineY: -0.043, neon: false, blue: true, light: true, flameSize: 0.65 },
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

/**
 * Phantom (phantom4.glb): de rosa och magenta områdena i texturen (linjer, kärna, motorkapslar) lyser starkt så att bloom tar dem.
 * Det mörklila skrovet lyser inte. Samma funktion används av spelet och av skriptet som tar startsidans bilder.
 */
export function glowMagenta(m: THREE.MeshStandardMaterial, metal = 0.5, rough = 0.45, tint = 0.8, env = 1): void {
  m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1;
  m.color.setScalar(tint); m.metalnessMap = null; m.roughnessMap = null; m.metalness = metal; m.roughness = rough; m.envMapIntensity = env; // mörkt lila skrov utan vita reflexer; det som lyser kommer från emissive och påverkas inte
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCloak = phantomCloak.uCloak;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vCl;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCl = position;');
    // osynligheten (se cloak.ts): skrovet försvinner bit för bit, både när det blir glas och när det kommer tillbaka
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vCl; uniform float uCloak;' + CLOAK_NOISE + 'void main() {').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (clPiece(vCl) < clThr(uCloak)) discard;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float pink = smoothstep(0.55, 0.85, min(emissiveColor.r, emissiveColor.b) - emissiveColor.g); // rosa/magenta ger högt, mörklila skrov ger ~0
      totalEmissiveRadiance = pink * (min(emissiveColor.r, emissiveColor.b) * 1.6 + 0.4) * vec3(1.0, 0.16, 0.95);`);
  };
  m.customProgramCacheKey = () => 'phantom4glod';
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
