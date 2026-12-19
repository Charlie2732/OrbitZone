// Bombens eldvåg: en brinnande ring som följer cylinderns yta och växer ut från skeppet.
// Den hålls inom banan (mellan golvet och den övre ringen).
import * as THREE from 'three';
import { TUNING } from './tuning';
import { HEIGHT } from './world';
import { BOMB_TIME, type Game } from './entities';

export function makeShockwave(radius: number): { mesh: THREE.Mesh; update(wave: Game['wave']): void; setTurquoise(on: boolean): void } {
  const uniforms = {
    uTheta: { value: 0 }, uY: { value: 0 }, uR: { value: 0 }, uT: { value: 0 }, uK: { value: 0 },
    uRadius: { value: radius }, uHalf: { value: HEIGHT / 2 }, uPal: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vP;
      void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTheta, uY, uR, uT, uK, uRadius, uHalf, uPal; varying vec3 vP;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.13 + 7.3; a *= 0.5; }
        return v / 0.9375;
      }
      void main() {
        float a = atan(vP.x, vP.z) - uTheta;
        a = atan(sin(a), cos(a));
        vec2 p = vec2(a * uRadius, vP.y - uY);
        float d = length(p);
        vec2 dir = p / max(d, 0.001);
        if (uPal > 0.5) { // Phantom (D3.4): turkos gravitationsvåg: skarp cyanfärgad framkant, avtagande turkos glöd bakom; bara två brusuppslag (billigare än eldvågen), inget vitt
          vec2 gq = p * 0.5 - dir * uT * 6.0;
          float gn = noise(gq * 1.3) * 0.6 + noise(gq * 3.1 + uT * 3.0) * 0.4;
          float ge = d - uR + (gn - 0.5) * 1.1;
          float front = exp(-ge * ge / 0.3);
          float trail = ge < 0.0 ? exp(ge / (2.0 + uR * 0.09)) * (0.5 + 0.5 * gn) : 0.0;
          float fade = pow(1.0 - uK, 1.2);
          vec3 gc = vec3(0.02, 0.5, 0.5) * trail * 0.9 + vec3(0.3, 0.9, 1.0) * front * 0.85;
          float gedge = smoothstep(0.0, 2.5, uHalf - abs(vP.y));
          gl_FragColor = vec4(gc * gedge * fade, 1.0);
          return;
        }
        // lågorna virvlar: bruset följer med utåt och vrids av ett andra brus
        vec2 q = p * 0.55 - dir * uT * 9.0;
        q += vec2(fbm(q + uT * 4.0), fbm(q + 5.2 - uT * 3.0)) * 1.8;
        float n = fbm(q), fine = fbm(q * 2.6 - uT * 6.0);
        float e = d - uR + (n - 0.5) * 5.0;           // trasig front med eldtungor
        float width = 1.5 + uR * 0.17;                 // eldmanteln blir tjockare ju längre den nått
        float body = e < 0.0 ? exp(e / width) : exp(-e * e * 2.5);
        float heat = body * smoothstep(0.28, 0.72, n * 0.65 + fine * 0.35 + body * 0.2);
        heat *= 1.0 - uK * uK;                         // brinner ut
        vec3 col = vec3(0.55, 0.04, 0.0) * smoothstep(0.02, 0.25, heat);
        col = mix(col, vec3(1.0, 0.33, 0.02), smoothstep(0.18, 0.5, heat));
        col = mix(col, vec3(1.0, 0.72, 0.18), smoothstep(0.45, 0.75, heat));
        col = mix(col, vec3(1.0, 0.95, 0.72), smoothstep(0.75, 0.98, heat));
        float edge = smoothstep(0.0, 2.5, uHalf - abs(vP.y)); // tonar ut vid banans över- och underkant
        gl_FragColor = vec4(col * edge * 1.05, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, HEIGHT, 192, 1, true), mat);
  mesh.position.y = HEIGHT / 2; // shadern räknar i meshens egna koordinater, så höjden räknas om nedan
  mesh.visible = false;
  mesh.frustumCulled = false;
  return {
    mesh,
    setTurquoise(on) { uniforms.uPal.value = on ? 1 : 0; },
    update(wave) {
      mesh.visible = wave.active;
      if (!wave.active) return;
      const k = Math.min(1, wave.t / BOMB_TIME);
      uniforms.uTheta.value = wave.theta;
      uniforms.uY.value = wave.y - mesh.position.y;
      uniforms.uR.value = TUNING.bombRange * (1 - (1 - k) ** 1.6); // snabb smäll som saktar in
      uniforms.uT.value = wave.t;
      uniforms.uK.value = k;
    },
  };
}
