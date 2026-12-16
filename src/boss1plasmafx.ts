// Bana 1:s boss, Plasma Beam: utseendet (bara visuellt: träffen avgörs i entities.ts med samma geometri, boss1plasma.ts).
//   uppladdning: orange energikärna under tefatet som växer, ringar som dras in, energipartiklar som flyger in, elektriska bågar; en tunn siktlinje som följer målet och sedan låses
//   avfyrning:   blixt vid kärnan, en vitglödande kärnstråle i orange lager som flödar utåt med elektriska bågar och gnistor; mjuk uttoning
// Strålen, siktlinjen och partiklarna räknas i vertex-shadern längs samma båge och höjd som träffytan (båge = radie · vinkel, höjd = y0 + lutning · båge), så de följer cylinderns krökning exakt.
// Strålens synliga halva bredd är PLASMA_HALF, samma som träffytan. Två korsade band (lodrätt och radiellt) ger volym från alla håll.
// 4 anrop (stråle, siktlinje, kärna, partiklar), additivt. Tre nivåer: 1 lager + få partiklar, 2 + elektriska bågar, 3 + flest partiklar och extra ringar.
import * as THREE from 'three';
import { RADIUS } from './world';
import { PLASMA_HALF, PLASMA_LOCK_AT, PL_AIM, PL_LOCK, PL_FIRE, PL_FADE } from './boss1plasma';

const MAX_P = 256;
const P_BY_TIER = [0, 72, 160, MAX_P];
const SEG = 64;

