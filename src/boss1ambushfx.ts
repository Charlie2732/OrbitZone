// Bana 1:s boss, Hyperspeed Ambush: utseendet (bara visuellt: ingen skada, ingen träffyta, ingen påverkan på spelet).
// Magenta och orange energi, tydligt annorlunda än entréns blåa våg:
//   laddning:   inåtgående ringar och en het kärna (motsatsen till vågens utåtgående ring)
//   språng/svep: en lång ljusstrimma med het spets bakom bossen; på cylinderns bortre sida syns bara kometen (tefatet döljs, läget är det riktiga)
//   inbromsning: en chockring och en gnistfläkt framåt när bossen når sin plats; kantglöd vid bildens kanter före återkomsten
// Tre nivåer (väljs när manövern börjar):
//   1 låg:   ringar, strimma, få gnistor
//   2 mellan: + kantglöd, eko-ring, fler gnistor
//   3 hög:   + efterbilder längs strimman, gnistspikar på chockringen, flest gnistor
// Allt ritas med 4 anrop (ringar, strimma, kantglöd, gnistor), additivt, utan djuptest. Inga nya modeller: tefatet sträcks bara visuellt (i render.ts).
import * as THREE from 'three';
import { PH_CHARGE, PH_SURGE, PH_CRUISE, PH_BRAKE, PH_RECOVER, chargeLevel, speedLevel, shockAge } from './boss1ambush';

export const RING_R = 8; // ringarnas yttre radie i världsenheter
const TRAIL_MAX = 30; // strimmans längd vid full fart (enheter)
const MAX_SPARKS = 96;
const SPARKS_BY_TIER = [0, 24, 64, MAX_SPARKS];
const SHOCK_LIFE = 0.62;

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const NOISE = /* glsl */ `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y); }`;
const RINGS_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uCharge, uShock, uShockA, uTime;
uniform int uTier;
${NOISE}
void main(){
  float r = length(vUv);
  float ang = atan(vUv.y, vUv.x);
  float v = 0.0;
  for (int k = 0; k < 3; k++) { // inåtgående ringar: växer i ljus medan de dras mot kärnan
    float p = fract(uTime * 1.35 + float(k) / 3.0);
    float rr = mix(1.0, 0.14, p * p);
    v += exp(-pow((r - rr) / (0.022 + 0.03 * p), 2.0)) * sin(3.14159 * p) * uCharge * 1.1;
  }
  v += exp(-r * r * 14.0) * uCharge * 0.9; // het kärna
  float d = r - uShock; // chockringen (utåt) vid landningen
  v += (exp(-pow(d / 0.03, 2.0)) * 1.2 + exp(-abs(d) / 0.12) * 0.35 * step(d, 0.0)) * uShockA;
  if (uTier >= 2) { float de = r - uShock * 0.72; v += exp(-pow(de / 0.045, 2.0)) * 0.7 * uShockA; }
  vec3 tint = vec3(1.0, 0.2, 0.62), hot = vec3(1.0, 0.72, 0.25);
  vec3 rgb = tint * v + hot * max(v - 0.8, 0.0) * 0.8;
  if (uTier >= 3) { float n = vnoise(vec2(ang * 7.0, uTime * 10.0)); rgb += hot * smoothstep(0.6, 0.95, n) * exp(-pow((r - uShock) / 0.12, 2.0)) * uShockA * 1.1; }
  gl_FragColor = vec4(rgb, 1.0);
}`;
const TRAIL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uA, uTime, uHead, uCut;
uniform int uTier;
${NOISE}
void main(){
  float along = clamp(vUv.x * 0.5 + 0.5, 0.0, 1.0); // 0 svans, 1 spets
  float y = vUv.y * 2.0; // -1..1 tvärs över
  float core = exp(-pow(y / 0.07, 2.0)), glow = exp(-pow(y / 0.38, 2.0)) * 0.42;
  float f = (core + glow) * pow(along, 1.5) * (1.0 - uCut * smoothstep(0.62, 1.0, along)); // syns tefatet tonar strimman ut mjukt mot änden (ingen hård kant över skrovet)
  if (uTier >= 2) { float n = vnoise(vec2(along * 38.0 - uTime * 34.0, y * 2.5)); f *= 0.8 + 0.5 * n; }
  float head = exp(-pow((1.0 - along) / 0.06, 2.0)) * exp(-pow(y / 0.55, 2.0)) * uHead;
  if (uTier >= 3) { for (int k = 1; k <= 5; k++) { float pk = 0.9 - float(k) * 0.14; float ex = (along - pk) / 0.045, ey = y / 0.62; f += exp(-(ex * ex + ey * ey)) * (1.0 - float(k) / 6.0) * 0.55; } }
  vec3 tail = vec3(0.95, 0.12, 0.6), mid = vec3(1.0, 0.45, 0.12), hot = vec3(1.0, 0.88, 0.7);
  vec3 col = mix(tail, mid, smoothstep(0.1, 0.65, along));
  gl_FragColor = vec4((col * f + hot * (head * 1.6 + core * pow(along, 4.0) * 0.5 * (1.0 - uCut))) * uA, 1.0);
}`;
const EDGE_VERT = /* glsl */ `attribute vec2 aE; varying vec2 vE; void main(){ vE = aE; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const EDGE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vE; // x: 0 ytterkant … 1 inåt, y: 0 = vänster kant, 1 = höger kant
uniform float uL, uR;
void main(){
  float g = pow(1.0 - vE.x, 2.2) * mix(uL, uR, vE.y);
  vec3 col = mix(vec3(1.0, 0.18, 0.6), vec3(1.0, 0.55, 0.12), 1.0 - vE.x);
  gl_FragColor = vec4(col * g, 1.0);
}`;
const blend = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false } as const;

