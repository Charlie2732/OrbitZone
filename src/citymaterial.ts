// Materialet för staden: mörka, lätt blanka PBR-fasader. Fönstren är ett rutnät som räknas ut i shadern
// (ingen geometri per fönster): ungefär 30 % lyser varmvitt eller cyan, resten är mörkt glas. Takkanterna har tunna neonlinjer.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CITY_BASE_Y, type Building } from './city';
import { makeRoadMask, MASK_EXT } from './cityroadmask';

/** Avfasning i världsenheter: lika stor på alla hus, hur stora de än är. */
const BEVEL = 0.05;
export const LIT_SHARE = 0.3; // andel tända fönster

export function makeCityMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.6 });
  // blinkande fönster: tid, andel (0–1) och takt. Renderaren uppdaterar värdena varje bild (se Renderer.draw).
  const windowUniforms = { uTime: { value: 0 }, uBlink: { value: 0.15 }, uBlinkSpeed: { value: 1 }, uAlert: { value: 0 } };
  mat.userData.windowUniforms = windowUniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windowUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aDim; attribute vec4 aInfo;
        varying vec3 vLocal; varying vec3 vFaceN; varying vec3 vDim; varying vec4 vInfo; varying float vWY;`)
      .replace('#include <begin_vertex>', `
        // Lådan byggs om i shadern: hörnen dras in så att avfasningen blir lika stor oavsett husets mått.
        vec3 transformed = sign(position) * (0.5 * aDim - vec3(${BEVEL.toFixed(3)})) + normal * ${BEVEL.toFixed(3)};
        vLocal = transformed; vFaceN = normal; vDim = aDim; vInfo = aInfo;
        vWY = (instanceMatrix * vec4(transformed, 1.0)).y; // höjd i världen, för dimman vid marken`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLocal; varying vec3 vFaceN; varying vec3 vDim; varying vec4 vInfo; varying float vWY;
        uniform float uTime; uniform float uBlink; uniform float uBlinkSpeed; uniform float uAlert;
        vec3 gEmis; float gRough; float gMetal;
        float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
        void facade(inout vec3 base) {
          vec3 n = abs(vFaceN);
          float dim = vInfo.z;
          gEmis = vec3(0.0); gRough = 0.42; gMetal = 0.6;
          float seed = vInfo.x;
          if (n.y > max(n.x, n.z)) { // tak: mörkt
            base = vec3(0.025, 0.03, 0.04) * dim; gRough = 0.6; gMetal = 0.3; return;
          }
          bool alongX = n.z > n.x; // fasad som löper längs husets bredd (x) eller djup (z)
          float u = alongX ? vLocal.x : vLocal.z;
          float extU = alongX ? vDim.x : vDim.z;
          float v = vLocal.y + vDim.y * 0.5; // höjd över husets fot
          float face = alongX ? (vFaceN.z > 0.0 ? 1.0 : 2.0) : (vFaceN.x > 0.0 ? 3.0 : 4.0);
          float tint = 0.8 + 0.4 * hash31(vec3(seed, face, 3.0));
          // variation i husens mörka färg: blåsvart, lila, grönaktigt eller grått, olika per hus (men samma runt hela huset)
          float hv = hash31(vec3(seed, 1.0, 8.0));
          vec3 tone = hv < 0.25 ? vec3(0.045, 0.055, 0.075) : hv < 0.5 ? vec3(0.07, 0.04, 0.09) : hv < 0.75 ? vec3(0.035, 0.065, 0.075) : vec3(0.06, 0.06, 0.07);
          base = tone * tint * dim;
          // fönstrens rutnät
          float cw = 0.34, ch = 0.42;
          float nU = max(1.0, floor((extU - 0.12) / cw));
          float cellU = (extU - 0.12) / nU;
          float gu = (u + extU * 0.5 - 0.06) / cellU;
          float gv = (v - 0.32) / ch; // markplanet utan fönster längst ned
          float topLimit = (vDim.y - 0.16 - 0.32) / ch;
          float iu = floor(gu), iv = floor(gv);
          vec2 f = vec2(fract(gu), fract(gv));
          bool inside = gu >= 0.0 && gu < nU && gv >= 0.0 && gv < floor(topLimit);
          bool pane = inside && f.x > 0.18 && f.x < 0.82 && f.y > 0.2 && f.y < 0.8;
          if (!pane) base *= (0.9 + 0.2 * hash31(vec3(floor(gu / 3.0), floor(gv / 2.0), seed + 31.0))) * (0.85 + 0.3 * smoothstep(0.0, vDim.y, v)); // fläckvis variation och lite ljusare uppåt, så väggen inte är platt
          if (pane) {
            float hh = hash31(vec3(iu, iv, seed + face * 13.0));
            float lit = hh < ${LIT_SHARE.toFixed(2)} ? 1.0 : 0.0;
            // De flesta fönster (1 - uBlink) ändras aldrig. Resten tänds och släcks långsamt, var och en i egen takt och fas, så aldrig alla samtidigt.
            float hb = hash31(vec3(iu + 17.0, iv + 3.0, seed + face * 7.0));
            if (hb < uBlink) {
              float hp = hash31(vec3(iv + 2.0, iu + 11.0, seed + face));
              float hs = hash31(vec3(iu + 23.0, iv + 41.0, seed));
              float ph = fract(uTime * uBlinkSpeed * (0.04 + 0.05 * hs) + hp); // en period på ungefär 10–25 s
              lit = smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.5, 0.62, ph)); // tänds långsamt, lyser en stund, slocknar långsamt
              if (hs > 0.875) { // ett fåtal flimrar kort som en trasig lampa, då och då
                float burst = step(0.93, fract(uTime * uBlinkSpeed * 0.11 + hp * 7.0));
                float fl = step(0.5, hash31(vec3(floor(uTime * 14.0), iu, iv + seed)));
                lit = burst > 0.5 ? fl : lit;
              }
            }
            lit = max(lit, uAlert); // bana 1:s varning: alla fönster tänds
            float h2 = hash31(vec3(iu + 5.0, iv + 9.0, seed));
            vec3 warm = vec3(1.25, 0.9, 0.5), cyan = vec3(0.2, 0.95, 1.25); // lyser, men inte så mycket att bloom flyter ihop
            gEmis = (h2 < 0.62 ? warm : cyan) * dim * (0.8 + 0.5 * hash31(vec3(iv, iu, seed + 3.0))) * lit;
            gEmis = mix(gEmis, vec3(1.9, 0.07, 0.05) * dim * (0.8 + 0.5 * hash31(vec3(iv, iu, seed + 3.0))), uAlert); // och lyser rött
            base = vec3(0.012, 0.022, 0.04) * dim * (1.0 - lit); // mörkt glas som speglar lite av omgivningen; helt tänt: svart under ljuset
            gRough = mix(0.12, 0.42, lit); gMetal = mix(0.9, 0.6, lit);
          }
          // husens nederdel tonar ut i mörk lila dimma, så att man inte ser var de slutar (fönster, glans och färg bleknar mot marken)
          float ground = 1.0 - smoothstep(${CITY_BASE_Y.toFixed(2)}, ${(CITY_BASE_Y + 2.2).toFixed(2)}, vWY);
          base = mix(base, vec3(0.02, 0.008, 0.05) * dim, ground);
          gEmis = mix(gEmis, vec3(0.1, 0.03, 0.22), ground * 0.85);
          gRough = mix(gRough, 0.9, ground); gMetal = mix(gMetal, 0.0, ground);
          // neonkanter längs taket och husets lodräta hörn, rosa eller cyan, på de flesta hus (de som saknade får det oftast här)
          float nk = vInfo.y > 0.5 ? vInfo.y : (hash31(vec3(seed, 2.0, 9.0)) < 0.7 ? 1.0 + step(0.5, hash31(vec3(seed, 4.0, 1.0))) : 0.0);
          float lip = vDim.y - v;
          float corner = extU * 0.5 - abs(u);
          if (nk > 0.5 && (lip < 0.08 || (corner < 0.04 && ground < 0.5))) {
            vec3 neon = nk < 1.5 ? vec3(0.1, 0.9, 1.2) : vec3(1.2, 0.15, 0.9);
            gEmis = neon * (0.55 + 0.65 * dim) * (lip < 0.08 ? 1.0 : 1.0 - ground);
            base = vec3(0.0);
          }
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 b = diffuseColor.rgb; facade(b); diffuseColor.rgb = b; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = gMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = gEmis;');
  };
  return mat;
}

