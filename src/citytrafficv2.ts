// Horizon Bay – Realistic City Traffic (dev-provläget &stadtrafik=1): trafik på både ringvägen och yttervägen, med bilkarosser till ljusen.
// Karosserna är stadsmiljöns befintliga bilmodeller som instansierade nät (ett ritanrop per modell). Läget räknas i vertexshadern ur samma fasuniform som ljusen: ingen fysik, inga ljuskällor, inget arbete per bil på CPU.
import * as THREE from 'three';
import { CITY_BASE_Y } from './city';
import { laneAngles, type CityTraffic, type TrafficLane } from './citytraffic';

/** Körfält: ringvägen (mitt 41) och yttervägen (mitt 50,7). Högertrafik: positiv fart (medurs sett uppifrån) i det inre körfältet, negativ i det yttre. Fart i enheter/s. */
export const TRAFFIC_LANES_V2: readonly TrafficLane[] = [
  { r: 40.45, speed: 4.6, cars: 16 },
  { r: 41.55, speed: -5.4, cars: 16 },
  { r: 50.25, speed: 5.9, cars: 22 },
  { r: 51.15, speed: -5.2, cars: 20 },
];
export const CAR_SCALE = 1.45, CAR_LEN_V2 = 0.5 * CAR_SCALE; // karossens längd = avståndet mellan fram- och bakljus
export const REAR_RED = 'vec3(1.0, 0.07, 0.05)';
const SEEDS = [71, 84, 97, 110]; // samma frön som ljusens körfält (71 + 13 × körfält)
const TINTS = [[0.5, 0.52, 0.56], [0.05, 0.055, 0.07], [0.62, 0.62, 0.6], [0.3, 0.05, 0.06], [0.06, 0.12, 0.3], [0.2, 0.22, 0.25], [0.42, 0.36, 0.26], [0.07, 0.2, 0.2]];

/** Varje bils mittvinkel, körfält och modell. Ren beräkning (testbar). */
export function planBodies(lanes: readonly TrafficLane[], models: number): { lane: number; a: number; model: number; tint: number }[] {
  const out: { lane: number; a: number; model: number; tint: number }[] = []; let n = 0;
  lanes.forEach((l, li) => { for (const a of laneAngles(l.cars, SEEDS[li])) { out.push({ lane: li, a: a - Math.sign(l.speed) * CAR_LEN_V2 / 2 / l.r, model: (n * 7 + li) % 3 === 0 ? 1 % models : 0, tint: (n * 5 + li * 3) % TINTS.length }); n++; } });
  return out;
}

/** Lägger karosser till trafiken. geos: en geometri per bilmodell (fronten mot +x, längd ca 0,5). Returnerar antal trianglar. */
export function addTrafficBodies(traffic: CityTraffic, lanes: readonly TrafficLane[], geos: THREE.BufferGeometry[]): number {
  const plan = planBodies(lanes, geos.length); let tri = 0;
  const mat = new THREE.ShaderMaterial({ fog: false, uniforms: { uPhase: traffic.phase, uDir: { value: new THREE.Vector4(...lanes.map((l) => Math.sign(l.speed))) }, uY: { value: CITY_BASE_Y - 0.22 + 0.012 } },
    vertexShader: `attribute vec3 color; attribute vec2 aFlag; attribute vec3 aCar; attribute vec3 aTint; uniform vec4 uPhase; uniform vec4 uDir; uniform float uY; varying vec3 vC;
      void main() { int li = int(aCar.z); float a = aCar.y + uPhase[li]; vec2 rad = vec2(cos(a), sin(a)), t = vec2(-rad.y, rad.x) * uDir[li], s = vec2(-t.y, t.x);
        vec3 n = vec3(t.x * normal.x + s.x * normal.z, normal.y, t.y * normal.x + s.y * normal.z); float l = 0.42 + 0.58 * max(dot(n, vec3(0.31, 0.86, 0.4)), 0.0) + 0.1 * max(n.y, 0.0); vC = mix(color, color * aTint, aFlag.x) * l;
        vec3 p = position * ${CAR_SCALE.toFixed(2)}; vec2 xz = rad * aCar.x + t * p.x + s * p.z;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(xz.x, uY + p.y, xz.y, 1.0); }`,
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' });
  geos.forEach((g, m) => { const list = plan.filter((c) => c.model === m); if (!list.length) return;
    const car = new Float32Array(list.length * 3), tint = new Float32Array(list.length * 3); list.forEach((c, k) => { car.set([lanes[c.lane].r, c.a, c.lane], k * 3); tint.set(TINTS[c.tint], k * 3); });
    g.setAttribute('aCar', new THREE.InstancedBufferAttribute(car, 3)); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    const im = new THREE.InstancedMesh(g, mat, list.length); im.frustumCulled = false; im.matrixAutoUpdate = false; im.name = 'cityTrafficCars' + m; traffic.mesh.add(im); tri += list.length * g.getAttribute('position').count / 3; });
  return tri;
}
