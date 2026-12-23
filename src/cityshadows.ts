// Grafikprovläge (bara profilerna High och Ultra med &skuggor): skyskrapornas slagskuggor och markkontakt på bana 1.
// En enda instansierad yta på marken: en fyrkant per byggnad som börjar under foten (mörkast, markkontakt) och sträcks ut
// från solen med byggnadens höjd (slagskugga som tonar ut). Riktningen är en uniform, så skuggorna håller solens riktning i världen
// när staden vrids. Ingen skuggkarta, inget extra pass och ingen ljuskälla: ett ritanrop, två trianglar per byggnad.
// Filen hämtas bara när profilen begär skuggor; Low, Medium och Auto laddar den aldrig.
import * as THREE from 'three';
import type { Building } from './citymetro';

export interface CityShadows { mesh: THREE.Mesh; setDir(x: number, z: number): void }

export function makeCityShadows(plan: Building[], groundY: number, lenPerHeight: number, strength: number): CityShadows {
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry);
  const pos = new Float32Array(plan.length * 2), dim = new Float32Array(plan.length * 2);
  plan.forEach((b, i) => { pos[i * 2] = b.radius * Math.sin(b.theta); pos[i * 2 + 1] = b.radius * Math.cos(b.theta); dim[i * 2] = b.foot / 2; dim[i * 2 + 1] = b.height; });
  geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(pos, 2)); geo.setAttribute('aDim', new THREE.InstancedBufferAttribute(dim, 2)); geo.instanceCount = plan.length;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uDir: { value: new THREE.Vector2(1, 0) }, uLen: { value: lenPerHeight }, uStr: { value: strength }, uY: { value: groundY + 0.025 } },
    vertexShader: `attribute vec2 aPos; attribute vec2 aDim; uniform vec2 uDir; uniform float uLen; uniform float uY; varying vec2 vUv; varying float vFoot;
      void main() { vUv = uv; vec2 d = normalize(uDir), r = vec2(-d.y, d.x); float full = aDim.x * 2.4 + aDim.y * uLen; vFoot = aDim.x * 2.4 / full;
        vec2 g = aPos + d * (-aDim.x * 1.2 + uv.y * full) + r * (position.x * aDim.x * 2.5);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(g.x, uY, g.y, 1.0); }`,
    fragmentShader: `uniform float uStr; varying vec2 vUv; varying float vFoot;
      void main() { float side = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x); float start = smoothstep(0.0, vFoot * 0.35, vUv.y);
        float fall = 1.0 - 0.8 * smoothstep(vFoot, 1.0, vUv.y); float tip = 1.0 - smoothstep(0.82, 1.0, vUv.y);
        gl_FragColor = vec4(0.0, 0.0, 0.01, uStr * side * start * fall * tip); }`,
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.matrixAutoUpdate = true;
  return { mesh, setDir: (x, z) => { mat.uniforms.uDir.value.set(x, z); } };
}
