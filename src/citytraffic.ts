// Living City (bana 1, PC): diskret marktrafik på den inre ringvägen. EN InstancedMesh (en draw call), inga ljuskällor, skuggor, texturer eller fysik.
// Varje instans är ett litet kameravänt ljus (vitt framljus eller dämpat bärnstensfärgat bakljus). Rörelsen räknas i vertexshadern ur en fasuniform per körfält;
// på CPU uppdateras bara den uniformen (inga fordonsobjekt). Markshadern är orörd. Dev: &trafik=0 stänger av (jämförelse).
import * as THREE from 'three';
import { CITY_BASE_Y } from './city';

const TAU = Math.PI * 2;
/** Körfälten på den inre ringen (r 41 ± 1,15): radie, fart (enheter/s, tecknet = riktning) och antal fordon. */
export const TRAFFIC_LANES = [
  { r: 40.45, speed: 4.6, cars: 16 },
  { r: 41.55, speed: -5.4, cars: 16 },
] as const;
export interface TrafficLane { r: number; speed: number; cars: number }
export const TRAFFIC_CAR_LEN = 0.55; // avstånd mellan fram- och bakljus (enheter)
const PEAK_FRONT = 0.74, PEAK_REAR = 0.52; // under bloomtröskeln (0,8): ingen blomning

export interface CityTraffic { mesh: THREE.InstancedMesh; update(time: number): void; dispose(): void }

/** Fordonens startvinklar i ett körfält: jämnt utspridda med slumpad förskjutning (seedad, samma varje gång), aldrig närmare än ca en tredjedel av luckan. */
export function laneAngles(cars: number, seed: number): number[] {
  let s = seed >>> 0;
  const rnd = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out: number[] = [];
  for (let i = 0; i < cars; i++) out.push(((i + (rnd() - 0.5) * 0.66) / cars) * TAU);
  return out;
}

export function makeCityTraffic(lanes: readonly TrafficLane[] = TRAFFIC_LANES): CityTraffic {
  const count = lanes.reduce((n, l) => n + l.cars, 0) * 2; // två ljus per fordon
  const data = new Float32Array(count * 4); // radie, startvinkel, körfält, sort (0 fram, 1 bak)
  let k = 0;
  lanes.forEach((l, li) => {
    for (const a of laneAngles(l.cars, 71 + li * 13)) for (let kind = 0; kind < 2; kind++) {
      data[k++] = l.r; data[k++] = a - (kind * Math.sign(l.speed) * TRAFFIC_CAR_LEN) / l.r; data[k++] = li; data[k++] = kind;
    }
  });
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aCar', new THREE.InstancedBufferAttribute(data, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPhase: { value: new THREE.Vector2() }, uY: { value: CITY_BASE_Y - 0.22 + 0.07 } },
    vertexShader: `attribute vec4 aCar; uniform vec2 uPhase; uniform float uY; varying vec2 vUv; varying float vKind;
      void main() {
        float a = aCar.y + (aCar.z < 0.5 ? uPhase.x : uPhase.y);
        vec4 mv = viewMatrix * modelMatrix * vec4(cos(a) * aCar.x, uY, sin(a) * aCar.x, 1.0); // modelMatrix: trafiken vrids med stadsringen
        float size = (aCar.w < 0.5 ? 0.36 : 0.3) + -mv.z * 0.004; // växer lite med avståndet: inget flimmer
        mv.xy += position.xy * size;
        vUv = position.xy * 2.0; vKind = aCar.w;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec2 vUv; varying float vKind;
      void main() {
        float g = exp(-dot(vUv, vUv) * 4.5) - 0.011; // mjuk punkt som når noll före fyrkantens kant
        if (g <= 0.0) discard;
        vec3 c = vKind < 0.5 ? vec3(0.92, 0.96, 1.0) * ${PEAK_FRONT.toFixed(2)} : vec3(1.0, 0.56, 0.14) * ${PEAK_REAR.toFixed(2)};
        gl_FragColor = vec4(c * g, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false; // lägena räknas i shadern
  mesh.matrixAutoUpdate = false;
  const w0 = lanes[0].speed / lanes[0].r, w1 = lanes[1].speed / lanes[1].r;
  return {
    mesh,
    update(time: number): void { const p = mat.uniforms.uPhase.value as THREE.Vector2; p.x = (time * w0) % TAU; p.y = (time * w1) % TAU; }, // fasen hålls inom ett varv: samma precision hur länge spelet än körs
    dispose(): void { geo.dispose(); mat.dispose(); },
  };
}
