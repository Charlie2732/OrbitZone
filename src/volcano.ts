// Vulkanvärlden på bana 4: mörk himmel med röd/orange glöd vid horisonten och vulkansilhuetter, svart basalt med lavaflodar
// som glöder och rör sig långsamt, och askregn med glödande gnistor som stiger.
// Allt ritas med shaders: inga modeller, inga ljuskällor. Lavan är självlysande (över 1) så att bloom tar den.
import * as THREE from 'three';
import { CITY_BASE_Y } from './city';
import { loadInstancedModel } from './shipmodel';

function seeded(seed: number): () => number {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

/** Markens höjd över botten vid (theta, avstånd från mitten): låga, skrovliga lavafält. Alltid under flyghöjden. */
export function lavaGroundHeight(theta: number, r: number, radius: number): number {
  const a = 0.5 + 0.5 * Math.sin(theta * 11 + r * 0.31 + Math.sin(theta * 5) * 1.9 + Math.sin(r * 0.23 + theta * 3) * 1.2);
  const b = Math.sin(theta * 31 - r * 0.7 + 1.3);
  const out = Math.max(0, r - radius) / 2.5; // sluttar av utanför banan, så kanten inte skymmer
  const near = Math.min(1, Math.max(0.25, (r - radius * 0.35) / (radius * 0.5)));
  return Math.max(0, (Math.pow(a, 1.3) * 1.0 + b * 0.12 + 0.1) * near * (1 - Math.min(1, out)));
}

/** Himlen: mörk med röd/orange glöd vid horisonten, askmoln och tre vulkaner som svarta silhuetter (ritade i shadern, platt bild). */
const VOLCANO_SKY_GLSL = `
  float vh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float angd(float a, float b) { return abs(mod(a - b + 3.14159265, 6.2831853) - 3.14159265); }
  vec3 volcanoSky(vec3 d, float t) {
    float h = d.y, az = atan(d.x, d.z);
    // himlen: nästan svart, röd/orange glöd bara närmast horisonten (andas långsamt)
    vec3 col = mix(vec3(0.2, 0.04, 0.008), vec3(0.006, 0.003, 0.004), smoothstep(-0.02, 0.13, h));
    col = mix(col, vec3(0.003, 0.002, 0.003), smoothstep(0.1, 0.4, h));
    float breathe = 0.85 + 0.15 * sin(t * 0.25 + az * 2.0);
    col += vec3(1.0, 0.25, 0.03) * exp(-pow(max(h, 0.0) * 14.0, 1.2)) * 0.5 * breathe;
    // några mjuka askband (släta, utan rutnät)
    float cl = 0.5 + 0.5 * sin(az * 4.0 + sin(h * 17.0 + t * 0.02) * 1.5 + sin(az * 9.0 + h * 11.0) * 0.8);
    float cloud = smoothstep(0.55, 0.98, cl) * smoothstep(0.02, 0.1, h) * (1.0 - smoothstep(0.2, 0.5, h));
    col = mix(col, vec3(0.012, 0.006, 0.006) + vec3(0.3, 0.06, 0.01) * exp(-max(h, 0.0) * 16.0) * 0.4, cloud * 0.6);
    // tre vulkaner med breda sluttningar, olika höjd och plats (azimut). Svart silhuett med en glödande topp och glöd bakom, så formen syns.
    float peaks[3]; peaks[0] = 3.5; peaks[1] = 2.15; peaks[2] = 5.2;
    float hts[3]; hts[0] = 0.32; hts[1] = 0.24; hts[2] = 0.2;
    float wid[3]; wid[0] = 0.6; wid[1] = 0.5; wid[2] = 0.45;
    float ridge = 0.03 + 0.02 * sin(az * 5.0 + 1.0) + 0.012 * sin(az * 11.0 + 2.0);
    float glowTop = 0.0, back = 0.0, vein = 0.0;
    for (int i = 0; i < 3; i++) {
      float dd = angd(az, peaks[i]);
      float cone = hts[i] * pow(max(0.0, 1.0 - dd / wid[i]), 1.5);
      cone -= 0.012 * smoothstep(0.03, 0.0, dd) * hts[i] / 0.3; // krater: en liten nedsänkning i toppen
      ridge = max(ridge, cone);
      glowTop += exp(-(dd * dd * 1500.0 + pow(max(0.0, h - hts[i]) * 30.0, 2.0))) * (0.8 + 0.3 * sin(t * 1.3 + float(i) * 2.0));
      back += exp(-dd * dd * 30.0) * exp(-max(h - hts[i] * 0.6, 0.0) * 7.0) * smoothstep(0.0, hts[i] * 0.5, h);
      // lavaådror som rinner nerför sluttningen (mörkröda, svagt pulserande)
      vein += smoothstep(0.93, 1.0, sin(az * 160.0 + float(i) * 7.0 + sin(h * 60.0) * 0.6)) * smoothstep(hts[i] * 0.35, hts[i] * 0.9, h) * (1.0 - smoothstep(0.0, wid[i], dd));
    }
    col += vec3(0.8, 0.2, 0.03) * back * 0.32 * uCrater; // glöd bakom bergen
    col += vec3(1.5, 0.45, 0.06) * glowTop * uCrater;
    // åska i askmolnen: ungefär var femte sekund (slumpad) slår en grenad blixt ner, med flimrande ljus som lyser upp molnen en kort stund
    float cell = floor(t / 5.0);
    float bt = t - (cell * 5.0 + vh(vec2(cell, 1.7)) * 3.5);
    float on = step(0.4, vh(vec2(cell, 4.1))) * step(0.0, bt) * step(bt, 0.6);
    float benv = on * exp(-bt * 7.0) * (0.55 + 0.45 * step(0.0, sin(bt * 70.0)));
    float az0 = vh(vec2(cell, 9.3)) * 6.2831853, bph = vh(vec2(cell, 2.9)) * 6.28;
    float jag = 0.03 * sin(h * 37.0 + bph) + 0.015 * sin(h * 83.0 + bph * 2.0) + 0.006 * sin(h * 190.0);
    float dA = angd(az, az0 + jag), dB = angd(az, az0 + jag + (0.2 - h) * 0.55);
    float span = smoothstep(0.0, 0.03, h) * (1.0 - smoothstep(0.3, 0.38, h));
    float bolt = (exp(-dA * dA * 60000.0) + 0.25 * exp(-dA * dA * 2500.0)) * span;
    float branch = (exp(-dB * dB * 90000.0) + 0.2 * exp(-dB * dB * 3000.0)) * smoothstep(0.02, 0.05, h) * (1.0 - smoothstep(0.18, 0.2, h));
    vec3 lc = vec3(0.7, 0.62, 1.0);
    col += lc * (bolt + 0.7 * branch) * benv * 3.0 * uBolt;
    col += lc * benv * uBolt * (0.05 + 0.5 * cloud) * smoothstep(0.0, 0.08, h) * 0.6;
    float sil = 1.0 - smoothstep(ridge - 0.003, ridge + 0.003, h); // svart silhuett under åsen
    vec3 rock = vec3(0.006, 0.003, 0.003) + vec3(1.0, 0.2, 0.02) * vein * 0.35 * (0.7 + 0.3 * sin(t * 0.8));
    col = mix(col, rock, sil);
    col = mix(col, vec3(0.012, 0.005, 0.005), smoothstep(0.0, -0.2, h));
    return col;
  }`;

function makeSky(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uCrater: { value: 1 }, uBolt: { value: 1 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform float uCrater; uniform float uBolt; varying vec3 vDir;
      ${VOLCANO_SKY_GLSL}
      void main() {
        gl_FragColor = vec4(volcanoSky(normalize(vDir), uTime), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), mat);
  sky.renderOrder = -1;
  return sky;
}

/**
 * Marken: svart basalt med lavaflodar. Flodernas mönster är ett förvrängt, åsformat brus (linjer där bruset passerar 0,5) som slingrar
 * sig över marken; själva förvrängningen rör sig långsamt, så lavan flyter. Lavan är självlysande (över 1) och sprider en orange sken i basalten.
 */
function makeGround(radius: number, pools: THREE.Vector3[]): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const AROUND = 720, ACROSS = 48, inner = 0, outer = radius + 2.5;
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const low = new THREE.Color(0x050403), high = new THREE.Color(0x1d1815);
  const c = new THREE.Color();
  for (let j = 0; j <= ACROSS; j++) {
    const f = j / ACROSS;
    const r = inner + (outer - inner) * (1 - (1 - f) * (1 - f)); // tätare rutor ute vid banan
    for (let i = 0; i <= AROUND; i++) {
      const th = (i / AROUND) * Math.PI * 2;
      const h = lavaGroundHeight(th, r, radius);
      pos.push(r * Math.sin(th), CITY_BASE_Y + h, r * Math.cos(th));
      c.lerpColors(low, high, Math.min(1, h / 1.2));
      const slope = (h - lavaGroundHeight(th - 0.008, r, radius)) / 0.4; // ljuset kommer från vänster, från lavan vid horisonten
      const light = Math.min(1.4, Math.max(0.35, 0.85 + slope * 1.1));
      const depth = 0.4 + 0.6 * Math.min(1, r / radius);
      col.push(c.r * light * depth, c.g * light * depth, c.b * light * depth);
    }
  }
  for (let j = 0; j < ACROSS; j++) {
    for (let i = 0; i < AROUND; i++) {
      const a = j * (AROUND + 1) + i, b = a + AROUND + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: { uTime: { value: 0 }, uPools: { value: pools } },
    vertexShader: `attribute vec3 color; varying vec3 vCol; varying vec3 vWorld;
      void main() {
        vCol = color;
        vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uTime; uniform vec3 uPools[3]; varying vec3 vCol; varying vec3 vWorld;
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      // ett helt slätt fält (summa av sinus, ingen rutnätsbrus): flodernas mittlinje går där det är 0,5. Förvrängningen rör sig långsamt.
      float field(vec2 p, float t, float k) {
        vec2 q = p * 0.06 + k;
        q += 0.9 * vec2(sin(q.y * 1.7 + t * 0.03 + 1.3), sin(q.x * 1.3 - t * 0.025));
        q += 0.5 * vec2(sin(q.y * 3.1 - t * 0.04), sin(q.x * 2.7 + t * 0.035));
        return 0.5 + 0.25 * (sin(q.x * 2.3 + sin(q.y * 1.9)) + sin(q.y * 2.9 + sin(q.x * 1.7 + 1.0)));
      }
      void main() {
        float dist = length(vWorld - cameraPosition);
        vec2 p = vWorld.xz;
        float n = field(p, uTime, 0.0);
        float d = abs(n - 0.5), aa = fwidth(n);
        float w = 0.016; // flodens halva bredd (smal)
        float lava = 1.0 - smoothstep(w - aa, w + aa + 0.004, d); // mjuk kant, bredd i bildpunkter följer med avståndet
        float halo = 1.0 - smoothstep(0.0, 0.07, d);
        float core = 1.0 - smoothstep(0.0, w, d);
        // lavapölar under borrstationerna: runda, med vågig kant
        float poolM = 0.0, poolH = 0.0;
        for (int i = 0; i < 3; i++) {
          vec2 dv = p - uPools[i].xy; float R = uPools[i].z;
          float wob = 1.0 + 0.08 * sin(atan(dv.y, dv.x) * 5.0 + uTime * 0.2) + 0.05 * sin(atan(dv.y, dv.x) * 9.0 - uTime * 0.15);
          float dn = length(dv) / (R * wob);
          poolM = max(poolM, 1.0 - smoothstep(0.82, 1.0, dn));
          poolH = max(poolH, 1.0 - smoothstep(0.9, 1.5, dn));
        }
        lava = max(lava, poolM); halo = max(halo, poolH * 0.8); core = max(core, poolM * 0.6);
        // mättat orange-rött (#ff4a00 till #ff8a00): ljusare mot mitten, mörkare skorpa som flyter förbi. Värdena över 1 ger bloom.
        float crust = 0.5 + 0.5 * sin(p.x * 0.9 + sin(p.y * 0.7 + uTime * 0.4) * 2.0 + uTime * 0.3);
        vec3 hot = mix(vec3(2.0, 0.14, 0.0), vec3(2.0, 0.5, 0.0), clamp(core * 0.7 + crust * 0.3, 0.0, 1.0)) * (0.8 + 0.4 * crust);
        // basalten: nästan svart, med lite korn och en svag glöd i sprickor nära lavan
        float grain = vnoise(p * 2.6) * 0.5 + vnoise(p * 8.0) * 0.3 + vnoise(p * 0.8) * 0.4;
        vec3 base = vCol * (0.6 + grain * 0.5);
        float n2 = field(p * 1.7, uTime, 4.0), crack = (1.0 - smoothstep(0.0, 0.012 + fwidth(n2), abs(n2 - 0.5))) * (1.0 - lava);
        vec3 col = base + vec3(1.0, 0.12, 0.0) * halo * 0.12 + vec3(1.0, 0.18, 0.0) * crack * 0.25;
        col = mix(col, hot, lava);
        col = mix(col, vec3(0.04, 0.01, 0.006), smoothstep(70.0, 190.0, dist) * 0.8);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

/** Askregn: grå flingor som faller och svajar, och glödande gnistor som stiger. Samma upplägg som snön: all rörelse sker i grafikkortet. */
function makeAsh(radius: number, flakes: number): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const rnd = seeded(61);
  // glödande gnistor: hälften så många som snön hade (w mellan 0,85 och 1 betyder gnista), och bara några få mörka askflagor (w under 0,8)
  const embers = Math.round(flakes * 0.5), ash = Math.round(flakes * 0.05), count = embers + ash;
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set([rnd() * Math.PI * 2, radius - 7 + rnd() * 10, rnd(), i < embers ? 0.85 + rnd() * 0.15 : rnd() * 0.8], i * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aFlake', new THREE.BufferAttribute(data, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute vec4 aFlake; uniform float uTime; varying float vA; varying vec3 vCol;
      void main() {
        float ember = step(0.84, aFlake.w); // var sjätte partikel är en glödande gnista
        float ph = ember > 0.5 ? fract(aFlake.z + uTime * (0.035 + aFlake.w * 0.03)) : fract(aFlake.z - uTime * (0.012 + aFlake.w * 0.01)); // askan faller långsamt
        float y = ${CITY_BASE_Y.toFixed(2)} + 0.3 + ph * 17.0;
        float th = aFlake.x + sin(uTime * (0.4 + aFlake.w) + aFlake.z * 40.0) * (0.004 + ember * 0.004) + uTime * 0.008;
        float r = aFlake.y + sin(uTime * (0.3 + aFlake.w * 0.5) + aFlake.x * 30.0) * (0.4 + ember * 0.9) + ember * sin(uTime * 0.9 + aFlake.z * 50.0) * 0.5; // gnistorna slingrar lite extra
        vec4 mv = modelViewMatrix * vec4(r * sin(th), y, r * cos(th), 1.0);
        float flick = 0.7 + 0.3 * sin(uTime * 9.0 + aFlake.z * 90.0);
        vA = ember > 0.5 ? (0.9 * flick) * smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.7, 1.0, ph)) : (0.12 + 0.12 * aFlake.w) * smoothstep(0.0, 0.06, ph) * (1.0 - smoothstep(0.9, 1.0, ph)); // askflagorna är knappt synliga
        vCol = ember > 0.5 ? mix(vec3(3.0, 1.3, 0.2), vec3(1.8, 0.4, 0.05), ph) : vec3(0.12, 0.11, 0.11); // gnistor: gula som blir orange när de stigit, aska: mörkgrå
        gl_PointSize = ember > 0.5 ? clamp(28.0 / -mv.z, 1.2, 3.5) : clamp((60.0 + 80.0 * aFlake.w) / -mv.z, 1.2, 6.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying float vA; varying vec3 vCol; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vCol, vA * (1.0 - d * 1.7)); }',
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

/** Basaltpelare (public/models/basalt.glb, 10 092 trianglar styck): högst 8, olika storlek och vridning, jämnt spridda runt banan. */
export const BASALT_COUNT = 8;
export interface Pillar { theta: number; radius: number; size: number; turn: number }
export function basaltLayout(radius: number): Pillar[] {
  const rnd = seeded(2024);
  // åtta platser jämnt runt banan, var och en flyttad högst 0,25 av en plats åt sidan (så ingen står i klump), olika avstånd från mitten
  return Array.from({ length: BASALT_COUNT }, (_, i) => ({
    theta: ((i + (rnd() - 0.5) * 0.5) / BASALT_COUNT) * Math.PI * 2,
    // varannan nära flygbanan (kameran), varannan långt bort mot mitten av banan
    radius: i % 2 === 0 ? radius - 2.5 - rnd() * 2.5 : radius * (0.3 + rnd() * 0.22),
    // 1,5–2,5 gånger förra höjden (4–9 enheter), men aldrig högre än cylindern (17 av 18 enheter)
    size: Math.min(17, (4 + (((i * 3) % BASALT_COUNT) / (BASALT_COUNT - 1)) * 4.5 + rnd() * 0.5) * (1.5 + ((i * 5) % BASALT_COUNT) / (BASALT_COUNT - 1))),
    turn: (i * 2.39996 + rnd() * 0.6) % (Math.PI * 2), // vridning (gyllene vinkeln)
  }));
}

/**
 * Pelarna ritas som en InstancedMesh. Lavasprickorna i texturen (orange/röda områden) lyser själva: färgen läses ur texturen,
 * och bloom tar dem. Inga ljuskällor.
 */
function loadBasalt(pillars: Pillar[], radius: number, group: THREE.Group): void {
  loadInstancedModel(import.meta.env.BASE_URL + 'models/basalt.glb').then(({ geometry, material }) => {
    const m = material as THREE.MeshStandardMaterial;
    if (m.isMeshStandardMaterial) {
      m.metalness = 0; m.roughness = 0.8; m.envMapIntensity = 0.6; m.color.setRGB(1.9, 1.8, 1.8); // ljusare basalt, så formen syns
      m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1; m.fog = false;
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float orange = smoothstep(0.12, 0.4, emissiveColor.r - 1.4 * emissiveColor.b); // bara de orange/röda områdena i texturen
          totalEmissiveRadiance = orange * mix(vec3(2.0, 0.14, 0.0), vec3(2.0, 0.5, 0.0), clamp(emissiveColor.g * 1.6, 0.0, 1.0)) * (0.8 + 0.4 * emissiveColor.r) * 2.4; // samma färg som lavan på marken, men starkare`)
          .replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.04, 0.01, 0.006), smoothstep(70.0, 190.0, length(vViewPosition)) * 0.8);\n#include <dithering_fragment>');
      };
      m.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    const bottom = geometry.boundingBox!.min.y;
    const mesh = new THREE.InstancedMesh(geometry, material, pillars.length);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    pillars.forEach((k, i) => {
      const ground = CITY_BASE_Y + lavaGroundHeight(k.theta, k.radius, radius) * 0.5;
      q.setFromAxisAngle(up, k.turn);
      p.set(k.radius * Math.sin(k.theta), ground - bottom * k.size * 0.92, k.radius * Math.cos(k.theta)); // lite nedsjunken i marken
      mesh.setMatrixAt(i, mat.compose(p, q, s.setScalar(k.size)));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }).catch((e) => console.warn('Basaltmodellen gick inte att ladda', e));
}

