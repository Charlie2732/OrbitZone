// Öknen på bana 2: sanddyner i botten av cylindern, klippor (Meshy-modell), solnedgångshimmel och sand som blåser.
// Solen följer med kameran, så ljus och skuggor beräknas "längs banan": samma håll var du än är.
// rockLayout() och duneHeight() är bara räkning (går att testa); makeDesert() ritar.
import * as THREE from 'three';
import { loadInstancedModel } from './shipmodel';
import { angleDiff } from './world';
import { CITY_BASE_Y } from './city';

export interface Rock {
  theta: number; radius: number;
  size: number; // 0.5–1.5 av grundstorleken
  turn: number; // vridning runt egen axel
  tint: [number, number, number];
}

export const ROCK_COUNT = 16;
export const ROCK_BASE = 4.8; // klippans bredd vid 100 %

function seeded(seed: number): () => number {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

/** Klipporna står jämnt runt banan med lite slump, strax innanför flygbanan så att skeppet passerar framför dem. */
export function rockLayout(radius: number): Rock[] {
  const rnd = seeded(23);
  const tints: [number, number, number][] = [[1, 0.72, 0.5], [1, 0.58, 0.38], [0.85, 0.5, 0.42], [1, 0.82, 0.62], [0.72, 0.46, 0.34]];
  return Array.from({ length: ROCK_COUNT }, (_, i) => ({
    theta: ((i + (rnd() - 0.5) * 0.7) / ROCK_COUNT) * Math.PI * 2,
    radius: radius - 1.5 - rnd() * 4.5,
    size: 0.5 + rnd(),
    turn: rnd() * Math.PI * 2,
    tint: tints[(i + Math.floor(rnd() * 2)) % tints.length],
  }));
}

/** Sandens höjd över botten vid (theta, avstånd från mitten). Alltid under flyghöjden. */
export function duneHeight(theta: number, r: number, radius: number): number {
  const a = Math.sin(theta * 13 + r * 0.32 + Math.sin(theta * 5) * 2.4 + Math.sin(r * 0.21 + theta * 3) * 1.5);
  const b = Math.sin(theta * 29 - r * 0.6 + 1.7);
  const crest = Math.pow(1 - Math.sqrt(a * a + 0.04) / 1.02, 1.3); // mjuka dynkammar
  const out = Math.max(0, r - radius) / 2.5; // sluttar av utanför banan, så kanten inte skymmer
  const near = Math.min(1, Math.max(0.25, (r - radius * 0.35) / (radius * 0.5)));
  return Math.max(0, (crest * 1.7 + b * 0.25 + 0.35) * near * (1 - Math.min(1, out)));
}

function makeSand(radius: number, rocks: Rock[]): THREE.Mesh {
  const AROUND = 720, ACROSS = 48, inner = 0, outer = radius + 2.5;
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const low = new THREE.Color(0x4a1c10), mid = new THREE.Color(0xa8481a), high = new THREE.Color(0xd9a066);
  const c = new THREE.Color();
  for (let j = 0; j <= ACROSS; j++) {
    const f = j / ACROSS;
    const r = inner + (outer - inner) * (1 - (1 - f) * (1 - f)); // tätare rutor ute vid banan
    for (let i = 0; i <= AROUND; i++) {
      const th = (i / AROUND) * Math.PI * 2;
      const h = duneHeight(th, r, radius);
      pos.push(r * Math.sin(th), CITY_BASE_Y + h, r * Math.cos(th));
      const t = Math.min(1, h / 2);
      if (t < 0.5) c.lerpColors(low, mid, t * 2); else c.lerpColors(mid, high, t * 2 - 1);
      // Solen står lågt till vänster: sluttningen mot den lyser, den andra ligger i skugga.
      const slope = (h - duneHeight(th - 0.008, r, radius)) / 0.4;
      let light = Math.min(1.35, Math.max(0.45, 0.9 + slope * 0.9));
      // Långa skuggor från klipporna, åt höger och framåt (bort från solen).
      for (const k of rocks) {
        const w = k.size * ROCK_BASE;
        const forward = r - k.radius;
        const along = angleDiff(th, k.theta) * r - forward * 0.9;
        if (forward > -w * 0.4 && forward < w * 2.6 && Math.abs(along) < w * 0.55) {
          const edge = Math.min(1, (w * 0.55 - Math.abs(along)) / (w * 0.2));
          light *= 1 - 0.55 * edge * Math.min(1, 1.4 - forward / (w * 2.6));
        }
      }
      const depth = 0.3 + 0.55 * Math.min(1, r / radius);
      col.push(c.r * light * depth, c.g * light * depth, c.b * light * depth);
    }
  }
  for (let j = 0; j < ACROSS; j++) {
    for (let i = 0; i < AROUND; i++) {
      const a = j * (AROUND + 1) + i, b = a + AROUND + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

/** Himlen: orange vid horisonten, lila uppåt, en stor låg sol och dallrande värmedis. Följer kameran. */
function makeSky(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: new THREE.Vector3(0, 0, -1) }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uSun; uniform float uTime; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y + sin(d.x * 90.0 + uTime * 2.0) * sin(d.z * 70.0 - uTime * 1.3) * 0.004 * exp(-abs(d.y) * 14.0);
        vec3 col = mix(vec3(0.85, 0.27, 0.04), vec3(0.42, 0.07, 0.13), smoothstep(0.0, 0.14, h));
        col = mix(col, vec3(0.09, 0.025, 0.18), smoothstep(0.1, 0.34, h));
        col = mix(col, vec3(0.012, 0.006, 0.045), smoothstep(0.3, 0.8, h));
        col = mix(col, vec3(0.22, 0.06, 0.025), smoothstep(0.0, -0.25, h));
        float s = distance(d, uSun);
        float disc = 1.0 - smoothstep(0.085, 0.09, s);
        disc *= 1.0 - step(h, uSun.y - 0.02) * step(0.55, fract((uSun.y - h) * 75.0)); // disiga ränder nedtill
        col += vec3(0.9, 0.35, 0.08) * exp(-s * 7.0) * 0.55;
        col = mix(col, mix(vec3(1.0, 0.3, 0.06), vec3(1.0, 0.8, 0.35), clamp((h - uSun.y) * 9.0 + 0.5, 0.0, 1.0)), disc);
        col += vec3(0.55, 0.2, 0.06) * exp(-abs(h) * 28.0) * 0.35; // värmedis längs horisonten
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), mat);
  sky.renderOrder = -1;
  return sky;
}

/** Sandkorn som blåser längs banan. All rörelse sker i grafikkortet. */
function makeBlowingSand(radius: number, count: number): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const rnd = seeded(41);
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set([rnd() * Math.PI * 2, radius - 6 + rnd() * 9, rnd() * rnd() * 7, rnd()], i * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aGrain', new THREE.BufferAttribute(data, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute vec4 aGrain; uniform float uTime; varying float vA;
      void main() {
        float th = aGrain.x + uTime * (0.05 + aGrain.w * 0.09);
        float y = ${CITY_BASE_Y.toFixed(2)} + 0.6 + aGrain.z + sin(uTime * (1.0 + aGrain.w) + aGrain.x * 20.0) * 0.5;
        vec4 mv = modelViewMatrix * vec4(aGrain.y * sin(th), y, aGrain.y * cos(th), 1.0);
        vA = (0.25 + 0.4 * aGrain.w) * (1.0 - aGrain.z / 9.0);
        gl_PointSize = clamp((50.0 + 70.0 * aGrain.w) / -mv.z, 1.0, 5.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(1.0, 0.68, 0.38, vA * (1.0 - d * 1.6)); }',
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

function loadRocks(rocks: Rock[], radius: number, group: THREE.Group): void {
  loadInstancedModel(import.meta.env.BASE_URL + 'models/klippa.glb').then(({ geometry, material }) => {
    const m = material as THREE.MeshStandardMaterial;
    if (m.isMeshStandardMaterial) { m.metalness = 0; m.roughness = 1; m.envMapIntensity = 0.35; }
    geometry.computeBoundingBox();
    const bottom = geometry.boundingBox!.min.y;
    const mesh = new THREE.InstancedMesh(geometry, material, rocks.length);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    rocks.forEach((k, i) => {
      const w = k.size * ROCK_BASE;
      const ground = CITY_BASE_Y + duneHeight(k.theta, k.radius, radius) * 0.5; // lite nedsjunken i sanden
      q.setFromAxisAngle(up, k.turn);
      p.set(k.radius * Math.sin(k.theta), ground - bottom * w * 0.85, k.radius * Math.cos(k.theta));
      mesh.setMatrixAt(i, mat.compose(p, q, s.setScalar(w)));
      mesh.setColorAt(i, c.setRGB(...k.tint));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }).catch((e) => console.warn('Klippmodellen gick inte att ladda', e));
}

export interface Desert {
  group: THREE.Group;
  update(time: number, camTheta: number, camera: THREE.Vector3): void;
}

export function makeDesert(radius: number, grains: number): Desert {
  const rocks = rockLayout(radius);
  const group = new THREE.Group();
  const sky = makeSky(), blowing = makeBlowingSand(radius, grains);
  group.add(sky, makeSand(radius, rocks), blowing);
  loadRocks(rocks, radius, group);
  return {
    group,
    update(time, camTheta, camera) {
      sky.position.copy(camera);
      // solen står lågt bakom banan, lite till vänster, och svajar svagt när du flyger runt
      const a = camTheta + Math.PI - 0.32 + Math.sin(camTheta) * 0.1;
      sky.material.uniforms.uSun.value.set(Math.sin(a), 0.045, Math.cos(a)).normalize();
      sky.material.uniforms.uTime.value = time;
      blowing.material.uniforms.uTime.value = time;
    },
  };
}
