// Kristallen: en liten slipad sten med sex sidor och två spetsar. Varje yta fångar ljuset olika när den snurrar.
import * as THREE from 'three';

export function makeCrystalMesh(capacity: number): THREE.InstancedMesh {
  const profile = [[0, -0.5], [0.24, -0.2], [0.27, 0.14], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(profile, 6).toNonIndexed();
  geo.computeVertexNormals(); // oindexerad: varje fasett får sin egen normal, så kanterna blir skarpa
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vV = -mv.xyz; vY = position.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vY;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        if (dot(n, v) < 0.0) n = -n;
        float face = max(0.0, dot(n, normalize(vec3(-0.5, 0.7, 0.5))));
        float rim = pow(1.0 - dot(n, v), 2.0);
        float glint = pow(max(0.0, dot(reflect(-v, n), normalize(vec3(0.3, 0.6, 0.75)))), 24.0);
        vec3 col = mix(vec3(0.0, 0.07, 0.22), vec3(0.08, 0.75, 1.0), face * face);
        col += vec3(0.0, 0.25, 0.4) * (0.5 - abs(vY));   // ljus inifrån
        col += vec3(0.45, 0.9, 1.0) * rim * 0.9 + vec3(2.5) * glint;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}
