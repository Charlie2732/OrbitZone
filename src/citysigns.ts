// Living City (bana 1, PC): företagsskyltar på metropolens fasader. EN InstancedMesh, ETT material, EN texturatlas (public/textures/neon_city_sign_atlas.png:
// fyra lika breda kolumner VANTA, NOVA, AERION, NEXUS), en draw call. Ogenomskinlig ritning med alphaTest (ingen blandning), ingen animation, inga ljuskällor
// eller skuggor och ingen uppdatering per bildruta. Byggnadernas geometri och shader är orörda: skyltarna fästs efter planens data (planMetropolis).
// Dev: &holo=0 stänger av (jämförelse).
import * as THREE from 'three';
import { METRO_BASE_Y, type Building } from './citymetro';

const TAU = Math.PI * 2;
export const SIGN_COUNT = 8, SIGN_COLUMNS = 4;
export const SIGN_ASPECT = 4; // en kolumn i atlasen är 256 x 1024: höjd = 4 x bredd
const SIGN_WIDTH = 0.8; // skyltens bredd som andel av fasadens (fotens) bredd
const SIGN_GAIN = 0.78; // texturens vita bokstäver hålls under bloomtröskeln (0,8): ingen extra glöd
const angDist = (a: number, b: number): number => Math.abs(((a - b + Math.PI * 3) % TAU) - Math.PI);

/** Skyltar sätts på smala torn (modell 0, jämn fasad) i främre och mellersta raden som är höga nog för en hel skylt. */
export const signOk = (b: Building): boolean => b.model === 0 && b.row <= 1 && b.height >= 2.6;
/** Ett hus per riktning, jämnt runt ringen, med förtur för bredare torn i närheten (större skylt, tydligare bokstäver); samma resultat varje gång och inget hus två gånger. */
export function pickSignBuildings(plan: Building[], count = SIGN_COUNT): number[] {
  const out: number[] = [], taken = new Set<number>();
  for (let k = 0; k < count; k++) {
    const target = ((k + 0.5) / count) * TAU;
    let best = -1, bestD = 1e9;
    plan.forEach((b, i) => { if (taken.has(i) || !signOk(b)) return; const d = angDist(b.theta, target) - 0.5 * b.foot; if (d < bestD) { bestD = d; best = i; } });
    if (best >= 0) { out.push(best); taken.add(best); }
  }
  return out;
}
/** Skyltens halva bredd och höjd på ett hus: 80 % av fasadens bredd, atlasens proportioner, aldrig högre än 72 % av huset. */
let signCap = Infinity;
/** Dev (kvartersprovläget): tak för skyltens halva bredd. Utan anrop är storleken exakt som förut. */
export function setSignCap(hw: number): void { signCap = hw; }
export function signSize(b: Building): { hw: number; hh: number } {
  const hw = Math.min(b.foot * SIGN_WIDTH * 0.5, (b.height * 0.72 * 0.5) / SIGN_ASPECT, signCap);
  return { hw, hh: hw * SIGN_ASPECT };
}

export interface CitySigns { mesh: THREE.InstancedMesh; count: number; dispose(): void }

export function makeCitySigns(plan: Building[], maxAnisotropy: number): CitySigns {
  const picks = pickSignBuildings(plan), count = picks.length;
  const pos = new Float32Array(count * 3), axis = new Float32Array(count * 4), col = new Float32Array(count);
  picks.forEach((bi, k) => {
    const b = plan[bi], sx = Math.sin(b.theta), cz = Math.cos(b.theta), { hw, hh } = signSize(b), out = b.foot / 2 + 0.03; // tätt utanför fasaden (utåt mot kameran): ingen z-kamp
    pos.set([sx * (b.radius + out), METRO_BASE_Y + b.height * 0.46, cz * (b.radius + out)], k * 3);
    axis.set([cz, -sx, hw, hh], k * 4); // tangent längs fasaden, halv bredd och halv höjd
    col[k] = k % SIGN_COLUMNS;
  });
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 3));
  geo.setAttribute('aAxis', new THREE.InstancedBufferAttribute(axis, 4));
  geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 1));
  const tex = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'textures/neon_city_sign_atlas.png', () => { mesh.visible = true; }); // visas först när atlasen är laddad
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, maxAnisotropy); tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex } },
    vertexShader: `attribute vec3 aPos; attribute vec4 aAxis; attribute float aCol; varying vec2 vUv;
      void main() {
        vec3 w = aPos + vec3(aAxis.x, 0.0, aAxis.y) * (position.x * 2.0 * aAxis.z) + vec3(0.0, position.y * 2.0 * aAxis.w, 0.0);
        vUv = vec2((aCol + uv.x) / ${SIGN_COLUMNS.toFixed(1)}, uv.y);
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(w, 1.0); // modelMatrix: skyltarna vrids med stadsringen
      }`,
    fragmentShader: `uniform sampler2D uMap; varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.5) discard; // alphaTest: ogenomskinlig skylt, ingen blandning
        gl_FragColor = vec4(t.rgb * ${SIGN_GAIN.toFixed(2)}, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
  return { mesh, count, dispose(): void { geo.dispose(); mat.dispose(); tex.dispose(); } };
}
