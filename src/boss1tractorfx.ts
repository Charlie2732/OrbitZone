// Bana 1:s boss, Tractor Beam: utseendet (bara visuellt: ingen skada, ingen träffyta). Blå energi, tydligt annorlunda än Ambush (magenta/orange) och entréns våg.
//   förvarning: kärnan undertill laddar (glöd med strålar), partiklar dras in mot den, och konens ytterkant syns svagt (visar exakt var dragkraften kommer att verka)
//   strålen:    en genomskinlig blå kon med roterande ljusband, uppåtgående strimmor, elektriska bågar och kantglöd, plus energipartiklar som spiralerar uppåt mot tefatet
//   slut:       strålen och kärnan tonar mjukt ut
// Konens mått är exakt dragkraftens (TRACTOR_* i boss1tractor.ts): den synliga strålen och området där kraften verkar är samma sak.
// Tre nivåer (väljs när attacken börjar): 1 band + kant + kärna + få partiklar, 2 + strimmor och inre kärnstråle + fler partiklar, 3 + elektriska bågar + flest partiklar.
// 4 anrop (kon, inre kon, kärnglöd, partiklar), additivt. Partiklarna räknas helt i vertex-shadern (ingen CPU-uppdatering per partikel).
import * as THREE from 'three';
import { TRACTOR_LEN, TRACTOR_W0, TRACTOR_WK, TR_CHARGE, TR_BEAM, TR_FADE } from './boss1tractor';

const MAX_P = 256;
const P_BY_TIER = [0, 56, 128, MAX_P];
/** Strålen börjar lite ovanför träffytans undersida (inne i tefatet), men dragkraften börjar exakt vid undersidan (h = 0). */
const TOP_OVERLAP = 0.5;

