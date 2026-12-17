// Bana 1:s himmel: nästan svart högst upp, mörkt lila/blått mot stadens horisont, en svag rosa/lila glöd precis ovanför de bortre husen
// (som ljus från staden) och fler stjärnor högst upp som tindrar svagt. En kupol med shader som följer kameran: inga modeller,
// inga ljuskällor. Ritas först, så allt annat hamnar framför.
import * as THREE from 'three';

/** Kupolens radie: innanför kamerans bortre plan (500). */
export const CITY_SKY_RADIUS = 420;

export function makeCitySky(): { mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; update(time: number, camera: THREE.Vector3, glow?: number): void } {
  const uniforms = { uTime: { value: 0 }, uGlow: { value: 0.7 } }; // uGlow: glödens styrka (1 = som i första versionen; standard 0,7 = 30 % svagare), från ?debug-panelen
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; uniform float uTime; uniform float uGlow;
      float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      // stjärnor: en punkt i varje ruta i ett tredimensionellt rutnät, jämnt fördelade över himlen utan skarv
      vec3 stars(vec3 d, float scale, float density, float size) {
        vec3 q = d * scale, cell = floor(q);
        float on = step(1.0 - density, h31(cell));
        vec3 pos = cell + 0.2 + 0.6 * vec3(h31(cell + 1.3), h31(cell + 2.7), h31(cell + 5.1));
        float tw = 0.7 + 0.3 * sin(uTime * (0.25 + 0.6 * h31(cell + 9.9)) + h31(cell + 4.4) * 40.0); // tindrar svagt och långsamt: mjuk ljusvariation över 7–25 s
        vec3 c = mix(vec3(1.0), vec3(0.72, 0.82, 1.0), h31(cell + 6.6)); // bara vita och blåvita, aldrig rosa eller rött (förväxlas inte med fiendeskott)
        return c * on * tw * smoothstep(size, size * 0.3, length(q - pos));
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        // gradient: nästan svart högst upp, mörkt lila/blått ner mot horisonten
        vec3 top = vec3(0.004, 0.005, 0.014), mid = vec3(0.018, 0.012, 0.055), low = vec3(0.034, 0.017, 0.085);
        vec3 col = mix(low, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, top, smoothstep(0.15, 0.8, h));
        // där skeppet flyger (dess höjd i bild: ungefär från horisonten och ett par decimeter upp) är himlen mörkare, så att det lila skeppet syns tydligt
        float shipBand = smoothstep(-0.02, 0.03, h) * (1.0 - smoothstep(0.22, 0.4, h));
        col *= 1.0 - 0.6 * shipBand;
        // svag rosa/lila glöd precis ovanför horisonten, bakom de bortre husen: ljus från staden
        float az = atan(d.z, d.x);
        float glow = exp(-pow((h - 0.035) / 0.09, 2.0));
        col += vec3(0.30, 0.07, 0.26) * glow * 0.28 * uGlow * (0.85 + 0.15 * sin(az * 2.0 + 1.0));
        // fler stjärnor, mest högst upp (två storlekar)
        float up = smoothstep(0.08, 0.7, h);
        float hw = mix(0.6, 1.6, smoothstep(0.05, 0.8, h)); // något fler i övre halvan
        vec3 st = stars(d, 70.0, 0.075 * hw, 0.17) + 0.7 * stars(d, 130.0, 0.085 * hw, 0.18);
        col += st * up * 1.35; // ljusare än förut
        col = mix(col, vec3(0.004, 0.004, 0.012), smoothstep(0.025, -0.11, h)); // mjuk övergång ner mot horisonten: tonar till samma mörka färg som marken
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(CITY_SKY_RADIUS, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, update(time, camera, glow) { uniforms.uTime.value = time; if (glow !== undefined) uniforms.uGlow.value = glow; mesh.position.copy(camera); } };
}
