// Phantoms osynlighet (Shift): skeppet blir som rörligt glas. Bakgrunden syns genom det men böjs och förvrängs (refraktion).
// Övergångarna som i Predator-filmen: mjuka blå glödfläckar sprider sig över skeppet och det försvinner fläckvis, bit för bit, till glas;
// och tvärtom när det blir synligt igen. Fläckarna och uppdelningen i bitar kommer från samma brusfält i modellens koordinater,
// så att de följer med skeppet. Passet är avstängt (kostar ingenting) när skeppet inte är osynligt.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Skeppets delar ligger även i det här lagret, så att kameran kan rita bara dem till böjningsbilden. */
export const CLOAK_LAYER = 1;

/** uCloak: hur stor del av skeppet som lösts upp (0 = hela syns, 1 = glas). uSpread: hur långt de blå fläckarna spridit sig (0–1). */
export const phantomCloak = { uCloak: { value: 0 }, uSpread: { value: 0 } };

/** Mjukt brusfält 0–1 (värdebrus) som delas av skrovet (vad som försvinner) och böjningspasset (var fläckarna lyser). */
export const CLOAK_NOISE = /* glsl */ `
float clH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float clN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(clH(i), clH(i + vec3(1,0,0)), f.x), mix(clH(i + vec3(0,1,0)), clH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(clH(i + vec3(0,0,1)), clH(i + vec3(1,0,1)), f.x), mix(clH(i + vec3(0,1,1)), clH(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/** Vilken bit av skeppet det här är, 0–1: de med lågt värde försvinner först. */
float clPiece(vec3 p) { return smoothstep(0.25, 0.75, clN(p * 6.0) * 0.6 + clN(p * 13.0 + 3.0) * 0.4); }
/** Gränsen där bitarna försvinner just nu. */
float clThr(float c) { return c * 1.1 - 0.05; }
`;

