// Bana 1:s boss, entréns energivåg (bara utseende: ingen skada, ingen kollision, ingen påverkan på spelet).
// Tre nivåer (väljs när vågen släpps, så att inget byter mitt i):
//   1 låg:   ren expanderande ring med mjuk efterglöd, få gnistor
//   2 mellan: + eko-ring och fler gnistor
//   3 hög:   + elektriska grenar, svagt sexkantsmönster och ett kortlivat 3D-skal (fresnel) som växer och försvinner
// Allt ritas med få anrop: en kamerarät yta (shader) för ringarna, ett skal (bara hög nivå), en ljusstrimma och en Points-pool för gnistorna.
import * as THREE from 'three';
import { WAVE_LIFE, waveRadius, waveAlpha, streak } from './boss1entrance';

export const WAVE_MAX_R = 13; // ringens slutradie i världsenheter
const MAX_SPARKS = 96;
const SPARKS_BY_TIER = [0, 24, 52, MAX_SPARKS];
/** Efterglödens extra tid efter ringens liv (s): vågen tonar ut, den försvinner inte hastigt. */
export const WAVE_TAIL = 0.55;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uR, uA, uEcho, uEchoA, uTime;
uniform int uTier;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
// sexkantsavstånd (0 på kanten)
float hexEdge(vec2 p){ const vec2 s = vec2(1.0, 1.7320508); vec4 hC = floor(vec4(p, p - vec2(1.0, 1.5)) / s.xyxy) + 0.5; vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s); vec2 q = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw; q = abs(q); return max(dot(q, s * 0.5), q.x); }
void main(){
  float r = length(vUv);
  float ang = atan(vUv.y, vUv.x);
  // huvudringen
  float d = r - uR * 0.96;
  float ring = exp(-pow(d / 0.022, 2.0)) * 1.15 + exp(-abs(d) / 0.12) * 0.42 * step(d, 0.0) + exp(-abs(d) / 0.05) * 0.2 * step(0.0, d);
  // efterglöd: genomskinlig fyllning innanför ringen
  float fill = smoothstep(uR * 0.96, uR * 0.2, r) * 0.2 * smoothstep(0.0, 0.04, uR);
  float v = ring + fill;
  float col = 0.0;
  if (uTier >= 2) { // eko: en svagare ring som släpar efter
    float de = r - uEcho * 0.96;
    v += (exp(-pow(de / 0.04, 2.0)) * 1.1 + exp(-abs(de) / 0.1) * 0.2) * uEchoA;
  }
  vec3 tint = vec3(0.22, 0.58, 1.0);
  vec3 hot = vec3(0.8, 0.95, 1.0);
  vec3 rgb = tint * v + hot * max(ring - 0.9, 0.0) * 0.5;
  if (uTier >= 3) {
    // elektriska grenar: ojämna linjer som sträcker sig utåt och inåt från ringen och flimrar
    float band = exp(-pow((r - uR * 0.96) / 0.16, 2.0));
    float n = vnoise(vec2(ang * 9.0, uTime * 14.0)) * 0.7 + vnoise(vec2(ang * 31.0 + uTime * 5.0, r * 20.0)) * 0.3;
    float spike = smoothstep(0.62, 0.9, n);
    float wob = vnoise(vec2(ang * 40.0, r * 14.0 - uTime * 8.0));
    rgb += (tint * 0.6 + hot * 0.7) * spike * band * (0.55 + 0.9 * wob) * 1.4;
    // sexkantsmönster, bara i ett band bakom ringen, svagt
    vec2 hp = vUv * 14.0;
    float he = hexEdge(hp);
    float hexLine = smoothstep(0.46, 0.5, he) * (1.0 - smoothstep(0.5, 0.54, he));
    float hexBand = smoothstep(uR * 0.96, uR * 0.78, r) * smoothstep(uR * 0.3, uR * 0.7, r);
    rgb += tint * hexLine * hexBand * 0.35;
  }
  gl_FragColor = vec4(rgb * uA, 1.0);
}`;
const SHELL_FRAG = /* glsl */ `
precision highp float;
varying vec3 vN; varying vec3 vV;
uniform float uA;
void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4); gl_FragColor = vec4(vec3(0.2, 0.55, 1.0) * f * 1.4 * uA, 1.0); }`;
const SHELL_VERT = /* glsl */ `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const STREAK_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv; uniform float uA;
void main(){ float along = clamp(vUv.x * 0.5 + 0.5, 0.0, 1.0); float w = exp(-pow(vUv.y / (0.08 + 0.5 * (1.0 - along)), 2.0)); float f = pow(along, 1.6) * w; gl_FragColor = vec4(mix(vec3(0.15, 0.45, 1.0), vec3(0.8, 0.95, 1.0), pow(along, 3.0)) * f * 1.6 * uA, 1.0); }`;

const blend = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false } as const;

export class Boss1Wave {
  readonly group = new THREE.Group();
  private readonly quad: THREE.Mesh; private readonly quadMat: THREE.ShaderMaterial;
  private readonly shell: THREE.Mesh; private readonly shellMat: THREE.ShaderMaterial;
  private readonly strk: THREE.Mesh; private readonly strkMat: THREE.ShaderMaterial;
  private readonly pts: THREE.Points; private readonly posAttr: THREE.BufferAttribute; private readonly colAttr: THREE.BufferAttribute;
  private readonly seedA = new Float32Array(MAX_SPARKS); private readonly seedB = new Float32Array(MAX_SPARKS); private readonly seedC = new Float32Array(MAX_SPARKS);
  /** Sekunder sedan vågen släpptes, eller -1 när den inte går. */
  clock = -1;
  tier = 3;
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3();

  constructor() {
    this.quadMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uR: { value: 0 }, uA: { value: 0 }, uEcho: { value: 0 }, uEchoA: { value: 0 }, uTime: { value: 0 }, uTier: { value: 3 } }, ...blend });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.quadMat);
    this.quad.scale.setScalar(WAVE_MAX_R); this.quad.renderOrder = 9; this.quad.frustumCulled = false;
    this.shellMat = new THREE.ShaderMaterial({ vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, uniforms: { uA: { value: 0 } }, side: THREE.DoubleSide, ...blend });
    this.shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.shellMat);
    this.shell.renderOrder = 9; this.shell.frustumCulled = false;
    this.strkMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: STREAK_FRAG, uniforms: { uA: { value: 0 } }, ...blend });
    this.strk = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), this.strkMat);
    this.strk.renderOrder = 9; this.strk.frustumCulled = false;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3); this.colAttr = new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage); this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr); geo.setAttribute('color', this.colAttr);
    this.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.2, sizeAttenuation: false, vertexColors: true, ...blend }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 9;
    this.group.add(this.quad, this.shell, this.strk, this.pts);
    this.group.visible = false;
    for (let i = 0; i < MAX_SPARKS; i++) { this.seedA[i] = Math.random(); this.seedB[i] = Math.random(); this.seedC[i] = Math.random(); }
  }

  /** Förvärmning: gör alla delar synliga (true) så att renderer.compileAsync tar med deras shaders, och döljer dem igen (false). Kompileringen sker parallellt utan att blockera bildrutan. */
  reveal(on: boolean): void {
    if (on) { this.quad.visible = this.shell.visible = this.strk.visible = this.pts.visible = true; this.group.visible = true; }
    else if (this.clock < 0) this.group.visible = false;
  }

  /** Släpper vågen. tierWanted 1..3 (kvalitetsnivån vid släppet). */
  release(tier: number): void { this.clock = 0; this.tier = Math.max(1, Math.min(3, Math.round(tier))); }
  reset(): void { this.clock = -1; this.group.visible = false; }
  get active(): boolean { return this.clock >= 0; }

  /** pos = bossens mitt i världen; entranceT = entréns tid (för ljusstrimman); vel* = bossens skärmrörelse (höger, upp) för strimmans riktning. */
  update(dt: number, camera: THREE.Camera, pos: THREE.Vector3, entranceT: number, velRight: number, velUp: number, strkOn: boolean): void {
    const sk = strkOn ? streak(entranceT) : 0;
    if (this.clock >= 0) this.clock += dt;
    const s = this.clock;
    const live = s >= 0 && s < WAVE_LIFE + WAVE_TAIL;
    if (!live && sk <= 0.001) { this.group.visible = false; if (s >= WAVE_LIFE + WAVE_TAIL) this.clock = -1; return; }
    this.group.visible = true;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0).normalize(); this.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    // ljusstrimman
    this.strk.visible = sk > 0.001;
    if (this.strk.visible) {
      const sp = Math.hypot(velRight, velUp) || 1;
      const L = 7.5;
      this.strk.position.copy(pos).addScaledVector(this.right, (-velRight / sp) * L * 0.5).addScaledVector(this.up, (-velUp / sp) * L * 0.5);
      this.strk.quaternion.copy(camera.quaternion);
      this.strk.rotateZ(Math.atan2(velUp, velRight)); // ljusast i änden mot bossen, svansen bakåt
      this.strk.scale.set(L * 0.5, 1.1, 1);
      this.strkMat.uniforms.uA.value = sk;
    }
    const waveOn = live && s >= 0;
    this.quad.visible = waveOn; this.pts.visible = waveOn && this.tier >= 1; this.shell.visible = waveOn && this.tier >= 3;
    if (!waveOn) return;
    const rad = waveRadius(s);
    const a = waveAlpha(s) + 0.22 * Math.min(1, s / 0.1) * smoothDown(s); // efterglöden tonar ut över svansen, aldrig hastigt
    const u = this.quadMat.uniforms;
    u.uR.value = rad; u.uA.value = Math.min(1.1, a); u.uTime.value = s; u.uTier.value = this.tier;
    u.uEcho.value = waveRadius(s - 0.2) * 0.85; u.uEchoA.value = waveAlpha(s - 0.2) * 0.8;
    this.quad.position.copy(pos); this.quad.quaternion.copy(camera.quaternion);
    if (this.shell.visible) {
      const sr = WAVE_MAX_R * 0.78 * waveRadius(s * 1.05);
      this.shell.position.copy(pos); this.shell.scale.setScalar(Math.max(0.01, sr));
      this.shellMat.uniforms.uA.value = waveAlpha(s * 1.25) * 0.9;
    }
    // gnistor: lyfter från ringen, bågar utåt och slocknar
    const n = SPARKS_BY_TIER[this.tier], pa = this.posAttr.array as Float32Array, ca = this.colAttr.array as Float32Array;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (i >= n) { ca[i * 3] = ca[i * 3 + 1] = ca[i * 3 + 2] = 0; continue; }
      const a0 = this.seedA[i] * Math.PI * 2, delay = this.seedB[i] * 0.2, life = 0.35 + this.seedC[i] * 0.45;
      const age = s - delay, k = age / life;
      if (k < 0 || k > 1) { ca[i * 3] = ca[i * 3 + 1] = ca[i * 3 + 2] = 0; continue; }
      const rr = WAVE_MAX_R * (waveRadius(age) * (0.82 + 0.2 * this.seedC[i]) + 0.12 * k);
      const c = Math.cos(a0), si = Math.sin(a0), lift = Math.sin(k * 3.1) * 0.8 * (this.seedB[i] - 0.5);
      pa[i * 3] = pos.x + this.right.x * c * rr + this.up.x * (si * rr + lift); pa[i * 3 + 1] = pos.y + this.right.y * c * rr + this.up.y * (si * rr + lift); pa[i * 3 + 2] = pos.z + this.right.z * c * rr + this.up.z * (si * rr + lift);
      const f = (1 - k) * (1 - k) * (0.7 + 0.3 * Math.sin(age * 60 + i)) * 1.6;
      ca[i * 3] = 0.45 * f; ca[i * 3 + 1] = 0.8 * f; ca[i * 3 + 2] = 1.0 * f;
    }
    this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of [this.quad, this.shell, this.strk]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.pts.geometry.dispose(); (this.pts.material as THREE.Material).dispose();
  }
}

/** 1 under ringens liv, glider mjukt mot 0 under svansen. */
function smoothDown(s: number): number { const u = Math.min(1, Math.max(0, (s - WAVE_LIFE) / WAVE_TAIL)); return s <= WAVE_LIFE ? 1 : 1 - u * u * (3 - 2 * u); }