const NOISE = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y); }`;
const CONE_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const CONE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
uniform float uBeam, uCharge, uTime, uInner;
uniform int uTier;
${NOISE}
void main(){
  float v = vUv.y;                       // 1 överst (vid tefatet), 0 längst ner
  float u = vUv.x;
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6); // kanterna (silhuetten) glöder mest
  float topFade = smoothstep(1.0, 0.93, v);                             // mjuk övergång in i tefatet
  float botFade = smoothstep(0.0, 0.38, v);                             // strålen tonar ut nedåt
  float a = u * 6.2831853;
  float bands = pow(0.5 + 0.5 * sin(a * 3.0 + uTime * 2.4 + v * 7.0), 6.0) * 0.9 + pow(0.5 + 0.5 * sin(a * 5.0 - uTime * 3.1 - v * 4.0), 8.0) * 0.7;
  float streak = 0.0;
  if (uTier >= 2) streak = smoothstep(0.62, 0.95, vn(vec2(u * 34.0 + uTime * 0.6, v * 2.2 - uTime * 3.4))) * 0.9; // uppåtgående strimmor
  float arc = 0.0;
  if (uTier >= 3) {                                                    // elektriska bågar: tunna, hoppande linjer längs strålen
    float n = vn(vec2(u * 9.0 + floor(uTime * 9.0) * 3.7, v * 7.0 - uTime * 5.0));
    arc = (1.0 - smoothstep(0.0, 0.06, abs(n - 0.5))) * step(0.55, h21(vec2(floor(uTime * 9.0), floor(u * 9.0)))) * 1.4;
  }
  float body = 0.07 + 1.3 * bands + streak * 2.0 + arc * 2.2;
  float beam = (body * (0.45 + 0.9 * fres) + 0.5 * fres) * topFade * botFade * uBeam;
  // förvarning: bara konens kant, svagt och pulserande (visar var dragkraften kommer att verka)
  float pre = fres * fres * (0.22 + 0.12 * sin(uTime * 9.0)) * botFade * topFade * uCharge * (1.0 - uBeam);
  float k = beam + pre;
  vec3 deep = vec3(0.10, 0.42, 1.0), light = vec3(0.55, 0.88, 1.0), white = vec3(0.9, 0.97, 1.0);
  vec3 col = mix(deep, light, clamp(k * 0.8, 0.0, 1.0)) * k + white * max(k - 0.9, 0.0) * 0.6;
  col *= mix(1.0, 1.7, uInner);
  gl_FragColor = vec4(col, 1.0);
}`;
const CORE_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const CORE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uCharge, uBeam, uTime;
void main(){
  float r = length(vUv), ang = atan(vUv.y, vUv.x);
  float lvl = max(uCharge, uBeam);
  float pulse = 0.85 + 0.15 * sin(uTime * (8.0 + 14.0 * uCharge));
  float glow = exp(-r * r * 5.5) * lvl * pulse;
  float hot = exp(-r * r * 26.0) * lvl * (0.8 + 0.8 * uCharge);
  float rays = pow(0.5 + 0.5 * sin(ang * 9.0 + uTime * 3.0), 6.0) * exp(-r * 3.2) * (1.0 - r) * uCharge * (1.0 - uBeam) * 0.9; // strålar in mot kärnan under laddningen
  float ring = exp(-pow((r - mix(0.95, 0.3, uCharge)) / 0.05, 2.0)) * uCharge * (1.0 - uBeam) * 0.8; // en ring som dras in
  vec3 c = vec3(0.2, 0.55, 1.0) * (glow + rays + ring) + vec3(0.85, 0.95, 1.0) * hot;
  gl_FragColor = vec4(c, 1.0);
}`;
const PT_VERT = /* glsl */ `
attribute vec3 aSeed;
uniform float uTime, uBeam, uCharge, uPx, uH;
varying float vA;
void main(){
  float spd = 0.34 + 0.3 * aSeed.y;
  float p = fract(aSeed.x + uTime * spd);
  // strålen: stiger från nedre kanten spiralerande uppåt mot tefatet
  float h = ${TRACTOR_LEN.toFixed(2)} * (1.0 - p);
  float w = (${TRACTOR_W0.toFixed(2)} + ${TRACTOR_WK.toFixed(2)} * h) * (0.25 + 0.7 * aSeed.y);
  float ang = aSeed.z * 6.2831853 + uTime * (1.2 + aSeed.y * 1.4) + p * 5.0;
  vec3 pb = vec3(cos(ang) * w, -h, sin(ang) * w);
  // laddning: ett skal av partiklar dras in mot kärnan
  float rr = 3.6 * (1.0 - p) * (0.5 + 0.7 * aSeed.y);
  float a2 = aSeed.z * 6.2831853 + p * 3.0, b2 = (aSeed.y - 0.5) * 3.14159;
  vec3 pc = vec3(cos(a2) * cos(b2), sin(b2), sin(a2) * cos(b2)) * rr;
  float mixB = clamp(uBeam * 4.0, 0.0, 1.0);
  vec3 pos = mix(pc, pb, mixB);
  vA = mix(uCharge * sin(3.14159 * p), uBeam * (0.35 + 0.65 * sin(3.14159 * p)), mixB);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, uPx * (0.5 + aSeed.y) * projectionMatrix[1][1] * uH * 0.5 / -mv.z);
}`;
const PT_FRAG = /* glsl */ `
precision highp float; varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5); float s = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(0.35, 0.75, 1.0) * s * s * vA * 1.6 + vec3(0.8, 0.95, 1.0) * s * s * s * vA * 0.7, 1.0); }`;
const blend = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false } as const;

export interface TractorFxInput {
  dt: number; time: number; camera: THREE.PerspectiveCamera;
  /** Strålens början: mitten av tefatets träffyta undersida i världen. */
  pos: THREE.Vector3;
  phase: number; charge: number; pull: number; tier: number;
  /** Höjden på ritytan i bildpunkter (för partiklarnas storlek). */
  viewH: number;
}

export class Boss1TractorFx {
  readonly group = new THREE.Group();
  private readonly cone: THREE.Mesh; private readonly inner: THREE.Mesh; private readonly core: THREE.Mesh; private readonly pts: THREE.Points;
  private readonly coneMat: THREE.ShaderMaterial; private readonly innerMat: THREE.ShaderMaterial; private readonly coreMat: THREE.ShaderMaterial; private readonly ptMat: THREE.ShaderMaterial;
  private tierLocked = 3; private prevPhase = 0;
  active = false;

  constructor() {
    // strålen går från h = -TOP_OVERLAP (inne i tefatet) till h = LEN: förläng konen uppåt med samma lutning
    const len = TRACTOR_LEN + TOP_OVERLAP, wTop = TRACTOR_W0 - TRACTOR_WK * TOP_OVERLAP;
    const full = new THREE.CylinderGeometry(wTop, TRACTOR_W0 + TRACTOR_WK * TRACTOR_LEN, len, 56, 1, true);
    const mk = (inner: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: CONE_VERT, fragmentShader: CONE_FRAG, uniforms: { uBeam: { value: 0 }, uCharge: { value: 0 }, uTime: { value: 0 }, uInner: { value: inner }, uTier: { value: 3 } }, side: THREE.DoubleSide, depthTest: true, ...blend });
    this.coneMat = mk(0); this.innerMat = mk(1);
    this.cone = new THREE.Mesh(full, this.coneMat); this.cone.position.y = -(TRACTOR_LEN - TOP_OVERLAP) / 2; this.cone.renderOrder = 8; this.cone.frustumCulled = false;
    this.inner = new THREE.Mesh(full, this.innerMat); this.inner.position.y = this.cone.position.y; this.inner.scale.set(0.36, 1, 0.36); this.inner.renderOrder = 9; this.inner.frustumCulled = false;
    this.coreMat = new THREE.ShaderMaterial({ vertexShader: CORE_VERT, fragmentShader: CORE_FRAG, uniforms: { uCharge: { value: 0 }, uBeam: { value: 0 }, uTime: { value: 0 } }, depthTest: false, ...blend });
    this.core = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.coreMat); this.core.renderOrder = 10; this.core.frustumCulled = false;
    const pg = new THREE.BufferGeometry(), seed = new Float32Array(MAX_P * 3);
    for (let i = 0; i < MAX_P; i++) { seed[i * 3] = Math.random(); seed[i * 3 + 1] = Math.random(); seed[i * 3 + 2] = Math.random(); }
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_P * 3), 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.ptMat = new THREE.ShaderMaterial({ vertexShader: PT_VERT, fragmentShader: PT_FRAG, uniforms: { uTime: { value: 0 }, uBeam: { value: 0 }, uCharge: { value: 0 }, uPx: { value: 0.3 }, uH: { value: 720 } }, depthTest: true, ...blend });
    this.pts = new THREE.Points(pg, this.ptMat); this.pts.frustumCulled = false; this.pts.renderOrder = 9;
    this.group.add(this.cone, this.inner, this.core, this.pts);
    this.group.visible = false;
  }

  /** Förvärmning: gör alla delar synliga (true) så att kompileringen och en osynlig ritning tar med dem, och döljer dem igen (false). */
  reveal(on: boolean): void {
    if (on) { this.cone.visible = this.inner.visible = this.core.visible = this.pts.visible = true; this.group.visible = true; this.pts.geometry.setDrawRange(0, 8); }
    else if (!this.active) this.group.visible = false;
  }
  reset(): void { this.active = false; this.group.visible = false; this.prevPhase = 0; }

  update(i: TractorFxInput): void {
    const live = i.phase >= TR_CHARGE - 1 && i.phase <= TR_FADE && (i.charge > 0.001 || i.pull > 0.001);
    if (i.phase === 1 && this.prevPhase !== 1) this.tierLocked = Math.max(1, Math.min(3, Math.round(i.tier)));
    this.prevPhase = i.phase;
    this.active = live;
    if (!live) { this.group.visible = false; return; }
    this.group.visible = true;
    const tier = this.tierLocked, t = i.time, beam = Math.min(1, i.pull), charge = i.phase === TR_CHARGE ? i.charge : i.phase >= TR_BEAM ? 1 : 0;
    this.group.position.copy(i.pos);
    const cu = this.coneMat.uniforms, iu = this.innerMat.uniforms;
    cu.uBeam.value = beam; cu.uCharge.value = charge; cu.uTime.value = t; cu.uTier.value = tier;
    this.inner.visible = tier >= 2 && beam > 0.01; iu.uBeam.value = beam; iu.uCharge.value = 0; iu.uTime.value = t * 1.2; iu.uTier.value = 1;
    // kärnglöd: kamerariktad, växer under laddningen
    const lvl = Math.max(charge, beam), size = (1.0 + 2.1 * lvl) * (0.95 + 0.05 * Math.sin(t * 14));
    this.core.quaternion.copy(i.camera.quaternion); this.core.scale.setScalar(size); this.core.position.set(0, 0.25, 0);
    const ku = this.coreMat.uniforms; ku.uCharge.value = i.phase === TR_CHARGE ? charge : 0; ku.uBeam.value = beam; ku.uTime.value = t;
    const n = P_BY_TIER[tier]; this.pts.visible = n > 0; this.pts.geometry.setDrawRange(0, n);
    const pu = this.ptMat.uniforms; pu.uTime.value = t; pu.uBeam.value = beam; pu.uCharge.value = i.phase === TR_CHARGE ? charge : 0; pu.uH.value = i.viewH;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.cone.geometry.dispose(); this.core.geometry.dispose(); this.pts.geometry.dispose();
    this.coneMat.dispose(); this.innerMat.dispose(); this.coreMat.dispose(); this.ptMat.dispose();
  }
}
