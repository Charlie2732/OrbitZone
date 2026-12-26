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
/** Valfria slingor genom en byggnad (Project Phantom): rak väg x = ±gx genom byggnaden, cirkelbågar (rho) ut till rondellen (R) och rondellen tillbaka. Höger slinga kör fram → bak, vänster bak → fram. */
export interface TrafficLoop { gx: number; rho: number; R: number; cx: number; cz: number; a0: number; cars: number; speed: number; lift: number; /** Dev-provläget &mall=1: slingans bilar kör i stället runt rondellen i innerfältet med den här radien (moturs som övrig rondelltrafik), inte genom byggnaden. */ lane?: number }
export const TRAFFIC_CAR_LEN = 0.55; // avstånd mellan fram- och bakljus (enheter)
const PEAK_FRONT = 0.74, PEAK_REAR = 0.52; // under bloomtröskeln (0,8): ingen blomning

export interface CityTraffic { mesh: THREE.InstancedMesh; phase: THREE.IUniform; update(time: number): void; dispose(): void }

/** Fordonens startvinklar i ett körfält: jämnt utspridda med slumpad förskjutning (seedad, samma varje gång), aldrig närmare än ca en tredjedel av luckan. */
export function laneAngles(cars: number, seed: number): number[] {
  let s = seed >>> 0;
  const rnd = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out: number[] = [];
  for (let i = 0; i < cars; i++) out.push(((i + (rnd() - 0.5) * 0.66) / cars) * TAU);
  return out;
}

/** lanes: två körfält (standard) eller fyra (provläget &stadtrafik=1). rear: bakljusets färg (standard dämpad bärnsten). len: avståndet mellan fram- och bakljus. */
export function makeCityTraffic(lanes: readonly TrafficLane[] = TRAFFIC_LANES, loop?: TrafficLoop, rear = 'vec3(1.0, 0.56, 0.14)', len = TRAFFIC_CAR_LEN): CityTraffic {
  const four = lanes.length > 2, nl = lanes.length;
  const count = (lanes.reduce((n, l) => n + l.cars, 0) + (loop ? loop.cars * 2 : 0)) * 2; // två ljus per fordon
  const L1 = loop ? 2 * loop.cz : 0, L2 = loop ? loop.rho * (Math.PI - loop.a0) : 0, L3 = loop ? loop.R * 2 * loop.a0 : 0, LL = L1 + 2 * L2 + L3; // slingans delar: rakt genom byggnaden, båge, rondell, båge
  const data = new Float32Array(count * 4); // radie, startvinkel, körfält, sort (0 fram, 1 bak)
  let k = 0;
  lanes.forEach((l, li) => {
    for (const a of laneAngles(l.cars, 71 + li * 13)) for (let kind = 0; kind < 2; kind++) {
      data[k++] = l.r; data[k++] = a - (kind * Math.sign(l.speed) * len) / l.r; data[k++] = li; data[k++] = kind;
    }
  });
  if (loop) for (let side = 0; side < 2; side++) for (const a of laneAngles(loop.cars, 131 + side * 17)) for (let kind = 0; kind < 2; kind++) {
    data[k++] = 0; data[k++] = (a / TAU) * LL + kind * (side === 0 ? -1 : 1) * TRAFFIC_CAR_LEN; data[k++] = nl + side; data[k++] = kind; }
  const f = (v: number): string => v.toFixed(4);
  const loopGl = loop ? `
      vec3 loopPos(float d, float sx) { // läge (x, z) längs slingan och lyft över hangargolvet
        if (d < ${f(L1)}) { float z = ${f(loop.cz)} - d; return vec3(${f(loop.gx)} * sx, z, 1.0 - smoothstep(6.3, 8.3, abs(z))); }
        d -= ${f(L1)}; if (d < ${f(L2)}) { float a = 3.14159265 + d / ${f(loop.rho)}; return vec3((${f(loop.cx)} + ${f(loop.rho)} * cos(a)) * sx, -${f(loop.cz)} + ${f(loop.rho)} * sin(a), 0.0); }
        d -= ${f(L2)}; if (d < ${f(L3)}) { float a = -${f(loop.a0)} + d / ${f(loop.R)}; return vec3(${f(loop.R)} * cos(a) * sx, ${f(loop.R)} * sin(a), 0.0); }
        d -= ${f(L3)}; float a = ${f(loop.a0)} + d / ${f(loop.rho)}; return vec3((${f(loop.cx)} + ${f(loop.rho)} * cos(a)) * sx, ${f(loop.cz)} + ${f(loop.rho)} * sin(a), 0.0); }` : '';
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aCar', new THREE.InstancedBufferAttribute(data, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPhase: { value: four ? new THREE.Vector4() : new THREE.Vector2() }, uLoop: { value: 0 }, uY: { value: CITY_BASE_Y - 0.22 + 0.07 } },
    vertexShader: `attribute vec4 aCar; uniform ${four ? 'vec4' : 'vec2'} uPhase; uniform float uY; uniform float uLoop; varying vec2 vUv; varying float vKind;${loopGl}
      void main() {
        float a = aCar.y + ${four ? 'uPhase[int(min(aCar.z, 3.0))]' : '(aCar.z < 0.5 ? uPhase.x : uPhase.y)'};
        vec3 wp = vec3(cos(a) * aCar.x, uY, sin(a) * aCar.x);${loop ? ` if (aCar.z > ${(nl - 0.5).toFixed(1)}) { float sx = aCar.z < ${(nl + 0.5).toFixed(1)} ? 1.0 : -1.0; vec3 lp = loopPos(mod(aCar.y + uLoop * sx, ${f(LL)}), sx); wp = vec3(lp.x, uY + lp.z * ${f(loop.lift)}, lp.y); }` : ''}
        vec4 mv = viewMatrix * modelMatrix * vec4(wp, 1.0); // modelMatrix: trafiken vrids med stadsringen
        float size = (aCar.w < 0.5 ? 0.36 : 0.3) + -mv.z * 0.004; // växer lite med avståndet: inget flimmer
        mv.xy += position.xy * size;
        vUv = position.xy * 2.0; vKind = aCar.w;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec2 vUv; varying float vKind;
      void main() {
        float g = exp(-dot(vUv, vUv) * 4.5) - 0.011; // mjuk punkt som når noll före fyrkantens kant
        if (g <= 0.0) discard;
        vec3 c = vKind < 0.5 ? vec3(0.92, 0.96, 1.0) * ${PEAK_FRONT.toFixed(2)} : ${rear} * ${PEAK_REAR.toFixed(2)};
        gl_FragColor = vec4(c * g, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false; // lägena räknas i shadern
  mesh.matrixAutoUpdate = false;
  return {
    mesh, phase: mat.uniforms.uPhase,
    update(time: number): void { const p = mat.uniforms.uPhase.value as THREE.Vector4; for (let i = 0; i < nl; i++) p.setComponent(i, (time * lanes[i].speed / lanes[i].r) % TAU); if (loop) mat.uniforms.uLoop.value = (time * loop.speed) % LL; }, // fasen hålls inom ett varv: samma precision hur länge spelet än körs
    dispose(): void { geo.dispose(); mat.dispose(); },
  };
}
