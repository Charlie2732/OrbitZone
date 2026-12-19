// Phantoms osynlighet (Shift): skeppet blir som rörligt glas. Bakgrunden syns genom det men böjs och förvrängs (refraktion).
// Övergångarna som i Predator-filmen: mjuka blå glödfläckar sprider sig över skeppet och det försvinner fläckvis, bit för bit, till glas;
// och tvärtom när det blir synligt igen. Fläckarna och uppdelningen i bitar kommer från samma brusfält i modellens koordinater,
// så att de följer med skeppet. Passet är avstängt (kostar ingenting) när skeppet inte är osynligt.
import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';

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

// r,g = åt vilket håll bakgrunden böjs (bara där skrovet försvunnit), a = hur mycket av ytan som är glas.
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
  gl_FragColor = vec4((0.5 + 0.5 * o) * glass, 0.0, glass);
}`;

/** Böjningen sker i den ordinarie OutputPass (som alltid körs) i stället för i ett eget helskärmspass: inget extra helskärmsskrivande till MSAA-bufferten. Samma formel som förut. */
const OUT_OLD = 'gl_FragColor = texture2D( tDiffuse, vUv );';
const OUT_NEW = `vec2 cuv = vUv;
			if ( uCStr > 0.0 ) { vec4 cm = texture2D( tMask, vUv ); vec2 cd = ( cm.rg / max( cm.a, 0.001 ) - 0.5 ) * 2.0; cuv = vUv + cd * uCStr * cm.a; }
			gl_FragColor = texture2D( tDiffuse, cuv );`;

export class CloakPass extends Pass {
  /** trans = hur mitt i en övergång det är (0–1), då är vågorna som kraftigast. */
  trans = 0; time = 0;
  private mask = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true });
  private maskMat = new THREE.ShaderMaterial({ vertexShader: MASK_VERT, fragmentShader: MASK_FRAG, uniforms: { uTime: { value: 0 }, uCloak: phantomCloak.uCloak, uSpread: phantomCloak.uSpread } });
  private outU: { tMask: { value: THREE.Texture | null }; uCStr: { value: number } } = { tMask: { value: null }, uCStr: { value: 0 } };
  private clearCol = new THREE.Color();

  constructor(private scene: THREE.Scene, private camera: THREE.Camera) {
    super();
    this.enabled = false;
    this.needsSwap = false; // passet ritar bara böjningsmasken; böjningen sker i OutputPass
    this.outU.tMask.value = this.mask.texture;
  }

  /** Kopplar böjningen till OutputPass (anropas en gång vid uppsättningen). */
  patchOutput(op: { uniforms: Record<string, { value: unknown }>; material: THREE.ShaderMaterial }): void {
    op.uniforms.tMask = this.outU.tMask; op.uniforms.uCStr = this.outU.uCStr;
    const m = op.material;
    if (!m.fragmentShader.includes(OUT_OLD)) throw new Error('OutputPass-skuggan har ändrats: Cloak-böjningen kan inte kopplas');
    m.fragmentShader = m.fragmentShader.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform sampler2D tMask; uniform float uCStr;').replace(OUT_OLD, OUT_NEW);
    m.needsUpdate = true;
  }

  /** Böjningens styrka just nu (0 när passet är avstängt: då läser OutputPass ingen mask). */
  setStrength(on: boolean): void { this.outU.uCStr.value = on ? 0.02 * (1 + 1.6 * this.trans) : 0; }

  setSize(w: number, h: number): void { this.mask.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); }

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
    this.setStrength(true);
    renderer.setRenderTarget(prevTarget);
    void writeBuffer; void readBuffer;
  }

  dispose(): void { this.mask.dispose(); this.maskMat.dispose(); }
}
