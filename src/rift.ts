// Revan bossen kommer ur: en glödande spricka som växer, vidgas till en virvel med blixtar och sedan sluter sig.
import * as THREE from 'three';
import { bossShape, ENTER_TIME, type Boss } from './boss';
import { RADIUS } from './world';

const BEHIND = 11; // så långt bakom bossen revan ligger

export function makeRift(): { mesh: THREE.Mesh; update(boss: Boss, camera: THREE.Camera, time: number): void } {
  const uniforms = { uTime: { value: 0 }, uLong: { value: 0 }, uWide: { value: 0 }, uFade: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime, uLong, uWide, uFade; varying vec2 vUv;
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
        vec2 p = vUv;
        // sprickans taggiga form
        p.x += (fbm(vec2(p.y * 4.0, uTime * 1.5)) - 0.5) * 0.3 * (1.0 - uWide * 0.7);
        vec2 q = p / vec2(0.015 + uWide * 0.5, max(uLong * 0.75, 0.001));
        float d = length(q);                                   // 1 = revans kant
        float edge = exp(-pow((d - 1.0) * 7.0, 2.0));
        // virveln inuti: bruset vrids runt mitten och sugs inåt
        float r = length(p), a = atan(p.y, p.x) + r * 5.0 - uTime * 2.5;
        float swirl = fbm(vec2(cos(a), sin(a)) * 2.2 + r * 6.0 - uTime * 1.2);
        float inside = (1.0 - smoothstep(0.7, 1.0, d)) * smoothstep(0.35, 0.8, swirl);
        float halo = d > 1.0 ? exp(-(d - 1.0) * 1.8) : 0.0;
        // blixtar ut från kanten
        float ang = atan(vUv.y, vUv.x);
        float n = fbm(vec2(ang * 5.0 + floor(uTime * 14.0) * 3.7, r * 7.0));
        float bolt = pow(max(0.0, 1.0 - abs(n - 0.5) * 14.0), 2.0) * smoothstep(0.9, 1.2, d) * exp(-(d - 1.0) * 1.1);
        vec3 col = vec3(1.0, 0.55, 0.5) * edge * 0.75
                 + vec3(0.85, 0.06, 0.12) * (halo * 0.35 + inside * (0.4 + d))
                 + vec3(0.7, 0.25, 1.0) * (bolt * 1.3 + inside * (1.0 - d) * 0.35);
        col *= smoothstep(1.0, 0.7, max(abs(vUv.x), abs(vUv.y))); // syns aldrig som en fyrkant
        gl_FragColor = vec4(col * uFade, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.visible = false;
  const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return {
    mesh,
    update(boss, camera, time) {
      const p = 1 - boss.enter / ENTER_TIME;
      mesh.visible = boss.active && boss.enter > 0 && p > 0.12;
      if (!mesh.visible) return;
      // Bakom bossen sett från kameran (längs siktlinjen), så att den syns framför när den glider ut.
      mesh.position.set(RADIUS * Math.sin(boss.theta), boss.y, RADIUS * Math.cos(boss.theta));
      const dist = mesh.position.distanceTo(camera.position);
      mesh.position.sub(camera.position).multiplyScalar((dist + BEHIND) / dist).add(camera.position);
      mesh.quaternion.copy(camera.quaternion);
      mesh.scale.setScalar(bossShape().size * 1.1 * ((dist + BEHIND) / dist)); // lika stor på skärmen trots avståndet
      uniforms.uTime.value = time;
      uniforms.uLong.value = step(0.12, 0.35, p) * (1 - 0.5 * step(0.88, 1, p));
      uniforms.uWide.value = step(0.3, 0.55, p) * (1 - step(0.82, 1, p));
      uniforms.uFade.value = (1 - step(0.88, 1, p)) * (1 - 0.35 * step(0.6, 0.8, p)); // dämpas medan bossen syns, så den inte dränks
    },
  };
}
