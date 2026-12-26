// Horizon Bay – Connected Traffic Network (dev-provläget &stadtrafik=2): ritar trafiken. Samma tre ritanrop som &stadtrafik=1 (ljus + två bilmodeller).
// Lägena räknas på processorn (84 fordon, några tiotal flyttal per bildruta) och skrivs till instansattributen: nätverkets bilar ur TrafficNet, övriga körfält och slingorna genom Project Phantom ur tiden.
import * as THREE from 'three';
import { CITY_BASE_Y } from './city';
import { laneAngles, TRAFFIC_CAR_LEN, type CityTraffic, type TrafficLoop } from './citytraffic';
import { TRAFFIC_LANES_V2, CAR_SCALE, CAR_LEN_V2, REAR_RED } from './citytrafficv2';
import { TrafficNet, NET } from './citytrafficnet';

const TAU = Math.PI * 2, TINTS = [[0.5, 0.52, 0.56], [0.05, 0.055, 0.07], [0.62, 0.62, 0.6], [0.3, 0.05, 0.06], [0.06, 0.12, 0.3], [0.2, 0.22, 0.25], [0.42, 0.36, 0.26], [0.07, 0.2, 0.2]];

/** fleet (dev-provläget &fordon=1): fem modeller med egen längd; kräver trafiknätet med huvudinfarten (54 bilar i nätet, 20 på yttervägens ytterfält). */
export interface FleetIn { geos: THREE.BufferGeometry[]; net: number[]; fixed: number[]; angles: number[]; len: readonly number[]; tints: number[][][] }
export function makeConnectedTraffic(geos0: THREE.BufferGeometry[], loop: TrafficLoop, fleet0?: FleetIn): CityTraffic & { triangles: number } {
  const fleet = fleet0 && loop.lane !== undefined ? fleet0 : undefined, geos = fleet ? fleet.geos : geos0;
  const mallNet = loop.lane !== undefined, half = (li: number): number[] => { const l = TRAFFIC_LANES_V2[li]; return laneAngles(l.cars, 71 + li * 13).map((a) => a - Math.sign(l.speed) * CAR_LEN_V2 / 2 / l.r); };
  const net = new TrafficNet(laneAngles(TRAFFIC_LANES_V2[0].cars, 71), mallNet, mallNet ? [half(1), half(2)] : undefined); // &mall=1: även ringens ytterfält och yttervägens innerfält ingår i nätet (samma bilar, samma startlägen) // &mall=1 (loop.lane satt): huvudinfarten ingår i nätet
  const fixed: { r: number; w: number; a: number }[] = []; // körfält utan anslutningar: ringens yttre körfält och yttervägen
  (mallNet ? [3] : [1, 2, 3]).forEach((li) => { const l = TRAFFIC_LANES_V2[li]; const as = fleet ? fleet.angles : laneAngles(l.cars, 71 + li * 13).map((a) => a - Math.sign(l.speed) * CAR_LEN_V2 / 2 / l.r); for (const a of as) fixed.push({ r: l.r, w: l.speed / l.r, a }); });
  const nBody = net.cars.length + fixed.length, loops: { d: number; sx: number }[] = [];
  const L1 = 2 * loop.cz, L2 = loop.rho * (Math.PI - loop.a0), L3 = loop.R * 2 * loop.a0, LL = L1 + 2 * L2 + L3;
  for (let side = 0; side < 2; side++) for (const a of laneAngles(loop.cars, 131 + side * 17)) for (let kind = 0; kind < 2; kind++) loops.push({ d: (a / TAU) * LL + kind * (side === 0 ? -1 : 1) * TRAFFIC_CAR_LEN, sx: side === 0 ? 1 : -1 });
  const loopPos = (d: number, sx: number, o: number[]): void => { // samma slinga som i citytraffic.ts
    if (d < L1) { const z = loop.cz - d, e = Math.max(0, Math.min(1, (Math.abs(z) - 6.3) / 2)); o[0] = loop.gx * sx; o[1] = z; o[2] = 1 - e * e * (3 - 2 * e); return; }
    d -= L1; if (d < L2) { const a = Math.PI + d / loop.rho; o[0] = (loop.cx + loop.rho * Math.cos(a)) * sx; o[1] = -loop.cz + loop.rho * Math.sin(a); o[2] = 0; return; }
    d -= L2; if (d < L3) { const a = -loop.a0 + d / loop.R; o[0] = loop.R * Math.cos(a) * sx; o[1] = loop.R * Math.sin(a); o[2] = 0; return; }
    d -= L3; const a = loop.a0 + d / loop.rho; o[0] = (loop.cx + loop.rho * Math.cos(a)) * sx; o[1] = loop.cz + loop.rho * Math.sin(a); o[2] = 0; };
  const laneCars = loop.lane ? laneAngles(loop.cars * 2, 131) : []; // provläget &mall=1: samma tio bilar, jämnt fördelade i rondellens innerfält
  // ljus: en kameravänd punkt per fram- och bakljus, samma utseende som förut
  const nLight = nBody * 2 + loops.length, light = new Float32Array(nLight * 4), lAttr = new THREE.InstancedBufferAttribute(light, 4); lAttr.setUsage(THREE.DynamicDrawUsage);
  const lg = new THREE.PlaneGeometry(1, 1); lg.setAttribute('aL', lAttr); const y0 = CITY_BASE_Y - 0.22 + 0.07;
  const lm = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false,
    vertexShader: 'attribute vec4 aL; varying vec2 vUv; varying float vKind; void main() { vec4 mv = viewMatrix * modelMatrix * vec4(aL.xyz, 1.0); float size = (aL.w < 0.5 ? 0.36 : 0.3) + -mv.z * 0.004; mv.xy += position.xy * size; vUv = position.xy * 2.0; vKind = aL.w; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `varying vec2 vUv; varying float vKind; void main() { float g = exp(-dot(vUv, vUv) * 4.5) - 0.011; if (g <= 0.0) discard; vec3 c = vKind < 0.5 ? vec3(0.92, 0.96, 1.0) * 0.74 : ${REAR_RED} * 0.52; gl_FragColor = vec4(c * g, 1.0);
      #include <colorspace_fragment>
    }` });
  const mesh = new THREE.InstancedMesh(lg, lm, nLight); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  // karosser: samma bilmodeller och ljussättning som &stadtrafik=1, läge och riktning per instans
  const bm = new THREE.ShaderMaterial({ fog: false, uniforms: { uY: { value: CITY_BASE_Y - 0.22 + 0.012 } },
    vertexShader: `attribute vec3 color; attribute vec2 aFlag; attribute vec4 aCar; attribute vec3 aTint; uniform float uY; varying vec3 vC;
      void main() { vec2 t = aCar.zw, s = vec2(-t.y, t.x); vec3 n = vec3(t.x * normal.x + s.x * normal.z, normal.y, t.y * normal.x + s.y * normal.z); float l = 0.42 + 0.58 * max(dot(n, vec3(0.31, 0.86, 0.4)), 0.0) + 0.1 * max(n.y, 0.0); vC = mix(color, color * aTint, aFlag.x) * l;
        vec3 p = position * ${CAR_SCALE.toFixed(2)}; vec2 xz = aCar.xy + t * p.x + s * p.z; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(xz.x, uY + p.y, xz.y, 1.0); }`,
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' });
  const slot: { arr: Float32Array; attr: THREE.InstancedBufferAttribute; k: number }[] = []; let triangles = 0;
  const model = (i: number): number => fleet ? (i < net.cars.length ? fleet.net[i] : fleet.fixed[i - net.cars.length]) : (i * 7) % 3 === 0 ? 1 % geos.length : 0, counts = geos.map((_, m) => { let n = 0; for (let i = 0; i < nBody; i++) if (model(i) === m) n++; return n; });
  geos.forEach((g, m) => { const arr = new Float32Array(counts[m] * 4), attr = new THREE.InstancedBufferAttribute(arr, 4), tint = new Float32Array(counts[m] * 3); attr.setUsage(THREE.DynamicDrawUsage); slot.push({ arr, attr, k: 0 });
    for (let i = 0; i < nBody; i++) if (model(i) === m) { const tl = fleet && fleet.tints[m].length ? fleet.tints[m] : TINTS; tint.set(tl[(i * 5) % tl.length], slot[m].k++ * 3); }
    g.setAttribute('aCar', attr); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3)); const im = new THREE.InstancedMesh(g, bm, counts[m]); im.frustumCulled = false; im.matrixAutoUpdate = false; im.name = 'cityTrafficCars' + m; mesh.add(im); triangles += counts[m] * g.getAttribute('position').count / 3; });
  const idx: [number, number][] = []; { const k = geos.map(() => 0); for (let i = 0; i < nBody; i++) { const m = model(i); idx.push([m, k[m]++]); } }
  const o = [0, 0, 0], HS = idx.map(([m]) => fleet ? fleet.len[m] * CAR_SCALE / 2 : CAR_LEN_V2 / 2); let last = -1;
  const put = (i: number, x: number, z: number, hx: number, hz: number): void => { const [m, k] = idx[i], H = HS[i]; slot[m].arr.set([x, z, hx, hz], k * 4); light.set([x + hx * H, y0, z + hz * H, 0, x - hx * H, y0, z - hz * H, 1], i * 8); };
  return { mesh, triangles, phase: { value: null },
    update(time: number): void { const dt = last < 0 ? 0 : Math.min(0.1, Math.max(0, time - last)); last = time;
      const u = (time * loop.speed) % LL; net.blockers.length = 0;
      if (loop.lane) { const r = loop.lane, w = (time * NET.vHub / r) % TAU; loops.forEach((_lp, j) => { const a = -(laneCars[j >> 1] + w) + (j % 2) * TRAFFIC_CAR_LEN / r; light.set([Math.cos(a) * r, y0, Math.sin(a) * r, j % 2], (nBody * 2 + j) * 4); }); } // innerfältet korsar aldrig påfarternas väg till ytterfältet: ingen spärr behövs
      else loops.forEach((lp, j) => { loopPos(((lp.d + u * lp.sx) % LL + LL) % LL, lp.sx, o); light.set([o[0], y0 + o[2] * loop.lift, o[1], j % 2], (nBody * 2 + j) * 4); if (j % 2 === 0) net.blockers.push(o[0], o[1]); });
      for (let t = dt; t > 1e-6; t -= 0.034) net.step(Math.min(t, 0.034)); // delsteg: samma beteende vid låg bildfrekvens
      net.cars.forEach((c, i) => put(i, c.x, c.z, c.hx, c.hz));
      fixed.forEach((f, j) => { const a = f.a + ((time * f.w) % TAU), d = Math.sign(f.w), cs = Math.cos(a), sn = Math.sin(a); put(net.cars.length + j, cs * f.r, sn * f.r, -sn * d, cs * d); });
      lAttr.needsUpdate = true; for (const s of slot) s.attr.needsUpdate = true; },
    dispose(): void { lg.dispose(); lm.dispose(); bm.dispose(); } };
}