export interface AmbushFxInput {
  dt: number; time: number; camera: THREE.PerspectiveCamera;
  /** Bossens mitt i världen och dess fart i världen (enheter/s längs banan och i höjd). */
  pos: THREE.Vector3; velX: number; velY: number; velZ: number;
  phase: number; phaseT: number; brakeLen: number; speed: number; vTop: number;
  /** Bossens vinkel relativt kamerans mitt (rad, med tecken) och halva synliga bågen (rad). */
  uCam: number; halfArc: number; tier: number;
  /** Tefatets halva längd på skärmen (enheter, med sträckningen): strimman börjar bakom skrovet. */
  bodyHalf: number;
}

export class Boss1AmbushFx {
  readonly group = new THREE.Group();
  private readonly rings: THREE.Mesh; private readonly ringsMat: THREE.ShaderMaterial;
  private readonly trail: THREE.Mesh; private readonly trailMat: THREE.ShaderMaterial;
  private readonly edges: THREE.Mesh; private readonly edgeMat: THREE.ShaderMaterial; private readonly edgePos: THREE.BufferAttribute;
  private readonly pts: THREE.Points; private readonly posAttr: THREE.BufferAttribute; private readonly colAttr: THREE.BufferAttribute;
  private readonly seedA = new Float32Array(MAX_SPARKS); private readonly seedB = new Float32Array(MAX_SPARKS); private readonly seedC = new Float32Array(MAX_SPARKS);
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3(); private readonly fwd = new THREE.Vector3();
  private readonly launchPos = new THREE.Vector3(); private readonly landPos = new THREE.Vector3();
  private prevPhase = 0; private launchAge = -1; private landAge = -1; private lastDirX = 1; private lastDirY = 0;
  private tierLocked = 3; private exitFlash = 0; private exitSide = 1; private prevInside = true;
  /** Är manövern (eller efterglöden) synlig just nu? */
  active = false;

