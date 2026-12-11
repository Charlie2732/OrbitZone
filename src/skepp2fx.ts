// Skepp 2:s effekter: railgunens gröna stråle och chockvågens gröna puls. Båda byggs i shadern (mjukt glödande,
// additivt ljus som bloom tar), med några hundra trianglar för strålen och två för pulsen.
import * as THREE from 'three';
import { RADIUS } from './world';
import { RAIL_RANGE, RAIL_SHOW, SHOCK_TIME } from './entities';

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;
const SEG = 96; // strålen följer banans krökning i så här många bitar

/** Strålen: ett band längs banan från nosen och framåt. Den är tjock och vit i kärnan när den går av och smalnar sedan och slocknar. */
export function makeRailBeam(): { mesh: THREE.Mesh; update(rail: { fireT: number; theta: number; y: number; dir: 1 | -1; power: number }, time: number): void } {
  const pos: number[] = [], index: number[] = [];
  for (let i = 0; i <= SEG; i++) pos.push(i / SEG, -1, 0, i / SEG, 1, 0);
  for (let i = 0; i < SEG; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  const u = { uStart: { value: 0 }, uDir: { value: 1 }, uY: { value: 0 }, uT: { value: 0 }, uTime: { value: 0 }, uPower: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    ...additive, side: THREE.DoubleSide, uniforms: u,
    vertexShader: `uniform float uStart, uDir, uY; varying vec2 vP;
      void main() {
        float r = ${(RADIUS + 0.35).toFixed(2)};
        float th = uStart + uDir * position.x * ${RAIL_RANGE.toFixed(1)} / r;
        vP = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(r * sin(th), uY + position.y * 1.1, r * cos(th), 1.0);
      }`,
    fragmentShader: `uniform float uT, uTime, uPower; varying vec2 vP;
      void main() {
        float fade = (1.0 - uT) * (1.0 - uT);
        float v = abs(vP.y) / (mix(1.0, 0.3, uT) * (0.4 + 0.6 * uPower)); // smalnar när den slocknar, och är smalare vid kort laddning
        float core = exp(-v * v * 45.0), glow = exp(-v * v * 5.0);
        float ripple = 0.8 + 0.2 * sin(vP.x * 140.0 - uTime * 70.0);   // energin rusar framåt längs strålen
        float ends = smoothstep(0.0, 0.015, vP.x) * (1.0 - smoothstep(0.82, 1.0, vP.x));
        float flash = exp(-vP.x * 40.0) * (1.0 - uT) * 2.0;             // blixt vid nosen
        vec3 col = vec3(0.2, 1.0, 0.32) * glow * 1.7 * ripple + vec3(0.8, 1.0, 0.85) * core * 3.2 + vec3(0.5, 1.0, 0.55) * flash * glow;
        gl_FragColor = vec4(col * fade * ends * (0.45 + 0.55 * uPower), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; // formen byggs i shadern
  mesh.visible = false;
  return {
    mesh,
    update(rail, time) {
      mesh.visible = rail.fireT >= 0;
      if (!mesh.visible) return;
      u.uStart.value = rail.theta; u.uDir.value = rail.dir; u.uY.value = rail.y;
      u.uT.value = Math.min(1, rail.fireT / RAIL_SHOW); u.uTime.value = time; u.uPower.value = rail.power;
    },
  };
}

/** Chockvågen: en grön ring som växer ut från skeppet, med ett svagt sken innanför. Ligger mot banan, vänd mot kameran. */
export function makePulseRing(): { mesh: THREE.Mesh; update(pulse: { active: boolean; t: number; theta: number; y: number }, radius: number): void } {
  const u = { uRing: { value: 0 }, uFade: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    ...additive, uniforms: u,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uRing, uFade; varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        if (d > 1.0) discard;
        float ring = exp(-pow((d - uRing) * 16.0, 2.0));
        float inner = smoothstep(uRing, 0.0, d) * 0.22 * step(d, uRing);
        vec3 col = vec3(0.25, 1.0, 0.35) * (ring * 2.6 + inner) + vec3(0.8, 1.0, 0.85) * pow(ring, 6.0) * 1.5;
        gl_FragColor = vec4(col * uFade, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const MARGIN = 1.15; // ringens fulla radie ligger lite innanför kanten på rutan, så den inte klipps
  return {
    mesh,
    update(pulse, radius) {
      mesh.visible = pulse.active;
      if (!mesh.visible) return;
      const r = RADIUS + 0.4, k = Math.min(1, pulse.t / SHOCK_TIME);
      mesh.position.set(r * Math.sin(pulse.theta), pulse.y, r * Math.cos(pulse.theta));
      mesh.rotation.set(0, pulse.theta, 0); // vänd utåt från banan, mot kameran
      mesh.scale.setScalar(radius * 2 * MARGIN);
      u.uRing.value = (1 - (1 - k) * (1 - k)) / MARGIN; // snabb start som bromsar in
      u.uFade.value = 1 - k * k;
    },
  };
}

