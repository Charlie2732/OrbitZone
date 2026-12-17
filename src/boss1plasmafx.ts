// (Utseende: vitblå kärna, elektriskt blått och cyan sken, mjuk gloria; siktlinjen är en tunn, streckad cyanlinje.)
// Bana 1:s boss, Plasma Beam: utseendet (bara visuellt: träffen avgörs i entities.ts med samma geometri, boss1plasma.ts).
//   uppladdning: orange energikärna under tefatet som växer, ringar som dras in, energipartiklar som flyger in, elektriska bågar; en tunn siktlinje som följer målet och sedan låses
//   avfyrning:   blixt vid kärnan, en vitglödande kärnstråle i orange lager som flödar utåt med elektriska bågar och gnistor; mjuk uttoning
// Strålen, siktlinjen och partiklarna räknas i vertex-shadern längs samma båge och höjd som träffytan (båge = radie · vinkel, höjd = y0 + lutning · båge), så de följer cylinderns krökning exakt.
// Strålens synliga halva bredd är PLASMA_HALF, samma som träffytan. Två korsade band (lodrätt och radiellt) ger volym från alla håll.
// 4 anrop (stråle, siktlinje, kärna, partiklar), additivt. Tre nivåer: 1 lager + få partiklar, 2 + elektriska bågar, 3 + flest partiklar och extra ringar.
import * as THREE from 'three';
import { RADIUS } from './world';
import { PLASMA_HALF, PLASMA_LOCK_AT, PL_AIM, PL_LOCK, PL_FIRE, PL_FADE } from './boss1plasma';

const MAX_P = 128;
const P_BY_TIER = [0, 36, 80, 128]; // halverat: en renare stråle
const SEG = 64;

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
void main(){
  float t = vUv.x, sd = abs(vUv.y);
  // vit smal kärna, cyan innerskens, elektriskt blått sken och en bred mjuk gloria: alla toner ut mjukt mot bandets kant, så inga synliga kanter
  float core = exp(-sd * sd * 150.0), inner = exp(-sd * sd * 26.0), halo = exp(-sd * sd * 6.0), wide = exp(-sd * sd * 2.4);
  float pulse = 1.0 + 0.09 * sin(t * 24.0 - uTime * 20.0) + 0.05 * sin(t * 61.0 - uTime * 33.0); // subtil energi längs strålen
  float edge = smoothstep(1.0, 0.4, sd), tip = smoothstep(1.0, 0.72, t), root = 1.0 + 1.4 * exp(-t * 14.0);
  float amp = edge * tip * root * pulse * uBeam * (1.0 + uFlash * 1.1);
  vec3 blue = vec3(0.04, 0.32, 1.0), cyan = vec3(0.08, 0.82, 1.0), white = vec3(0.88, 0.97, 1.0);
  vec3 col = (blue * (wide * 0.38 + halo * 0.7) + cyan * inner * 0.95 + white * core * 1.5) * amp;
  gl_FragColor = vec4(col, 1.0);
}`;
const AIM_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv; uniform float uAim, uTime, uLock;
void main(){
  // siktlinjen: tunn, streckad, blekt cyan och utan sken, så att den inte kan förväxlas med den breda, lysande strålen
  float t = vUv.x, sd = abs(vUv.y);
  float line = exp(-sd * sd * 7.0);
  float dash = mix(step(0.0, sin(t * 70.0 - uTime * 30.0)), 1.0, uLock); // streckad under målsökningen, hel och stilla när riktningen är låst
  float fade = smoothstep(1.0, 0.7, t) * (0.5 + 0.5 * smoothstep(0.0, 0.1, t));
  float k = line * dash * fade * uAim;
  gl_FragColor = vec4(vec3(0.25, 0.8, 1.0) * k * 0.85 + vec3(0.8, 0.97, 1.0) * k * k * 0.35, 1.0);
}`;
const CORE_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CORE_FRAG = /* glsl */ `
precision highp float; varying vec2 vUv; uniform float uCharge, uBeam, uFlash, uTime; uniform int uTier;
void main(){
  float r = length(vUv);
  float lvl = max(uCharge, uBeam);
  float pulse = 0.88 + 0.12 * sin(uTime * (10.0 + 24.0 * uCharge));
  float glow = exp(-r * r * 15.0) * lvl * pulse, wide = exp(-r * r * 5.0) * lvl * 0.12; // koncentrerad punkt med liten gloria
  float hot = exp(-r * r * 60.0) * lvl * (0.8 + 1.0 * uCharge + 1.2 * uFlash), pt = exp(-r * r * 380.0) * lvl * 1.6;
  float flash = exp(-r * r * 22.0) * uFlash * 1.8;
  vec3 c = vec3(0.06, 0.55, 1.0) * (glow * 1.1 + wide) + vec3(0.1, 0.85, 1.0) * glow * 0.4 + vec3(0.9, 0.98, 1.0) * (hot + flash + pt);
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
void main(){ float d = length(gl_PointCoord - 0.5); float s = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(0.08, 0.6, 1.0) * s * s * s * vA * 1.1 + vec3(0.8, 0.97, 1.0) * s * s * s * s * s * vA * 0.75, 1.0); }`;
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
    this.ptMat = new THREE.ShaderMaterial({ vertexShader: PT_VERT, fragmentShader: PT_FRAG, uniforms: { ...path(), uO: { value: new THREE.Vector3() }, uHalf: { value: PLASMA_HALF }, uTime: { value: 0 }, uBeam: { value: 0 }, uCharge: { value: 0 }, uPx: { value: 0.21 }, uH: { value: 720 } }, depthTest: true, ...blend });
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
