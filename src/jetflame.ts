// Motorlågorna: en sammanhängande gasstråle ur vart och ett av planets två utblås. Blåvit kärna vid hålet,
// sedan gul och orange mot spetsen, ringar ("diamanter") och böljande gas i fart. Sitter som barn till
// skeppsmodellen, så de följer med hur planet än vänder och kränger.
import * as THREE from 'three';
import { TUNING } from './tuning';

const VERT = /* glsl */ `
uniform float uLen, uRad, uTime, uSpeed, uSeed, uAB;
varying float vT, vFacing, vAngle;
void main() {
  float t = 0.5 - position.y;                       // 0 vid utblåset, 1 i spetsen
  float angle = atan(position.z, position.x);
  float profile = (0.82 + 0.35 * sin(min(t * 3.4, 3.14159))) * pow(max(1.0 - t, 0.0001), mix(0.75, 0.45, uAB)); // efterbrännaren: fylligare låga, inte en spetsig sticka
  float wobble = uSpeed * t * 0.15 * sin(t * 11.0 - uTime * 34.0 + uSeed); // stadig låga: lite vågor
  vec3 radial = vec3(0.0, cos(angle), sin(angle));
  vec3 p = vec3(-t * uLen, 0.0, 0.0) + radial * uRad * profile;
  p.y += wobble * uRad;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFacing = abs(dot(normalize(normalMatrix * radial), normalize(-mv.xyz)));
  vT = t;
  vAngle = angle;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
uniform float uTime, uSpeed, uSeed, uCore, uPower, uBlue, uDia, uAB;
uniform vec3 uTail, uRoot, uMid, uCoreCol;
varying float vT, vFacing, vAngle;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float t = clamp(vT, 0.0, 1.0);
  float gas = noise(vec2(t * 9.0 - uTime * (14.0 + 12.0 * uSpeed) + uSeed, vAngle * 2.0 + uSeed));
  gas = mix(1.0, 0.7 + 0.6 * gas, smoothstep(0.05, 0.7, t)); // lugn vid hålet, bara lätt ojämn mot spetsen

  // vitgul vid hålet, sedan orange, sedan skeppets lila/magenta längst bak
  // vid hög gas blir lågan blåvit (hetare), med orange kvar längst bak
  vec3 midC = mix(uMid, vec3(0.2, 0.55, 1.0), uBlue), rootC = mix(uRoot, vec3(0.8, 0.92, 1.0), uBlue);
  vec3 colour = mix(midC, uTail, smoothstep(0.3, 0.62, t));
  colour = mix(rootC, colour, mix(smoothstep(0.04, 0.3, t), smoothstep(0.2, 0.6, t), uAB)); // efterbrännaren: den blåvita roten håller längre innan den blir orange
  colour = mix(colour, uCoreCol, uCore * (1.0 - smoothstep(0.05, mix(0.4, 0.3, uAB), t)));

  // ringarna bakom en efterbrännare: syns i fart och bleknar bakåt
  float diamond = pow(max(0.0, cos((t * 4.2 - 0.12) * 6.28318)), 10.0) * (1.0 - t) * mix(uSpeed, 0.4 + 0.6 * uSpeed, uAB) * uCore; // efterbrännaren visar ringarna även på lågt gasläge
  colour += vec3(1.0, 0.9, 0.78) * diamond * uDia;

  float soft = pow(clamp(vFacing, 0.0001, 1.0), mix(2.2, 1.3, uCore));                  // mjuka kanter, tät mitt
  float alpha = soft * (1.0 - smoothstep(0.55, 1.0, t)) * gas;
  gl_FragColor = vec4(colour * (0.7 + 0.35 * uCore) * mix(1.0, 0.55, uAB) * uPower * alpha, 1.0); // efterbrännaren är lite svagare i ljus, så att det blå inte bränns ut till vitt
}
`;

const GLOW_FRAG = /* glsl */ `
uniform float uSpeed, uTime, uPower;
uniform vec3 uGlowCol;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 1.6) * (0.9 + 0.5 * uSpeed + 0.08 * sin(uTime * 53.0));
  gl_FragColor = vec4(uGlowCol * a * 0.8 * uPower, 1.0);
}
`;

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };

export class JetFlames {
  readonly group = new THREE.Group();
  private flames: { mat: THREE.ShaderMaterial; len: number; rad: number }[] = [];
  private glows: THREE.ShaderMaterial[] = [];
  private speed = 0;
  private tail = new THREE.Color();