const MASK_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vL;
void main() {
  vN = normalize(normalMatrix * normal);
  vL = position; // modellens egna koordinater (skeppet är cirka 2 enheter långt): vågor och fläckar följer med skeppet
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// r,g = åt vilket håll bakgrunden böjs (bara där skrovet försvunnit), a = hur mycket av ytan som är glas, b = blått ljus (fläckar och kanten där bitar försvinner).
const MASK_FRAG = /* glsl */ `
uniform float uTime, uCloak, uSpread;
varying vec3 vN; varying vec3 vL;
${CLOAK_NOISE}
void main() {
  float piece = clPiece(vL), thr = clThr(uCloak);
  float glass = 1.0 - smoothstep(thr - 0.03, thr + 0.03, piece);
  // mjuka, långsamma vågor över hela skrovet som rörligt vatten
  vec2 wave = vec2(sin(vL.x * 4.0 + vL.z * 3.0 + uTime * 2.5), cos(vL.x * 3.0 - vL.y * 7.0 - uTime * 2.1)) * 0.95;
  vec2 o = clamp(normalize(vN).xy * 0.35 + wave, -1.0, 1.0);
  // blå glödfläckar: ett mjukt brusfält som växer med uSpread, plus ett sken längs kanten där bitar just försvinner
  // små, många och skarpa ljuspunkter som tänds och slocknar snabbt (som elektriska noder), inte stora moln
  float blob = clN(vL * 15.0 + vec3(7.0, 1.0, 4.0) + vec3(0.0, uTime * 2.2, uTime * 1.3));
  float spots = smoothstep(0.64 - uSpread * 0.17, 0.9 - uSpread * 0.17, blob) * smoothstep(0.0, 0.15, uSpread);
  float front = (uCloak > 0.01 && uCloak < 0.99) ? (1.0 - smoothstep(0.0, 0.1, abs(piece - thr))) * smoothstep(0.35, 0.6, blob) : 0.0; // tänds fläckvis längs kanten där bitar försvinner
  float blue = clamp(spots + front * 0.9, 0.0, 1.0);
  gl_FragColor = vec4((0.5 + 0.5 * o) * glass, blue, glass);
}`;

const COMP_FRAG = /* glsl */ `
uniform sampler2D tDiffuse, tMask;
uniform float uStr;
uniform vec2 uPx; // en pixel i maskbilden
varying vec2 vUv;
void main() {
  vec4 m = texture2D(tMask, vUv);
  vec2 d = (m.rg / max(m.a, 0.001) - 0.5) * 2.0; // kanterna är utsuddade: dela bort täckningen
  vec3 c = texture2D(tDiffuse, vUv + d * uStr * m.a).rgb;
  // mjuka blå glödfläckar: det blå suddas ut över några pixlar så att kanterna blir mjuka och det blir en glöd runt fläckarna
  float bl = m.b * 2.0;
  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; bl += texture2D(tMask, vUv + vec2(cos(a), sin(a)) * uPx * (i < 4 ? 1.6 : 3.2)).b; }
  c += (bl / 10.0) * vec3(0.03, 0.2, 1.0) * 2.6; // djupblå sken runt punkterna (bloom tar dem efteråt)
  c += smoothstep(0.6, 1.0, m.b) * vec3(0.5, 0.75, 1.0) * 1.4; // och en het, vitblå kärna i varje punkt
  gl_FragColor = vec4(c, 1.0);
}`;

export class CloakPass extends Pass {
  /** trans = hur mitt i en övergång det är (0–1), då är vågorna som kraftigast. */
  trans = 0; time = 0;
  private mask = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true });
  private maskMat = new THREE.ShaderMaterial({ vertexShader: MASK_VERT, fragmentShader: MASK_FRAG, uniforms: { uTime: { value: 0 }, uCloak: phantomCloak.uCloak, uSpread: phantomCloak.uSpread } });
  private comp = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tMask: { value: null }, uStr: { value: 0 }, uPx: { value: new THREE.Vector2(0.002, 0.002) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: COMP_FRAG,
  });
  private quad = new FullScreenQuad(this.comp);
  private clearCol = new THREE.Color();

  constructor(private scene: THREE.Scene, private camera: THREE.Camera) {
    super();
    this.enabled = false;
  }

  setSize(w: number, h: number): void {
    const mw = Math.max(2, w >> 1), mh = Math.max(2, h >> 1);
    this.mask.setSize(mw, mh);
    this.comp.uniforms.uPx.value.set(1 / mw, 1 / mh);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    // 1. skeppets siluett till den lilla bilden
    const prevTarget = renderer.getRenderTarget(), prevMask = this.camera.layers.mask, prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearCol);
    const prevCol = this.clearCol.getHex(), prevBg = this.scene.background, prevOverride = this.scene.overrideMaterial, prevFog = this.scene.fog;
    this.maskMat.uniforms.uTime.value = this.time;
    this.scene.background = null; this.scene.fog = null; this.scene.overrideMaterial = this.maskMat;
    this.camera.layers.set(CLOAK_LAYER);
    renderer.setRenderTarget(this.mask);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    this.camera.layers.mask = prevMask;
    this.scene.background = prevBg; this.scene.fog = prevFog; this.scene.overrideMaterial = prevOverride;
    renderer.setClearColor(prevCol, prevAlpha);
    // 2. bilden förskjuts där skeppet är glas, och de blå fläckarna läggs på
    this.comp.uniforms.tDiffuse.value = readBuffer.texture;
    this.comp.uniforms.tMask.value = this.mask.texture;
    this.comp.uniforms.uStr.value = 0.02 * (1 + 1.6 * this.trans);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.quad.render(renderer);
    if (!this.renderToScreen) renderer.setRenderTarget(prevTarget === writeBuffer ? writeBuffer : prevTarget);
  }

  dispose(): void { this.mask.dispose(); this.maskMat.dispose(); this.comp.dispose(); this.quad.dispose(); }
}
