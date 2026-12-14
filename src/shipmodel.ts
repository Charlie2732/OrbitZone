// Skeppsmodellen från public/models/klinga.glb. Laddas en gång och ritas som en vanlig mesh
// (inte som voxlar). Nosen pekar längs +x i den färdiga gruppen, precis som i voxelskeppen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Rotation som lägger modellens nos längs +x, uppåt längs +y (radianer, Euler XYZ). Hittas genom att titta på modellen. */
export const MODEL_ROT: [number, number, number] = [0, Math.PI, 0];
/** Spelarskeppets modell. ?skepp=2 väljer skepp2.glb och ?skepp=3 Raptor (x09.glb) (bara utseendet: samma rörelse, vapen och storlek som Klinga). */
export type ShipModelId = 'klinga' | 'skepp2' | 'jakt';
/**
 * Per modell: fil, motorernas avstånd ut från mitten som andel av längden (uppmätt på modellens akter) och om de gröna
 * neonlinjerna i texturen ska glöda. Båda ligger med nosen längs -x i filen, så MODEL_ROT gäller båda.
 */
export const SHIP_MODELS: Record<ShipModelId, { file: string; engineSide: number; neon: boolean; blue?: boolean; engineY?: number; light?: boolean; flameSize?: number; magenta?: boolean; energy?: boolean; tilt?: number }> = {
  // Phantom = phantom3.glb (klinga.glb ligger kvar som reserv): nosen längs -x som de andra. Två motorkapslar bak på z = ±0,162 av längden; ingen motorlåga utan ett rosa energisken (energy).
  klinga: { file: 'phantom3.glb', engineSide: 0.162, engineY: -0.01, neon: false, magenta: true, energy: true },
  skepp2: { file: 'skepp2.glb', engineSide: 0.104, neon: true }, // motorerna på z = ±0,198 av längden 1,905
  // jakt = Raptor, modellen x09.glb: nosen längs -x; två runda utblås på z = ±0,144 och y = −0,082, radie 0,06 (längden 1,903, uppmätt på användarens bakifrånbild, spännvidd 1,605); blå motorlåga som är lika tjock som utblåset, ljusa detaljer i texturen glöder
  jakt: { file: 'x09.glb', engineSide: 0.0757, engineY: -0.043, neon: false, blue: true, light: true, flameSize: 0.65 },
};

/**
 * Phantom (phantom3.glb): de rosa och magenta områdena i texturen (linjer, kärna, motorkapslar) lyser starkt så att bloom tar dem.
 * Det mörklila skrovet lyser inte. Samma funktion används av spelet och av skriptet som tar startsidans bilder.
 */
/** Phantoms osynlighet: hur mycket av skrovet som löst upp sig (0 = helt, 1 = borta) och en klocka till vågmönstret. Sätts av render.ts. */
export const phantomCloak = { uCloak: { value: 0 }, uCT: { value: 0 } };

export function glowMagenta(m: THREE.MeshStandardMaterial): void {
  m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1;
  m.color.setScalar(0.5); m.metalnessMap = null; m.roughnessMap = null; m.metalness = 0; m.roughness = 0.85; // mörkt lila skrov utan vita reflexer; det som lyser kommer från emissive och påverkas inte
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCloak = phantomCloak.uCloak; shader.uniforms.uCT = phantomCloak.uCT;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vCl;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCl = position;');
    // osynligheten: skrovet löses upp i vågiga band (både när det försvinner och när det kommer tillbaka)
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'varying vec3 vCl; uniform float uCloak, uCT;\nvoid main() {').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (0.5 + 0.25 * sin(vCl.x * 14.0 + uCT * 9.0) + 0.25 * sin(vCl.y * 22.0 - vCl.z * 9.0 - uCT * 7.0) < uCloak * 1.2 - 0.1) discard;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float pink = smoothstep(0.55, 0.85, min(emissiveColor.r, emissiveColor.b) - emissiveColor.g); // rosa/magenta ger högt, mörklila skrov ger ~0
      totalEmissiveRadiance = pink * (min(emissiveColor.r, emissiveColor.b) * 1.6 + 0.4) * vec3(1.0, 0.16, 0.95);`);
  };
  m.customProgramCacheKey = () => 'phantom3glod';
}

/** Motorerna i den färdiga gruppen, som andel av skeppets längd (x) och bredd (z) från mitten. */
export const MODEL_ENGINES: { x: number; y: number; z: number }[] = [];

/**
 * Laddar modellen, vrider den rätt, centrerar den och skalar så att längden (x) blir `length` världsenheter.
 * Returnerar en grupp med origo i skeppets mitt.
 */
export async function loadShipModel(url: string, length: number, tilt = 0): Promise<THREE.Group> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const inner = gltf.scene;
  inner.rotation.set(...MODEL_ROT);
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
