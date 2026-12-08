// Sandstormen på bana 2: drar in ibland, ligger en stund och drar förbi. Bara utseende och ljud, den knuffar inte planet.
// Ett lager över hela bilden som ritas före jägarens gröna ljus, så att laddning och strålar alltid syns genom sanden.
import * as THREE from 'three';

const FIRST = 15; // sekunder till första stormen
const RISE = 3;   // så länge tar det att dra in, och att dra förbi
const HOLD = 7;   // så länge ligger den på full styrka

/** 0–1: hur kraftig stormen är vid tiden t (sekunder på banan). every = tid från en storm till nästa. */
export function stormAmount(t: number, every: number): number {
  const since = t - FIRST;
  if (since < 0) return 0;
  const p = since % Math.max(every, RISE * 2 + HOLD);
  const k = Math.max(0, Math.min(1, p / RISE, (RISE * 2 + HOLD - p) / RISE));
  return k * k * (3 - 2 * k);
}

export function makeStorm(octaves: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uPan: { value: 0 }, uAspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform float uTime, uAmount, uPan, uAspect;
      float hash(vec2 p) { uvec2 q = uvec2(ivec2(p)) * uvec2(1597334677u, 3812015801u); return float((q.x ^ q.y) * 1597334677u) * (1.0 / 4294967295.0); } // heltalsbrus: exakt, så inga skarvar
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < ${octaves}; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 p = vec2(vUv.x * uAspect + uPan, vUv.y);
        // stora moln som rullar förbi, och tunna sandstrimmor som far fortare
        float cloud = fbm(vec2(p.x * 1.6 + uTime * 0.4, p.y * 2.6 + fbm(p * 2.0 + uTime * 0.2)));
        float streak = smoothstep(0.5, 0.85, fbm(vec2(p.x * 3.0 + uTime * 1.7, p.y * 38.0 + p.x * 4.0)));
        float low = 1.0 - vUv.y; // tätast nere vid marken
        float alpha = uAmount * clamp(0.18 + 0.7 * smoothstep(0.3, 0.75, cloud) + 0.2 * low + 0.15 * streak, 0.0, 0.82);
        vec3 col = mix(vec3(0.16, 0.055, 0.02), vec3(0.75, 0.38, 0.13), smoothstep(0.25, 0.8, cloud)) + vec3(0.5, 0.3, 0.12) * streak;
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  m.renderOrder = 0.5; // över landskapet och planen, under jägarens gröna ljus (1)
  m.visible = false;
  return m;
}