/**
 * Bana 1: mörk mark under och utanför cylindern, ut mot horisonten. Ett enda plan med shader (ingen modell, inga ljuskällor):
 * slät, mörk mark med svag lila glöd, utspridda ljuspunkter som gatljus och lite lila dimma närmast husen (inga linjer). Allt bleknar med avståndet.
 */
export function makeCityGround(radius: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uCityRot: { value: 0 }, uSky: { value: 0 }, uRadius: { value: radius }, uRoads: { value: (() => { const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null; return q && q.has('vagar') ? Number(q.get('vagar')) : 1; })() }, uDetail: { value: 1 }, uInfra: { value: import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('infra') === '0' ? 0 : 1 }, uRoadMap: { value: makeRoadMask() } }, // uRoads: ?vagar= styrka (0 = av), uDetail: 0 låg, 1 medel, 2 hög
    vertexShader: 'varying vec3 vWorld; void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }',
    fragmentShader: `varying vec3 vWorld; uniform float uRadius, uRoads, uDetail, uSky, uInfra, uCityRot; uniform sampler2D uRoadMap;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main() {
        vec2 p = vWorld.xz; { float cr = cos(uCityRot), sr = sin(uCityRot); p = vec2(p.x * cr - p.y * sr, p.y * cr + p.x * sr); } // markens mönster (vägnät och arenagolv) vrids med stadsringen (render.ts, CITY_RATE); 0 = oförändrat
        float dCam = length(vWorld - cameraPosition);
        float r = length(p);
        vec3 col = vec3(0.009, 0.005, 0.02); // mörk, svagt lila mark
        // vägnätet (stadens mitt): EN texturläsning ur den förberäknade masken (cityroadmask.ts): R vägbana, G cyan kant, B magenta kant, A streckad mittlinje
        vec4 rm = texture2D(uRoadMap, p / ${(MASK_EXT * 2).toFixed(1)} + 0.5);
        float vis = 1.0 - 0.5 * smoothstep(70.0, 140.0, dCam);
        col = mix(col, vec3(0.034, 0.025, 0.07), rm.r * 0.95 * min(uRoads, 1.0)); // mörk vägbana (ytan, kantstenen och slitaget ligger i masken)
        col += ((vec3(0.10, 0.75, 1.0) * rm.g + vec3(1.0, 0.18, 0.75) * rm.b) * 0.62 * vis + vec3(0.9, 0.85, 0.7) * rm.a * 0.1 * step(0.5, uDetail)) * uRoads;
        // Urban Infrastructure: trottoar under husraderna (r 42,4-49,3), yttre ringväg utanför husen (r 49,8-51,6) och korta anslutningsvägar mellan innerringen och trottoaren; allt analytiskt, ingen ny textur
        float infraDark = 0.0;
        if (uInfra > 0.5) {
          float aa = 0.03 + dCam * 0.0016; // kantmjukhet växer med avståndet (ingen derivata)
          float tau = 6.2831853, ang = atan(p.y, p.x) / tau + 0.5;
          float walk = smoothstep(42.4 - aa, 42.4 + aa, r) * (1.0 - smoothstep(49.3 - aa, 49.3 + aa, r));
          float kerb = exp(-pow((r - 49.3) / 0.07, 2.0)) + exp(-pow((r - 42.4) / 0.07, 2.0));
          float orr = smoothstep(49.8 - aa, 49.8 + aa, r) * (1.0 - smoothstep(51.6 - aa, 51.6 + aa, r));
          float eIn = exp(-pow((r - 49.8) / 0.06, 2.0)), eOut = exp(-pow((r - 51.6) / 0.06, 2.0));
          float dash = exp(-pow((r - 50.7) / 0.05, 2.0)) * step(0.5, fract(ang * 180.0));
          float k = 24.0, ca = (fract(ang * k) - 0.5) * tau * r / k; // anslutningsväg: 24 korta länkar i rutnätet av vinklar
          float conn = (1.0 - smoothstep(0.34 - aa, 0.34 + aa, abs(ca))) * smoothstep(42.4, 42.9, r) * (1.0 - smoothstep(43.7, 44.2, r));
          col = mix(col, vec3(0.05, 0.038, 0.09), walk * 0.92);
          col *= 1.0 - 0.4 * exp(-pow((r - 48.7) / 0.55, 2.0)); // kontaktskugga där husens fot möter trottoaren
          col = mix(col, vec3(0.008, 0.006, 0.02), conn);
          col = mix(col, vec3(0.004, 0.003, 0.011), orr); infraDark = orr;
          col += (vec3(0.1, 0.75, 1.0) * eOut + vec3(1.0, 0.18, 0.75) * eIn + vec3(0.1, 0.75, 1.0) * dash * 0.9 + vec3(0.55, 0.5, 0.85) * kerb * 0.6) * 0.3 * vis * (walk + orr + step(0.5, kerb)) ;
        }
        // gatljus: en ljuspunkt i ungefär var fjärde ruta (9 enheter), varmvit, cyan eller rosa
        vec2 cell = floor(p / 9.0), f = fract(p / 9.0);
        float rnd = h21(cell);
        vec2 pos = vec2(h21(cell + 3.1), h21(cell + 7.7)) * 0.6 + 0.2;
        float rad = 0.1 + dCam * 0.0025;
        float dotL = step(0.74, rnd) * exp(-pow(length(f - pos) * 9.0, 2.0) / (2.0 * rad * rad));
        vec3 lc = rnd > 0.94 ? vec3(1.3, 0.25, 0.9) : rnd > 0.86 ? vec3(0.2, 0.9, 1.3) : vec3(1.3, 0.8, 0.4);
        col += lc * dotL * 0.9 * exp(-dCam * 0.007);
        // lila dimma närmast husen
        col += vec3(0.1, 0.035, 0.22) * exp(-abs(r - uRadius) * 0.07) * (r > uRadius ? 0.4 : 0.2) * (1.0 - 0.8 * infraDark);
        col = mix(col, mix(vec3(0.004, 0.004, 0.012), vec3(0.085, 0.036, 0.13), uSky), smoothstep(mix(250.0, 80.0, uSky), 480.0, dCam)); // ut mot horisonten: mörkt (med panoramabakgrunden: samma violetta ton som texturens nedre del, ingen svart linje)
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), mat);
  mesh.position.y = CITY_BASE_Y - 0.22; // strax under husens fot och under golvglöden
  mesh.frustumCulled = false;
  return mesh;
}

/** En enda instanserad mesh för hela staden: få draw calls oavsett antal hus. */
export function makeCityMesh(buildings: Building[]): THREE.InstancedMesh {
  const geo = new RoundedBoxGeometry(1, 1, 1, 1, 0.1);
  const n = buildings.length;
  const dim = new Float32Array(n * 3), info = new Float32Array(n * 4);
  const mesh = new THREE.InstancedMesh(geo, makeCityMaterial(), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  buildings.forEach((b, i) => {
    q.setFromAxisAngle(up, b.theta); // lokal x längs banan, lokal z utåt
    p.set(b.radius * Math.sin(b.theta), b.y, b.radius * Math.cos(b.theta));
    mesh.setMatrixAt(i, m.compose(p, q, one));
    dim.set([b.w, b.h, b.d], i * 3);
    info.set([b.seed, b.neon, b.dim, 0], i * 4);
  });
  geo.setAttribute('aDim', new THREE.InstancedBufferAttribute(dim, 3));
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false; // husens verkliga storlek sätts i shadern, så den inbyggda gränsen stämmer inte
  return mesh;
}

/**
 * Själva cylindern, som förut: 144 mycket svaga, tunna lodräta linjer runt banan där var sjätte är lite tydligare,
 * men släta linjer i stället för prickar. Linjerna kantutjämnas i shadern, så de har jämn tjocklek på alla avstånd.
 */
export const CYL_LINES = 144;
export const CYL_MAJOR_EVERY = 6;

export function makeCylinder(radius: number, height: number): THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLines: { value: 1 }, uMajor: { value: 1 }, uFade: { value: 0 }, uHex: { value: 0 }, uColor: { value: new THREE.Color().setRGB(0.5, 0.2, 1.0) } }, // streckens styrka (1 = full) och färg
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    // ritas inte där en modell redan märkt bildpunkten (se hideLines), även om modellen ligger innanför cylindern
    stencilWrite: true, stencilFunc: THREE.NotEqualStencilFunc, stencilRef: 1,
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vN = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uLines; uniform float uMajor; uniform float uFade; uniform float uHex; uniform vec3 uColor;
      void main() {
        if (uHex > 0.5 && uHex < 1.5) { // variant C (test): mycket diskret, transparent energivägg, mjuk violett toning mot överkanten och sidorna; inga mönster eller linjer
          float top = smoothstep(0.45, 1.0, vUv.y);
          float fres = pow(1.0 - abs(dot(normalize(vN), normalize(-vV))), 2.0);
          float low = mix(1.0, smoothstep(0.3, 0.75, vUv.y), uFade);
          gl_FragColor = vec4(uColor * (0.003 + 0.028 * top * top + 0.05 * fres) * low * uLines * 2.0, 1.0);
          return;
        }
        if (uHex > 2.5) { // variant E (test): 16 lodräta energilinjer runt hela cylindern (ca 12-16 syns), tydligast nära kameran, helt transparent yta emellan
          float x9 = vUv.x * 16.0;
          float d9 = abs(fract(x9 - 0.5) - 0.5);
          float ln = 1.0 - smoothstep(0.0045, 0.0035 + fwidth(x9) * 1.2, d9);
          float fr = pow(1.0 - abs(dot(normalize(vN), normalize(-vV))), 2.0);
          float near = 1.0 - 0.7 * smoothstep(70.0, 150.0, -vV.z);
          float lo = smoothstep(0.1, 0.55, vUv.y);
          gl_FragColor = vec4(vec3(0.66, 0.3, 1.0) * ln * 1.3 * near * (0.04 + 1.5 * fr) * lo, 1.0);
          return;
        }
        float x = vUv.x * ${CYL_LINES.toFixed(1)};
        float d = abs(fract(x - 0.5) - 0.5);           // avstånd till närmaste linje, i linjeavstånd
        float i = floor(x + 0.5);
        bool major = mod(i, ${CYL_MAJOR_EVERY.toFixed(1)}) < 0.5;
        float w = major ? 0.028 : 0.014;               // halv bredd: tunna linjer
        float aa = fwidth(x) * 1.2;                    // kantutjämning: mjuk kant ungefär en bildpunkt bred
        float line = 1.0 - smoothstep(w, w + aa, d);
        // bana 1: bara de starka strecken (var sjätte) tonas ner (uMajor) och ut mot botten (uFade), så de inte syns över husen; de tunna är oförändrade
        float strength = major ? 0.3 * uMajor * mix(1.0, smoothstep(0.35, 0.8, vUv.y), uFade) : 0.1;            // svaga som förut: ramen ska skönjas, inte dominera
        if (uHex > 1.5) { // variant D (test): B:s lodräta linjer med 50 % av B:s styrka, tydligast vid sidorna (kantfaktor), mycket svaga i mitten och bortrodnade mot husen; ingen färgad vägg
          float fres = pow(1.0 - abs(dot(normalize(vN), normalize(-vV))), 2.0);
          float low = smoothstep(0.1, 0.5, vUv.y);
          gl_FragColor = vec4(uColor * line * strength * uLines * (0.6 + 0.8 * fres) * low, 1.0);
          return;
        }
        gl_FragColor = vec4(uColor * (line * strength * uLines + 0.012), 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.4, radius - 0.4, height, 288, 1, true), mat);
  m.position.y = height / 2;
  m.frustumCulled = false;
  return m;
}

/** Tunn, slät ljusring runt cylindern (övre och nedre kanten). */
export function makeRing(radius: number, y: number, tube: number): THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial> {
  const geo = new THREE.TorusGeometry(radius, tube, 6, 256);
  geo.rotateX(Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.55, 0.26, 1.0) });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  mesh.frustumCulled = false;
  return mesh;
}
