// Bossens öga (den orangea kärnan på modellen) kan blunda. Locken målas direkt på modellens yta i shadern,
// så de sitter fast på ögat hur bossen än vrider sig.
import * as THREE from 'three';

// Ögats läge i modellens egna mått, uppmätt på boss.glb.
const EYE = { x: 0.062, y: -0.062, z: 0.55, r: 0.17 };

export interface EyeUniforms { uShut: { value: number }; uFlash: { value: number } }

export function addEyelids(mat: THREE.MeshStandardMaterial, uniforms: EyeUniforms): void {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vEyeP;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeP = position;');
    shader.fragmentShader = 'uniform float uShut, uFlash; varying vec3 vEyeP;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec2 q = (vEyeP.xy - vec2(${EYE.x.toFixed(3)}, ${EYE.y.toFixed(3)})) / ${EYE.r.toFixed(3)};
        float d = length(q);
        if (vEyeP.z > ${EYE.z.toFixed(3)} && d < 1.25) {
          float inEye = 1.0 - smoothstep(1.0, 1.25, d);
          // öppningen mellan locken: mandelformad, och smalnar till en springa
          float gap = (1.0 - uShut) * 1.3 * sqrt(max(0.0, 1.0 - q.x * q.x * 0.7)) - 0.08 * uShut;
          float lid = smoothstep(gap - 0.06, gap + 0.06, abs(q.y)) * inEye * step(0.01, uShut);
          float ridge = 0.75 + 0.25 * sin(abs(q.y) * 22.0);   // veck i metallen
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.055, 0.055) * ridge, lid);
          totalEmissiveRadiance *= 1.0 - lid;
          float seam = exp(-pow((abs(q.y) - max(gap, 0.0)) * 17.0, 2.0)) * uShut * inEye * (1.0 - q.x * q.x * 0.6);
          totalEmissiveRadiance += vec3(0.9, 0.12, 0.03) * max(0.0, seam);
          totalEmissiveRadiance += vec3(3.0, 1.2, 0.5) * uFlash * inEye * (1.0 - lid);
        }
      }`);
  };
}
