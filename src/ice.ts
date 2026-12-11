// Isvärlden på bana 3: snödrivor och blank is i botten av cylindern, isberg och glödande kristaller (Meshy-modeller),
// polarnatt med norrsken och en stor blek måne, och snö som faller.
// Månen följer med kameran, precis som solen i öknen, så ljuset är samma var du än är på banan.
// iceLayout() och snowHeight() är bara räkning (går att testa); makeIce() ritar.
import * as THREE from 'three';
import { loadInstancedModel } from './shipmodel';
import { CITY_BASE_Y } from './city';
import { angleDiff } from './world';

export interface Berg {
  theta: number; radius: number;
  size: number; // 0.6–1.6 av grundstorleken
  turn: number; // vridning runt egen axel
  tint: [number, number, number];
  model: number; // 0 = högt block, 1 = lutande isflak, 2 = lågt brett flak med spiror
}

export const BERG_MODELS = ['isberg_mellan.glb', 'isberg2_mellan.glb', 'isberg3_mellan.glb'];

export interface IceCrystal {
  theta: number; radius: number;
  size: number;
  turn: number;
  lean: number; // lutning, så de inte står som i ett led
}

export const BERG_COUNT = 14;
export const BERG_BASE = 5.4; // isbergets största mått vid 100 %
/** De låga och lutande flaken görs större än blocket, så alla tar ungefär lika stor plats. */
export const BERG_SCALE = [1, 1.2, 1.35];
export const bergWidth = (b: { size: number; model: number }): number => b.size * BERG_BASE * BERG_SCALE[b.model];
export const CRYSTAL_COUNT = 34;

/** Ett nedstörtat moderskepp i isen. */
export interface Wreck {
  theta: number; radius: number;
  size: number; // storlek i världsenheter (störst mått)
  turn: number; // vridning runt egen axel
  sink: number; // hur djupt det sitter i snön: andel av halva höjden
  tilt: [number, number]; // lutning (rad) åt två håll, som efter en krasch
}
export const WRECK_SIZES = [13, 9, 6]; // stor, mellan, liten
const WRECK_CRYSTALS = 6;
export const CRYSTAL_BASE = 3.0;

/**
 * Tre vrak med lika stort avstånd runt banan (120° mellan dem), på mellanavstånd mellan isbergen och mitten, så att de inte
 * skymmer spelplanen. Storlek, vridning, hur djupt de sitter och lutning är olika för varje. Kristallerna runt dem växer ur kraschen.
 */
