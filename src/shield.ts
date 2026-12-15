// Skölden: en genomskinlig energibubbla runt skeppet. Mitten är nästan osynlig, kanten tunn och ljus,
// med ett svagt vaxkaksmönster och ett ljusband som långsamt sveper över ytan.
import * as THREE from 'three';

export function makeShieldMesh(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal); vV = -mv.xyz; vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      // avstånd till närmaste kant i ett vaxkaksrutnät
      float hexEdge(vec2 p) {
        vec2 s = vec2(1.0, 1.732);
        vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        g = abs(g);
        return 0.5 - max(dot(g, s * 0.5), g.x);
      }
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float rim = pow(1.0 - facing, 4.0);
        float cell = 1.0 - smoothstep(0.015, 0.06, hexEdge(vP.xy * 7.0));
        float sweep = exp(-pow((vP.y - sin(uTime * 1.6)) * 7.0, 2.0));
        float a = rim * 0.9 + cell * (0.05 + rim * 0.5 + sweep * 0.25) + sweep * 0.04 + 0.015;
        gl_FragColor = vec4(vec3(0.25, 0.8, 1.0) * a, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  mesh.visible = false;
  return mesh;
}

/** Den burna skölden: en tunn ring (inte en bubbla) i guldgrönt, så den aldrig förväxlas med skyddet efter en död. Ritas additivt över 1 i färg, så bloom tar den. */
export function makeCarriedShieldMesh(): THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial> {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 0.5), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 8, 64), mat);
  mesh.visible = false;
  return mesh;
}
