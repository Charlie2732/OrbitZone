// Bana 1: ritar Meshy-tornen (se citytowers.ts för var de står). En instanserad mesh per sektor av staden, så det som ligger utanför bilden
// aldrig ritas; alla sektorer delar geometri och material. Fönster (blink, rött larm) och neon räknas ut i shadern ur de packade texturerna
// som scripts/citytex/build.mjs bygger (albedo, mask, fönster-ID). Kvalitetsnivå = texturstorlek + antal torn; ett byte rör bara uniformer och
// instansantal (inga nya shaders, inga uppladdningar), så det kan inte orsaka stopp.
import * as THREE from 'three';
import { CITY_BASE_Y, type Building } from './city';
import { LIT_SHARE } from './citymaterial';
import { MODEL_H, MODEL_W, SECTORS, TOWER_COUNT, planTowers, type CityTier, type Tower } from './citytowers';

const DIR = import.meta.env.BASE_URL + 'models/city_skyscraper_01_tex/';
/** Texturstorlek per nivå: albedo, mask och fönster-ID (ID-texturen är aldrig större än 1024: den väljer bara vilket fönster en bildpunkt hör till). */
const SIZES: Record<CityTier, { alb: number; mask: number; wid: number }> = { lag: { alb: 512, mask: 512, wid: 512 }, medel: { alb: 1024, mask: 1024, wid: 1024 }, hog: { alb: 2048, mask: 2048, wid: 1024 } };
const NEXT_LOWER: Record<CityTier, CityTier | null> = { hog: 'medel', medel: 'lag', lag: null };

interface TexSet { alb: THREE.Texture; mask: THREE.Texture; wid: THREE.Texture; widSize: number }

export interface CityTowers {
  group: THREE.Group;
  tier: CityTier;
  /** Antal torn som ritas just nu. */
  count: number;
  /** Byter nivå utan stopp. Returnerar false om nivåns texturer inte är laddade (bara vald nivå och nivån under laddas). */
  setTier(tier: CityTier): boolean;
  /** Varje bildruta: samma blinkvärden och rött larm som stadens övriga fönster. */
  update(time: number, blink: number, blinkSpeed: number, alert: number): void;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function loadSet(renderer: THREE.WebGLRenderer, tier: CityTier, cache: Map<string, THREE.Texture>): Promise<TexSet> {
  const aniso = Math.min(tier === 'hog' ? 8 : tier === 'medel' ? 4 : 2, renderer.capabilities.getMaxAnisotropy()); // skarpare på grafikkort som klarar det, billigare på svaga
  const get = async (name: string, kind: 'color' | 'data' | 'id'): Promise<THREE.Texture> => {
    const hit = cache.get(name); if (hit) return hit;
    const t = await new THREE.TextureLoader().loadAsync(DIR + name);
    t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace; // mask och ID är data, aldrig färg
    if (kind === 'id') { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; } // ID:n får aldrig blandas
    else { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; }
    cache.set(name, t);
    return t;
  };
  const s = SIZES[tier];
  const set: TexSet = { alb: await get(`albedo_${s.alb}.png`, 'color'), mask: await get(`mask_${s.mask}.png`, 'data'), wid: await get(`wid_${s.wid}.png`, 'id'), widSize: s.wid };
  for (const t of [set.alb, set.mask, set.wid]) { renderer.initTexture(t); await nextFrame(); } // laddas upp en i taget medan spelet ännu inte visas
  return set;
}

async function loadGeometry(): Promise<THREE.BufferGeometry> {
  const buf = await (await fetch(DIR + 'tower_geometry.bin')).arrayBuffer();
  const [nv, ni] = new Uint32Array(buf, 0, 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, 8, nv * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf, 8 + nv * 12, nv * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf, 8 + nv * 24, nv * 2), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, 8 + nv * 32, ni), 1));
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); // foten på y = 0, centrerad
  return g;
}

interface TowerUniforms {
  uTime: { value: number }; uBlink: { value: number }; uBlinkSpeed: { value: number }; uAlert: { value: number };
  uMask: { value: THREE.Texture }; uWid: { value: THREE.Texture }; uWidSize: { value: THREE.Vector2 };
}

