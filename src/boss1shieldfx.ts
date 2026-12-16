// Bana 1:s boss, Energy Shield: utseendet (bara visuellt: absorptionen avgörs i entities.ts med samma ellips, boss1shield.ts).
// Ett enda genomskinligt isblått 3D-skal (ellipsoid) som omsluter hela tefatet: kanten glöder (fresnel), mitten är nästan helt klar så att tefatet syns tydligt,
// ett regelbundet nät av tunna, skarpa sexkantslinjer (en projektion per sida, inga överlagrade nät), energipulser som glider längs skalet, enstaka sexkanter som pulserar, cyanblå elektriska urladdningar och, vid varje absorberat skott, närliggande sexkanter som tänds intensivt och tonar ut.
// Ingen billboard och ingen yta med raka kanter: allt sitter på skalets egen geometri och är noll i mitten, så ingen rektangel eller bakgrundsglöd kan uppstå.
// 1 ritanrop. Tre nivåer: 1 skal + sexkanter, 2 + träffvågor och cellpuls, 3 + elektriska urladdningar. Spelmekaniken är identisk på alla nivåer.
import * as THREE from 'three';
import { SH_WARN, SH_ON, SH_FADE } from './boss1shield';

const MAX_HITS = 8, HIT_LIFE = 0.85;

const VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vO;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; vO = normalize(position); gl_Position = projectionMatrix * mv; }`;
const FRAG = /* glsl */ `
precision highp float;
varying vec3 vN; varying vec3 vV; varying vec3 vO;
uniform float uLevel, uKeep, uTime, uFlash, uTier;
uniform vec4 uHit[${MAX_HITS}];
const vec3 ICE = vec3(0.22, 0.60, 1.0);
const vec3 SILVER = vec3(0.90, 0.96, 1.0);
const vec3 CYAN = vec3(0.08, 0.88, 1.0);
const float K = 6.0;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float h31(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h31(i), h31(i+vec3(1,0,0)), f.x), mix(h31(i+vec3(0,1,0)), h31(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i+vec3(0,0,1)), h31(i+vec3(1,0,1)), f.x), mix(h31(i+vec3(0,1,1)), h31(i+vec3(1,1,1)), f.x), f.y), f.z); }
// sexkant: x = avstånd till kanten (0 vid kanten, 0.5 i mitten), y = cellens slumptal, zw = cellens mitt (i samma enheter som p)
vec4 hexCell(vec2 p){
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hC = floor(vec4(p, p - vec2(1.0, 0.5)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  bool a = dot(h.xy, h.xy) < dot(h.zw, h.zw);
  vec2 q = abs(a ? h.xy : h.zw); vec2 id = a ? hC.xy : hC.zw + 0.5;
  return vec4(0.5 - max(dot(q, vec2(0.5, 0.8660254)), q.x), h21(id + (a ? 0.0 : 7.0)), id * s);
}
void main(){
  vec3 N = normalize(vN), V = normalize(vV), n = normalize(vO);
  float side = gl_FrontFacing ? 1.0 : 0.3; // mönster och urladdningar bara på framsidan: tefatet syns klart genom skalet
  float f = 1.0 - abs(dot(N, V));
  float rim = pow(f, 7.0), haze = pow(f, 3.0); // ytterkanten ca 30 % tunnare än förut
  // ett regelbundet sexkantsnät: den dominerande axeln väljer en enda projektion (inga överlagrade nät, inget "spräckt glas")
  vec3 an = abs(n); vec4 hc; vec3 cd;
  if (an.x >= an.y && an.x >= an.z) { hc = hexCell(n.yz * K); vec2 c = hc.zw / K; cd = vec3(sign(n.x) * sqrt(max(0.0, 1.0 - dot(c, c))), c); }
  else if (an.y >= an.z) { hc = hexCell(n.xz * K); vec2 c = hc.zw / K; cd = vec3(c.x, sign(n.y) * sqrt(max(0.0, 1.0 - dot(c, c))), c.y); }
  else { hc = hexCell(n.xy * K); vec2 c = hc.zw / K; cd = vec3(c, sign(n.z) * sqrt(max(0.0, 1.0 - dot(c, c)))); }
  cd = normalize(cd);
  float line = 1.0 - smoothstep(0.008, 0.024, hc.x);                 // tunn, skarp linje
  float inner = smoothstep(0.03, 0.2, hc.x);                          // cellens insida
  float cell = hc.y;
  // energipulser som rör sig naturligt längs skalet: mjuka band som glider över ytan i långsamt roterande riktning och tänder sexkantslinjerna
  float travel = 0.0;
  if (uTier >= 2.0) {
    vec3 d1 = normalize(vec3(sin(uTime * 0.31), 0.45, cos(uTime * 0.31))), d2 = normalize(vec3(cos(uTime * 0.23 + 2.0), -0.35, sin(uTime * 0.23 + 2.0)));
    float b1 = smoothstep(0.80, 1.0, sin(dot(cd, d1) * 4.2 - uTime * 1.9)), b2 = smoothstep(0.86, 1.0, sin(dot(cd, d2) * 5.1 + uTime * 1.5));
    travel = max(b1, b2 * 0.8);
  }
  float pick = step(0.88, cell), ph = fract(uTime * (0.4 + 0.5 * fract(cell * 13.7)) + cell * 31.0);
  float beat = pick * pow(max(0.0, sin(ph * 3.14159)), 3.0) * (uTier >= 2.0 ? 1.0 : 0.0);
  float col = rim * 1.2 + haze * 0.06 + line * (0.26 + 0.8 * rim) * side + (travel * (line * 1.3 + inner * 0.08) + beat * (line * 1.1 + inner * 0.14)) * side;
  vec3 rgb = ICE * col + SILVER * (pow(f, 11.0) * 1.1 + (travel * line + beat * line) * 0.35 * side); // isblå energi, silvervit yttersta kant och detaljer
  if (uTier >= 2.0) { // träffar: de närliggande sexkanterna (hela celler) tänds intensivt vid träffpunkten och tonar sedan ut medan vågen breder ut sig; en kort ring på ytan
    for (int i = 0; i < ${MAX_HITS}; i++) {
      vec4 h = uHit[i];
      if (h.w < 0.0) continue;
      float k = h.w / ${HIT_LIFE.toFixed(2)}, fade = (1.0 - k) * (1.0 - k);
      float cAng = acos(clamp(dot(cd, h.xyz), -1.0, 1.0)), pAng = acos(clamp(dot(n, h.xyz), -1.0, 1.0));
      float wave = exp(-pow((cAng - h.w * 3.4) / 0.17, 2.0)) * (1.0 - k);        // cellerna tänds när vågfronten passerar
      float near = exp(-pow(cAng / 0.34, 2.0)) * fade;                            // och cellerna runt träffpunkten glöder kvar en stund
      float ring = exp(-pow((pAng - h.w * 3.4) / 0.07, 2.0)) * (1.0 - k) * 0.6;
      float spot = exp(-pow(pAng / 0.11, 2.0)) * max(0.0, 1.0 - h.w / 0.2);
      float lit = wave * 1.2 + near * 1.0;
      rgb += (ICE * (line * 3.2 + inner * 0.55) + SILVER * line * 1.0) * lit * side + CYAN * ring * side + SILVER * spot * 1.3 + CYAN * spot * 0.8;
    }
  }
  if (uTier >= 3.0) { // elektriska cyanblå urladdningar: skarp silvervit kärna med cyansken, två grenar som flimrar och kryper längs skalet
    float fl = h21(vec2(floor(uTime * 14.0), 3.7)), fl2 = h21(vec2(floor(uTime * 11.0 + 5.0), 9.1));
    float a1 = vn3(n * 6.0 + vec3(uTime * 0.9, fl * 7.0, 0.0)), a2 = vn3(n * 9.0 + vec3(3.0, -uTime * 1.2, fl2 * 11.0));
    float r1 = 1.0 - abs(2.0 * a1 - 1.0), r2 = 1.0 - abs(2.0 * a2 - 1.0);
    float arc = (pow(r1, 40.0) * smoothstep(0.25, 0.7, fl) + pow(r2, 46.0) * smoothstep(0.35, 0.8, fl2)) * (0.5 + rim * 2.0 + haze);
    float glow = (pow(r1, 9.0) * smoothstep(0.25, 0.7, fl) + pow(r2, 9.0) * smoothstep(0.35, 0.8, fl2)) * 0.2;
    rgb += (SILVER * arc * 1.8 + CYAN * (arc * 1.0 + glow)) * side;
  }
  rgb += SILVER * uFlash * (0.2 + f * 1.2) * 1.1; // kraftig tändning
  // upplösning: celler försvinner i slumpad ordning
  float nse = vn3(n * 9.0);
  float keep = 1.0 - smoothstep(uKeep * 1.2 - 0.2, uKeep * 1.2, nse);
  gl_FragColor = vec4(min(rgb, vec3(1.7)) * uLevel * keep * (0.94 + 0.06 * sin(uTime * 5.5)), 1.0);
}`;

export interface ShieldFxArgs {
  dt: number; time: number; pos: THREE.Vector3; theta: number; ax: number; ay: number;
  phase: number; phaseT: number; level: number; hitN: number; hits: Float32Array; tier: number; fade: number;
}

export class Boss1ShieldFx {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh; private readonly mat: THREE.ShaderMaterial;
  private readonly hitV = Array.from({ length: MAX_HITS }, () => new THREE.Vector4(0, 0, 1, -1));
  private seenN = 0; private nextSlot = 0; private tierLocked = 3; private prevPhase = 0;
  active = false;

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uLevel: { value: 0 }, uKeep: { value: 1 }, uTime: { value: 0 }, uFlash: { value: 0 }, uTier: { value: 3 }, uHit: { value: this.hitV } },
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), this.mat);
    this.mesh.renderOrder = 8; this.mesh.frustumCulled = false;
    this.group.add(this.mesh); this.group.visible = false;
  }

  /** Förvärmning: skalet synligt så att compileAsync tar med shadern och geometrin laddas upp före striden. */
  reveal(on: boolean): void {
    if (on) { this.mesh.visible = true; this.group.visible = true; this.mesh.scale.setScalar(0.01); }
    else if (!this.active) this.group.visible = false;
  }
  reset(): void { this.active = false; this.group.visible = false; this.prevPhase = 0; this.seenN = 0; for (const v of this.hitV) v.w = -1; }

  update(a: ShieldFxArgs): void {
    const ph = a.phase;
    if (ph === 0) { if (this.active) this.reset(); return; }
    if (this.prevPhase === 0) { this.tierLocked = Math.max(1, Math.min(3, Math.round(a.tier))); this.seenN = a.hitN; for (const v of this.hitV) v.w = -1; }
    this.prevPhase = ph; this.active = true; this.group.visible = true;
    const u = this.mat.uniforms, tier = this.tierLocked;
    // nya träffar: en våg per absorberat skott (högst de MAX_HITS senaste), riktningen på skalet från träffpunkten
    if (a.hitN > this.seenN) {
      const first = Math.max(this.seenN, a.hitN - MAX_HITS), c = Math.cos(a.theta), s = Math.sin(a.theta);
      for (let n = first; n < a.hitN; n++) {
        const k = (n & 7) * 2, hx = a.hits[k] / a.ax, hy = a.hits[k + 1] / a.ay, v = this.hitV[this.nextSlot]; this.nextSlot = (this.nextSlot + 1) % MAX_HITS;
        let x = c * hx + s * 0.55, y = hy, z = -s * hx + c * 0.55; const l = Math.hypot(x, y, z) || 1; // sidled längs banans tangent, höjd, och utåt mot kameran
        x /= l; y /= l; z /= l; v.set(x, y, z, 0);
      }
      this.seenN = a.hitN;
    }
    for (const v of this.hitV) if (v.w >= 0) { v.w += a.dt; if (v.w > HIT_LIFE) v.w = -1; }
    const flash = ph === SH_ON ? Math.max(0, 1 - a.phaseT / 0.28) : 0;
    u.uLevel.value = ph === SH_FADE ? 1 : a.level; u.uKeep.value = ph === SH_FADE ? a.level : 1; u.uTime.value = a.time; u.uFlash.value = flash; u.uTier.value = tier;
    const grow = ph === SH_WARN ? 0.72 + 0.28 * a.level : ph === SH_FADE ? 1 + 0.05 * (1 - a.level) : 1;
    this.mesh.visible = true; this.mesh.position.copy(a.pos); this.mesh.scale.set(a.ax * grow, a.ay * grow, a.ax * grow);
  }

  dispose(): void { this.group.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
