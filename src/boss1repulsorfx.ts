// Bana 1:s boss, Repulsor Wave: utseendet (bara visuellt: knuffen avgörs i entities.ts med samma radiefunktion, boss1repulsor.ts).
//   uppladdning: turkos energikärna under tefatet som växer, ringar som dras in, elektriska bågar och partiklar som flyger in
//   vågen:       vitglödande front som expanderar i alla riktningar (kamerarät yta + ett 3D-skal med fresnel och mönster), elektriska urladdningar längs fronten, energipartiklar utåt
// Fronten har exakt samma radie som knuffen (repulsorRadius). Allt är turkos/vitt: tydligt skilt från entréns blå ring och skal (boss1wave.ts).
// 4 ritanrop (kärna, front, skal, partiklar), additivt, samma partikelmekanik och förvärmning som övriga bosseffekter. Tre nivåer: 1 front + få partiklar, 2 + eko, bågar, mönster, 3 + skal, flest partiklar.
import * as THREE from 'three';
import { RP_CHARGE, RP_WAVE, RP_RECOVER, REPULSOR_RECOVER, REPULSOR_WAVE_T, repulsorRadius, sstep01 } from './boss1repulsor';

const MAX_P = 220;
const P_BY_TIER = [0, 80, 150, MAX_P];

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const NOISE = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
const vec3 TINT = vec3(0.06, 0.95, 0.82);
const vec3 HOT = vec3(0.86, 1.0, 0.97);
`;
const FRONT_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uR, uA, uEcho, uEchoA, uTime, uTier;
${NOISE}
void main(){
  float r = length(vUv), ang = atan(vUv.y, vUv.x);
  float d = r - uR;
  // frontens kant: tunn vit kärna, turkos gloria, bred mjuk släpa bakom
  float core = exp(-pow(d / 0.012, 2.0)) * 1.4;
  float halo = exp(-abs(d) / 0.05) * 0.55 * step(0.0, d) + exp(-abs(d) / 0.16) * 0.5 * step(d, 0.0);
  float fill = (1.0 - smoothstep(uR * 0.15, uR, r)) * 0.22 * smoothstep(0.0, 0.05, uR);
  float v = core + halo + fill;
  if (uTier >= 2.0) {
    float de = r - uEcho;
    v += (exp(-pow(de / 0.03, 2.0)) * 0.9 + exp(-abs(de) / 0.1) * 0.18) * uEchoA;
    // strålar bakom fronten: radiella streck som släpar inåt
    float rays = smoothstep(0.55, 0.95, vnoise(vec2(ang * 22.0, uTime * 3.0))) * (1.0 - smoothstep(uR - 0.25, uR, r)) * smoothstep(uR * 0.25, uR * 0.6, r);
    v += rays * 0.4;
  }
  vec3 rgb = TINT * v + HOT * max(core - 0.7, 0.0) * 0.6;
  // elektriska urladdningar längs fronten
  float band = exp(-pow(d / 0.11, 2.0));
  float n = vnoise(vec2(ang * 11.0, uTime * 18.0)) * 0.65 + vnoise(vec2(ang * 37.0 + uTime * 7.0, r * 24.0)) * 0.35;
  float spike = smoothstep(0.6, 0.9, n) * (uTier >= 2.0 ? 1.0 : 0.0);
  float wob = vnoise(vec2(ang * 48.0, r * 16.0 - uTime * 11.0));
  rgb += (TINT * 0.7 + HOT * 0.8) * spike * band * (0.5 + 1.0 * wob) * 1.6;
  if (uTier >= 3.0) { // sexkantsmönster i släpan
    vec2 p = vUv * 16.0; const vec2 s = vec2(1.0, 1.7320508);
    vec4 hC = floor(vec4(p, p - vec2(1.0, 1.5)) / s.xyxy) + 0.5; vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
    vec2 q = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw; vec2 aq = abs(q);
    float he = max(dot(aq, normalize(s)), aq.y);
    float line = smoothstep(0.43, 0.48, he) * (1.0 - smoothstep(0.48, 0.52, he));
    rgb += TINT * line * (1.0 - smoothstep(uR - 0.08, uR, r)) * smoothstep(uR * 0.3, uR * 0.75, r) * 0.55;
  }
  float edge = 1.0 - smoothstep(0.86, 1.0, r); // allt tonar ut helt innan ytans kant (additiv blandning visar annars kvarvarande färg som en rektangel)
  gl_FragColor = vec4(rgb * uA * edge, 1.0);
}`;
const SHELL_VERT = /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vO; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; vO = normal; gl_Position = projectionMatrix * mv; }`;
const SHELL_FRAG = /* glsl */ `
precision highp float;
varying vec3 vN; varying vec3 vV; varying vec3 vO;
uniform float uA, uTime;
void main(){
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  float pat = abs(sin(vO.x * 13.0 + uTime * 4.0) * sin(vO.y * 13.0 - uTime * 3.0) * sin(vO.z * 13.0 + uTime * 2.0));
  float grid = smoothstep(0.55, 0.9, pat);
  vec3 c = vec3(0.06, 0.95, 0.82) * (f * 1.5 + grid * 0.55 * (0.4 + f)) + vec3(0.8, 1.0, 0.96) * pow(f, 4.0) * 0.8;
  gl_FragColor = vec4(c * uA, 1.0);
}`;
const CORE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uC, uA, uTime, uFlash, uTier;
${NOISE}
void main(){
  float r = length(vUv), ang = atan(vUv.y, vUv.x);
  float size = mix(0.12, 0.42, uC);
  float glow = exp(-pow(r / size, 2.0)) * (0.8 + 1.6 * uC) + exp(-r / (size * 2.6)) * 0.25 * uC;
  vec3 rgb = TINT * glow + HOT * exp(-pow(r / (size * 0.45), 2.0)) * (0.5 + uC);
  // ringar som dras in mot kärnan
  for (int i = 0; i < 3; i++) {
    float k = fract(uTime * 1.9 + float(i) / 3.0);
    float rr = mix(0.8, size, k);
    rgb += TINT * exp(-pow((r - rr) / 0.025, 2.0)) * (1.0 - k) * uC * 0.9;
  }
  if (uTier >= 2.0) { // elektriska bågar från kärnan
    float n = vnoise(vec2(ang * 7.0, uTime * 16.0)) * 0.7 + vnoise(vec2(ang * 29.0 + uTime * 6.0, r * 18.0)) * 0.3;
    float arc = smoothstep(0.62, 0.9, n) * exp(-pow(max(r - size, 0.0) / (0.12 + 0.35 * uC), 2.0)) * smoothstep(size * 0.4, size, r);
    rgb += (TINT * 0.7 + HOT * 0.7) * arc * uC * 1.5;
  }
  rgb += HOT * uFlash * exp(-pow(r / 0.5, 2.0)) * 1.4;
  float edge = 1.0 - smoothstep(0.55, 1.0, r); // kärnans långa utsvep (exp) når annars ytans kant och syns som en fyrkant
  gl_FragColor = vec4(rgb * uA * edge, 1.0);
}`;
const blend = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false } as const;