function makeTowerMaterial(set: TexSet, primaries: { P0: number[]; P1: number[] }, q: URLSearchParams) {
  const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
  const lin = (c: number[]) => { const col = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return new THREE.Vector3(col.r, col.g, col.b); };
  const uniforms = {
    uTime: { value: 0 }, uBlink: { value: 0.15 }, uBlinkSpeed: { value: 1 }, uAlert: { value: 0 },
    uMask: { value: set.mask }, uWid: { value: set.wid }, uWidSize: { value: new THREE.Vector2(set.widSize, set.widSize) },
    uP0: { value: lin(primaries.P0) }, uP1: { value: lin(primaries.P1) },
    uAlbedo: { value: num('tornalbedo', 1.6) }, uNeon: { value: num('tornneon', 2.0) }, uWin: { value: num('tornfonster', 1.0) }, // testvärden: ?tornalbedo= ?tornneon= ?tornfonster=
  };
  const mat = new THREE.MeshStandardMaterial({ map: set.alb, color: 0xffffff, roughness: 0.5, metalness: 0.5 });
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n attribute vec4 aInfo; varying vec4 vInfo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vInfo = aInfo;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vInfo;
        uniform sampler2D uMask; uniform sampler2D uWid; uniform vec2 uWidSize; uniform vec3 uP0; uniform vec3 uP1;
        uniform float uTime; uniform float uBlink; uniform float uBlinkSpeed; uniform float uAlert; uniform float uAlbedo; uniform float uNeon; uniform float uWin;
        vec3 gEmis; float gCover;
        float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float seed = vInfo.x, dim = vInfo.z;
          vec3 m = texture2D(uMask, vMapUv).rgb; // R, G: neon (två primärfärger), B: fönstertäckning (mjukt filtrerad)
          gCover = m.b; gEmis = vec3(0.0);
          float lit = 0.0;
          // neon: varje torn vänder cyan och magenta åt sitt håll, så tornen inte ser likadana ut (räknas bara där det finns neon)
          if (m.r + m.g > 0.004) {
            vec2 nk = fract(seed * 0.137) < 0.5 ? m.gr : m.rg;
            gEmis = (nk.x * uP0 + nk.y * uP1) * uNeon * (0.55 + 0.65 * dim);
          }
          // fönster (räknas bara där masken har fönster): samma blink och larm som stadens övriga hus
          if (gCover > 0.004) {
            // fönster-ID ur en egen textur, läst utan filtrering (texelFetch): ID:n blandas aldrig
            ivec2 wt = ivec2(clamp(vMapUv * uWidSize, vec2(0.0), uWidSize - 1.0));
            vec3 w = texelFetch(uWid, wt, 0).rgb;
            float id = floor(w.r * 255.0 + 0.5) + 256.0 * floor(w.g * 255.0 + 0.5);
            lit = hash31(vec3(id, seed, 3.0)) < ${LIT_SHARE.toFixed(2)} ? 1.0 : 0.0;
            if (hash31(vec3(id + 17.0, seed, 7.0)) < uBlink) {
              float hp = hash31(vec3(id + 2.0, seed, 11.0)), hs = hash31(vec3(id + 23.0, seed, 41.0));
              float ph = fract(uTime * uBlinkSpeed * (0.04 + 0.05 * hs) + hp);
              lit = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.5, 0.62, ph));
              if (hs > 0.875) { float burst = step(0.93, fract(uTime * uBlinkSpeed * 0.11 + hp * 7.0)); lit = burst > 0.5 ? step(0.5, hash31(vec3(floor(uTime * 14.0), id, seed))) : lit; }
            }
            lit = max(lit, uAlert) * step(0.5, id);
            float vr = 0.8 + 0.5 * hash31(vec3(seed, id, 5.0));
            vec3 wc = (w.b > 0.5 ? vec3(0.2, 0.95, 1.25) : vec3(1.25, 0.9, 0.5)) * vr;
            wc = mix(wc, vec3(1.9, 0.07, 0.05) * vr, uAlert);
            gEmis += wc * dim * lit * gCover * uWin;
          }
          diffuseColor.rgb *= uAlbedo * dim * (0.9 + 0.2 * hash31(vec3(seed, 1.0, 8.0))) * (1.0 - gCover * lit);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.5, 0.15, gCover);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(0.45, 0.85, gCover);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = gEmis;');
  };
  return mat;
}