const NOISE = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y); }`;
const PATH = /* glsl */ `
uniform float uTheta, uY0, uSlope, uDir, uLen, uR;
vec3 pathAt(float s, float dRad, float dY){ float th = uTheta + uDir * s / uR; return vec3((uR + dRad) * sin(th), uY0 + uSlope * s + dY, (uR + dRad) * cos(th)); }`;

const BEAM_VERT = /* glsl */ `
attribute vec3 aP; uniform float uWidth; varying vec2 vUv;
${PATH}
void main(){
  float t = aP.x, w = uWidth * (0.5 + 0.5 * smoothstep(0.0, 0.07, t)) * (1.0 - 0.12 * t);
  vec3 pos = aP.z > 0.5 ? pathAt(t * uLen, aP.y * w, 0.0) : pathAt(t * uLen, 0.0, aP.y * w);
  vUv = vec2(t, aP.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;
const BEAM_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv;
uniform float uBeam, uFlash, uTime; uniform int uTier;
${NOISE}
void main(){
  float t = vUv.x, sd = abs(vUv.y);
  float core = exp(-sd * sd * 20.0), mid = exp(-sd * sd * 5.5);
  float flow = 0.55 + 0.45 * sin(t * 62.0 - uTime * 46.0 + sd * 7.0) * (0.6 + 0.4 * vn(vec2(t * 18.0 - uTime * 26.0, sd * 4.0)));
  float arc = 0.0;
  if (uTier >= 2) {
    float n = vn(vec2(t * 34.0 - uTime * 34.0, floor(uTime * 26.0) * 1.7));
    float pos = (n - 0.5) * 1.7;
    arc = exp(-pow((vUv.y - pos) / 0.05, 2.0)) * step(0.45, h21(vec2(floor(t * 16.0), floor(uTime * 22.0))));
    if (uTier >= 3) { float n2 = vn(vec2(t * 52.0 + uTime * 40.0, floor(uTime * 31.0) * 2.3)); arc += exp(-pow((vUv.y - (n2 - 0.5) * 1.5) / 0.04, 2.0)) * step(0.55, h21(vec2(floor(t * 24.0), floor(uTime * 28.0) + 7.0))); }
  }
  float edge = smoothstep(1.0, 0.5, sd), tip = smoothstep(1.0, 0.72, t), root = 1.0 + 2.2 * exp(-t * 11.0);
  float hot = (mid * flow * 1.0 + core * 1.9 + arc * 1.7) * edge * tip * root;
  hot *= uBeam * (1.0 + uFlash * 1.8);
  vec3 orange = vec3(1.0, 0.42, 0.06), white = vec3(1.0, 0.93, 0.78);
  vec3 col = orange * hot + white * core * edge * tip * uBeam * (1.1 + uFlash) + white * arc * edge * 0.8 * uBeam;
  gl_FragColor = vec4(col, 1.0);
}`;
const AIM_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv; uniform float uAim, uTime, uLock;
void main(){
  float t = vUv.x, sd = abs(vUv.y);
  float line = exp(-sd * sd * 4.0);
  float dash = mix(0.55 + 0.45 * sin(t * 90.0 - uTime * 34.0), 1.0, uLock); // löper under målsökningen, hel linje när riktningen är låst
  float fade = smoothstep(1.0, 0.7, t) * (0.5 + 0.5 * smoothstep(0.0, 0.1, t));
  float k = line * dash * fade * uAim;
  gl_FragColor = vec4(vec3(1.0, 0.55, 0.18) * k * 1.4 + vec3(1.0, 0.95, 0.85) * k * k * 0.9, 1.0);
}`;
const CORE_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CORE_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv; uniform float uCharge, uBeam, uFlash, uTime; uniform int uTier;
${NOISE}
void main(){
  float r = length(vUv), ang = atan(vUv.y, vUv.x);
  float lvl = max(uCharge, uBeam);
  float pulse = 0.85 + 0.15 * sin(uTime * (10.0 + 24.0 * uCharge));
  float glow = exp(-r * r * 4.5) * lvl * pulse;
  float hot = exp(-r * r * 22.0) * lvl * (0.9 + 1.2 * uCharge + 1.5 * uFlash);
  float ch = uCharge * (1.0 - uBeam);
  float rays = pow(0.5 + 0.5 * sin(ang * 11.0 + uTime * 4.0), 7.0) * exp(-r * 2.6) * (1.0 - r) * ch;
  float ring = exp(-pow((r - mix(0.95, 0.25, ch)) / 0.045, 2.0)) * ch * 0.9;
  if (uTier >= 3) ring += exp(-pow((r - mix(0.7, 0.2, fract(ch * 2.0))) / 0.035, 2.0)) * ch * 0.6;
  float arcs = 0.0;
  if (uTier >= 2) { float n = vn(vec2(ang * 3.0 + floor(uTime * 20.0) * 5.1, r * 6.0 - uTime * 8.0)); arcs = smoothstep(0.78, 0.95, n) * exp(-r * 1.9) * (1.0 - r) * lvl * 1.8; }
  float flash = exp(-r * r * 9.0) * uFlash * 2.2;
  vec3 c = vec3(1.0, 0.42, 0.07) * (glow * 1.3 + rays + ring + arcs) + vec3(1.0, 0.93, 0.78) * (hot + flash);
  gl_FragColor = vec4(c * (1.0 - smoothstep(0.85, 1.0, r)), 1.0);
}`;
const PT_VERT = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime, uBeam, uCharge, uPx, uH, uHalf; uniform vec3 uO;
varying float vA;
${PATH}
void main(){
  float spd = 0.45 + 0.5 * aSeed.y;
  float p = fract(aSeed.x + uTime * spd);
  float rr = 5.0 * (1.0 - p) * (0.4 + 0.8 * aSeed.y);
  float a2 = aSeed.z * 6.2831853 + p * 4.0, b2 = (aSeed.y - 0.5) * 3.14159;
  vec3 pc = uO + vec3(cos(a2) * cos(b2), sin(b2), sin(a2) * cos(b2)) * rr;
  float s = p * uLen, ang = aSeed.z * 6.2831853 + uTime * 7.0 + p * 9.0;
  float rad = uHalf * (0.25 + 1.3 * aSeed.y) * (0.4 + p);
  vec3 pb = pathAt(s, cos(ang) * rad, sin(ang) * rad);
  float mixB = clamp(uBeam * 5.0, 0.0, 1.0);
  vec3 pos = mix(pc, pb, mixB);
  vA = mix(uCharge * sin(3.14159 * p), uBeam * (0.4 + 0.6 * sin(3.14159 * p)) * (1.0 - 0.6 * p), mixB);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, uPx * (0.5 + aSeed.y) * projectionMatrix[1][1] * uH * 0.5 / -mv.z);
}`;
const PT_FRAG = /* glsl */ `
precision highp float; varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5); float s = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(1.0, 0.5, 0.1) * s * s * vA * 1.9 + vec3(1.0, 0.92, 0.75) * s * s * s * vA * 0.9, 1.0); }`;
const blend = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;

export interface PlasmaFxInput {
  time: number; camera: THREE.PerspectiveCamera;
  phase: number; phaseT: number; charge: number; beam: number; tier: number;
  /** Strålens utgångspunkt (vinkel, höjd), riktning, lutning och verkliga längd. */
  theta: number; y0: number; dir: number; slope: number; len: number;
  viewH: number;
}

export class Boss1PlasmaFx {
  readonly group = new THREE.Group();
  private readonly beam: THREE.Mesh; private readonly aim: THREE.Mesh; private readonly core: THREE.Mesh; private readonly pts: THREE.Points;
  private readonly beamMat: THREE.ShaderMaterial; private readonly aimMat: THREE.ShaderMaterial; private readonly coreMat: THREE.ShaderMaterial; private readonly ptMat: THREE.ShaderMaterial;
  private tierLocked = 3; private prevPhase = 0;
  active = false;

  constructor() {
    const ribbons = (kinds: number): THREE.BufferGeometry => {
      const pos: number[] = [], idx: number[] = [];
      for (let k = 0; k < kinds; k++) for (let i = 0; i <= SEG; i++) { const t = i / SEG; pos.push(t, -1, k, t, 0, k, t, 1, k); }
      for (let k = 0; k < kinds; k++) for (let i = 0; i < SEG; i++) { const o = (k * (SEG + 1) + i) * 3; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos.length), 3)); g.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
      return g;
    };
    const path = (): Record<string, THREE.IUniform> => ({ uTheta: { value: 0 }, uY0: { value: 0 }, uSlope: { value: 0 }, uDir: { value: 1 }, uLen: { value: 30 }, uR: { value: RADIUS } });
    this.beamMat = new THREE.ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, uniforms: { ...path(), uWidth: { value: PLASMA_HALF }, uBeam: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uTier: { value: 3 } }, side: THREE.DoubleSide, depthTest: true, ...blend });
    this.aimMat = new THREE.ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: AIM_FRAG, uniforms: { ...path(), uWidth: { value: 0.1 }, uAim: { value: 0 }, uLock: { value: 0 }, uTime: { value: 0 } }, side: THREE.DoubleSide, depthTest: true, ...blend });
    this.beam = new THREE.Mesh(ribbons(2), this.beamMat); this.beam.frustumCulled = false; this.beam.renderOrder = 9;
    this.aim = new THREE.Mesh(ribbons(2), this.aimMat); this.aim.frustumCulled = false; this.aim.renderOrder = 8;
    this.coreMat = new THREE.ShaderMaterial({ vertexShader: CORE_VERT, fragmentShader: CORE_FRAG, uniforms: { uCharge: { value: 0 }, uBeam: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uTier: { value: 3 } }, depthTest: false, ...blend });
    this.core = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.coreMat); this.core.renderOrder = 10; this.core.frustumCulled = false;
    const pg = new THREE.BufferGeometry(), seed = new Float32Array(MAX_P * 3);
    for (let i = 0; i < MAX_P; i++) { seed[i * 3] = Math.random(); seed[i * 3 + 1] = Math.random(); seed[i * 3 + 2] = Math.random(); }
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_P * 3), 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.ptMat = new THREE.ShaderMaterial({ vertexShader: PT_VERT, fragmentShader: PT_FRAG, uniforms: { ...path(), uO: { value: new THREE.Vector3() }, uHalf: { value: PLASMA_HALF }, uTime: { value: 0 }, uBeam: { value: 0 }, uCharge: { value: 0 }, uPx: { value: 0.3 }, uH: { value: 720 } }, depthTest: true, ...blend });
    this.pts = new THREE.Points(pg, this.ptMat); this.pts.frustumCulled = false; this.pts.renderOrder = 9;
    this.group.add(this.beam, this.aim, this.core, this.pts);
    this.group.visible = false;
  }

  /** Förvärmning: gör alla delar synliga (true) så att kompileringen tar med dem, och döljer dem igen (false). */
  reveal(on: boolean): void {
    if (on) { this.beam.visible = this.aim.visible = this.core.visible = this.pts.visible = true; this.group.visible = true; this.pts.geometry.setDrawRange(0, 8); }
    else if (!this.active) this.group.visible = false;
  }
  reset(): void { this.active = false; this.group.visible = false; this.prevPhase = 0; }

  update(i: PlasmaFxInput): void {
    const live = i.phase >= PL_AIM && i.phase <= PL_FADE && (i.charge > 0.001 || i.beam > 0.001);
    if (i.phase === PL_AIM && this.prevPhase !== PL_AIM) this.tierLocked = Math.max(1, Math.min(3, Math.round(i.tier)));
    this.prevPhase = i.phase;
    this.active = live;
    if (!live) { this.group.visible = false; return; }
    this.group.visible = true;
    const tier = this.tierLocked, t = i.time, fire = i.phase === PL_FIRE;
    const flash = fire ? Math.max(0, 1 - i.phaseT / 0.14) : 0;
    const setPath = (u: Record<string, THREE.IUniform>): void => { u.uTheta.value = i.theta; u.uY0.value = i.y0; u.uSlope.value = i.slope; u.uDir.value = i.dir; u.uLen.value = i.len; };
    const bu = this.beamMat.uniforms; setPath(bu); bu.uBeam.value = i.beam; bu.uFlash.value = flash; bu.uTime.value = t; bu.uTier.value = tier; this.beam.visible = i.beam > 0.005;
    const au = this.aimMat.uniforms; setPath(au); au.uTime.value = t;
    const aimOn = i.phase === PL_AIM || i.phase === PL_LOCK;
    au.uAim.value = !aimOn ? 0 : i.phase === PL_AIM ? (0.3 + 0.55 * Math.min(1, i.phaseT / PLASMA_LOCK_AT)) * (0.8 + 0.2 * Math.sin(t * 40)) : 1.0; au.uLock.value = i.phase === PL_LOCK ? 1 : 0; this.aim.visible = aimOn;
    const ox = RADIUS * Math.sin(i.theta), oz = RADIUS * Math.cos(i.theta);
    const lvl = Math.max(i.charge, i.beam), size = (0.9 + 3.6 * i.charge * (fire ? 0.8 : 1) + 1.6 * flash) * (0.95 + 0.05 * Math.sin(t * 17));
    this.core.quaternion.copy(i.camera.quaternion); this.core.scale.setScalar(size * (lvl > 0 ? 1 : 0)); this.core.position.set(ox, i.y0, oz);
    const ku = this.coreMat.uniforms; ku.uCharge.value = fire || i.phase === PL_FADE ? i.charge * 0.6 : i.charge; ku.uBeam.value = i.beam; ku.uFlash.value = flash; ku.uTime.value = t; ku.uTier.value = tier;
    const n = P_BY_TIER[tier]; this.pts.visible = n > 0; this.pts.geometry.setDrawRange(0, n);
    const pu = this.ptMat.uniforms; setPath(pu); pu.uO.value.set(ox, i.y0, oz); pu.uTime.value = t; pu.uBeam.value = i.beam; pu.uCharge.value = fire || i.phase === PL_FADE ? 0 : i.charge; pu.uH.value = i.viewH;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.beam.geometry.dispose(); this.aim.geometry.dispose(); this.core.geometry.dispose(); this.pts.geometry.dispose();
    this.beamMat.dispose(); this.aimMat.dispose(); this.coreMat.dispose(); this.ptMat.dispose();
  }
}
