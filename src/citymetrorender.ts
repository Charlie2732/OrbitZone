// Bana 1: ritar metropolen (planen i citymetro.ts). En instanserad mesh per (sektor × modell × rad), så det som ligger utanför bilden aldrig ritas.
// Alla delar ETT material och ETT texturset (atlas med de fyra modellerna), och detaljnivån (LOD) styrs av rad och kvalitetsnivå. Fönster (blink, rött larm)
// och neon räknas i shadern ur texturerna som scripts/citytex/buildmetro.mjs bygger. Ett nivåbyte byter bara texturer och geometri (redan laddade), inga nya shaders.
import { hb } from './horizonbay';
import * as THREE from 'three';
import { LIT_SHARE } from './citymaterial';
import { newMood, type CityMood } from './citylife';
import { GFX } from './graphics';
import { METRO_BASE_Y, TIER_RES, planMetropolis, type Building, type MetroTier } from './citymetro';

const DIR = import.meta.env.BASE_URL + 'models/city_metro/';
const NEXT_LOWER: Record<MetroTier, MetroTier | null> = { hog: 'medel', medel: 'lag', lag: null };
/** Skärmstorleksbaserad detaljnivå: byggnadens höjd som andel av skärmhöjden. Under 'slab' ritas den enklaste nivån (3), under 'mid' nivå 2 (om raden inte redan har grövre). Högre kvalitet byter senare, så kraftfullare datorer behåller fulla detaljer. */
/** Fast detaljnivå per rad (främre, mitten, bakre) och stadsnivå. Nivån byts aldrig under spel: de tidigare bytena efter storlek i bild (ner till en enkel låda) syntes som att husen slogs av och på under flygning. */
const FIXED_LOD: Record<MetroTier, [number, number, number]> = { lag: [1, 2, 2], medel: [1, 2, 2], hog: [0, 0, 1] };
const NO_MOOD = newMood();
const ALBEDO_TARGET = 0.016; // linjär väggljushet efter justering (modellerna är olika mörka: 0,004 … 0,028)

interface TexSet { alb: THREE.Texture; mask: THREE.Texture; wid: THREE.Texture; widSize: number }
interface MetaLod { vertices: number; indices: number; offset: number; bytes: number }
interface Meta { neonPrimaries: { P0: number[]; P1: number[] }; models: { albedoMedianLinear: number; lods: MetaLod[] }[] }

export interface MetroStats { mood?: number[]; lodInstances: number[]; sectorCalls: number; drawCalls: number; triangles: number; instances: number; textureMB: number; meshes: number }
export interface CityMetro {
  group: THREE.Group; tier: MetroTier; count: number;
  setTier(tier: MetroTier): boolean;
  /** Varje bildruta. Ges kameran slås sektorer bakom cylinderns horisont ifrån (de syns aldrig). */
  update(time: number, blink: number, blinkSpeed: number, alert: number, camera?: THREE.Camera, mood?: CityMood, yaw?: number): void;
  /** Mätning: ritanrop, trianglar och textureminne för det kameran ser just nu (egen frustumtest, renderer.info är opålitlig med efterbehandling). */
  stats(camera: THREE.Camera): MetroStats;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function loadSet(renderer: THREE.WebGLRenderer, tier: MetroTier, cache: Map<string, THREE.Texture>): Promise<TexSet> {
  const aniso = Math.min(GFX.anisotropy ?? (tier === 'hog' ? 8 : tier === 'medel' ? 4 : 2), renderer.capabilities.getMaxAnisotropy()); // profilens filtrering om den är satt, annars nivåns gamla värde
  const get = async (name: string, kind: 'color' | 'data' | 'id'): Promise<THREE.Texture> => {
    const hit = cache.get(name); if (hit) return hit;
    const t = await new THREE.TextureLoader().loadAsync(DIR + name);
    t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (kind === 'id') { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; } // fönster-ID:n får aldrig blandas
    else { t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; }
    cache.set(name, t);
    return t;
  };
  const R = TIER_RES[tier], Rw = Math.min(R, 512);
  const set: TexSet = { alb: await get(`albedo_r${R}.png`, 'color'), mask: await get(`mask_r${R}.png`, 'data'), wid: await get(`wid_r${Rw}.png`, 'id'), widSize: 2 * Rw };
  for (const t of [set.alb, set.mask, set.wid]) { renderer.initTexture(t); await nextFrame(); } // en i taget, medan spelet ännu inte visas
  return set;
}

/** lod.bin: per modell och nivå: position, normal, uv (f32) och index (u16). Varje del kopieras till en egen buffert (förskjutningarna är inte 4-byte-justerade). */
function lodGeometry(bin: ArrayBuffer, l: MetaLod): THREE.BufferGeometry {
  const b = bin.slice(l.offset, l.offset + l.bytes), nv = l.vertices;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b, 0, nv * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b, nv * 12, nv * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b, nv * 24, nv * 2), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, nv * 32, l.indices), 1));
  return g;
}

