// Skeppsmodellen från public/models/klinga.glb. Laddas en gång och ritas som en vanlig mesh
// (inte som voxlar). Nosen pekar längs +x i den färdiga gruppen, precis som i voxelskeppen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Rotation som lägger modellens nos längs +x, uppåt längs +y (radianer, Euler XYZ). Hittas genom att titta på modellen. */
export const MODEL_ROT: [number, number, number] = [0, Math.PI, 0];
/** Motorerna i den färdiga gruppen, som andel av skeppets längd (x) och bredd (z) från mitten. */
export const MODEL_ENGINES: { x: number; y: number; z: number }[] = [];

/**
 * Laddar modellen, vrider den rätt, centrerar den och skalar så att längden (x) blir `length` världsenheter.
 * Returnerar en grupp med origo i skeppets mitt.
 */
export async function loadShipModel(url: string, length: number): Promise<THREE.Group> {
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
  pivot.add(wrap);
  pivot.userData.size = size.clone().multiplyScalar(k); // x = längd, y = höjd, z = spännvidd
  return pivot;
}