/** Borrstationer (public/models/borr.glb, 15 186 trianglar styck): tre, långt från varandra, var och en i en lavapöl. */
export const DRILL_COUNT = 3;
export interface Drill { theta: number; radius: number; size: number; turn: number; pool: number }
export function drillLayout(radius: number): Drill[] {
  // 120° mellan dem runt banan, olika avstånd från mitten, olika storlek och vridning. Startvinkeln 0,49 är vald (genom sökning) så att de hamnar så långt från basaltpelarna som möjligt.
  const rnd = seeded(77);
  const radii = [radius - 7, radius - 13, radius * 0.5];
  const sizes = [12, 11, 14];
  return Array.from({ length: DRILL_COUNT }, (_, i) => ({
    theta: 0.49 + (i / DRILL_COUNT) * Math.PI * 2,
    radius: radii[i], size: sizes[i], turn: rnd() * Math.PI * 2,
    pool: sizes[i] * 0.62, // lavapölens radie: lite bredare än foten
  }));
}

/**
 * Borrstationerna ritas som en InstancedMesh. De orange områdena i texturen (kärnan och lavarören) lyser själva, och bloom tar dem.
 * Kärnan (glascylindern i övre mitten) pulserar långsamt. Inga ljuskällor.
 */
function loadDrills(drills: Drill[], radius: number, group: THREE.Group, uTime: { value: number }, face: { fn: ((cam: THREE.Vector3) => void) | null }): void {
  loadInstancedModel(import.meta.env.BASE_URL + 'models/borr.glb').then(({ geometry, material }) => {
    const m = material as THREE.MeshStandardMaterial;
    if (m.isMeshStandardMaterial) {
      m.metalness = 0; m.roughness = 0.75; m.envMapIntensity = 0.5; m.color.setRGB(1.6, 1.55, 1.55);
      m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1; m.fog = false;
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;\nuniform float uTime;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float orange = smoothstep(0.12, 0.4, emissiveColor.r - 1.4 * emissiveColor.b); // de orange områdena i texturen: kärnan och lavarören
          float coreZ = smoothstep(0.02, 0.06, vP.y) * smoothstep(0.43, 0.38, vP.y) * smoothstep(0.2, 0.15, length(vP.xz)); // glascylindern i övre mitten (modellens höjd är -0,5..0,5)
          float pulse = 0.6 + 0.5 * sin(uTime * 1.1); // långsam puls, ca 5,7 s per varv
          vec3 lava = mix(vec3(2.0, 0.14, 0.0), vec3(2.0, 0.5, 0.0), clamp(emissiveColor.g * 1.6, 0.0, 1.0)) * (0.8 + 0.4 * emissiveColor.r);
          totalEmissiveRadiance = orange * lava * 4.2 * mix(1.0, pulse * 1.7, coreZ); // lavarören och kärnan lyser tydligt, kärnan pulserar`)
          .replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.04, 0.01, 0.006), smoothstep(70.0, 190.0, length(vViewPosition)) * 0.8);\n#include <dithering_fragment>');
      };
      m.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    const bottom = geometry.boundingBox!.min.y;
    const mesh = new THREE.InstancedMesh(geometry, material, drills.length);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    // Framsidan (kärnan) är alltid vänd mot kameran: vridningen räknas om varje bild från kamerans plats (modellens framsida är +z).
    face.fn = (cam) => {
      drills.forEach((k, i) => {
        const ground = CITY_BASE_Y + lavaGroundHeight(k.theta, k.radius, radius) * 0.5;
        p.set(k.radius * Math.sin(k.theta), ground - bottom * k.size * 0.95, k.radius * Math.cos(k.theta)); // foten står en aning ner i pölen
        q.setFromAxisAngle(up, Math.atan2(cam.x - p.x, cam.z - p.z));
        mesh.setMatrixAt(i, mat.compose(p, q, s.setScalar(k.size)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    mesh.frustumCulled = false;
    group.add(mesh);
  }).catch((e) => console.warn('Borrmodellen gick inte att ladda', e));
}

export interface VolcanoWorld {
  group: THREE.Group;
  update(time: number, camTheta: number, camera: THREE.Vector3): void;
}

export function makeVolcano(radius: number, flakes: number): VolcanoWorld {
  const group = new THREE.Group();
  const drills = drillLayout(radius);
  const pools = drills.map((d) => new THREE.Vector3(d.radius * Math.sin(d.theta), d.radius * Math.cos(d.theta), d.pool));
  const sky = makeSky(), ground = makeGround(radius, pools), ash = makeAsh(radius, flakes);
  group.add(sky, ground, ash);
  const drillTime = { value: 0 };
  loadBasalt(basaltLayout(radius), radius, group);
  const face: { fn: ((cam: THREE.Vector3) => void) | null } = { fn: null };
  loadDrills(drills, radius, group, drillTime, face);
  // fps-test: ?utankrater tar bort kraterglöden på himlen, ?utangnistor tar bort askan och gnistorna
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  if (q.has('utankrater')) sky.material.uniforms.uCrater.value = 0;
  if (q.has('utanblixt')) sky.material.uniforms.uBolt.value = 0; // fps-test: ingen åska
  if (q.has('utangnistor')) ash.visible = false;
  return {
    group,
    update(time, _camTheta, camera) {
      sky.position.copy(camera);
      sky.material.uniforms.uTime.value = time;
      ground.material.uniforms.uTime.value = time;
      ash.material.uniforms.uTime.value = time;
      drillTime.value = time;
      if (face.fn) face.fn(camera);
    },
  };
}