export interface RepulsorFxArgs {
  dt: number; time: number; camera: THREE.Camera; pos: THREE.Vector3; corePos: THREE.Vector3;
  phase: number; phaseT: number; charge: number; range: number; warn: number; tier: number;
}

export class Boss1RepulsorFx {
  readonly group = new THREE.Group();
  private readonly front: THREE.Mesh; private readonly frontMat: THREE.ShaderMaterial;
  private readonly shell: THREE.Mesh; private readonly shellMat: THREE.ShaderMaterial;
  private readonly core: THREE.Mesh; private readonly coreMat: THREE.ShaderMaterial;
  private readonly pts: THREE.Points; private readonly posAttr: THREE.BufferAttribute; private readonly colAttr: THREE.BufferAttribute;
  private readonly seedA = new Float32Array(MAX_P); private readonly seedB = new Float32Array(MAX_P); private readonly seedC = new Float32Array(MAX_P);
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3(); private readonly fwd = new THREE.Vector3();
  private tierLocked = 3; private prevPhase = 0;
  active = false;

  constructor() {
    this.frontMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRONT_FRAG, uniforms: { uR: { value: 0 }, uA: { value: 0 }, uEcho: { value: 0 }, uEchoA: { value: 0 }, uTime: { value: 0 }, uTier: { value: 3 } }, ...blend });
    this.front = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.frontMat); this.front.renderOrder = 9; this.front.frustumCulled = false;
    this.shellMat = new THREE.ShaderMaterial({ vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, uniforms: { uA: { value: 0 }, uTime: { value: 0 } }, side: THREE.DoubleSide, ...blend });
    this.shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.shellMat); this.shell.renderOrder = 9; this.shell.frustumCulled = false;
    this.coreMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: CORE_FRAG, uniforms: { uC: { value: 0 }, uA: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uTier: { value: 3 } }, ...blend });
    this.core = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.coreMat); this.core.renderOrder = 9; this.core.frustumCulled = false; this.core.scale.setScalar(7);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(MAX_P * 3), 3); this.colAttr = new THREE.BufferAttribute(new Float32Array(MAX_P * 3), 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage); this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr); geo.setAttribute('color', this.colAttr);
    this.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.4, sizeAttenuation: false, vertexColors: true, ...blend }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 9;
    this.group.add(this.core, this.front, this.shell, this.pts);
    this.group.visible = false;
    for (let i = 0; i < MAX_P; i++) { this.seedA[i] = Math.random(); this.seedB[i] = Math.random(); this.seedC[i] = Math.random(); }
  }

  /** Förvärmning: alla delar synliga så att compileAsync tar med shadrarna och geometrin laddas upp innan första användningen. */
  reveal(on: boolean): void {
    if (on) { this.core.visible = this.front.visible = this.shell.visible = this.pts.visible = true; this.group.visible = true; }
    else if (!this.active) this.group.visible = false;
  }
  reset(): void { this.active = false; this.group.visible = false; this.prevPhase = 0; }

  update(a: RepulsorFxArgs): void {
    const ph = a.phase;
    if (ph === 0) { if (this.active) this.reset(); return; }
    if (this.prevPhase === 0) this.tierLocked = Math.max(1, Math.min(3, Math.round(a.tier))); // nivån låses när attacken börjar: inget byter mitt i
    this.prevPhase = ph; this.active = true; this.group.visible = true;
    const tier = this.tierLocked, t = a.phaseT;
    this.right.setFromMatrixColumn(a.camera.matrixWorld, 0).normalize(); this.up.setFromMatrixColumn(a.camera.matrixWorld, 1).normalize(); this.fwd.crossVectors(this.right, this.up);
    // kärnan under tefatet
    const flash = ph === RP_WAVE ? Math.max(0, 1 - t / 0.18) : 0;
    this.core.visible = true;
    this.core.position.copy(a.corePos); this.core.quaternion.copy(a.camera.quaternion);
    const cu = this.coreMat.uniforms;
    cu.uC.value = a.charge; cu.uTime.value = a.time; cu.uFlash.value = flash; cu.uTier.value = tier; cu.uA.value = ph === RP_RECOVER ? a.charge : 1;
    // front och skal: bara under och strax efter vågen; radien är exakt knuffens
    const waveOn = ph === RP_WAVE || ph === RP_RECOVER, rad = ph === RP_WAVE ? repulsorRadius(t, a.range) : a.range;
    const fade = ph === RP_RECOVER ? 1 - sstep01(t / REPULSOR_RECOVER) : 1 - 0.3 * sstep01(t / REPULSOR_WAVE_T);
    const scale = a.range * 1.25;
    this.front.visible = waveOn;
    if (waveOn) {
      const fu = this.frontMat.uniforms;
      this.front.position.copy(a.pos); this.front.quaternion.copy(a.camera.quaternion); this.front.scale.setScalar(scale);
      fu.uR.value = rad / scale; fu.uA.value = Math.min(1.15, fade * 1.15); fu.uTime.value = a.time; fu.uTier.value = tier;
      fu.uEcho.value = repulsorRadius(Math.max(0, t - 0.1), a.range) / scale * (ph === RP_RECOVER ? 1 : 0.9); fu.uEchoA.value = fade * 0.8;
    }
    this.shell.visible = waveOn && tier >= 3;
    if (this.shell.visible) { this.shell.position.copy(a.pos); this.shell.scale.setScalar(Math.max(0.01, rad)); this.shellMat.uniforms.uA.value = fade * 0.75; this.shellMat.uniforms.uTime.value = a.time; }
    // partiklar: in mot kärnan under uppladdningen, ut längs fronten under vågen
    const n = P_BY_TIER[tier], pa = this.posAttr.array as Float32Array, ca = this.colAttr.array as Float32Array;
    this.pts.visible = n > 0;
    for (let i = 0; i < MAX_P; i++) {
      if (i >= n) { ca[i * 3] = ca[i * 3 + 1] = ca[i * 3 + 2] = 0; continue; }
      const a0 = this.seedA[i] * Math.PI * 2, el = (this.seedB[i] - 0.5) * 2.2, ce = Math.cos(el), se = Math.sin(el);
      let rr = 0, f = 0; const o = ph === RP_CHARGE ? a.corePos : a.pos;
      if (ph === RP_CHARGE) { const k = (a.time * (0.9 + 0.8 * this.seedC[i]) + this.seedC[i] * 7) % 1; rr = 6.2 * (1 - k) * (1 - k * 0.2); f = (0.3 + 0.9 * a.charge) * k * (1 - 0.5 * k) * 2.2; }
      else if (ph === RP_WAVE) { const life = 0.5 + 0.5 * this.seedC[i], k = Math.min(1, t / (REPULSOR_WAVE_T * life)); rr = repulsorRadius(t, a.range) * (0.82 + 0.2 * this.seedC[i]) + 0.9 * k; f = (1 - k) * (0.6 + 0.4 * Math.sin(a.time * 55 + i)) * 1.8; }
      else { const k = t / REPULSOR_RECOVER; rr = a.range * (0.95 + 0.12 * this.seedC[i] * k); f = Math.max(0, 1 - k * 1.6) * 0.8; }
      const cx = Math.cos(a0) * ce, cy = Math.sin(a0) * ce;
      pa[i * 3] = o.x + this.right.x * cx * rr + this.up.x * cy * rr + this.fwd.x * se * rr;
      pa[i * 3 + 1] = o.y + this.right.y * cx * rr + this.up.y * cy * rr + this.fwd.y * se * rr;
      pa[i * 3 + 2] = o.z + this.right.z * cx * rr + this.up.z * cy * rr + this.fwd.z * se * rr;
      ca[i * 3] = 0.25 * f; ca[i * 3 + 1] = 1.0 * f; ca[i * 3 + 2] = 0.9 * f;
    }
    this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of [this.core, this.front, this.shell]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.pts.geometry.dispose(); (this.pts.material as THREE.Material).dispose();
  }
}