  /** `length` = planets längd i modellens egna mått. `side` = utblåsens avstånd ut från mitten som andel av längden (0,147 = uppmätt på en tidigare skeppsmodell). */
  /** Motorlågans färger: orange som standard (svansen styrs av reglaget i ?debug), blå för jakt. */
  private fixedHue: number | null = null;
  private root = new THREE.Color(1.0, 0.86, 0.45);
  private mid = new THREE.Color(1.0, 0.42, 0.04);
  private glowCol = new THREE.Color(1.0, 0.62, 0.28);

  /**
   * `side` = utblåsens avstånd ut från mitten som andel av längden (0,147 = uppmätt på en tidigare skeppsmodell). `opts.y` = utblåsens höjd över mitten som andel av
   * längden (0 = i mitten), `opts.blue` = blå låga i stället för orange/rosa, `opts.size` = lågans tjocklek i förhållande till standard (1).
   */
  constructor(private length: number, private side = 0.147, private opts: { y?: number; blue?: boolean; size?: number; afterburner?: boolean; energy?: boolean; tilt?: number; purple?: boolean; teal?: boolean } = {}) {
    if (opts.teal) { this.group.rotation.x = opts.tilt ?? 0; this.buildGravity(); return; } // Phantom Mark II: gravitationsmotor, ingen jetlåga
    if (opts.energy) { this.group.rotation.x = opts.tilt ?? 0; this.buildEnergy(); return; } // Phantom: inga lågor, bara ett rosa sken från de två motorkapslarna
    if (opts.teal) { // Phantom Mark II: turkos låga med ljus kärna (samma system, inga nya ljuskällor)
      this.fixedHue = 172; this.root.set(0.85, 1.0, 1.0); this.mid.set(0.05, 0.85, 0.8); this.glowCol.set(0.15, 0.9, 0.85);
    } else if (opts.purple) { // Phantom Wraith: lila låga med ljus kärna (samma system som övriga skepp, inga nya ljuskällor)
      this.fixedHue = 280; this.root.set(0.95, 0.85, 1.0); this.mid.set(0.6, 0.12, 1.0); this.glowCol.set(0.65, 0.25, 1.0);
    } else if (opts.afterburner) { // Raptor: kort blåvit kärna vid motorn, orangegul låga utåt
      this.fixedHue = 38; this.root.set(0.35, 0.65, 1.0); this.mid.set(1.0, 0.52, 0.07); this.glowCol.set(0.55, 0.72, 1.0);
    } else if (opts.blue) {
      this.fixedHue = 215; this.root.set(0.75, 0.93, 1.0); this.mid.set(0.12, 0.5, 1.0); this.glowCol.set(0.25, 0.6, 1.0);
    }
    const tube = new THREE.CylinderGeometry(1, 1, 1, 24, 48, true);
    const disc = new THREE.PlaneGeometry(1, 1);
    for (const side of [1, -1]) {
      // yttre mjuk låga + inre het kärna
      for (const [core, len, rad] of [[0, 1, 1], [1, 0.5, 0.55]]) {
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERT, fragmentShader: FRAG, ...additive,
          uniforms: { uLen: { value: 0 }, uRad: { value: 0 }, uTime: { value: 0 }, uSpeed: { value: 0 }, uSeed: { value: side * 4.7 + core }, uCore: { value: core }, uPower: { value: 1 }, uBlue: { value: 0 }, uTail: { value: this.tail }, uRoot: { value: this.root }, uMid: { value: this.mid } },
        });
        mat.uniforms.uCoreCol = { value: opts.teal ? new THREE.Color(0.8, 1.0, 1.0) : opts.purple ? new THREE.Color(0.9, 0.75, 1.0) : opts.afterburner ? new THREE.Color(0.55, 0.8, 1.0) : new THREE.Color(1.0, 0.96, 0.8) };
        mat.uniforms.uDia = { value: opts.afterburner ? 1.5 : 2.4 }; mat.uniforms.uAB = { value: opts.afterburner ? 1 : 0 };
        this.add(new THREE.Mesh(tube, mat), -0.498, side);
        this.flames.push({ mat, len, rad });
      }
      // glöden inne i utblåset
      const glow = new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: GLOW_FRAG, ...additive, uniforms: { uSpeed: { value: 0 }, uTime: { value: 0 }, uPower: { value: 1 }, uGlowCol: { value: this.glowCol } },
      });
      const mesh = new THREE.Mesh(disc, glow);
      mesh.rotation.y = -Math.PI / 2;
      mesh.scale.setScalar(0.105 * length * (opts.size ?? 1));
      this.add(mesh, -0.503, side);
      this.glows.push(glow);
    }
  }

  /** Phantoms motorer: ett mjukt rosa sken (kamerariktad glödbild) vid vardera motorkapselns bakkant. */
  private sprites: THREE.Sprite[] = [];
  private buildEnergy(): void {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,170,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,40,230,0.3)'); gr.addColorStop(1, 'rgba(255,0,200,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (const side of [1, -1]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.position.set(-0.51 * this.length, (this.opts.y ?? 0) * this.length, side * this.side * this.length);
      sp.frustumCulled = false;
      this.group.add(sp);
      this.sprites.push(sp);
    }
  }

  /** Mark II: koncentrerat turkost energifält vid vart utlopp (kamerariktade sprites, befintligt spritesystem, inga ljuskällor). */
  private fields: THREE.Sprite[] = [];
  private eNow = 0.35; // jämnad energi (0..1.4)
  private buildGravity(): void {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(120,255,235,0.85)'); gr.addColorStop(0.25, 'rgba(30,225,215,0.55)'); gr.addColorStop(0.6, 'rgba(10,140,170,0.18)'); gr.addColorStop(1, 'rgba(0,90,140,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (const side of [1, -1]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      sp.position.set(-0.52 * this.length, (this.opts.y ?? 0) * this.length, side * this.side * this.length);
      sp.frustumCulled = false; this.group.add(sp); this.fields.push(sp);
    }
  }

  private add(mesh: THREE.Mesh, x: number, side: number): void {
    mesh.position.set(x * this.length, (this.opts.y ?? 0) * this.length, side * this.side * this.length);
    mesh.frustumCulled = false; // formen byggs i shadern
    this.group.add(mesh);
  }

  /** `thrust` 0–1 = hur fort planet flyger. */
  update(time: number, dt: number, thrust: number, boost = false): void {
    if (this.opts.teal) { // mjukt: egen långsam utjämning (snabbare upp än ner), ingen blinkning, bara en långsam sinuspuls
      const target = boost ? 1.25 : 0.4 + 0.45 * thrust, rate = target > this.eNow ? 3.5 : 1.8;
      this.eNow += (target - this.eNow) * Math.min(1, dt * rate);
      const pulse = 0.5 + 0.5 * Math.sin(time * 1.9), idle = 1 - Math.min(1, thrust * 2.5); // pulsen märks mest i stillhet
      const k = this.eNow * (1 + 0.14 * idle * (pulse - 0.5) * 2) * TUNING.mkEnergy;
      for (const sp of this.fields) { sp.material.color.setRGB(0.62 * k, 0.95 * k, 0.92 * k); sp.scale.set(this.length * (0.13 + 0.07 * this.eNow), this.length * (0.1 + 0.04 * this.eNow), 1); }
      return;
    }
    this.speed += (thrust - this.speed) * Math.min(1, dt * 10); // gasen svarar snabbt men hoppar inte
    const s = this.speed;
    const kick = Math.max(0, thrust - s); // extra långt just när gasen slås på
    if (this.opts.energy) { // långsam puls, starkare och större när du ger gas
      const p = 0.5 + 0.5 * Math.sin(time * 2.6), k = (0.7 + 0.6 * s + 0.4 * kick) * (0.8 + 0.2 * p) * TUNING.flamePower * 1.6;
      for (const sp of this.sprites) { sp.material.color.setRGB(1.0 * k, 0.2 * k, 0.95 * k); sp.scale.setScalar(this.length * 0.13 * (0.92 + 0.1 * p) * (1 + 0.3 * s)); }
      return;
    }
    this.tail.setHSL((this.fixedHue ?? TUNING.flameHue) / 360, 1, 0.5);
    const power = TUNING.flamePower * (1 + 0.35 * s + 0.5 * kick);
    const flicker = 1 + 0.02 * Math.sin(time * 47) + 0.015 * Math.sin(time * 83) + s * 0.03 * Math.sin(time * 29) + (this.opts.afterburner ? 0.03 * Math.sin(time * 61) : 0); // stadigare låga (efterbrännaren flimrar lite mer)
    const blue = this.fixedHue === null ? 0.75 * s : 0; // Raptor har redan blå låga
    for (const f of this.flames) {
      f.mat.uniforms.uTime.value = time;
      f.mat.uniforms.uSpeed.value = s;
      f.mat.uniforms.uPower.value = power;
      f.mat.uniforms.uBlue.value = blue;
      f.mat.uniforms.uLen.value = (0.24 + (this.opts.afterburner ? 0.05 : 0.12) * s + 0.08 * kick) * TUNING.flameLength * f.len * flicker * this.length;
      f.mat.uniforms.uRad.value = 0.052 * (this.opts.afterburner ? 1.05 : 1 - 0.2 * s) * f.rad * this.length * (this.opts.size ?? 1);
    }
    for (const g of this.glows) { g.uniforms.uTime.value = time; g.uniforms.uSpeed.value = s; g.uniforms.uPower.value = power; }
  }
}