/** Bygger tornen för staden. `city` är stadens låd-mesh (samma ordning som `buildings`): husen som får torn blir lägre sockel under tornet. */
export async function loadCityTowers(renderer: THREE.WebGLRenderer, city: THREE.InstancedMesh, buildings: Building[], tier: CityTier, query: string): Promise<CityTowers> {
  const towers = planTowers(buildings);
  const cache = new Map<string, THREE.Texture>();
  const [geo, meta] = await Promise.all([loadGeometry(), fetch(DIR + 'meta.json').then((r) => r.json())]);
  const sets = new Map<CityTier, TexSet>();
  sets.set(tier, await loadSet(renderer, tier, cache));
  const lower = NEXT_LOWER[tier]; if (lower) sets.set(lower, await loadSet(renderer, lower, cache)); // nivån under är redo som reserv
  const material = makeTowerMaterial(sets.get(tier)!, meta.neonPrimaries, new URLSearchParams(query));
  const uniforms = material.userData.uniforms as TowerUniforms;

  // en mesh per sektor; tornen i varje sektor ligger i rangordning, så antalet som ritas för en nivå är ett prefix (bara mesh.count ändras)
  const group = new THREE.Group(); group.name = 'cityTowers';
  const q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  const sectors: { mesh: THREE.InstancedMesh; ranks: number[] }[] = [];
  for (let k = 0; k < SECTORS; k++) {
    const list: Tower[] = towers.filter((t) => t.sector === k);
    if (!list.length) continue;
    const g = new THREE.BufferGeometry(); // delar modellens buffertar (laddas upp en gång), har egna instansdata
    for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, geo.getAttribute(a));
    g.setIndex(geo.getIndex());
    const info = new Float32Array(list.length * 4);
    const mesh = new THREE.InstancedMesh(g, material, list.length);
    const c = new THREE.Vector3(); let top = 0;
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.theta - Math.PI / 2); // modellens bredare sida vänds mot banans mitt
      p.set(t.radius * Math.sin(t.theta), t.baseY, t.radius * Math.cos(t.theta));
      s.set(t.foot / MODEL_W, t.height / MODEL_H, t.foot / MODEL_W);
      mesh.setMatrixAt(i, m.compose(p, q, s));
      info.set([t.seed, t.neon, t.dim, 0], i * 4);
      c.add(p); top = Math.max(top, t.baseY + t.height);
    });
    c.divideScalar(list.length);
    let r = 0; for (const t of list) r = Math.max(r, Math.hypot(t.radius * Math.sin(t.theta) - c.x, t.radius * Math.cos(t.theta) - c.z, 0) + t.foot);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x, (CITY_BASE_Y + top) / 2, c.z), r + (top - CITY_BASE_Y) / 2 + 0.5); // verklig gräns, så culling stämmer
    g.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = true;
    mesh.renderOrder = -1; // före husen: grafikkortet hoppar över husfragment som ligger bakom tornen (tidig djuptest)
    group.add(mesh);
    sectors.push({ mesh, ranks: list.map((t) => t.rank) });
  }

  // sockel: husen som får torn blir lägre (tornet tar resten av höjden); husen utan torn är som förut
  const dimAttr = city.geometry.getAttribute('aDim') as THREE.InstancedBufferAttribute;
  const mat = city.instanceMatrix.array as Float32Array;
  const applyPodiums = (K: number) => {
    towers.forEach((t) => {
      const on = t.rank < K, b = buildings[t.base];
      dimAttr.array[t.base * 3 + 1] = on ? t.podium : b.h;
      mat[t.base * 16 + 13] = on ? CITY_BASE_Y + t.podium / 2 : b.y;
      if (t.top >= 0) { const o = buildings[t.top]; dimAttr.array[t.top * 3] = on ? 0.001 : o.w; dimAttr.array[t.top * 3 + 1] = on ? 0.001 : o.h; dimAttr.array[t.top * 3 + 2] = on ? 0.001 : o.d; } // den smalare toppen ryms i tornet
    });
    dimAttr.needsUpdate = true; city.instanceMatrix.needsUpdate = true;
  };

  const api: CityTowers = {
    group, tier, count: 0,
    setTier(next) {
      const set = sets.get(next); if (!set) return false;
      material.map = set.alb; uniforms.uMask.value = set.mask; uniforms.uWid.value = set.wid; uniforms.uWidSize.value.set(set.widSize, set.widSize);
      const K = Math.min(TOWER_COUNT[next], towers.length);
      for (const sec of sectors) { sec.mesh.count = sec.ranks.filter((r) => r < K).length; sec.mesh.visible = sec.mesh.count > 0; }
      applyPodiums(K);
      api.tier = next; api.count = K;
      return true;
    },
    update(time, blink, blinkSpeed, alert) { uniforms.uTime.value = time; uniforms.uBlink.value = blink; uniforms.uBlinkSpeed.value = blinkSpeed; uniforms.uAlert.value = alert; },
  };
  api.setTier(tier);
  return api;
}
