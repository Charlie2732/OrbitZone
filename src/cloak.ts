// Phantoms osynlighet (Shift): skeppet blir som rörligt glas eller vatten. Bakgrunden syns genom det men böjs och förvrängs (refraktion).
// Bara skeppets siluett ritas till en liten bild (det den böjer åt vilket håll), och sedan förskjuts den färdiga bilden på de platserna.
// Passet är avstängt (kostar ingenting) när skeppet inte är osynligt.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Skeppets delar ligger även i det här lagret, så att kameran kan rita bara dem till förvrängningsbilden. */
export const CLOAK_LAYER = 1;

const MASK_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vL;
void main() {
  vN = normalize(normalMatrix * normal);
  vL = position; // modellens egna koordinater (skeppet är cirka 2 enheter långt): vågorna följer med skeppet
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// rg = åt vilket håll bakgrunden böjs (0,5 = ingen böjning), a = täckning. Normalen böjer vid kanterna, vågorna rör hela ytan som vatten.
const MASK_FRAG = /* glsl */ `
uniform float uTime;
varying vec3 vN; varying vec3 vL;
void main() {
  // mjuka, långsamma vågor över hela skrovet (ett par vågtoppar på skeppets längd), som rörligt vatten
  vec2 wave = vec2(sin(vL.x * 4.0 + vL.z * 3.0 + uTime * 2.5), cos(vL.x * 3.0 - vL.y * 7.0 - uTime * 2.1)) * 0.95;
  vec2 o = clamp(normalize(vN).xy * 0.35 + wave, -1.0, 1.0);
  gl_FragColor = vec4(0.5 + 0.5 * o, 0.0, 1.0);
}`;

const COMP_FRAG = /* glsl */ `
uniform sampler2D tDiffuse, tMask;
uniform float uStr, uTime;
varying vec2 vUv;
void main() {
  vec4 m = texture2D(tMask, vUv);
  vec2 d = (m.rg / max(m.a, 0.001) - 0.5) * 2.0; // kanterna är utsuddade: dela bort täckningen
  vec2 off = d * uStr * m.a;
  gl_FragColor = texture2D(tDiffuse, vUv + off);
}`;

export class CloakPass extends Pass {
  /** 0 = syns, 1 = helt osynlig; trans = hur mitt i en övergång det är (0–1), då är vågorna som kraftigast. */
  env = 0; trans = 0; time = 0;
  private mask = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: true });
  private maskMat = new THREE.ShaderMaterial({ vertexShader: MASK_VERT, fragmentShader: MASK_FRAG, uniforms: { uTime: { value: 0 } } });
  private comp = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, tMask: { value: null }, uStr: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: COMP_FRAG,
  });
  private quad = new FullScreenQuad(this.comp);
  private clearCol = new THREE.Color();

  constructor(private scene: THREE.Scene, private camera: THREE.Camera) {
    super();
    this.enabled = false;
  }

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
    // 2. bilden förskjuts där skeppet är
    this.comp.uniforms.tDiffuse.value = readBuffer.texture;
    this.comp.uniforms.tMask.value = this.mask.texture;
    this.comp.uniforms.uStr.value = 0.02 * (this.env + 1.6 * this.trans);
    this.comp.uniforms.uTime.value = this.time;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.quad.render(renderer);
    if (!this.renderToScreen) renderer.setRenderTarget(prevTarget === writeBuffer ? writeBuffer : prevTarget);
  }

  dispose(): void { this.mask.dispose(); this.maskMat.dispose(); this.comp.dispose(); this.quad.dispose(); }
}