  constructor() {
    this.ringsMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: RINGS_FRAG, uniforms: { uCharge: { value: 0 }, uShock: { value: 0 }, uShockA: { value: 0 }, uTime: { value: 0 }, uTier: { value: 3 } }, ...blend });
    this.rings = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ringsMat); this.rings.scale.setScalar(RING_R); this.rings.renderOrder = 9; this.rings.frustumCulled = false;
    this.trailMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: TRAIL_FRAG, uniforms: { uA: { value: 0 }, uTime: { value: 0 }, uHead: { value: 1 }, uCut: { value: 0 }, uTier: { value: 3 } }, ...blend });
    this.trail = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), this.trailMat); this.trail.renderOrder = 9; this.trail.frustumCulled = false;
    const eg = new THREE.BufferGeometry();
    this.edgePos = new THREE.BufferAttribute(new Float32Array(8 * 3), 3); this.edgePos.setUsage(THREE.DynamicDrawUsage);
    eg.setAttribute('position', this.edgePos);
    eg.setAttribute('aE', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1]), 2)); // x: 0 ytterkant … 1 inåt; y: 0 vänster kvadrat, 1 höger kvadrat
    eg.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.edgeMat = new THREE.ShaderMaterial({ vertexShader: EDGE_VERT, fragmentShader: EDGE_FRAG, uniforms: { uL: { value: 0 }, uR: { value: 0 } }, side: THREE.DoubleSide, ...blend });
    this.edges = new THREE.Mesh(eg, this.edgeMat); this.edges.renderOrder = 10; this.edges.frustumCulled = false;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3); this.colAttr = new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage); this.colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr); geo.setAttribute('color', this.colAttr);
    this.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.4, sizeAttenuation: false, vertexColors: true, ...blend }));
    this.pts.frustumCulled = false; this.pts.renderOrder = 9;
    this.group.add(this.rings, this.trail, this.edges, this.pts);
    this.group.visible = false;
    for (let i = 0; i < MAX_SPARKS; i++) { this.seedA[i] = Math.random(); this.seedB[i] = Math.random(); this.seedC[i] = Math.random(); }
  }

  /** Förvärmning: gör alla delar synliga (true) så att kompileringen och en osynlig ritning tar med dem, och döljer dem igen (false). */
  reveal(on: boolean): void {
    if (on) { this.rings.visible = this.trail.visible = this.edges.visible = this.pts.visible = true; this.group.visible = true; }
    else if (!this.active) this.group.visible = false;
  }
  reset(): void { this.active = false; this.group.visible = false; this.prevPhase = 0; this.launchAge = this.landAge = -1; this.exitFlash = 0; this.prevInside = true; }

  update(i: AmbushFxInput): void {
    const ph = i.phase;
    if (ph === PH_CHARGE && this.prevPhase !== PH_CHARGE) this.tierLocked = Math.max(1, Math.min(3, Math.round(i.tier)));
    if (ph === PH_SURGE && this.prevPhase !== PH_SURGE) { this.launchPos.copy(i.pos); this.launchAge = 0; }
    if (ph === PH_RECOVER && this.prevPhase !== PH_RECOVER) { this.landPos.copy(i.pos); this.landAge = 0; }
    this.prevPhase = ph;
    if (this.launchAge >= 0) { this.launchAge += i.dt; if (this.launchAge > 0.9) this.launchAge = -1; }
    if (this.landAge >= 0) { this.landAge += i.dt; if (this.landAge > 1.0) this.landAge = -1; }
    const tier = this.tierLocked;
    const sp = speedLevel(i.speed, i.vTop);
    const charge = chargeLevel(ph, i.phaseT);
    const moving = ph === PH_SURGE || ph === PH_CRUISE || ph === PH_BRAKE;
    const age = shockAge(ph, i.phaseT);
    const live = charge > 0.001 || moving || (age >= 0 && age < SHOCK_LIFE) || this.launchAge >= 0 || this.landAge >= 0 || this.exitFlash > 0.001;
    this.active = live;
    if (!live) { this.group.visible = false; this.exitFlash = 0; this.prevInside = true; return; }
    this.group.visible = true;
    this.right.setFromMatrixColumn(i.camera.matrixWorld, 0).normalize(); this.up.setFromMatrixColumn(i.camera.matrixWorld, 1).normalize(); this.fwd.setFromMatrixColumn(i.camera.matrixWorld, 2).normalize().negate();
    const t = i.time;
    // ringar och chockring
    const shock = age >= 0 && age < SHOCK_LIFE ? 1 - (1 - age / 0.55) * (1 - age / 0.55) * (1 - age / 0.55) : 0;
    const shockA = age >= 0 && age < SHOCK_LIFE ? (1 - age / SHOCK_LIFE) ** 2 : 0;
    this.rings.visible = charge > 0.001 || shockA > 0.001;
    if (this.rings.visible) {
      const u = this.ringsMat.uniforms; u.uCharge.value = charge; u.uShock.value = Math.min(1, shock); u.uShockA.value = shockA; u.uTime.value = t; u.uTier.value = tier;
      this.rings.position.copy(i.pos); this.rings.quaternion.copy(i.camera.quaternion);
    }
    // skärmriktningen: kvarhålls från den senaste höga farten, så att gnistfläkten vid landningen pekar framåt
    const vR = i.velX * this.right.x + i.velY * this.right.y + i.velZ * this.right.z, vU = i.velX * this.up.x + i.velY * this.up.y + i.velZ * this.up.z, vm = Math.hypot(vR, vU);
    if (vm > 8) { this.lastDirX = vR / vm; this.lastDirY = vU / vm; }
    // ljusstrimman: bakom bossen, längd efter farten; på bortre sidan (tefatet dolt) är dess spets själva kometen
    const trailA = moving ? sp : 0;
    this.trail.visible = trailA > 0.01;
    if (this.trail.visible) {
      const hidden = Math.abs(i.uCam) > i.halfArc + 0.05;
      const kf = Math.min(4.5, Math.max(1, i.pos.distanceTo(i.camera.position) / 26)); // på bortre sidan är kometen långt borta: bredd och längd växer med avståndet så att den syns
      const L = TRAIL_MAX * (0.25 + 0.75 * sp) * Math.min(2.4, kf);
      const off = hidden ? 0 : i.bodyHalf * 0.8 * Math.min(1, sp * 2);
      this.trail.position.copy(i.pos).addScaledVector(this.right, -this.lastDirX * (L * 0.5 + off)).addScaledVector(this.up, -this.lastDirY * (L * 0.5 + off));
      this.trail.quaternion.copy(i.camera.quaternion); this.trail.rotateZ(Math.atan2(this.lastDirY, this.lastDirX));
      this.trail.scale.set(L * 0.5, 2.6 * Math.pow(kf, 0.9), 1);
      const u = this.trailMat.uniforms; u.uA.value = Math.min(1.15, trailA * 1.15); u.uTime.value = t; u.uHead.value = hidden ? 1 : 0; u.uCut.value = hidden ? 0 : 1; u.uTier.value = tier;
    }
    // kantglöd (nivå 2+): där bossen lämnar bilden, och före återkomsten (när kometen närmar sig bildens kant)
    const inside = Math.abs(i.uCam) < i.halfArc;
    if (moving && this.prevInside && !inside) { this.exitFlash = 1; this.exitSide = i.uCam >= 0 ? 1 : -1; }
    this.prevInside = inside || !moving;
    this.exitFlash = Math.max(0, this.exitFlash - i.dt / 0.5);
    let gl = 0, gr = 0;
    const eL = (this.exitSide < 0 ? this.exitFlash : 0), eR = (this.exitSide > 0 ? this.exitFlash : 0);
    gl = eL; gr = eR;
    if ((ph === PH_CRUISE || ph === PH_BRAKE) && !inside) { // återkomsten: glöd på sidan där bossen kommer in, växer när den närmar sig kanten
      const toEdge = Math.max(0, (Math.abs(i.uCam) - i.halfArc) * 48), speed = Math.max(20, i.speed), tt = toEdge / speed; // sekunder kvar
      const g = Math.max(0, 1 - tt / 0.5);
      if (i.uCam >= 0) gr = Math.max(gr, g); else gl = Math.max(gl, g);
    }
    this.edges.visible = tier >= 2 && (gl > 0.01 || gr > 0.01);
    if (this.edges.visible) {
      const cam = i.camera, D = 2, hh = D * Math.tan((cam.fov * Math.PI) / 360), hw = hh * cam.aspect, ew = hw * 0.16;
      const cx = cam.position.x + this.fwd.x * D, cy = cam.position.y + this.fwd.y * D, cz = cam.position.z + this.fwd.z * D, ea = this.edgePos.array as Float32Array;
      const put = (k: number, sx: number, sy: number): void => { ea[k * 3] = cx + this.right.x * sx + this.up.x * sy; ea[k * 3 + 1] = cy + this.right.y * sx + this.up.y * sy; ea[k * 3 + 2] = cz + this.right.z * sx + this.up.z * sy; };
      put(0, -hw, -hh); put(1, -hw + ew, -hh); put(2, -hw + ew, hh); put(3, -hw, hh); // vänster
      put(4, hw - ew, -hh); put(5, hw, -hh); put(6, hw, hh); put(7, hw - ew, hh); // höger
      this.edgePos.needsUpdate = true;
      this.edgeMat.uniforms.uL.value = gl * 0.8; this.edgeMat.uniforms.uR.value = gr * 0.8;
    }
    // gnistor: ett skur bakåt vid språnget och en fläkt framåt vid landningen
    const n = SPARKS_BY_TIER[tier], pa = this.posAttr.array as Float32Array, ca = this.colAttr.array as Float32Array;
    this.pts.visible = n > 0 && (this.launchAge >= 0 || this.landAge >= 0);
    if (this.pts.visible) {
      const half = MAX_SPARKS / 2;
      for (let k = 0; k < MAX_SPARKS; k++) {
        const launch = k < half, age2 = launch ? this.launchAge : this.landAge, idx = launch ? k : k - half;
        if (idx >= n / 2 || age2 < 0) { ca[k * 3] = ca[k * 3 + 1] = ca[k * 3 + 2] = 0; continue; }
        const life = 0.4 + this.seedC[k] * 0.45, a = age2 - this.seedB[k] * 0.12, kk = a / life;
        if (kk < 0 || kk > 1) { ca[k * 3] = ca[k * 3 + 1] = ca[k * 3 + 2] = 0; continue; }
        const dir = launch ? -1 : 1, spread = (this.seedA[k] - 0.5) * (launch ? 1.1 : 1.5), ang = Math.atan2(this.lastDirY, this.lastDirX) + (dir < 0 ? Math.PI : 0) + spread;
        const spd = (launch ? 26 : 20) * (0.35 + 0.65 * this.seedC[k]), dist = spd * (1 - Math.exp(-3 * a)) / 3;
        const c = Math.cos(ang), s = Math.sin(ang), anchor = launch ? this.launchPos : this.landPos;
        pa[k * 3] = anchor.x + this.right.x * c * dist + this.up.x * s * dist; pa[k * 3 + 1] = anchor.y + this.right.y * c * dist + this.up.y * s * dist; pa[k * 3 + 2] = anchor.z + this.right.z * c * dist + this.up.z * s * dist;
        const f = (1 - kk) * (1 - kk) * (0.7 + 0.3 * Math.sin(a * 60 + k)) * 1.6;
        ca[k * 3] = 1.0 * f; ca[k * 3 + 1] = (0.25 + 0.4 * this.seedA[k]) * f; ca[k * 3 + 2] = (0.55 - 0.45 * this.seedA[k]) * f;
      }
      this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const m of [this.rings, this.trail, this.edges]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.pts.geometry.dispose(); (this.pts.material as THREE.Material).dispose();
  }
}