export function wreckLayout(radius: number, bergs: Berg[]): { wrecks: Wreck[]; crystals: IceCrystal[] } {
  const rnd = seeded(404);
  const sizes = [...WRECK_SIZES].sort(() => rnd() - 0.5);
  const sinks = [0.42, 0.18, 0.3].sort(() => rnd() - 0.5);
  const start = rnd() * Math.PI * 2;
  const wrecks: Wreck[] = sizes.map((size, i) => {
    let theta = start + (i / 3) * Math.PI * 2 + (rnd() - 0.5) * 0.5, r = radius * [0.5, 0.64, 0.76][i] + rnd() * 2; // olika avstånd från mitten också
    // flyttas lite åt sidan (högst 0,25 rad åt något håll) om ett isberg står för nära
    const clashAt = (t: number) => bergs.some((b) => Math.hypot((((t - b.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * r, r - b.radius) < bergWidth(b) * 0.6 + size * 0.7);
    for (let k = 1; k <= 25 && clashAt(theta); k++) {
      if (!clashAt(theta + k * 0.01)) theta += k * 0.01; else if (!clashAt(theta - k * 0.01)) theta -= k * 0.01;
    }
    return { theta, radius: r, size, turn: rnd() * Math.PI * 2, sink: sinks[i], tilt: [(rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5] };
  });
  const crystals: IceCrystal[] = [];
  for (const w of wrecks) for (let i = 0; i < WRECK_CRYSTALS; i++) {
    const a = (i / WRECK_CRYSTALS) * Math.PI * 2 + rnd() * 0.8, d = w.size * (0.4 + rnd() * 0.3);
    crystals.push({ theta: w.theta + (Math.cos(a) * d) / w.radius, radius: w.radius + Math.sin(a) * d, size: 0.4 + rnd() * 0.5 + w.size * 0.05, turn: rnd() * Math.PI * 2, lean: (rnd() - 0.5) * 0.4 });
  }
  return { wrecks, crystals };
}

/**
 * Flyttar isberg som står framför ett vrak (närmare kameran, i samma led) åt sidan, så att inget skymmer det.
 * Ändrar bara isbergens vinkel. Kristallerna placeras efteråt, så de följer med.
 */
export function clearWrecks(bergs: Berg[], wrecks: Wreck[]): void {
  for (let pass = 0; pass < 4; pass++) for (const b of bergs) for (const w of wrecks) {
    if (b.radius < w.radius - 2) continue; // bakom vraket syns det ändå
    const need = bergWidth(b) * 0.55 + w.size * 0.6;
    const d = angleDiff(b.theta, w.theta) * w.radius;
    if (Math.abs(d) >= need) continue;
    b.theta += ((d >= 0 ? 1 : -1) * (need - Math.abs(d) + 0.5)) / w.radius;
  }
}

function seeded(seed: number): () => number {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

/** Isbergen står jämnt runt banan med lite slump, strax innanför flygbanan så att skeppet passerar framför dem. */
export function bergLayout(radius: number): Berg[] {
  const rnd = seeded(77);
  const tints: [number, number, number][] = [[0.95, 1, 1], [0.78, 0.92, 1], [0.86, 0.96, 1], [0.7, 0.86, 1], [0.9, 0.98, 1]];
  return Array.from({ length: BERG_COUNT }, (_, i) => ({
    theta: ((i + (rnd() - 0.5) * 0.7) / BERG_COUNT) * Math.PI * 2,
    radius: radius - 5 - rnd() * 7, // längre in mot mitten, så inget isberg står nära kameran
    size: 0.65 + (((i * 5) % BERG_COUNT) / (BERG_COUNT - 1)) * 0.85, // grannarna skiljer sig alltid tydligt i storlek
    turn: ((i * 2.39996 + rnd() * 0.5) % (Math.PI * 2)), // och i vridning (gyllene vinkeln)
    tint: tints[(i + Math.floor(rnd() * 2)) % tints.length],
    model: i % BERG_MODELS.length, // grannarna är aldrig samma modell (14 isberg, 3 modeller: också 13 och 0)
  }));
}

/** Kristallerna sitter utspridda mellan isbergen: aldrig ovanpå ett isberg, vare sig mitt framför eller i kanten. */
export function crystalLayout(radius: number, bergs: Berg[]): IceCrystal[] {
  const rnd = seeded(913);
  const out: IceCrystal[] = [];
  let guard = 0;
  while (out.length < CRYSTAL_COUNT && guard++ < 2000) {
    const theta = rnd() * Math.PI * 2, r = radius - 0.8 - rnd() * 8.5;
    const near = bergs.some((b) => {
      const dx = (((theta - b.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * r, dr = r - b.radius;
      return Math.hypot(dx, dr) < bergWidth(b) * 0.62;
    });
    if (near || out.some((c) => Math.abs((((theta - c.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * r) < 1.6 && Math.abs(r - c.radius) < 1.6)) continue;
    out.push({ theta, radius: r, size: 0.55 + rnd() * rnd() * 1.1 + rnd() * 0.35, turn: rnd() * Math.PI * 2, lean: (rnd() - 0.5) * 0.28 });
  }
  return out;
}

/** Markens höjd över botten vid (theta, avstånd från mitten): mjuka snödrivor. Alltid under flyghöjden. */
export function snowHeight(theta: number, r: number, radius: number): number {
  const a = 0.5 + 0.5 * Math.sin(theta * 9 + r * 0.27 + Math.sin(theta * 4) * 2.1 + Math.sin(r * 0.19 + theta * 2) * 1.3);
  const b = Math.sin(theta * 23 - r * 0.5 + 0.9);
  const out = Math.max(0, r - radius) / 2.5; // sluttar av utanför banan, så kanten inte skymmer
  const near = Math.min(1, Math.max(0.25, (r - radius * 0.35) / (radius * 0.5)));
  return Math.max(0, (Math.pow(a, 1.6) * 1.55 + b * 0.1 + 0.15) * near * (1 - Math.min(1, out)));
}

/**
 * Himmelsfärgen i riktningen d: polarnatt, långsamma norrsken i grönt och lila, stjärnor och en stor blek måne.
 * Samma funktion ritar himlen och speglingen i isen.
 */
const SKY_GLSL = `
  float hash3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  vec3 polarSky(vec3 d, float t, vec3 moon, float detail) {
    float h = d.y, az = atan(d.x, d.z);
    vec3 col = mix(vec3(0.008, 0.055, 0.15), vec3(0.002, 0.012, 0.07), smoothstep(0.0, 0.2, h));
    col = mix(col, vec3(0.0003, 0.0012, 0.01), smoothstep(0.06, 0.38, h));
    col = mix(col, vec3(0.015, 0.05, 0.09), smoothstep(0.0, -0.2, h));
    // norrsken: två lager gardiner som sakta vandrar och böljar
    float band = smoothstep(0.04, 0.2, h) * (1.0 - smoothstep(0.2, 0.55, h));
    float wave = 0.5 + 0.5 * sin(az * 3.0 + t * 0.07 + sin(az * 7.0 + t * 0.11) * 1.3);
    float rayA = max(0.0, 0.5 + 0.5 * sin(az * 38.0 + sin(az * 5.0 + t * 0.2) * 3.0 + t * 0.15)); // max: sin kan ge en aning under -1 på grafikkortet, och negativa tal i pow blir NaN (svart streck)
    float rays = mix(0.7, rayA * rayA, detail);
    float a1 = band * (0.3 + 0.7 * wave) * (0.45 + 0.55 * rays);
    vec3 c1 = mix(vec3(0.12, 1.0, 0.5), vec3(0.5, 0.22, 1.0), smoothstep(0.22, 0.58, h + 0.12 * sin(az * 2.0 + t * 0.05)));
    float wave2 = 0.5 + 0.5 * sin(az * 2.0 - t * 0.05 + 1.7 + sin(az * 4.0 - t * 0.09) * 1.6);
    float band2 = smoothstep(0.12, 0.3, h) * (1.0 - smoothstep(0.28, 0.62, h));
    float rayB = max(0.0, 0.5 + 0.5 * sin(az * 26.0 + t * 0.1));
    float a2 = band2 * wave2 * (0.35 + 0.65 * mix(0.7, rayB * rayB, detail));
    vec3 c2 = mix(vec3(0.55, 0.2, 1.0), vec3(0.2, 0.95, 0.8), smoothstep(0.3, 0.7, h));
    a1 = pow(max(0.0, a1), 1.6); a2 = pow(max(0.0, a2), 1.6); // mörka luckor mellan gardinerna, starka toppar
    float topFade = 1.0 - smoothstep(0.1, 0.42, h); // tonar ut mot toppen
    col += (c1 * a1 * 1.9 + c2 * a2 * 1.2) * 0.65 * topFade;
    // stjärnor
    vec3 p = d * 230.0, id = floor(p);
    float star = step(0.9962, hash3(id)) * smoothstep(0.55, 0.0, length(fract(p) - 0.5));
    col += vec3(0.7, 0.85, 1.0) * star * detail * smoothstep(0.03, 0.25, h) * (1.0 - 0.8 * clamp(a1 * 2.0, 0.0, 1.0));
    // månen: stor, blek och låg, med mörka hav och en kall gloria
    float s = distance(d, moon);
    float disc = 1.0 - smoothstep(0.0745, 0.0791, s);
    vec3 mr = normalize(cross(vec3(0.0, 1.0, 0.0), moon));
    vec2 q = vec2(dot(d - moon, mr), d.y - moon.y) * 12.86;
    float maria = 0.0, rim = 0.0;
    for (int i = 0; i < 16; i++) {
      float fi2 = float(i) + 20.0;
      vec2 c2 = vec2(hash3(vec3(fi2, 3.0, 1.0)) - 0.5, hash3(vec3(fi2, 6.0, 8.0)) - 0.5) * 1.5;
      float r2 = 0.04 + 0.07 * hash3(vec3(fi2, 2.0, 5.0)), d2 = length(q - c2);
      maria = max(maria, smoothstep(r2, r2 * 0.6, d2) * 0.2); // mörkaste värdet, inte summa: överlappande kratrar blir aldrig svartare
      rim += smoothstep(r2 * 1.35, r2 * 1.0, d2) * (1.0 - smoothstep(r2 * 1.0, r2 * 0.8, d2)) * 0.07;
    }
    for (int i = 0; i < 9; i++) {
      float fi = float(i);
      vec2 cc = vec2(hash3(vec3(fi, 1.0, 2.0)) - 0.5, hash3(vec3(fi, 5.0, 7.0)) - 0.5) * 1.2;
      float rr = 0.1 + 0.22 * hash3(vec3(fi, 9.0, 3.0));
      maria = max(maria, smoothstep(rr, rr * 0.7, length(q - cc)) * 0.4); // tydliga mörka hav med skarp kant
    }
    vec3 mcol = vec3(2.4, 2.65, 3.1) * clamp(1.0 - maria + rim, 0.1, 1.0) * (1.0 - 0.06 * smoothstep(0.03, 0.079, s)); // självlysande vit med svag blå ton, över 1 så att den tar bloom
    col += vec3(0.55, 0.75, 1.0) * exp(-s * 11.0) * 1.4 + vec3(0.25, 0.42, 0.65) * exp(-s * 4.0) * 0.9; // mjuk gloria som tonar ut i himlen
    col = mix(col, mcol, disc);
    return col;
  }`;

function makeSky(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uMoon: { value: new THREE.Vector3(0, 0, -1) }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 uMoon; uniform float uTime; varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        gl_FragColor = vec4(polarSky(normalize(vDir), uTime, uMoon, 1.0), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), mat);
  sky.renderOrder = -1;
  return sky;
}

/** Marken: snö på höjderna, blank is i svackorna. Isen speglar himlen och norrskenet. */
function makeGround(radius: number, uMoon: THREE.Vector3): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const AROUND = 720, ACROSS = 48, inner = 0, outer = radius + 2.5;
  const pos: number[] = [], col: number[] = [], ice: number[] = [], index: number[] = [];
  const low = new THREE.Color(0x0b2a40), mid = new THREE.Color(0x5f94b8), high = new THREE.Color(0xe4f2ff);
  const c = new THREE.Color();
  for (let j = 0; j <= ACROSS; j++) {
    const f = j / ACROSS;
    const r = inner + (outer - inner) * (1 - (1 - f) * (1 - f)); // tätare rutor ute vid banan
    for (let i = 0; i <= AROUND; i++) {
      const th = (i / AROUND) * Math.PI * 2;
      const h = snowHeight(th, r, radius);
      pos.push(r * Math.sin(th), CITY_BASE_Y + h, r * Math.cos(th));
      const t = Math.min(1, h / 1.6);
      if (t < 0.5) c.lerpColors(low, mid, t * 2); else c.lerpColors(mid, high, t * 2 - 1);
      // Månen står lågt till vänster: sluttningen mot den lyser, den andra ligger i skugga.
      const slope = (h - snowHeight(th - 0.008, r, radius)) / 0.4;
      const light = Math.min(1.35, Math.max(0.3, 0.8 + slope * 1.25)) * (0.78 + 0.22 * Math.min(1, h / 0.5)); // djupare skugga i svackorna
      const depth = 0.32 + 0.68 * Math.min(1, r / radius);
      col.push(c.r * light * depth, c.g * light * depth, c.b * light * depth);
      ice.push(1 - Math.min(1, Math.max(0, (h - 0.1) / 0.55)));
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
  geo.setAttribute('aIce', new THREE.Float32BufferAttribute(ice, 1));
  geo.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: { uMoon: { value: uMoon }, uTime: { value: 0 } },
    vertexShader: `attribute vec3 color; attribute float aIce; varying vec3 vCol; varying float vIce; varying vec3 vWorld;
      void main() {
        vCol = color; vIce = aIce;
        vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform vec3 uMoon; uniform float uTime; varying vec3 vCol; varying float vIce; varying vec3 vWorld;
      ${SKY_GLSL}
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec3 V = normalize(vWorld - cameraPosition);
        float dist = length(vWorld - cameraPosition);
        float near = 1.0 - smoothstep(25.0, 85.0, dist), snow = 1.0 - vIce;
        vec2 xz = vWorld.xz;
        // snöns korn och små vindskuggor längs dynerna
        float grain = vnoise(xz * 2.3) * 0.5 + vnoise(xz * 7.5) * 0.3 + vnoise(xz * 0.7) * 0.5;
        float ripple = smoothstep(0.55, 0.9, vnoise(vec2(xz.x * 0.9 + xz.y * 0.4, xz.y * 3.6 + xz.x * 0.8)));
        vec3 baseCol = vCol * (1.0 + (grain - 0.65) * 0.3 * snow * near) * (1.0 - 0.16 * ripple * snow * near);
        // isen är slät och blank: en plan spegel, utan mönster
        vec3 n = vec3(0.0, 1.0, 0.0);
        vec3 R = reflect(V, n); R.y = abs(R.y);
        float fres = pow(1.0 - clamp(dot(-V, n), 0.0, 1.0), 2.5);
        vec3 refl = polarSky(R, uTime, uMoon, 0.0);
        float k = vIce * (0.3 + 0.55 * fres) * (1.0 - 0.85 * smoothstep(30.0, 95.0, length(vWorld - cameraPosition)));
        vec3 col = mix(baseCol, baseCol * 0.7 + refl * 0.9, k);
        // glitter: enstaka korn som blixtrar till när du flyttar dig, bara där snön är belyst
        vec2 cell = floor(xz * 13.0);
        float h = hash2(cell);
        float tw = pow(max(0.0, sin(dot(V.xz, vec2(h * 47.0, h * 83.0)) * 38.0 + uTime * 0.6 + h * 40.0)), 16.0);
        float lit = smoothstep(0.12, 0.5, dot(vCol, vec3(0.33)));
        col += vec3(0.8, 0.95, 1.25) * step(0.955, h) * tw * snow * near * lit * 2.2;
        col = mix(col, vec3(0.005, 0.03, 0.09), smoothstep(70.0, 190.0, dist) * 0.8);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

/** Snöflingor som faller och svajar. All rörelse sker i grafikkortet. */
function makeSnow(radius: number, count: number): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const rnd = seeded(58);
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) data.set([rnd() * Math.PI * 2, radius - 7 + rnd() * 10, rnd(), rnd()], i * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aFlake', new THREE.BufferAttribute(data, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute vec4 aFlake; uniform float uTime; varying float vA;
      void main() {
        float fall = fract(aFlake.z - uTime * (0.025 + aFlake.w * 0.02));
        float y = ${CITY_BASE_Y.toFixed(2)} + 0.3 + fall * 17.0;
        float th = aFlake.x + sin(uTime * (0.4 + aFlake.w) + aFlake.z * 40.0) * 0.004 + uTime * 0.01;
        float r = aFlake.y + sin(uTime * (0.3 + aFlake.w * 0.5) + aFlake.x * 30.0) * 0.4;
        vec4 mv = modelViewMatrix * vec4(r * sin(th), y, r * cos(th), 1.0);
        vA = (0.35 + 0.5 * aFlake.w) * smoothstep(0.0, 0.06, fall) * (1.0 - smoothstep(0.9, 1.0, fall));
        gl_PointSize = clamp((60.0 + 80.0 * aFlake.w) / -mv.z, 1.2, 6.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(0.85, 0.95, 1.0, vA * (1.0 - d * 1.7)); }',
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

/** Varje isbergsmodell ritas som en egen InstancedMesh med de isberg som använder den. */
function loadBergs(allBergs: Berg[], radius: number, group: THREE.Group): void {
  // ?enmodell: testläge, alla isberg använder den första modellen (för att jämföra fps)
  const one = typeof location !== 'undefined' && new URLSearchParams(location.search).has('enmodell');
  BERG_MODELS.forEach((file, model) => loadBergModel(one ? BERG_MODELS[0] : file, allBergs.filter((b) => b.model === model), radius, group));
}

function loadBergModel(file: string, bergs: Berg[], radius: number, group: THREE.Group): void {
  if (!bergs.length) return;
  loadInstancedModel(import.meta.env.BASE_URL + 'models/' + file).then(({ geometry, material }) => {
    const m = material as THREE.MeshStandardMaterial;
    if (m.isMeshStandardMaterial) {
      m.metalness = 0; m.roughness = 0.55; m.envMapIntensity = 1.3; m.emissiveIntensity = 0.5;
      // lite dimma på avstånd, men samma textur och ljus som de närmare
      m.fog = false;
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.03, 0.1, 0.22), smoothstep(70.0, 220.0, length(vViewPosition)) * 0.3);\n#include <dithering_fragment>');
      };
      m.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    const bottom = geometry.boundingBox!.min.y;
    const mesh = new THREE.InstancedMesh(geometry, material, bergs.length);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    bergs.forEach((k, i) => {
      const w = bergWidth(k);
      const ground = CITY_BASE_Y + snowHeight(k.theta, k.radius, radius) * 0.5; // lite nedsjunken i snön
      q.setFromAxisAngle(up, k.turn);
      p.set(k.radius * Math.sin(k.theta), ground - bottom * w * 0.85, k.radius * Math.cos(k.theta));
      mesh.setMatrixAt(i, mat.compose(p, q, s.setScalar(w)));
      mesh.setColorAt(i, c.setRGB(...k.tint));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }).catch((e) => console.warn('Isbergsmodellen gick inte att ladda: ' + file, e));
}

/** Kristallerna glöder cyan med modellens egen självlysning (så att bloom tar den), plus ett mjukt sken kring foten. */
function loadCrystals(crystals: IceCrystal[], radius: number, group: THREE.Group): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const glowPos = new Float32Array(crystals.length * 3), glowData = new Float32Array(crystals.length * 2);
  crystals.forEach((k, i) => {
    const ground = CITY_BASE_Y + snowHeight(k.theta, k.radius, radius) * 0.5;
    glowPos.set([k.radius * Math.sin(k.theta), ground + k.size * CRYSTAL_BASE * 0.5, k.radius * Math.cos(k.theta)], i * 3);
    glowData.set([k.size * CRYSTAL_BASE * 1.6, i * 1.7], i * 2);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  geo.setAttribute('aGlow', new THREE.BufferAttribute(glowData, 2));
  const glow = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute vec2 aGlow; uniform float uTime; varying float vA;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vA = 0.55 + 0.25 * sin(uTime * 1.3 + aGlow.y);
        gl_PointSize = clamp(aGlow.x * 470.0 / -mv.z, 4.0, 240.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; float f = pow(1.0 - d, 2.2); gl_FragColor = vec4(vec3(0.1, 0.75, 1.0) * f * vA * 3.2, 1.0); }',
  }));
  glow.frustumCulled = false;
  group.add(glow);
  loadInstancedModel(import.meta.env.BASE_URL + 'models/kristall_mellan.glb').then(({ geometry, material }) => {
    const m = material as THREE.MeshStandardMaterial;
    if (m.isMeshStandardMaterial) { m.metalness = 0; m.roughness = 0.35; m.envMapIntensity = 0.6; m.emissiveIntensity = 6; m.emissive.setRGB(0.35, 0.95, 1); }
    geometry.computeBoundingBox();
    const bottom = geometry.boundingBox!.min.y;
    const mesh = new THREE.InstancedMesh(geometry, material, crystals.length);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler(), tint = new THREE.Color();
    crystals.forEach((k, i) => {
      const w = k.size * CRYSTAL_BASE;
      const ground = CITY_BASE_Y + snowHeight(k.theta, k.radius, radius) * 0.5;
      q.setFromEuler(e.set(k.lean, k.turn, k.lean * 0.6, 'YXZ'));
      p.set(k.radius * Math.sin(k.theta), ground - bottom * w * 0.9, k.radius * Math.cos(k.theta));
      mesh.setMatrixAt(i, mat.compose(p, q, s.setScalar(w)));
      mesh.setColorAt(i, tint.setRGB(0.55, 0.88, 1));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }).catch((err) => console.warn('Kristallmodellen gick inte att ladda', err));
  return glow;
}

/** Vraken: med modellens egen cyanfärgade självlysning (svagt), så att bloom tar den. */
function loadWrecks(wrecks: Wreck[], radius: number, group: THREE.Group): void {
  loadInstancedModel(import.meta.env.BASE_URL + 'models/vrak_mellan.glb').then(({ geometry, material }) => {
    const m = material as THREE.MeshStandardMaterial;
    if (m.isMeshStandardMaterial) {
      m.metalness = 0; m.roughness = 0.6; m.envMapIntensity = 1.3;
      m.color.setRGB(0.85, 0.87, 0.95); // mörk, solid plåt
      m.emissiveIntensity = 0.8; m.emissive.setRGB(0.3, 0.95, 1);
      // kantljus: svagt cyan längs konturen, så formen syns även när plåten står i skugga
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.2, 0.75, 1.0) * pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.4) * 0.6;');
      };
      m.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    const bottom = geometry.boundingBox!.min.y;
    const mesh = new THREE.InstancedMesh(geometry, material, wrecks.length);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
    wrecks.forEach((k, i) => {
      const ground = CITY_BASE_Y + snowHeight(k.theta, k.radius, radius) * 0.5;
      q.setFromEuler(e.set(k.tilt[0], k.turn, k.tilt[1], 'YXZ'));
      p.set(k.radius * Math.sin(k.theta), ground - bottom * k.size * (1 - k.sink), k.radius * Math.cos(k.theta));
      mesh.setMatrixAt(i, mat.compose(p, q, s.setScalar(k.size)));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }).catch((err) => console.warn('Vrakmodellen gick inte att ladda', err));
}

export interface IceWorld {
  group: THREE.Group;
  update(time: number, camTheta: number, camera: THREE.Vector3): void;
}

export function makeIce(radius: number, flakes: number): IceWorld {
  const bergs = bergLayout(radius), wreck = wreckLayout(radius, bergs);
  clearWrecks(bergs, wreck.wrecks);
  // det lilla vraket och dess kristaller tas bort (för trianglarbudgeten, så att jägaren får plats). Det görs efter att isbergen
  // flyttats undan från alla tre, så att isbergen och de två andra vraken står exakt där de stod förut.
  const small = Math.min(...WRECK_SIZES), keep = wreck.wrecks.map((w) => w.size !== small);
  wreck.wrecks = wreck.wrecks.filter((_, i) => keep[i]);
  wreck.crystals = wreck.crystals.filter((_, i) => keep[Math.floor(i / WRECK_CRYSTALS)]); // varje vrak har WRECK_CRYSTALS kristaller i följd
  const crystals = [...crystalLayout(radius, bergs), ...wreck.crystals];
  const group = new THREE.Group();
  const moon = new THREE.Vector3(0, 0.19, -1);
  const sky = makeSky(), ground = makeGround(radius, moon), snow = makeSnow(radius, flakes);
  group.add(sky, ground, snow);
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('utanhimmel')) sky.visible = false; // ?utanhimmel: ingen himmel/norrsken, för felsökning
  // felsökning av svart flimrande streck: ?utanmark, ?utansno, ?utanberg, ?utanvrak, ?utankristall tar bort en sak i taget, för test
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  if (q.has('utanmark')) ground.visible = false;
  if (q.has('utansno')) snow.visible = false;
  if (!q.has('utanberg')) loadBergs(bergs, radius, group);
  if (!q.has('utanvrak')) loadWrecks(wreck.wrecks, radius, group);
  const glow = loadCrystals(q.has('utankristall') ? [] : crystals, radius, group);
  return {
    group,
    update(time, camTheta, camera) {
      sky.position.copy(camera);
      // månen står lågt bakom banan, lite till vänster, och svajar svagt när du flyger runt
      const a = camTheta + Math.PI - 0.3 + Math.sin(camTheta) * 0.1;
      moon.set(Math.sin(a), 0.19, Math.cos(a)).normalize();
      sky.material.uniforms.uMoon.value.copy(moon);
      sky.material.uniforms.uTime.value = time;
      ground.material.uniforms.uTime.value = time;
      snow.material.uniforms.uTime.value = time;
      glow.material.uniforms.uTime.value = time;
    },
  };
}