interface MetroUniforms {
  uTime: { value: number }; uBlink: { value: number }; uBlinkSpeed: { value: number }; uAlert: { value: number };
  uMask: { value: THREE.Texture }; uWid: { value: THREE.Texture }; uWidSize: { value: THREE.Vector2 };
}

/** Ljussättning: 'pbr' = fysikbaserad (MeshStandardMaterial, kostar ≈3 fps på Intel HD 520), 'enkel' = diffus ljussättning (MeshLambertMaterial; samma fönster, neon och kantglöd). */
export type MetroLight = 'pbr' | 'enkel';
/** Living City (förenklad): effektstyrka per nivå. Bossens våg skalas ner på svagare datorer. */
const LIFE_TIER: Record<MetroTier, { wave: number }> = { lag: { wave: 0.6 }, medel: { wave: 0.9 }, hog: { wave: 1 } };
function makeMaterial(set: TexSet, primaries: Meta['neonPrimaries'], q: URLSearchParams, light: MetroLight, tier: MetroTier, gain: number[], env?: THREE.Texture) {
  // Neonjusteringen (ordinarie 0.7,0.75,12 via horizonbay.ts; dev: &hogneon=styrka[,mättnad[,modeller]], &hogneon=0 stänger av): dämpar neonlinjerna och kantglöden på valda höghusmodeller (siffror 0-3; utan lista modell 1 och 2, de valda slutvärdena är 0.7,0.75,12). Fönstren, texturerna och materialet rörs inte. Utan parametern är shadern oförändrad.
  const hn = hb('hogneon'), nt = hn !== null && hn !== '0' ? hn.split(',') : null, ntK = nt ? Number(nt[0]) || 0.7 : 1, ntS = nt ? (nt[1] ? Number(nt[1]) : 0.75) : 1, ntM = nt ? [0, 1, 2, 3].map((m) => ((nt[2] || '12').includes(String(m)) ? 1 : 0)) : [0, 0, 0, 0];
  const ntSel = `dot(vec4(${ntM.map((v) => v.toFixed(1)).join(', ')}), step(abs(vec4(0.0, 1.0, 2.0, 3.0) - model), vec4(0.5)))`;
  const ntNeon = nt ? `
          { float ns = ${ntSel}; gNT = mix(1.0, ${ntK.toFixed(3)}, ns); gEmis = mix(vec3(dot(gEmis, vec3(0.2126, 0.7152, 0.0722))), gEmis, mix(1.0, ${ntS.toFixed(3)}, ns)) * gNT; }` : '';
  const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
  const lin = (c: number[]) => { const col = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return new THREE.Vector3(col.r, col.g, col.b); };
  const uniforms = {
    uTime: { value: 0 }, uBlink: { value: 0.15 }, uBlinkSpeed: { value: 1 }, uAlert: { value: 0 },
    uMask: { value: set.mask }, uWid: { value: set.wid }, uWidSize: { value: new THREE.Vector2(set.widSize, set.widSize) },
    uP0: { value: lin(primaries.P0) }, uP1: { value: lin(primaries.P1) },
    // Living City: alla styrkor kan justeras med frågeparametrar (1 = standard, 0 = av): ?levande= (alla), ?lev_fonster= ?lev_neon= ?lev_boss=
    uMaster: { value: num('levande', 1) }, uLifeW: { value: num('lev_fonster', 1) }, uLifeN: { value: num('lev_neon', 1) }, uLifeB: { value: num('lev_boss', 1) }, uWaveQ: { value: LIFE_TIER[tier].wave },
    uDraw: { value: 0 }, uBossMood: { value: 0 }, uWaveFront: { value: -1 }, uWaveAmp: { value: 0 }, uBossAz: { value: 0 },
    uGain: { value: new THREE.Vector4(...gain) },
    uAlbedo: { value: num('stadalbedo', 1.0) }, uNeon: { value: num('stadneon', 2.4) }, uWin: { value: num('stadfonster', 1.8) }, uRim: { value: num('stadkant', 0.35) }, // testvärden: ?stadalbedo= ?stadneon= ?stadfonster= ?stadkant=
  };
  const mat: THREE.Material & { map: THREE.Texture | null } = light === 'pbr' ? new THREE.MeshStandardMaterial({ map: set.alb, color: 0xffffff, roughness: 0.5, metalness: 0.5 }) : new THREE.MeshLambertMaterial({ map: set.alb, color: 0xffffff });
  mat.userData.uniforms = uniforms;
  if (env && light === 'pbr') { const sm = mat as unknown as THREE.MeshStandardMaterial; sm.envMap = env; sm.envMapIntensity = 2.6; } // grafikprovläget (High/Ultra med &premium): fasaderna speglar banans miljö; glaset blankare och metallen tydligare. Utan env är materialet exakt som förut
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n attribute vec4 aInfo; varying vec4 vInfo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vInfo = aInfo;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vInfo;
        uniform float uMaster, uLifeW, uLifeN, uLifeB, uWaveQ, uDraw, uBossMood, uWaveFront, uWaveAmp, uBossAz;
        uniform vec4 uGain;
        uniform sampler2D uMask; uniform sampler2D uWid; uniform vec2 uWidSize; uniform vec3 uP0; uniform vec3 uP1;
        uniform float uTime; uniform float uBlink; uniform float uBlinkSpeed; uniform float uAlert; uniform float uAlbedo; uniform float uNeon; uniform float uWin; uniform float uRim;
        vec3 gEmis; float gCover; vec3 gRimCol; float gDim;${nt ? " float gNT;" : ""}
        float sh(float s, float k) { return fract(s * (1.37 + 3.7 * k) + k * 0.381); } // billig per-byggnadsslump ur seed (en multiplikation): räcker för värden som är konstanta per byggnad
        float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float seed = vInfo.x, dim = vInfo.z, th = vInfo.w; gDim = dim;
          float model = floor(vInfo.y / 16.0); // y: bit 0–1 neonriktning, +16·modell
          float gain = dot(uGain, step(abs(vec4(0.0, 1.0, 2.0, 3.0) - model), vec4(0.5))), tt = uTime;
          bool life = uMaster > 0.001;
          vec3 m = texture2D(uMask, vMapUv).rgb; // R, G: neon (två primärfärger), B: fönstertäckning
          gCover = m.b; gEmis = vec3(0.0);${nt ? " gNT = 1.0;" : ""}
          float lit = 0.0;
          bool flip = fract(seed * 0.137) < 0.5; // varje byggnad vänder cyan och magenta åt sitt håll
          gRimCol = flip ? uP0 : uP1;
          // --- stämning (Living City): en ljusfaktor per byggnad (strömstörning, bossens energi) och en ljusvåg ---
          float bld = 1.0, surge = 0.0;
          if (life && (gCover > 0.004 || m.r + m.g > 0.004)) { // bara fragment med fönster eller neon (de flesta fragment har inget att lysa)
            if (uDraw > 0.001 || uWaveFront > 0.0) { // bossen: energi dras (olika mycket per byggnad) och en våg går ut från bossens riktning
              bld *= 1.0 - 0.55 * uLifeB * uDraw * (0.45 + 0.55 * sh(seed, 6.0));
              if (uWaveFront > 0.0) {
                float dAz = abs(mod(th - uBossAz + 3.14159265, 6.2831853) - 3.14159265), dd = dAz - uWaveFront;
                float amp = uLifeB * uWaveAmp * uWaveQ;
                surge = amp * exp(-dd * dd / 0.04); // fronten: kort ljusökning
                float wake = smoothstep(0.0, 0.15, -dd) * exp(max(dd, -9.0) / 3.7); // efter fronten: dämpning som klingar av (efterglöd)
                bld *= 1.0 - 0.6 * amp * wake * (0.6 + 0.4 * step(0.5, fract(seed * 5.13 + floor(tt * 3.0) * 0.618)));
              }
            }
          }
          if (m.r + m.g > 0.004) {
            vec2 nk = flip ? m.gr : m.rg;
            float e = uNeon * (0.6 + 0.6 * dim);
            if (life) {
              nk = mix(nk, vec2(m.r + m.g, 0.0), 0.5 * uBossMood * uLifeB); // bossen i staden: neonet drar mot magenta
              e *= 1.0 + 0.25 * uLifeN * sin(tt * (0.45 + 0.5 * sh(seed, 12.0)) + seed * 6.2831853); // långsam puls, egen takt och fas
              e *= 1.0 + 1.6 * surge;
              gEmis = (nk.x * uP0 + nk.y * uP1) * e + surge * vec3(0.25, 0.7, 0.8) * (m.r + m.g) * 0.8;
            } else gEmis = (nk.x * uP0 + nk.y * uP1) * e;
          }${ntNeon}
          if (gCover > 0.004) {
            ivec2 wt = ivec2(clamp(vMapUv * uWidSize, vec2(0.0), uWidSize - 1.0));
            vec3 w = texelFetch(uWid, wt, 0).rgb; // fönster-ID utan filtrering
            float id = floor(w.r * 255.0 + 0.5) + 256.0 * floor(w.g * 255.0 + 0.5);
            if (!(life && uLifeW >= 1.0)) lit = hash31(vec3(id, seed, 3.0)) < ${LIT_SHARE.toFixed(2)} ? 1.0 : 0.0; // de gamla statiska fönstren (behövs bara när effekten är av eller blandas)
            if (life) { // naturliga fönster: varje fönster tänds och släcks i egen lång takt (40–120 s) med mjuk övergång; varje byggnad har egen beläggning
              float occ = 0.12 + 0.38 * sh(seed, 31.0), hw = hash31(vec3(id, seed, 33.0)), per = 40.0 + 80.0 * hw;
              float u2 = tt / per + fract(hw * 97.3) * 23.0, ep = floor(u2), ph2 = fract(u2);
              float na = step(fract((hw + ep * 0.7547) * 43.17), occ), nb = na; // tänd eller släckt denna period (billig sekvens ur fönstrets egen hash)
              if (ph2 < 0.9 / per) nb = step(fract((hw + (ep - 1.0) * 0.7547) * 43.17), occ); // föregående period behövs bara under övergången (0,9 s)
              lit = mix(lit, mix(nb, na, smoothstep(0.0, 0.9 / per, ph2)), min(1.0, uMaster * uLifeW));
            }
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
            gEmis += wc * dim * lit * gCover * uWin * (1.0 + 0.8 * surge);
          }
          gEmis *= bld;
          diffuseColor.rgb *= uAlbedo * gain * dim * (0.9 + 0.2 * hash31(vec3(seed, 1.0, 8.0))) * (1.0 - gCover * lit);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = ' + (env ? 'mix(0.34, 0.05, gCover)' : 'mix(0.5, 0.15, gCover)') + ';')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = ' + (env ? 'mix(0.62, 1.0, gCover)' : 'mix(0.45, 0.85, gCover)') + ';')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // kantglöd i neonfärg: siluetterna lyser svagt cyan eller magenta (ger de mörka tornen närvaro utan att ändra deras form)
          float fr = 1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
          gEmis += gRimCol * pow(fr, 3.0) * uRim * (0.4 + 0.8 * gDim)${nt ? ' * gNT' : ''};
        }
        totalEmissiveRadiance = gEmis;`);
  };
  return mat;
}

interface Mesh { ids: number[]; srcMat: Float32Array; srcInfo: Float32Array; vis: Uint8Array; spread: number; hMax: number; lod: number; sector: number; mesh: THREE.InstancedMesh; geos: THREE.BufferGeometry[]; row: number; model: number; tris: number[] }

/** Bygger metropolen. Måste laddas före användning; bara vald nivå och nivån under laddas, så ett nivåbyte kan inte orsaka stopp. */
export async function loadCityMetro(renderer: THREE.WebGLRenderer, radius: number, tier: MetroTier, query: string, env?: THREE.Texture): Promise<CityMetro> {
  const plan = planMetropolis(radius);
  const [meta, bin] = await Promise.all([fetch(DIR + 'meta.json').then((r) => r.json() as Promise<Meta>), fetch(DIR + 'lod.bin').then((r) => r.arrayBuffer())]);
  const cache = new Map<string, THREE.Texture>();
  const sets = new Map<MetroTier, TexSet>();
  sets.set(tier, await loadSet(renderer, tier, cache));
  const lower = NEXT_LOWER[tier]; if (lower) sets.set(lower, await loadSet(renderer, lower, cache));
  const qp = new URLSearchParams(query), lq = qp.get('stadljus');
  const light: MetroLight = lq === 'pbr' || lq === 'enkel' ? lq : tier === 'hog' ? 'pbr' : 'enkel'; // standard: hög = fysikbaserad, låg och medel = enkel (diffus; −3 ms på Intel HD 520)

  // delade geometribuffertar per modell och nivå; varje mesh har egna instansdata
  const shared = meta.models.map((m) => m.lods.map((l) => lodGeometry(bin, l)));
  const gains = meta.models.map((m) => Math.max(0.4, Math.min(3, ALBEDO_TARGET / m.albedoMedianLinear)));
  const material = makeMaterial(sets.get(tier)!, meta.neonPrimaries, qp, light, tier, gains, env);
  const uniforms = material.userData.uniforms as MetroUniforms & Record<string, { value: unknown }>;

  const group = new THREE.Group(); group.name = 'cityMetro';
  const qt = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), mt = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
  const meshes: Mesh[] = [];
  // en mesh per rad och modell (högst 12 ritanrop): med fast detaljnivå behövs ingen uppdelning i sektorer, och kameran ser ändå nästan hela ringen
  for (let row = 0; row < 3; row++) for (let model = 0; model < shared.length; model++) { const sec = 0;
    const list: Building[] = plan.filter((b) => b.row === row && b.model === model);
    if (!list.length) continue;
    const ids = list.map((b) => plan.indexOf(b)); // plats i planen (för skymningstest)
    const info = new Float32Array(list.length * 4), attr = new THREE.InstancedBufferAttribute(info, 4);
    const geos = shared[model].map((src) => { const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, src.getAttribute(a)); g.setIndex(src.getIndex()); g.setAttribute('aInfo', attr); return g; });
    const mesh = new THREE.InstancedMesh(geos[0], material, list.length);
    const c = new THREE.Vector3(); let hMax = 0, fMax = 0;
    list.forEach((b, i) => {
      qt.setFromAxisAngle(up, b.yaw);
      p.set(b.radius * Math.sin(b.theta), METRO_BASE_Y, b.radius * Math.cos(b.theta));
      s.set(b.scale, b.scale, b.scale); // likformig skala: ingen töjning
      mesh.setMatrixAt(i, mt.compose(p, qt, s));
      info.set([b.seed, b.neon + 16 * model, b.dim, b.theta], i * 4); // y: bit 0–1 neonriktning, +16·modell; w: riktning runt ringen (för bossens våg)
      c.add(p); hMax = Math.max(hMax, b.height); fMax = Math.max(fMax, b.foot);
    });
    c.divideScalar(list.length);
    let r = 0; for (const b of list) r = Math.max(r, Math.hypot(b.radius * Math.sin(b.theta) - c.x, b.radius * Math.cos(b.theta) - c.z));
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x, METRO_BASE_Y + hMax / 2, c.z), r + hMax / 2 + fMax); // verklig gräns, så culling stämmer
    mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = true;
    mesh.renderOrder = -3 + row; // främre raden först (den ligger närmast kameran), sedan mitten och bak: tidig djuptest kastar bort de dolda fragmenten bakom
    group.add(mesh);
    meshes.push({ ids, srcMat: Float32Array.from(mesh.instanceMatrix.array as Float32Array), srcInfo: Float32Array.from(info), vis: new Uint8Array(list.length).fill(1), spread: r, hMax, lod: 0, sector: sec, mesh, geos, row, model, tris: meta.models[model].lods.map((l) => l.indices / 3) });
  }

  // skymda byggnader: sedda från kameran (som står ovanför byggnaderna) döljs en byggnad bara om närmare byggnader täcker hela dess bredd och är högre i synvinkel.
  // Konservativt: den skymda räknas med 75 % av fotens bredd, skymmaren bara med 40 %; hysteres i höjdvinkeln så att inget blinkar.
  const BINS = 7200, horizon = new Float32Array(BINS), hidden = new Uint8Array(plan.length), px = new Float64Array(plan.length), pz = new Float64Array(plan.length);
  plan.forEach((b, i) => { px[i] = b.radius * Math.sin(b.theta); pz[i] = b.radius * Math.cos(b.theta); });
  const dist = new Float64Array(plan.length), order = Array.from(plan.keys());
  const binOf = (a: number) => Math.floor(((a + Math.PI) / (2 * Math.PI)) * BINS);
  function computeHidden(cx: number, cy: number, cz: number): void {
    if (cy <= METRO_BASE_Y + 0.5) { hidden.fill(0); return; } // kameran nära marknivå: antagandet om fotens höjd gäller inte, rita allt
    horizon.fill(-9);
    for (let i = 0; i < plan.length; i++) dist[i] = Math.hypot(px[i] - cx, pz[i] - cz);
    order.sort((a, b) => dist[a] - dist[b]);
    for (const i of order) {
      const b = plan[i], d = dist[i], az = Math.atan2(px[i] - cx, pz[i] - cz), top = Math.atan2(METRO_BASE_Y + b.height - cy, d);
      const wide = Math.atan2(b.foot * 0.75, d), lo = binOf(az - wide), hi = binOf(az + wide), need = top + (hidden[i] ? 0 : 0.004);
      let all = true; for (let k = lo; k <= hi; k++) if (horizon[((k % BINS) + BINS) % BINS] < need) { all = false; break; }
      hidden[i] = all ? 1 : 0;
      const core = Math.atan2(b.foot * 0.4, d), l2 = binOf(az - core), h2 = binOf(az + core);
      for (let k = l2; k <= h2; k++) { const q = ((k % BINS) + BINS) % BINS; if (horizon[q] < top) horizon[q] = top; }
    }
  }
  function applyHidden(): void {
    for (const m of meshes) {
      let changed = false; for (let k = 0; k < m.ids.length; k++) { const v = hidden[m.ids[k]] ? 0 : 1; if (m.vis[k] !== v) { m.vis[k] = v; changed = true; } }
      if (!changed) continue;
      const mat = m.mesh.instanceMatrix.array as Float32Array, info = m.mesh.geometry.getAttribute('aInfo') as THREE.InstancedBufferAttribute; let n = 0;
      for (let k = 0; k < m.ids.length; k++) if (m.vis[k]) { mat.set(m.srcMat.subarray(k * 16, k * 16 + 16), n * 16); (info.array as Float32Array).set(m.srcInfo.subarray(k * 4, k * 4 + 4), n * 4); n++; }
      m.mesh.count = n; m.mesh.visible = n > 0; m.mesh.instanceMatrix.needsUpdate = true; for (const g of m.geos) (g.getAttribute('aInfo') as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
  }

  const api: CityMetro = {
    group, tier, count: plan.length,
    setTier(next) {
      const set = sets.get(next); if (!set) return false;
      material.map = set.alb; uniforms.uMask.value = set.mask; uniforms.uWid.value = set.wid; uniforms.uWidSize.value.set(set.widSize, set.widSize);
      const lod = FIXED_LOD[next];
      for (const m of meshes) { m.lod = lod[m.row]; m.mesh.geometry = m.geos[m.lod]; }
      uniforms.uWaveQ.value = LIFE_TIER[next].wave;
      api.tier = next;
      return true;
    },
    update(time, blink, blinkSpeed, alert, camera, mood = NO_MOOD, yaw = 0) {
      uniforms.uTime.value = time; uniforms.uBlink.value = blink; uniforms.uBlinkSpeed.value = blinkSpeed; uniforms.uAlert.value = alert;
      uniforms.uDraw.value = mood.draw; uniforms.uBossMood.value = mood.bossMood; uniforms.uWaveFront.value = mood.waveFront; uniforms.uWaveAmp.value = mood.waveAmp; uniforms.uBossAz.value = mood.bossAz - yaw; // husens egna vinklar ligger i stadens vridna rum
      if (!camera) return;
      computeHidden(camera.position.x, camera.position.y, camera.position.z); applyHidden();
    },
    stats(camera) {
      camera.updateMatrixWorld();
      const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      let dc = 0, tr = 0, inst = 0; const lodInstances = [0, 0, 0, 0];
      for (const m of meshes) if (m.mesh.visible && fr.intersectsSphere(m.mesh.boundingSphere!)) { dc++; tr += m.tris[m.lod] * m.mesh.count; inst += m.mesh.count; lodInstances[m.lod] += m.mesh.count; }
      const set = sets.get(api.tier)!; const mb = (t: THREE.Texture, bpp: number) => ((t.image as { width: number }).width ** 2 * bpp) / 1048576;
      return { mood: [uniforms.uDraw.value, uniforms.uBossMood.value, uniforms.uWaveFront.value, uniforms.uWaveAmp.value] as number[], lodInstances, sectorCalls: meshes.length, drawCalls: dc, triangles: tr, instances: inst, textureMB: +(mb(set.alb, 4 * 4 / 3) + mb(set.mask, 4 * 4 / 3) + mb(set.wid, 4)).toFixed(1), meshes: meshes.length };
    },
  };
  api.setTier(tier);
  return api;
}
