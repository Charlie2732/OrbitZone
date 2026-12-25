// Allt som ritas. Två InstancedMesh (kroppar och partiklar) = två draw calls oavsett antal kuber.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadShipModel, loadInstancedModel, glowWraith, buildCoreMask, coreMaterial, SHIP_MODELS, WRAITH_TUNE, energyU, type ShipModelId } from './shipmodel';
import { CloakPass, CLOAK_LAYER, phantomCloak } from './cloak';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TUNING, baseRollDeg } from './tuning';
import { bossShape, SINK_TIME, BEAM_LENGTH, BEAM_WARN, ENTER_TIME, RING_CHARGE, type Boss } from './boss';
import { makeRift } from './rift';
import { makeSandPlume } from './sandplume';
import { Boss1Wave } from './boss1wave';
import { ENTRANCE_TOTAL, WAVE_START, lampLevel, coreLevel, programWeight, envBoost } from './boss1entrance';
import { Boss1AmbushFx } from './boss1ambushfx';
import { Boss1TractorFx } from './boss1tractorfx';
import { tractorSignals } from './boss1tractor';
import { plasmaSignals, plasmaLength } from './boss1plasma';
import { burstSignals, BURST_R } from './boss1burst';
import { phaseFxBudget, phaseSignals, hash01, PHASE_FLASH_T } from './boss1phase';
import { Boss1PlasmaFx } from './boss1plasmafx';
import { Boss1RepulsorFx } from './boss1repulsorfx';
import { Boss1ShieldFx } from './boss1shieldfx';
import { SH_OFF, SH_WARN, SHIELD_PAD } from './boss1shield';
import { repulsorSignals, RP_OFF } from './boss1repulsor';
import { PH_SURGE, PH_BRAKE, speedLevel, ambushSignals } from './boss1ambush';
import { prepareBoss1Ufo, idlePattern, BOSS1_MODEL, LAMP_ANGLES, type Boss1UfoFx } from './boss1ufo';
import { movementSignals } from './boss1movement';
import { RADIUS, HEIGHT, angleDiff, localToWorld, modelUnit, wrapAngle } from './world';
import { type VoxelModel } from './voxels';
import { cityBuildings, CITY_BASE_Y } from './city';
import { makeCrystalMesh } from './crystal';
import { makeShieldMesh, makeCarriedShieldMesh } from './shield';
import { makeShockwave } from './shockwave';
import { makePlasma } from './plasmastorm';
import { makeDesert, type Desert } from './desert';
import { makeIce, type IceWorld } from './ice';
import { makeVolcano, type VolcanoWorld } from './volcano';
import { makeRailBeam, makePulseRing } from './skepp2fx';
import { makeStorm, stormAmount } from './storm';
import { makeCityMesh, makeRing, makeCylinder, makeCityGround, makeWaterNormals } from './citymaterial';
import { pickCityTier } from './citytowers';
import type { CityTowers } from './citytowerrender';
import { cityMode, pickMetroTier, planMetropolis, setPlanHook } from './citymetro';
import { planBlocks, spreadTowers, diversifyBlocks, trimBlocks } from './cityblocks';
import { GFX, gfxAniso } from './graphics'; // grafikprofilen (Auto/Low/Medium/High/Ultra): se graphics.ts. Auto = normalläget, oförändrat
import { CityLife, newMood } from './citylife';
import type { CityMetro } from './citymetrorender';
import { makeCitySky } from './citysky';
import { makeHypershiftFx, type HypershiftFx } from './hypershiftfx';
import { hyperActiveT, hyperOffT } from './hypershiftdemo';
import { hyperHud } from './hud';
import { makeCityTraffic, type CityTraffic } from './citytraffic';
import { HQ_GATE } from './cityroads';
import { setSignCap, makeCitySigns, type CitySigns } from './citysigns';
import type { ShipDef } from './ships';
import { ENF_MUZZLE_FWD, ENF_MUZZLE_UP, GEM_L1_SIZE } from './enemies';
import { ENF_CHARGE } from './enforcerai';
import { CRYO_TIME, HIT_FLASH, MAX_ENEMIES, HUNTER_CHARGE, FLEET_SIZE, L4_WARN, ARRIVE_TIME, arriveOffset, SWERVE_TIME, CLOAK_TIME, shipThrust, enforcerScale, type Game } from './entities';
import { JetFlames } from './jetflame';
import { getEnemyModel, ENEMY_SIZE, TRIANGLE_KINDS, TRIANGLE_ROT, hunterNose, hunterUnit, HUN_MUZZLE_FWD, HUN_MUZZLE_UP, ENF_L1_SIZE, INT_L1_SIZE, HUN_L1_SIZE } from './enemies';
import { MAX_PARTICLES, type Particles } from './particles';
import { GUN_SEPARATION } from './guns';
/** Osynlighetens förlopp (S = fläckarnas spridning, C = andel glas). Tider i sekunder. */
const BOLT_CLUSTERS = 5, BOLTS_PER = 4, BOLT_VARIANTS = 8, BOLT_HZ = 9; // elektriska slingor: klungor, slingor per klunga, former i bildatlasen, hur många gånger i sekunden de byter
const CLOAK_FADE = 0.9; // så länge tar en övergång
const CLOAK_SEQ = 2.4; // hela förloppet vid slow motion (verklig tid)
const sm01 = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Skeppet blir osynligt: blå fläckar sprider sig över det, sedan försvinner det bit för bit. */
const cloakHide = (e: number): [number, number] => [sm01(0, 0.45, e) * (1 - sm01(0.55, 0.9, e)), sm01(0.35, 0.9, e)];
/** Skeppet blir synligt: blå fläckar sprider sig över glaset, sedan kommer det tillbaka bit för bit. */
const cloakShow = (u: number): [number, number] => [sm01(0, 0.4, u) * (1 - sm01(0.55, 0.9, u)), 1 - sm01(0.3, 0.9, u)];
/** Slow motion: fläckar sprider sig, skeppet kommer tillbaka, krånglar och syns helt en kort stund, och försvinner sedan bit för bit igen. */
const cloakSeq = (g: number, now: number): [number, number] => {
  const fl = Math.sin(Math.floor(now * 14) * 12.9898) * 43758.5453, flick = fl - Math.floor(fl) > 0.5 ? 1 : 0;
  if (g < 0.55) return [sm01(0, 0.5, g), 1];
  if (g < 1.2) return [1 - 0.8 * sm01(0.8, 1.2, g), 1 - sm01(0.55, 1.2, g)];
  if (g < 1.7) return [0.2 * flick, 0.3 * flick]; // krånglar: skeppet syns helt men blinkar till glas
  return [0.5 * (1 - sm01(1.9, 2.4, g)), sm01(1.7, 2.3, g)];
};

/** Phantoms skottbild (lila) får turkos färgton en enda gång vid laddning: samma form, ljushet och genomskinlighet, bara nyansen flyttas (blåviolett → grönblå, magenta → turkos). Ingen ny textur eller shader per bildruta. */
function turquoiseShot(img: CanvasImageSource & { width: number; height: number }): THREE.CanvasTexture | null {
  const w = img.width, h = img.height; if (!w || !h) return null;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const cx = cv.getContext('2d', { willReadFrequently: true }); if (!cx) return null;
  cx.drawImage(img, 0, 0); const d = cx.getImageData(0, 0, w, h), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i] / 255, g = p[i + 1] / 255, b = p[i + 2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
    if (mx < 0.02) continue;
    let hue = dl === 0 ? 0 : mx === r ? ((g - b) / dl + 6) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; hue *= 60;
    const s0 = mx === 0 ? 0 : dl / mx, hh = Math.min(200, Math.max(172, 192 + (hue - 290) * 0.3)), s = Math.min(1, s0 + (1 - s0) * 0.55), v = mx;
    const c = v * s, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = v - c; // HSV → RGB (hh 172–200: grönblå till turkos)
    const [rr, gg, bb] = hh < 180 ? [0, c, x] : [0, x, c];
    p[i] = (rr + m) * 255; p[i + 1] = (gg + m) * 255; p[i + 2] = (bb + m) * 255;
  }
  cx.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const PHANTOM_ASPECT = 206 / 1024;
const MK_SPEED_TILT = 1; // Mark II, Alien Smooth Flight: extra lutning i grader vid full horisontell fart (ovanpå grundlutningen mkTilt, 15°)
const PHANTOM_NEW_SHOTS = true; // D2.2: nya skottbilder (Normal, Weapon Up, Overdrive). false = D2.1 (den gamla bilden, omfärgad); den gamla filen finns kvar tills designen är godkänd
const NEW_SHOT_ASPECT = 256 / 1024; // bildens höjd i förhållande till längd (alla tre)
const NEW_SHOT_LEN = [0.36, 0.43, 0.5]; // längd som andel av skeppets längd i världsenheter (kalibrerad mot skärmbild: ger ca 22 / 26 / 30 % av det synliga skeppet): Normal, Weapon Up, Overdrive
const NEW_SHOT_WID = [1.3, 1.4, 1.6]; // bredd i förhållande till Normal
const PHANTOM_SHOT_LEN = 0.75, PHANTOM_SHOT_WID = 0.85; // D2.1: Phantoms skott visuellt 25 % kortare och 15 % smalare (bara bilden; träff och fart är oförändrade) // Phantoms skottbild (public/vfx/phantom_skott.png): höjd i förhållande till längd, behålls exakt
const BLASTS = 24; // högst så många träffblixtar samtidigt
const BLAST_FLASH_LIFE = 0.22; // sekunder
/** Träffblixtens färg per bana (1–4): neon, öken, is, lava. */
const BLAST_TINT: number[][] = [[1.0, 0.3, 0.9], [1.0, 0.55, 0.12], [0.3, 0.7, 1.0], [1.0, 0.3, 0.06]];
/** Färgton per bana (1–4): färgad skugga mot kanterna och ett mycket svagt skimmer över hela bilden. Neon, öken, is, lava. */
const tintOf = (r: number, g: number, b: number, edge: number, wash: number): string => `radial-gradient(ellipse at center, rgba(${r},${g},${b},0) 45%, rgba(${r},${g},${b},${edge}) 100%), linear-gradient(rgba(${r},${g},${b},${wash}), rgba(${r},${g},${b},${wash}))`;
const LEVEL_TINT = [tintOf(50, 0, 85, 0.6, 0.04), 'none', 'none', 'none']; // bara bana 1 har en ton (lila hörn); banorna 2–4 är orörda
const STREAKS = 384; // högst så många spårljusstreck samtidigt (128 skott x 3 kanoner)

const BODY_CAPACITY = 40000;
const TURN_TIME = 0.55; // så länge tar den branta svängen
const E_PTS = [0.4, 0.75, 1.0, 1.1, 1.5];   // relativ energi: stilla, flygning, acceleration, riktningsbyte, Overdrive
const WIDE_ENERGY = [0, 0.45, 0.5, 0.5, 0.65]; // dynamiska energikanaler: de breda kanalernas additiva nivå mot energin (stilla, flygning, acceleration, riktningsbyte, Overdrive); stilla 0 = originalets vilande energi, flygnivån 0,45 är färgkalibrerad
const CH_LUT = [1.05, 1.25, 1.4, 1.45, 1.64]; // alla energikanaler (multiplikator på skrovets emissive)
const ENERGY_BOOST = 1.3; // D3.1: kärnor, nos och vingmarkeringar ca 30 % starkare
const CORE_GLOW = [0.3, 1.0, 1.25, 1.3, 1.6].map((v) => v * ENERGY_BOOST); // självlysande turkos i kärnmasken (blandas över belyst färg i shadern, oberoende av bloom)
const NOSE_TOT = [0.49, 1.625, 1.8, 1.9, 2.13]; // D3.2: nos och vingmarkeringar följer samma energisignal som kärnorna: stilla ca 30 % av flygnivån (1,625 = nuvarande flygnivå), Overdrive oförändrad (2,13)
const CORE_TOT = [0.7, 2.4, 3.2, 3.4, 4.2].map((v) => v * ENERGY_BOOST); // kärnornas totala emissive-multiplikator mot energin (C7.3)
function lut(e: number, y: number[]): number {
  if (e <= E_PTS[0]) return y[0];
  for (let i = 1; i < E_PTS.length; i++) if (e <= E_PTS[i]) { const t = (e - E_PTS[i - 1]) / (E_PTS[i] - E_PTS[i - 1]); return y[i - 1] + (y[i] - y[i - 1]) * t; }
  return y[y.length - 1];
}
const TURN_BANK = 1.3;  // så brant kränger planet (radianer, nästan på högkant)
const TURN_ARC = 2.4;   // så långt ut mot kameran svänger det (bara i bilden)
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Tefatens färger följer skotten: rött = laser, lila = sidostrålar, grönt = droppar. */
/** Bana 4:s fiende: högst så många samtidigt, och vridningen (X, Y, Z) som lägger nosen längs +x och breda sidan mot kameran. */
export const FIENDE4_MAX = 6;
/** Bana 4:s tunga drönare (dronare.glb): högst så många samtidigt. */
export const DRONARE_MAX = 3;
const FIENDE4_ROT: [number, number, number] = [0, 0, 0];
const INTERCEPTOR_ROT: [number, number, number] = [Math.PI / 2, 0, Math.PI]; // nosen mot +x, ryggen mot kameran (+z); filen ligger platt i xz-planet (nosriktningen kontrollerad i skärmbild)
/** Hunter: fronten (klorna, vapenpiporna, det orangea ansiktet) ligger mot +z i filen och ryggen uppåt (+y); rotationen lägger fronten längs +x (färdriktningen) och ryggen mot kameran (+z). Ryggspetsen pekar bakåt. */
const ALIEN_HUNTER_ROT: [number, number, number] = [Math.PI / 2, Math.PI / 2, 0];
/** Hunter: loadInstancedModel tillämpar rotateX, rotateY, rotateZ i tur och ordning, så [π/2, π/2, 0] avbildar filens (x, y, z) på (y, −z, −x): den långa axeln (filens z) blev lodrät och fronten (+z i filen) pekade nedåt. Den här matrisen tar den geometrin vidare: (X, Y, Z) → (−Y, −Z, X), alltså filens (x, y, z) → (z, x, y): fronten (+z i filen) längs +x (färdriktningen), ryggen (+y i filen) mot kameran (+z), modellen platt i planet. Verifierat mot hörnens fördelning (smal spets vid z −0,48, bred front vid z +0,4). */
const HUNTER_FRAME = new THREE.Matrix4().set(0, -1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 0, 0, 0, 0, 1);
/** Hunter: texturen innehåller ingen orange alls (bara silvergrå plåt och gröna kanaler), så den bärnstensorange kärnan (ansiktet) styrs av geometrin: hörn som vetter framåt (+x efter rotationen), ligger i främre halvan, nära mittlinjen och på undersidan får aFace > 0. Körs en gång per modell. */
function hunterFace(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, nor = geo.getAttribute('normal') as THREE.BufferAttribute, n = pos.count, f = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const front = Math.max(0, Math.min(1, (nor.getX(i) - 0.15) / 0.5)), fwd = Math.max(0, Math.min(1, (pos.getX(i) - 0.02) / 0.15)), mid = Math.max(0, Math.min(1, (0.17 - Math.abs(pos.getY(i))) / 0.08)), low = Math.max(0, Math.min(1, (0.04 - pos.getZ(i)) / 0.08));
    f[i] = front * fwd * mid * low;
  }
  geo.setAttribute('aFace', new THREE.BufferAttribute(f, 1));
}
const GEMINI_ROT: [number, number, number] = [Math.PI / 2, 0, 0]; // nosen (öppningen mellan armarna) redan mot +x i filen; ryggen (kupolen) mot kameran (+z)
const CITY_RATE = 0.8; // bana 1: stadsringen rör sig med 80 % av kamerans fart (lugnare, mer filmisk stad); flyghastighet och fysik är orörda. Dev-reglaget TUNING.cityRate går före när det finns
const SKY_PERIOD = (2 * Math.PI) / 3; // panoramat upprepas tre gånger runt horisonten (citysky.ts)
const SKY_DRIFT = 0.9; // &skylinerorlig: texturen vrids 90 % av kamerans bana tillbaka, så den rör sig bara ca 10 % av vad en oändligt avlägsen bakgrund skulle göra
const DOME_RING = 0.2; // kupolens fotradie i modellens normaliserade mått (för glöden)
/** Lägger ett hörnattribut aDomeD: avstånd i bildplanet från kupolens mitt (kupolen = hörnen närmast kameran, +z). Hörn på undersidan får stort värde (ingen glöd). Körs en gång per modell. */
function domeDistance(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute, n = pos.count;
  let top = -1e9; for (let i = 0; i < n; i++) top = Math.max(top, pos.getZ(i));
  let cx = 0, cy = 0, c = 0; for (let i = 0; i < n; i++) if (pos.getZ(i) > top - 0.04) { cx += pos.getX(i); cy += pos.getY(i); c++; }
  cx /= c; cy /= c;
  const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = pos.getZ(i) < top - 0.16 ? 9 : Math.hypot(pos.getX(i) - cx, pos.getY(i) - cy);
  geo.setAttribute('aDomeD', new THREE.BufferAttribute(d, 1));
}
const ENFORCER_ROT: [number, number, number] = [Math.PI / 2, 0, Math.PI]; // nosen (klorna, −x i filen) mot +x, ryggen mot kameran (+z); filen ligger platt i xz-planet
const UFO_TINTS: Record<string, [number, number, number]> = { skold: [1.0, 0.1, 0.06], tvilling: [0.6, 0.16, 1.0], fat: [0.12, 1.0, 0.22] };

/** Byter färg på tefatets färgade delar (kupol och lampor) och ger plåten en svag ton av samma färg. */
function tintSaucer(m: THREE.MeshStandardMaterial, kind: string, tint: [number, number, number]): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = { value: new THREE.Vector3(...tint) };
    shader.fragmentShader = `uniform vec3 uTint;
      vec3 recolor(vec3 c) {
        float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
        float coloured = smoothstep(0.2, 0.55, (hi - lo) / max(hi, 0.001));
        return mix(c * mix(vec3(1.0), uTint * 1.6, 0.4), uTint * hi * 1.15, coloured);
      }
` + shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = recolor(diffuseColor.rgb);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = recolor(totalEmissiveRadiance);');
  };
  m.customProgramCacheKey = () => 'saucer-' + kind;
}
/** Kubens kantlängd: lite mindre än avståndet mellan kuberna, så springorna visar att de är kuber. */
/** Telefon eller surfplatta (tryckskärm): får lägre upplösning och färre effekter från början. */
export const IS_MOBILE = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || new URLSearchParams(location.search).has('mobil'); // ?mobil tvingar mobilläge (för test på dator)

/** Fienderna ritas lite större på telefon, så de syns när kameran backat ut på en smal skärm. */
const MOBILE_ENEMY_SCALE = IS_MOBILE ? 1.35 : 1;
const METRO_Y = -0.4; // stadens bashöjd (skyskrapornas fot); marken ligger 0,22 under
const HQ_W = 30, HQ_D = 11.5, HQ_H = 7, HQ_SIGN_W = 17.2, HQ_SIGN_H = 1.3, HQ_YAW = 0; // Project Phantom (bana 1): mått 30 × 11,5 × 7 (bredd och djup i samma skala, höjden 69 % av likformig), skyltens storlek och vridning

const cube = () => modelUnit() * 0.92;

/** Krigsskeppets nos ligger längs +z i filen. */
const WARSHIP_ROT: [number, number, number] = [0, Math.PI / 2, 0];
const WARSHIP_TILT = 0.6; // snett från sidan: smalare än rakt uppifrån

/** Allt cyanblått i texturen glöder; den stora kärnan, som är ljusast, mest. */
function glowCore(m: THREE.MeshStandardMaterial): void {
  m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1; m.metalness = Math.min(m.metalness, 0.35);
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float cyan = smoothstep(0.03, 0.25, min(emissiveColor.g, emissiveColor.b) - emissiveColor.r);
      totalEmissiveRadiance = emissiveColor.rgb * 0.5 + cyan * (emissiveColor.g * 7.0 + 0.4) * vec3(0.05, 0.75, 1.0);`);
  };
  m.customProgramCacheKey = () => 'warship';
}

/** Modellen skymmer cylinderns lodräta streck: den märker sina bildpunkter i stencilbufferten, som strecken hoppar över. */
function hideLines(object: THREE.Object3D): void {
  object.traverse((o) => {
    const material = (o as THREE.Mesh).material;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      m.stencilWrite = true; m.stencilRef = 1; m.stencilZPass = THREE.ReplaceStencilOp;
    }
  });
}

/** Hur långt ut modellens mitt får ligga, för 64 vridningar, utan att någon punkt hamnar utanför cylindern. Räknas en gång. */
function fitTable(geometry: THREE.BufferGeometry, size: number): number[] {
  const p = geometry.getAttribute('position');
  const edge = RADIUS - 0.3;
  return Array.from({ length: 64 }, (_, step) => {
    const turn = (step / 64) * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
    let r = edge;
    for (let i = 0; i < p.count; i++) {
      const along = (p.getX(i) * c + p.getZ(i) * s) * size, out = (p.getZ(i) * c - p.getX(i) * s) * size;
      r = Math.min(r, Math.sqrt(edge * edge - along * along) - out);
    }
    return r;
  });
}

const SWERVE_NOSE_FREE = 0.6; // väjning med fri höjd: nosen pekar åt det håll skeppet faktiskt flyger (ca 34°), och rätas upp mjukt
const SWERVE_NOSE_ROLL = 0.3; // Phantoms rullning: nosen följer bågen bara lite

const LAND_TIME = 0.8; // så länge efterdyningen vid landningen varar (s)

/** Jägarens nos ligger längs -x i filen. */
const HUNTER_ROT: [number, number, number] = [0, Math.PI, 0];
const WARP_TIME = 0.4; // så länge tar jägarens fasvändning
const HUNTER_TILT = 0.85; // radianer: ovansidan vänd mot kameran, så att vingarna syns

/** Bara de gröna energiådrorna i texturen glöder starkt (så att bloom tar dem); skrovet lyfts bara svagt. */
function glowVeins(m: THREE.MeshStandardMaterial): void {
  m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1; m.metalness = Math.min(m.metalness, 0.35);
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float vein = smoothstep(0.015, 0.16, emissiveColor.g - max(emissiveColor.r, emissiveColor.b));
      totalEmissiveRadiance = emissiveColor.rgb * 0.5 + vein * (emissiveColor.g * 11.0 + 1.2) * vec3(0.22, 1.0, 0.08);`);
  };
  m.customProgramCacheKey = () => 'hunter';
}

const UFO_LAMPS = 14; // lampor på tefatets kant
/** Tefatets glöd i själva ytan: bara kupolen (isblå inifrån), kärnan och en blå rim light från månens håll. Lamporna, kärnans sken och strålen är egna objekt. */
type UfoUniforms = { uPulse: { value: number }; uMoon: { value: THREE.Vector3 }; uDomeK: { value: number }; uCoreK: { value: number } };
function glowUfoBoss(m: THREE.MeshStandardMaterial, u: UfoUniforms): void {
  m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;\nuniform float uPulse, uDomeK, uCoreK;\nuniform vec3 uMoon;').replace('#include <map_fragment>', `#include <map_fragment>
      float rr = length(vP.xz);
      float domeZ = smoothstep(0.15, 0.2, vP.y) * smoothstep(0.58, 0.5, rr);
`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular *= 1.0 - domeZ * 0.9; reflectedLight.indirectSpecular *= 1.0 - domeZ * 0.9; // inga vita reflexer av månen och snön i kupolens glas
`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float core = smoothstep(-0.18, -0.23, vP.y) * smoothstep(0.52, 0.44, rr);
      float nv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
      float rimM = pow(1.0 - nv, 2.5) * clamp(dot(normalize(normal), uMoon) * 0.6 + 0.5, 0.0, 1.0); // blå rim light från månens håll: kanten lyser upp
      vec3 domeCol = mix(vec3(0.1, 0.45, 1.0), vec3(0.5, 0.82, 1.0), pow(nv, 3.0) * 0.6) * uDomeK * 0.2 * (0.55 + 0.9 * nv) * (0.7 + 1.0 * emissiveColor.b); // isblå glas, ljusare i mitten, texturens nät syns
      vec3 coreCol = mix(vec3(0.7, 0.3, 1.0), vec3(1.0, 0.85, 1.0), smoothstep(0.3, 0.0, rr)) * uCoreK * (0.85 + 0.3 * uPulse); // lila, vitglödande mitt
      totalEmissiveRadiance = domeZ * domeCol + core * coreCol;`);
  };
  m.customProgramCacheKey = () => 'ufobossglod';
}

/** Mjuk rund ljusfläck som textur: stopp från mitten (0) till kanten (1). */
function radialTexture(stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 1, 64, 64, 64);
  for (const [t, col] of stops) g.addColorStop(t, col);
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Spelarskeppet skepp2: de gröna neonlinjerna i texturen glöder (så att bloom tar dem). Medan railgunen laddar lyser hela planet upp. */
function glowNeon(m: THREE.MeshStandardMaterial, boost: { value: number }, charge: { value: number }): void {
  m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNeon = boost; // 1 = vanligt, högre medan railgunen laddar
    shader.uniforms.uCharge = charge; // 0 = vanligt, upp mot 1 när railgunen är fulladdad: hela skrovet lyser upp
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNeon, uCharge;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float neon = smoothstep(0.015, 0.16, emissiveColor.g - max(emissiveColor.r, emissiveColor.b));
      totalEmissiveRadiance = neon * (emissiveColor.g * 11.0 + 1.2) * vec3(0.22, 1.0, 0.08) * uNeon
        + (emissiveColor.rgb * 0.9 + vec3(0.06, 0.42, 0.12)) * uCharge; // laddningen: hela planet lyser upp, med grön ton`);
  };
  m.customProgramCacheKey = () => 'neon';
}

/** Halvmånens röda kula och röda linjer glöder (de röda bildpunkterna i texturen); aGlow styr styrkan per skepp: laddning och träffblänk. */
function glowRed(m: THREE.MeshStandardMaterial): void {
  m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1; m.metalness = Math.min(m.metalness, 0.4);
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float redness = smoothstep(0.12, 0.45, emissiveColor.r - max(emissiveColor.g, emissiveColor.b));
      totalEmissiveRadiance = emissiveColor.rgb * 0.12 + redness * (emissiveColor.r * 3.0 + 0.6) * vec3(1.0, 0.16, 0.08) * vGlow;`);
  };
  m.customProgramCacheKey = () => 'halvmane';
}

export class Renderer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  /** Sista steget: vinjett och färgsplittring (efter filmisk färgton, i skärmens färgrum). */
  private finish: ShaderPass;
  private bodies: THREE.InstancedMesh;
  private debris: THREE.InstancedMesh;
  /** Skeppsmodellen (glb). Tills den laddats, eller om den inte går att ladda, ritas voxelskeppet. */
  private shipMesh: THREE.Group | null = null;
  private hyperSurface = { value: new THREE.Vector3(0, 0, 0) }; // amp, reveal, local animation time
  private hyperSurfaceOn = false;
  private odPulseMode = (import.meta.env.DEV ? new URLSearchParams(window.location.search).get('odpulse') : null) ?? '4'; // ordinarie: '4' Reactor Surge. Bara dev: &odpulse=0 (den äldre effekten ensam), 1, 2, 3 för jämförelse; // '1' = svep, '2' = Reactor Ignition
  private odPulseOn = this.odPulseMode === '1' || this.odPulseMode === '2' || this.odPulseMode === '3' || this.odPulseMode === '4'; // '3' = Reactor Overload, '4' = Reactor Surge
  private odFlow = { value: new THREE.Vector2(0, 0) }; // aktiv fas: nivå (jämnad), tid // Overdrive: filmisk aktiveringspuls (bara dev)
  private odSwap: { mesh: THREE.Mesh; rest: THREE.Material; od: THREE.Material }[] = []; private odSwapOn = false; private odWarm = 0;
  private odPulse = { value: new THREE.Vector3(0, 0, 0) }; // styrka, svep (0 = aktern, 1 = nosen), tid
  private warpMode = (import.meta.env.DEV ? new URLSearchParams(window.location.search).get('hyperwarp') : null) ?? '4'; // ordinarie: '4' (följer skeppet). Bara dev: &hyperwarp=0 av, 1–3 tidigare varianter; // '1' = med tunn rubinkontur, '2' = enbart förvrängning (ingen kontur, ingen färg)
  private warpOn = this.warpMode === '1' || this.warpMode === '2' || this.warpMode === '3' || this.warpMode === '4'; // '4' = exakt V3:s shader, men mitten följer skeppets ritade läge i stället för aktiveringspunkten // '3' = som '2' med 25 % starkare förvrängning // Hypershift: Reality Warp (bara dev)
  private warpU = { value: new THREE.Vector4(0.5, 0.5, 0, 0) }; private warpA = { value: new THREE.Vector2(1, 0) }; // mitt (uv), radie, styrka; bildförhållande, tid
  private warpPrev = -1; private warpTheta = 0; private warpY = 0;
  private hyperSurfaceShort = false; // Surface Light (&hyperfx=4): effekten är en kort puls på 1,2 s vid aktiveringen
  private hyperFx: HypershiftFx | null = null; // HYPERSHIFT steg 2 (bara dev-provet &hypershift=1): energifältet kring skeppet
  /** Phantoms osynlighet: böjningspasset i bildkedjan, de små blå gnistorna (phantom_gnistor.png) och flimret när ett skott passerar nära. */
  private cloakPass!: CloakPass;
  private cloakWarm = 0; // Stealth: antal förvärmningsbildrutor kvar efter att skeppet laddats
  /** De blå elektriska slingorna: färdiga slingbilder (ritas en gång i makeBoltAtlas) som små ytor i klungor över skeppet. */
  private bolts: THREE.Sprite[] = [];
  private boltT = 0;
  private pZoom = 0; private zoomNow = 0; private zoomTarget = 0; // Phantoms inzoomning vid slow motion (0–1, mjukad)
  private glitchT = -1; // sekunder sedan flimret startade (-1 = inget flimmer)
  private cloakSaves = 0;
  private cloakNow = 0;
  private shipLift = -1;
  /** Mörka hörn som en CSS-overlay över spelytan. */
  private vignetteEl = document.createElement('div');
  private tintEl = document.createElement('div'); // färgton per bana: ett CSS-lager (färgad kant och ett mycket svagt skimmer), kostar ingen grafikkraft
  private edgeFlashEl = document.createElement('div');
  private focusFlashEl = document.createElement('div');
  /** UFO-modellen (glb), ritad som en InstancedMesh: laddas en gång och återanvänds för alla fiender. */
  /** Ett nät per slags tefat: samma modell, men färgad som skottet det skjuter. */
  private ufos: Map<string, THREE.InstancedMesh> | null = null;
  /** Triangelmodellen: flyger med nosen i färdriktningen och lutar sig i svängar. Samma storlek som UFO:t. */
  private tris: THREE.InstancedMesh | null = null;
  /** Bana 1:s sköld: Alien Enforcer (enemy_enforcer_1024.glb). Ritas i stället för det röda tefatet; saknas den ritas tefatet som förut. */
  private enf: THREE.InstancedMesh | null = null;
  /** Bana 1:s spets: Alien Interceptor (enemy_interceptor_1024.glb). Ritas i stället för triangeln; saknas den ritas triangeln som förut. */
  private icp: THREE.InstancedMesh | null = null;
  /** Bana 1:s tvilling: Alien Gemini (enemy_gemini_1024.glb). Ritas i stället för det lila tefatet; saknas den ritas tefatet som förut. */
  private gem: THREE.InstancedMesh | null = null;
  /** Bana 1:s fat: Alien Hunter (enemy_hunter_1024.glb). Ritas i stället för det gamla fatet (bara bana 1); saknas den ritas fatet som förut. */
  private hunt: THREE.InstancedMesh | null = null;
  private enfTmp = { theta: 0, y: 0, velTheta: 0, velY: 0, dir: 1 }; // återanvänds: inga allokeringar per bildruta
  /** Bana 4:s fiende (fiende4.glb): ersätter UFO:n och triangeln på bana 4. Högst FIENDE4_MAX samtidigt. */
  private f4: THREE.InstancedMesh | null = null;
  private drones: THREE.InstancedMesh | null = null;
  private droneGlow: THREE.InstancedBufferAttribute | null = null; // träffblixt per drönare
  private droneLoading = false;
  private f4Glow: THREE.InstancedBufferAttribute | null = null; // per fiende: hur starkt ögat lyser (varningen före en salva)
  // utjämnad riktning (0 = framåt, π = bakåt), lutning av nosen och rullning, per fiende, bara för utseendet
  private triYaw = new Float32Array(MAX_ENEMIES);
  private triPitch = new Float32Array(MAX_ENEMIES);
  private triBank = new Float32Array(MAX_ENEMIES);
  /** Grönt ljus (jägarens laddning, stråle och explosion). Täcker bakgrunden i stället för att adderas, annars blir det gult mot solnedgången. */
  private greens: THREE.InstancedMesh;
  private streaks: THREE.InstancedMesh; // dina skott som spårljusstreck
  // Phantom: varje skott ritas med bilden för sitt vapenläge vid avfyringen (Bullet.mode). Läge 0 använder `streaks`; läge 1 och 2 egna instansmeshar som delar geometri. Tomma meshar ritas inte (instanceCount 0), så normalt blir det fortfarande ett anrop.
  private streakSet: THREE.InstancedMesh[] = []; private streakSm: Float32Array[] = []; private streakSc: Float32Array[] = []; private streakN = [0, 0, 0];
  // Träffblixt när en fiende dör: en het, nästan vit blixt, additiv kamerariktad bild. Kort levande, delad pool.
  private blastFlash: THREE.InstancedMesh;
  private blasts: { x: number; y: number; z: number; age: number; size: number; r: number; g: number; b: number }[] = [];
  private newShotTex: THREE.Texture[] = []; private newShotLoaded = 0;
  private tracerTex!: THREE.Texture; private phantomTex!: THREE.Texture; // de vanliga strimmorna och Phantoms egen skottbild
  private phantomOk = false; // true när bilden har laddats (annars, till exempel om filen saknas, används de vanliga skotten)
  private greenCount = 0;
  private phaseTier = 3; // kvalitetsnivå 1–3 för bossfasernas gnistor och rök (samma gränser som de andra bosseffekterna)
  /** Jägarmodellen (bana 2). Riktning, lutning och rullning delar fälten ovan: slagen blandas aldrig på en bana. */
  private hunters: THREE.InstancedMesh | null = null;
  private moons: THREE.InstancedMesh | null = null;
  private tefat: THREE.InstancedMesh | null = null;
  private warships: THREE.InstancedMesh | null = null;
  /** Fasvändningen: tid kvar, och åt vilket håll jägaren ritas just nu. */
  private warp = new Float32Array(MAX_ENEMIES);
  private shownDir = new Int8Array(MAX_ENEMIES);
  /** Laserskott i bilden just nu, ritas som glödande strålar. */
  private lasers: { theta: number; y: number; velTheta: number; velY: number }[] = [];
  /** Övriga fiendeskott i bilden: minor, långa skott och droppar. */
  private shots: { theta: number; y: number; velTheta: number; velY: number; age: number; kind: string; tint: number }[] = [];
  /** Kamerans fart i sidled (rad/s) och höjdled, utjämnad. Det ögat ser är fiendens fart minus kamerans. */
  private camVelTheta = 0; private camVelY = 0;
  /** Vändningen: 0 = nosen åt höger, 1 = åt vänster. Glider mellan lägena i stället för att hoppa. */
  private shipTurn = 0;
  /** Krängningen in i svängen (radianer), med tecken efter vilket håll det vänder. */
  private turnBank = 0;
  private jets: JetFlames | null = null;
  private shipMeshUnit = 1; // modelUnit() när glb-skeppet laddades, så storleksreglaget kan skala det
  /** Skeppets självlysande kuber (E, A, C). Oskuggat material, så färgen går rakt till bloom. */
  private glow: THREE.InstancedMesh;
  camTheta = 0;
  private camY = HEIGHT / 2;
  private trauma = 0;
  private time = 0;
  private pixelKey = '';
  private roundKey = -1;
  private mats: THREE.MeshStandardMaterial[] = [];
  private bloomAllowed = true;
  private bloomFade = 1; // 0..1, hur mycket av glöden som är på just nu
  private tmp = [0, 0, 0];
  private projV = new THREE.Vector3();
  /** Var en punkt i banan (theta, y) hamnar på skärmen i pixlar (för poängsiffrorna). ok = framför kameran och inom bild. */
  project(theta: number, y: number, out: { x: number; y: number; ok: boolean }): void {
    localToWorld(theta, y, 1, 0, 0, 0, this.tmp);
    const v = this.projV.set(this.tmp[0], this.tmp[1], this.tmp[2]).project(this.camera);
    const fr = this.frameRect(); out.x = fr.x + (v.x * 0.5 + 0.5) * fr.w; out.y = fr.y + (-v.y * 0.5 + 0.5) * fr.h;
    out.ok = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1;
  }
  private shipLight = new THREE.PointLight(0x4de8ff, 0, 0, 2);
  private boomLight = new THREE.PointLight(0xffa050, 0, 0, 2);
  private fillLight = new THREE.PointLight(0xf4eaff, 0, 14, 2); // nära skeppet, ovanför och framför: lyser upp skrovet (inte kanten)
  private backdrop = makeBackdrop();
  private citySky = makeCitySky(); // bana 1:s himmel (kupol med shader), visas bara på bana 1

  /** Bossmodellen. Läget kommer från spelet (game.boss). */
  private bossMesh: THREE.Group | null = null;
  private ground!: ReturnType<typeof makeCityGround>; // bana 1:s mark (med vägnätet)
  private signs: CitySigns | null = null; private signsReady = false; // Living City: företagsskyltar (PC, bana 1)
  private fpsOpt = import.meta.env.DEV && new URLSearchParams(location.search).get('fpsopt') === '1'; private stencilOn = true; // dev-provläget &fpsopt=1
  private traffic: CityTraffic | null = null; // Living City: trafik på inre ringen (PC, bana 1)
  private bossMats: THREE.MeshStandardMaterial[] = [];
  private bossFx: Boss1UfoFx | null = null;
  private bossInner: THREE.Object3D | null = null;
  private bossCore: THREE.Sprite | null = null;
  private bossSpin = 0;
  /** Bana 1:s entré: energivågen (boss1wave.ts), om den är laddad för släpp, och om förvärmningen är gjord. */
  private ambFx: Boss1AmbushFx | null = null;
  private trFx: Boss1TractorFx | null = null;
  private plFx: Boss1PlasmaFx | null = null;
  private rpFx: Boss1RepulsorFx | null = null;
  private shFx: Boss1ShieldFx | null = null;
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private wave: Boss1Wave | null = null; private waveArmed = true; private warmed = 0; private warmRT: THREE.WebGLRenderTarget | null = null;
  /** Bossens laser: tre sammanhängande band (sken, stråle, vit kärna) som följer cylinderytan. */
  private beamLayers: { mesh: THREE.Mesh; pos: Float32Array; col: Float32Array; w: number; rgb: [number, number, number] }[] = [];
  /** Bossens skottring, ritad som glödande puffar som växer med tiden. */
  private balls: { theta: number; y: number; age: number; velTheta: number; velY: number }[] = [];

  constructor(canvas: HTMLCanvasElement, private shipDef: ShipDef, private shipModel: ShipModelId = 'klinga') {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    Object.assign(this.vignetteEl.style, {
      position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '1',
      background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,0.8) 100%)',
    });
    canvas.insertAdjacentElement('afterend', this.vignetteEl);
    Object.assign(this.tintEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '1', background: LEVEL_TINT[0] });
    this.vignetteEl.insertAdjacentElement('afterend', this.tintEl);
    Object.assign(this.edgeFlashEl.style, {
      position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '4', opacity: '0',
      background: 'radial-gradient(ellipse at center, rgba(255,20,10,0) 40%, rgba(255,24,12,0.8) 100%)',
    });
    canvas.insertAdjacentElement('afterend', this.edgeFlashEl);
    Object.assign(this.focusFlashEl.style, {
      position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '4', opacity: '0',
      background: 'radial-gradient(ellipse at center, rgba(160,240,255,0.10) 0%, rgba(120,225,255,0.55) 100%)',
    });
    canvas.insertAdjacentElement('afterend', this.focusFlashEl);
    this.scene.background = makeSky();
    this.scene.fog = new THREE.Fog(0x061018, 32, 150);
    this.ground = makeCityGround(RADIUS);
    this.space = [makeStars(), makeFloorGlow(), this.backdrop, this.ground, this.citySky.mesh];
    if (!IS_MOBILE && !(import.meta.env.DEV && new URLSearchParams(window.location.search).get('trafik') === '0')) { const loop = { ...HQ_GATE, cars: 5, speed: 4.2, lift: 0.2 };
      if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('stadtrafik') === '2') { // provläget Connected Traffic Network: bilar svänger mellan ringvägen, anslutningsvägarna och rondellen
        Promise.all([import('./citytrafficv3'), import('./cityurban')]).then(([v, u]) => { const t = v.makeConnectedTraffic(u.trafficCarGeos((GFX.textureTier ?? pickMetroTier(location.search, IS_MOBILE, this.gpuName())) === 'hog'), loop); this.traffic = t; this.scene.add(t.mesh); console.info('[stad] trafik: 74 bilar, varav 16 i nätverket (ringväg, fyra anslutningsvägar, rondell), ' + t.triangles + ' trianglar, 3 ritanrop'); });
      } else if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('stadtrafik') === '1') { // provläget Realistic City Traffic: trafik även på yttervägen, röda bakljus och bilkarosser
        Promise.all([import('./citytrafficv2'), import('./cityurban')]).then(([v, u]) => { this.traffic = makeCityTraffic(v.TRAFFIC_LANES_V2, loop, v.REAR_RED, v.CAR_LEN_V2); const tri = v.addTrafficBodies(this.traffic, v.TRAFFIC_LANES_V2, u.trafficCarGeos((GFX.textureTier ?? pickMetroTier(location.search, IS_MOBILE, this.gpuName())) === 'hog')); this.scene.add(this.traffic.mesh); console.info('[stad] trafik: ' + v.TRAFFIC_LANES_V2.reduce((n, l) => n + l.cars, 0) + ' bilar i fyra körfält, ' + tri + ' trianglar, 3 ritanrop'); });
      } else { this.traffic = makeCityTraffic(undefined, loop); this.scene.add(this.traffic.mesh); } } // Living City: trafik på inre ringen, PC, bana 1; dev: &trafik=0 stänger av
    this.shock.setTurquoise(this.shipModel === 'klinga'); // Phantom: turkos gravitationsvåg i stället för eldvågen
    this.scene.add(...this.space, this.shipLight, this.boomLight, this.fillLight, this.gems, this.shield, this.carry, this.shock.mesh, this.plasmaStorm.mesh, this.rift.mesh, this.sand.group);

    // Ljuset sitter på kameran så att kuberna alltid har tydliga ljusa och mörka sidor.
    this.scene.add(this.camera, this.sandstorm);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(this.ambient);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(-3, 5, 2);
    sun.target.position.set(0, 0, -10);
    this.camera.add(sun, sun.target);

    // Kuber med lätt rundade kanter och metallisk blänk från en inbyggd ljusmiljö: ser mindre ut som pixlar.
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if (GFX.reflections === 'scene' || GFX.lighting === 'local') this.premiumLevel('stad');
    const mat = () => { const m = new THREE.MeshStandardMaterial(); this.mats.push(m); return m; };
    const geo = new THREE.BoxGeometry(1, 1, 1); // byts mot rundad kub i updateLook()
    this.bodies = this.makeMesh(geo, mat(), BODY_CAPACITY);
    // Eld och gnistor är mjuka, glödande, additiva puffar som alltid vänder sig mot kameran (inga kuber).
    this.debris = this.makeMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: makePuff(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }), MAX_PARTICLES);
    this.glow = this.makeMesh(geo, new THREE.MeshBasicMaterial(), 1024);
    for (const m of [this.bodies, this.glow, this.gems]) hideLines(m);
    this.greens = this.makeMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: (this.debris.material as THREE.MeshBasicMaterial).map, transparent: true, depthWrite: false, fog: false,
    }), MAX_PARTICLES);
    this.greens.renderOrder = 1;
    this.tracerTex = makeTracerTexture();
    const phantomSrc = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'vfx/phantom_skott.png', (t) => { this.phantomTex = turquoiseShot(t.image as CanvasImageSource & { width: number; height: number }) ?? phantomSrc; this.phantomOk = true; }, undefined, () => { this.phantomOk = false; }); // D2: samma bild, nyanserna flyttade från lila till turkos en gång vid laddning
    phantomSrc.colorSpace = THREE.SRGBColorSpace; this.phantomTex = phantomSrc;
    if (PHANTOM_NEW_SHOTS) for (const [i, nm] of ['normal', 'wu', 'od'].entries()) { const t = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'vfx/phantom_skott_' + nm + '.png', () => { this.newShotLoaded++; }); t.colorSpace = THREE.SRGBColorSpace; this.newShotTex[i] = t; }
    this.streaks = this.makeMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: this.tracerTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }), STREAKS);
    this.streakSet = [this.streaks];
    for (let k = 1; k < 3; k++) this.streakSet.push(this.makeMesh(this.streaks.geometry, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), STREAKS));
    this.streakSm = this.streakSet.map((mm) => mm.instanceMatrix.array as Float32Array); this.streakSc = this.streakSet.map((mm) => mm.instanceColor!.array as Float32Array);
    this.blastFlash = this.makeMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: makeBlastTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), BLASTS);
    this.blastFlash.renderOrder = 3;
    this.updateLook();
    this.writeTrack();
    this.loadShip();
    if (this.shipModel === 'skepp2') { this.railFx = makeRailBeam(); this.pulseFx = makePulseRing(); this.scene.add(this.railFx.mesh, this.pulseFx.mesh); } // skepp 2:s stråle och chockvåg
    this.loadUfo();
    this.loadTriangle();
    this.loadAlien('enforcer', ENFORCER_ROT, 'r', (m) => { this.enf = m; });
    this.loadAlien('gemini', GEMINI_ROT, 'b', (m) => { this.gem = m; }, 1.55, 2.0, { metal: 0.85, rough: 0.26, env: 2.2, contrast: 1.2 }); // Gemini: blankare metall, högre kontrast, starkare isblå kärna
    this.loadAlien('hunter', ALIEN_HUNTER_ROT, 'h', (m) => { this.hunt = m; }, 1.2, 2.5, { metal: 0.7, rough: 0.34, env: 2.1, contrast: 1 });
    this.loadAlien('interceptor', INTERCEPTOR_ROT, 'g', (m) => { this.icp = m; }, 1.0, 2.6);
    this.loadHunter();
    this.loadMoons();
    this.loadTefat();
    this.loadWarship();
    this.loadBoss();
    this.makeBeam();

    // Flerprovtagning (MSAA) i bildkedjan: utan den blir alla kanter och tunna linjer kantiga och prickiga. Färre prov på telefon.
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: GFX.msaa ?? (IS_MOBILE ? 2 : 4), stencilBuffer: true });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.cloakPass = new CloakPass(this.scene, this.camera);
    this.composer.addPass(this.cloakPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), TUNING.bloomStrength, TUNING.bloomRadius, TUNING.bloomThreshold);
    this.composer.addPass(this.bloom);
    const outPass = new OutputPass();
    this.cloakPass.patchOutput(outPass as unknown as Parameters<CloakPass['patchOutput']>[0]); // Cloak-böjningen körs i OutputPass (inget eget helskärmspass)
    if (this.warpOn) { // Hypershift: Reality Warp (bara dev, &hyperwarp=1). En isolerad variant av utdatastegets shader: läskoordinaten förskjuts FÖRE den enda färgläsningen som redan görs
      // (ingen extra texturläsning, inget nytt pass). Utan parametern är shadern exakt den vanliga. Varianten kompileras vid utdatastegets första bildruta, alltså före gameplay.
      const om = (outPass as unknown as { material: THREE.ShaderMaterial; uniforms: Record<string, { value: unknown }> });
      const OLD = 'gl_FragColor = texture2D( tDiffuse, cuv );';
      if (!om.material.fragmentShader.includes(OLD)) throw new Error('Utdatastegets shader har ändrats: Reality Warp kan inte kopplas');
      om.uniforms.uHW = this.warpU; om.uniforms.uHWa = this.warpA;
      om.material.fragmentShader = om.material.fragmentShader.replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform vec4 uHW; uniform vec2 uHWa;').replace(OLD, `float hwRim = 0.0, hwShade = 0.0;
			if ( uHW.w > 0.001 ) {
				vec2 hr = ( vUv - uHW.xy ) * vec2( uHWa.x, 1.0 ); float hd = length( hr ); vec2 hn = hr / max( hd, 0.0001 );
				float hc = hn.x, hs = hn.y, ht = uHWa.y;
				float hwob = 0.5 * ( 4.0 * hc * hc * hc - 3.0 * hc ) * cos( ht * 5.0 ) + 0.35 * ( 2.0 * hc * hs ) + 0.25 * ( 1.0 - 8.0 * hc * hc * hs * hs ) * sin( ht * 7.0 + 1.0 );
				float he = hd - uHW.z * ( 1.0 + 0.06 * hwob );
				float hw = 0.014 + 0.035 * uHW.z;
				float x1 = he / hw, g1 = exp( - x1 * x1 );
				float x2 = ( he + hw * 3.4 ) / ( hw * 0.8 ), g2 = exp( - x2 * x2 );
				float x3 = ( he + hw * 6.4 ) / ( hw * 0.7 ), g3 = exp( - x3 * x3 );
				cuv -= hn * ( ( x1 * g1 + 0.45 * x2 * g2 + 0.25 * x3 * g3 ) * uHW.w * 0.05 ) / vec2( uHWa.x, 1.0 );
				float xr = he / ( hw * 0.2 ); hwRim = exp( - xr * xr ) * uHW.w;
				hwShade = ( g1 * smoothstep( 0.2, - 1.0, x1 ) * 0.3 + g2 * 0.1 ) * uHW.w;
			}
			gl_FragColor = texture2D( tDiffuse, cuv );
			gl_FragColor.rgb = gl_FragColor.rgb * ( 1.0 - hwShade ) + vec3( 0.55, 0.02, 0.06 ) * hwRim * 0.45;`);
      if (this.warpMode === '3' || this.warpMode === '4') { if (!om.material.fragmentShader.includes('* uHW.w * 0.05 )')) throw new Error('Reality Warp: amplituden hittades inte'); om.material.fragmentShader = om.material.fragmentShader.replace('* uHW.w * 0.05 )', '* uHW.w * 0.0625 )'); } // variant 3: bara amplituden, 0,05 × 1,25
      if (this.warpMode === '2' || this.warpMode === '3' || this.warpMode === '4') om.material.fragmentShader = om.material.fragmentShader.replace('float xr = he / ( hw * 0.2 ); hwRim = exp( - xr * xr ) * uHW.w;', '').replace(' + vec3( 0.55, 0.02, 0.06 ) * hwRim * 0.45', ''); // variant 2: konturen och dess beräkning stryks ur shadern, allt annat är identiskt
      om.material.needsUpdate = true;
    }
    this.composer.addPass(outPass);
    this.finish = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uVig: { value: 0.45 }, uCA: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uVig; uniform float uCA; varying vec2 vUv;
        void main() {
          vec2 d = vUv - 0.5;
          vec2 off = d * uCA; // färgkanalerna förskjuts utåt från mitten
          vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.composer.addPass(this.finish);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Läser utseendereglagen. Geometrin byggs bara om när rundningen ändras. */
  private updateLook(): void {
    if (this.roundKey !== TUNING.cubeRound) {
      this.roundKey = TUNING.cubeRound;
      const old = this.bodies.geometry;
      const geo = TUNING.cubeRound > 0 ? new RoundedBoxGeometry(1, 1, 1, 1, TUNING.cubeRound) : new THREE.BoxGeometry(1, 1, 1);
      this.bodies.geometry = this.glow.geometry = geo;
      old.dispose();
    }
    for (const m of this.mats) { m.roughness = 0.8 - 0.6 * TUNING.shine; m.metalness = 0.5 * TUNING.shine; }
    this.scene.environmentIntensity = TUNING.envLight * (GFX.reflections === 'scene' ? 1.7 : 1); // banans miljö är mörkare än det neutrala rummet: reflexerna lyfts så att metallen inte svartnar
    this.renderer.toneMappingExposure = TUNING.exposure;
  }

  private makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, capacity);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1)); // skapar färgbufferten
    m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.count = 0;
    this.scene.add(m);
    return m;
  }

  private resize(): void {
    this.applyPixelRatio(true);
  }

  /** Syns en punkt på banan i bild (med en liten marginal från skärmkanten)? Används för Hunters synliga förvarning. */
  isVisibleTheta(theta: number, frac = 0.92): boolean { return Math.abs(angleDiff(theta, this.camTheta)) < this.viewHalfArc * frac; }
  /** Halva synliga bågen runt kamerans mitt, i radianer (kameran står ett cylinderradie ut). */
  get viewHalfArc(): number {
    // vinkeln θ där en punkt på banan hamnar vid skärmkanten: R·sinθ / (D − R·cosθ) = h
    const h = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect, D = RADIUS + this.camDist;
    const k = (h * D) / (RADIUS * Math.hypot(1, h));
    return k < 1 ? Math.asin(k) - Math.atan(h) : Math.acos(RADIUS / D);
  }

  /** Kamerans avstånd. På smala skärmar (mobil stående) backar kameran så att man ser lika mycket i sidled som på en bred skärm. */
  private get camDist(): number {
    if (this.ramWorld) { // fast referensavstånd (bildförhållande 1672/800, FOV ur reglaget)
      const tv = Math.tan(THREE.MathUtils.degToRad(TUNING.camFov / 2)), ar = THREE.MathUtils.degToRad(TUNING.camArc);
      return Math.max(RADIUS * Math.cos(ar) + (RADIUS * Math.sin(ar)) / (tv * Renderer.REF_ASPECT) - RADIUS, (HEIGHT * 0.34) / tv);
    }
    // Avståndet räknas ut så att lika stor del av banan syns på alla skärmformat.
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const arc = THREE.MathUtils.degToRad(TUNING.camArc);
    const asp = this.ramFull ? Math.min(this.camera.aspect, 16 / 9) : this.camera.aspect;
    const byArc = RADIUS * Math.cos(arc) + (RADIUS * Math.sin(arc)) / (tanV * asp) - RADIUS;
    const byHeight = (HEIGHT * 0.34) / tanV; // men aldrig så nära att för lite av höjden syns
    const phone = IS_MOBILE && this.camera.aspect >= 1.3 ? TUNING.camMobile : 1; // bara liggande telefon
    return Math.max(byArc, byHeight) * phone;
  }

  /** Ljusblixt från en explosion vid (theta,y). Summeras och kapas så kedjor inte bränner ut bilden. */
  addExplosionLight(theta: number, y: number, power: number, color = 0xffa050): void {
    this.boomLight.color.set(color);
    localToWorld(theta, y, 1, 0, 0, 4, this.tmp);
    this.boomLight.position.set(this.tmp[0], this.tmp[1], this.tmp[2]);
    this.boomLight.intensity = Math.min(30, this.boomLight.intensity + power);
  }

  /** Träffblixt vid (theta,y) när en fiende dör: en het blixt, svagt färgad efter banan (level 1–4), eller grön för jägaren. */
  addBlast(theta: number, y: number, size: number, level: number, green = false): void {
    if (this.blasts.length >= BLASTS) this.blasts.shift();
    localToWorld(theta, y, 1, 0, 0, 2, this.tmp);
    const t = green ? [0.25, 1, 0.3] : BLAST_TINT[Math.min(BLAST_TINT.length, Math.max(1, level)) - 1];
    this.blasts.push({ x: this.tmp[0], y: this.tmp[1], z: this.tmp[2], age: 0, size, r: t[0], g: t[1], b: t[2] });
  }

  /** Skriver blixtarna för den här bildrutan (kamerariktade) och tar bort de som är klara. */
  private updateBlasts(dt: number, e: ArrayLike<number>): void {
    const fm = this.blastFlash.instanceMatrix.array as Float32Array, fc = this.blastFlash.instanceColor!.array as Float32Array;
    for (const b of this.blasts) b.age += dt;
    this.blasts = this.blasts.filter((b) => b.age < BLAST_FLASH_LIFE);
    let nf = 0;
    const put = (m: Float32Array, c: Float32Array, i: number, b: { x: number; y: number; z: number }, s: number, r: number, g: number, bl: number): void => {
      const o = i * 16;
      m[o] = e[0] * s; m[o + 1] = e[1] * s; m[o + 2] = e[2] * s; m[o + 3] = 0;
      m[o + 4] = e[4] * s; m[o + 5] = e[5] * s; m[o + 6] = e[6] * s; m[o + 7] = 0;
      m[o + 8] = e[8]; m[o + 9] = e[9]; m[o + 10] = e[10]; m[o + 11] = 0;
      m[o + 12] = b.x; m[o + 13] = b.y; m[o + 14] = b.z; m[o + 15] = 1;
      c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = bl;
    };
    for (const b of this.blasts) {
      const tf = b.age / BLAST_FLASH_LIFE;
      if (tf < 1) { const k = (1 - tf) * (1 - tf) * 3.2; put(fm, fc, nf++, b, b.size * (0.55 + 0.6 * tf), (0.65 + 0.35 * b.r) * k, (0.65 + 0.35 * b.g) * k, (0.65 + 0.35 * b.b) * k); } // het, nästan vit blixt som snabbt tonar bort
    }
    this.blastFlash.count = nf;
    this.blastFlash.instanceMatrix.needsUpdate = true; this.blastFlash.instanceColor!.needsUpdate = true;
  }

  /** Lägger skärmskakning. 0..1, summeras och kapas vid 1. */
  /** En kort ljusblå blixt över bilden när du väjer i sista ögonblicket (slow motion börjar). Ren CSS-animation. */
  flashFocus(): void {
    this.focusFlashEl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 0 }], { duration: 520, easing: 'ease-out' });
  }

  /** En kort röd blixt i skärmkanten (när du dör). Ren CSS-animation, ingen kostnad per bildruta. */
  flashEdge(): void {
    this.edgeFlashEl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
  }

  /**
   * Vilken av de två kanonerna (1 = den första) som syns högst i bilden. Dels lutningen (höjdskillnad), dels perspektivet:
   * kameran står i banans mitthöjd, så över den ser man den närmaste kanonen högre och under den lägre. Det extra avståndet
   * läggs åt samma håll, så det hjälper både högt och lågt i bilden.
   */
  gunSepDir(y: number, upDiff: number, outDiff: number): 1 | -1 {
    return upDiff + (outDiff * (y - this.camY)) / Math.max(1, this.camDist) >= 0 ? 1 : -1;
  }

  private recoil = 0; // skeppet nuddas bakåt av varje skott (bara i bilden)

  /** Rekyl: ett litet ryck bakåt, som klingar av på en tiondels sekund. */
  kick(): void { this.recoil = Math.min(0.5, this.recoil + 0.25); }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** Testläge (bara dev, &ram=16x9): spelytan är en centrerad 16:9-yta i fönstret, så kamerans bildförhållande aldrig blir bredare än 16:9 (samma inramning som helskärm 1920x1080). Standard: hela fönstret. */
  private readonly frame169 = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('ram') === '16x9';
  /** Testläge (bara dev, &ram=fullbredd): canvasen fyller hela fönstret och kamerans verkliga bildförhållande behålls, men kameraavståndet räknas med högst 16:9, så skeppets storlek och ringvägens läge är som i helskärm 1920x1080 och bredare fönster ser mer arena i sidled. */
  /** Testläge (standard på PC; i dev &ram=gammal ger tidigare kamera): referens = det ursprungliga fönsterläget (bildförhållande 1672/800). Kameraavståndet och det horisontella synfältet är fasta som i referensen; det vertikala FOV räknas ur spelytans verkliga bildförhållande, så hela världen behåller samma storlek relativt bildens bredd i alla fönsterformer. */
  private readonly ramWorld = !IS_MOBILE && (!import.meta.env.DEV || typeof location === 'undefined' || [null, 'worldscale'].includes(new URLSearchParams(location.search).get('ram'))); // standard på PC; mobil oförändrad. Jämförelselägen i dev: &ram=gammal (tidigare kamera), kant, fullbredd, 16x9
  private static readonly REF_ASPECT = 1672 / 800;
  private readonly ramFull = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('ram') === 'fullbredd';
  private frameRect(): { x: number; y: number; w: number; h: number } {
    const W = window.innerWidth, H = window.innerHeight;
    if (!this.frame169) return { x: 0, y: 0, w: W, h: H };
    const w = Math.min(W, Math.floor((H * 16) / 9)), h = Math.min(H, Math.floor((W * 9) / 16));
    return { x: Math.floor((W - w) / 2), y: Math.floor((H - h) / 2), w, h };
  }

  private applyPixelRatio(force: boolean, level = 1): void {
    let pr = Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2); // telefoner har ofta 3x: det är för tungt genom bloom
    if (level < 0.6) pr = Math.min(pr, 1);
    if (level < 0.4) pr = Math.min(pr, IS_MOBILE ? 0.75 : 0.8); // dator får lite mer, så att planet inte blir så grynigt
    if (GFX.renderScale !== null) pr = Math.min((window.devicePixelRatio || 1) * GFX.renderScale, GFX.maxPixelRatio); // fast profil: renderingsskala gånger skärmens pixeltäthet, inga adaptiva sänkningar
    const fr = this.frameRect(), w = fr.w, h = fr.h;
    const key = `${window.innerWidth}x${window.innerHeight}@${pr}`;
    if (!force && key === this.pixelKey) return;
    this.pixelKey = key;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    if (this.frame169) { const st = this.renderer.domElement.style; st.position = 'fixed'; st.left = fr.x + 'px'; st.top = fr.y + 'px'; st.width = w + 'px'; st.height = h + 'px'; }
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // --- matriser ---------------------------------------------------------------------------

  /** Kub som följer cylindern (roterad så att den ligger längs banan). */
  private writeBody(i: number, x: number, y: number, z: number, k: number, theta: number, r: number, g: number, b: number, mesh = this.bodies): void {
    const c = Math.cos(theta) * k, s = Math.sin(theta) * k;
    const m = mesh.instanceMatrix.array as Float32Array;
    const o = i * 16;
    m[o] = c; m[o + 1] = 0; m[o + 2] = -s; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = k; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const col = mesh.instanceColor!.array as Float32Array;
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }

  /** Skeppet: matta kuber till bodies, självlysande (E, A, C) till glow-meshen. Returnerar nya antalet kroppar. */
  private writeShip(n: number, theta: number, y: number, facing: number, pitch: number, roll: number): number {
    const unit = modelUnit(), size = cube();
    const s = Math.sin(theta), c = Math.cos(theta);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // Kubernas orientering: rullning runt längdaxeln, sedan lutning i banans plan. Spegling (facing = -1)
    // gäller bara positionerna, så kuberna själva förblir vanliga rotationer.
    const a = facing * pitch, ca = Math.cos(a), sa = Math.sin(a);
    // axlarna i (T, U, N)-basen: x -> (ca, sa, 0), y -> (-sa*cr, ca*cr, sr), z -> (sa*sr, -ca*sr, cr)
    const toWorld = (v: number[]) => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
    const wx = toWorld([ca, sa, 0]), wy = toWorld([-sa * cr, ca * cr, sr]), wz = toWorld([sa * sr, -ca * sr, cr]);
    const bx = RADIUS * s, bz = RADIUS * c; // skeppets mittpunkt på cylindern
    let g = 0;
    for (const v of this.shipDef.model) {
      // modellpunkt -> rullning runt längdaxeln -> lutning av nosen -> världen
      const y1 = (v.dy * cr - v.dz * sr) * unit, z1 = (v.dy * sr + v.dz * cr) * unit, x1 = v.dx * unit;
      const x2 = x1 * cp - y1 * sp, y2 = x1 * sp + y1 * cp;
      const mesh = v.glow ? this.glow : this.bodies;
      const i = v.glow ? g++ : n++;
      this.writeRotated(mesh, i, bx + facing * x2 * c + z1 * s, y + y2, bz - facing * x2 * s + z1 * c, size, wx, wy, wz, v.r, v.g, v.b);
    }
    this.setGlow(g);
    return n;
  }

  private saves = 0;
  private slowDodge = false;
  private landedAt = -1;

  /** Efter en väjning i slow motion sjunker planet igenom lite, studsar mjukt tillbaka och vaggar till. Bara i bilden. */
  private landing(ship: Game['ship']): { y: number; nose: number; roll: number } {
    const now = performance.now() / 1000; // egen klocka: skakningen ska vara rapp även om spelet går segt
    if (ship.saves !== this.saves) { this.saves = ship.saves; this.slowDodge = true; }
    if (this.slowDodge && ship.dodgeLeft <= 0) { if (this.shipModel === 'klinga') { this.slowDodge = false; return { y: 0, nose: 0, roll: 0 }; } // Phantom: inget hopp
      this.slowDodge = false;
      if (ship.alive) this.landedAt = now;
    }
    const t = now - this.landedAt;
    if (this.landedAt < 0 || t > LAND_TIME) return { y: 0, nose: 0, roll: 0 };
    // en dämpad fjäder: ett tydligt nedslag, en mindre studs och sedan stilla
    const fade = Math.exp(-t * 3.5) * (1 - t / LAND_TIME);
    return { y: -Math.sin(t * 9) * 0.39 * fade, nose: -Math.sin(t * 9) * 0.044 * fade, roll: Math.sin(t * 7) * 0.061 * fade };
  }

  private shipLoadId = 0;

  /** Byter skeppsmodell (valet i startmenyn): tar bort det gamla skeppet och laddar det nya. */
  setShipModel(id: ShipModelId): void {
    if (id === this.shipModel) return;
    this.shipModel = id;
    if (this.shipMesh) this.scene.remove(this.shipMesh);
    this.shipMesh = null; this.jets = null;
    this.loadShip();
  }

  /**
   * Phantoms osynlighet (se cloak.ts). elapsed = sekunder sedan Shift (-1 = inte osynlig). Förloppen som i Predator-filmen:
   * blå glödfläckar sprider sig och skeppet försvinner bit för bit till glas; vid slutet sprider de sig över glaset och skeppet kommer tillbaka bit för bit.
   * Går ett skott förbi nära (spelet ger då slow motion) spelas hela förloppet: fläckar, kamouflaget krånglar, skeppet syns helt en kort stund och försvinner igen.
   */
  private cloakShift(elapsed: number, saves: number): void {
    const q = (window as unknown as { __cloakTest?: string }).__cloakTest ?? new URLSearchParams(window.location.search).get('cloak'); // test: ?cloak=osynlig | hide:0.45 | show:0.45 | slow:1.2 (fast tid i förloppet, för skärmbilder)
    const [mode, tv] = q ? q.split(':') : ['', ''], tt = Number(tv) || 0;
    const now = performance.now() / 1000; // egen klocka: förloppet vid slow motion följer verklig tid, inte spelets sänkta
    const dt = Math.min(0.1, now - this.cloakNow); this.cloakNow = now;
    if (saves !== this.cloakSaves) { this.cloakSaves = saves; if (elapsed >= 0) this.glitchT = 0; }
    if (this.glitchT >= 0) { this.glitchT += dt; if (this.glitchT > CLOAK_SEQ || elapsed < 0) this.glitchT = -1; }
    let S = 0, C = 0; // S = hur långt de blå fläckarna spridit sig, C = hur mycket av skeppet som blivit glas
    const remaining = CLOAK_TIME - elapsed;
    if (mode === 'osynlig') { C = 1; }
    else if (mode === 'hide') { [S, C] = cloakHide(tt); }
    else if (mode === 'show') { [S, C] = cloakShow(tt); }
    else if (mode === 'slow') { [S, C] = cloakSeq(tt, now); }
    else if (elapsed >= 0) {
      if (this.glitchT >= 0) [S, C] = cloakSeq(this.glitchT, now);
      else if (elapsed < CLOAK_FADE) [S, C] = cloakHide(elapsed);
      else if (remaining < CLOAK_FADE) [S, C] = cloakShow(CLOAK_FADE - remaining);
      else C = 1;
    }
    phantomCloak.uCloak.value = C; phantomCloak.uSpread.value = S;
    const p = this.cloakPass;
    p.trans = 4 * C * (1 - C); p.time = now;
    p.enabled = (C > 0.003 || S > 0.003) && !this.test.bloom; p.setStrength(p.enabled);
    if (this.jets) this.jets.group.visible = C < 0.5; // inget motorsken på ett osynligt skepp
    this.updateBolts(S, now, dt);
    this.zoomTarget = mode === 'slow' ? 1 : 0; // testläget ?cloak=slow:t zoomar också
  }

  /** De elektriska slingorna: BOLT_CLUSTERS klungor som kryper längs skrovet; varje klunga byter form och plats BOLT_HZ gånger i sekunden. S = hur långt förloppet kommit (0 = inga). */
  private updateBolts(S: number, now: number, dt: number): void {
    this.boltT -= dt;
    const len = this.shipDef.length * this.shipMeshUnit, power = sm01(0.02, 0.3, S);
    const active = Math.ceil(S * BOLT_CLUSTERS - 0.001);
    const redo = this.boltT <= 0;
    if (redo) this.boltT = 1 / BOLT_HZ;
    this.bolts.forEach((sp, i) => {
      const k = Math.floor(i / BOLTS_PER), on = k < active && power > 0;
      sp.visible = on;
      if (!on) return;
      const m = sp.material as THREE.SpriteMaterial;
      if (redo) { // ny form, ny plats i klungan, nytt läge
        const cx = Math.sin(now * 0.7 + k * 1.9) * 0.32 * len, cz = Math.sin(now * 0.9 + k * 2.3) * 0.2 * len, cy = 0.03 * len;
        sp.position.set(cx + (Math.random() - 0.5) * 0.14 * len, cy + (Math.random() - 0.5) * 0.05 * len, cz + (Math.random() - 0.5) * 0.1 * len);
        sp.scale.setScalar(len * (0.13 + 0.1 * Math.random()));
        m.rotation = Math.random() * Math.PI * 2;
        const v = Math.floor(Math.random() * BOLT_VARIANTS);
        m.map!.offset.set(v / BOLT_VARIANTS, 0);
        m.userData.base = Math.random() < 0.2 ? 0 : 0.7 + 0.3 * Math.random(); // några slocknar
      }
      m.opacity = (m.userData.base ?? 1) * power;
      m.color.setScalar(1.7); // över 1: bloom tar den vita kärnan och det blå skenet
    });
  }

  private wraithMats: THREE.MeshStandardMaterial[] = [];
  // --- High och Ultra (graphics.ts: reflections, lighting, post, shadows): inget av detta skapas i Auto, Low eller Medium ---
  private levelKind: 'stad' | 'oken' | 'is' | 'lava' = 'stad';
  private sceneEnvs: Record<string, THREE.Texture> = {}; private baseEnv: THREE.Texture | null = null; private premHemi: THREE.HemisphereLight | null = null; private premRim: THREE.DirectionalLight | null = null; private anisoT = 0;
  /** Miljöreflexer som motsvarar banan (i stället för det neutrala rummet): en statisk miljö per bana, byggd en gång med samma teknik som studiomiljön. Ingen reflektionskamera. */
  private sceneEnv(kind: 'stad' | 'oken' | 'is' | 'lava'): THREE.Texture {
    if (this.sceneEnvs[kind]) return this.sceneEnvs[kind];
    const P: Record<string, { bg: number; panels: [number, number, number, number, number, number, number][] }> = { // bredd, höjd, färg, styrka, x, y, z
      stad: { bg: 0x05030c, panels: [[40, 3, 0xc030d0, 2.4, 0, -1, -16], [40, 3, 0x20d8e8, 1.8, 0, -1, 16], [3, 40, 0xc030d0, 1.6, -16, -1, 0], [3, 40, 0x20d8e8, 1.6, 16, -1, 0], [10, 4, 0xcfd8ff, 2.6, -7, 11, 5], [22, 22, 0x3a1466, 0.7, 0, 16, 0], [26, 26, 0x1a0c30, 0.5, 0, -14, 0], [3, 2, 0xffc890, 2.0, 9, 3, -12]] },
      oken: { bg: 0x1c0c08, panels: [[9, 6, 0xffa050, 5.0, -14, 3, -9], [40, 5, 0xc85a30, 1.4, 0, 0, 16], [26, 26, 0x6a3a70, 0.8, 0, 16, 0], [26, 26, 0xb06a3a, 1.0, 0, -14, 0]] },
      is: { bg: 0x04101e, panels: [[9, 6, 0xcfe6ff, 4.2, -14, 3, -9], [36, 4, 0x40e0c0, 1.3, 0, 6, 16], [26, 26, 0x284a80, 0.8, 0, 16, 0], [26, 26, 0xb8d8f0, 1.1, 0, -14, 0]] },
      lava: { bg: 0x040101, panels: [[26, 26, 0xff5a18, 2.4, 0, -14, 0], [8, 5, 0xff8040, 2.2, -14, 2, -9], [40, 3, 0xa02008, 1.2, 0, -2, 16], [22, 22, 0x1a0806, 0.5, 0, 16, 0]] },
    };
    const sc = new THREE.Scene(); sc.background = new THREE.Color(P[kind].bg);
    for (const [w, h, c, i, x, y, z] of P[kind].panels) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); }
    const pm = new THREE.PMREMGenerator(this.renderer), t = pm.fromScene(sc, 0.05).texture; pm.dispose();
    sc.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.geometry.dispose(); (me.material as THREE.Material).dispose(); } });
    return (this.sceneEnvs[kind] = t);
  }
  /** Provlägets miljö och extra ljus för banan: himmelsljus (uppifrån och studs från marken) och ett kantljus mot solen. Anropas vid start och banbyte. */
  private premiumLevel(kind: 'stad' | 'oken' | 'is' | 'lava'): void {
    if (GFX.reflections === 'scene') { this.baseEnv = this.baseEnv ?? this.scene.environment; this.scene.environment = this.sceneEnv(kind); }
    if (GFX.lighting === 'local') {
      if (!this.premHemi) { this.premHemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.55); this.premRim = new THREE.DirectionalLight(0xffffff, 0.9); this.scene.add(this.premHemi, this.premRim); }
      const c = { stad: [0x6a4ac8, 0x501a70, 0x40e0ff], oken: [0x9a70b0, 0xc07040, 0xff8a50], is: [0x7fb0ff, 0xc8e4ff, 0x60ffd8], lava: [0x301008, 0xff4a10, 0xff7030] }[kind];
      this.premHemi.color.set(c[0]); this.premHemi.groundColor.set(c[1]); this.premRim!.color.set(c[2]); this.premRim!.position.set(4, 2.5, -5); // snett bakifrån, mitt emot solen
    }
  }
  private studioEnv: THREE.Texture | null = null; // Mark II: statisk studiomiljö, PMREM skapas en gång (lat) och återanvänds
  private makeStudioEnv(): THREE.Texture {
    // Mörkt rum med några stora, mjuka ljuspaneler (nyckel uppe till vänster, svag kant bakom, kall remsa under): framhäver kanter och former utan vita fläckar.
    const sc = new THREE.Scene(); sc.background = new THREE.Color(0x07080c);
    const panel = (w: number, h: number, c: number, i: number, x: number, y: number, z: number): void => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m);
    };
    panel(14, 5, 0xdfe6f5, 3.2, -8, 9, 6); // nyckel
    panel(3, 14, 0xb8c4e0, 1.6, 12, 2, -4); // kantljus bakom
    panel(16, 3, 0x6fe9ff, 1.1, 0, -9, 3); // kall remsa under
    panel(10, 4, 0x8a6bd8, 0.9, 6, 6, -10); // svag lila
    const pm = new THREE.PMREMGenerator(this.renderer); const t = pm.fromScene(sc, 0.06).texture; pm.dispose();
    sc.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.geometry.dispose(); (me.material as THREE.Material).dispose(); } });
    return t;
  }
  private mkSigYaw = 0; private mkSigPitch = 0; private mkAccH = 0; private mkAccY = 0; private mkFwdPrev = 0; private mkVyPrev = 0; // Alien Flight Signature (visuell motrotation)
  private pivVel = 0; // Gravity Pivot: vändningens hastighet (fjäder)
  private pivOn(): boolean { return this.markii; } // Mark II: Gravity Pivot (enda animationsprofilen; skrovets rotation är fristående från färdriktningen, bara bild)
  /** Vändningens vinkelkurva 0..1: standard (smooth 0,15–0,85) eller Mark II:s mjukare kurva (blandning av smoothstep och smootherstep över hela vändningen). */
  private yawCurve(p: number): number {
    if (!this.pivOn()) return smooth(0.15, 0.85, p);
    return p; // Gravity Pivot: fjädern ger redan mjuk start och slut
  }
  private mkTiltNow = 15; // Mark II: jämnad visuell lutning i grader (före spegling åt höger/vänster)
  /** Systems Activation (startsekvensen): samma energivåg över skrovet som när Overdrive aktiveras (1,2 s, samma shader och styrka), utan att Overdrive startas. */
  systemsPulse(): void { this.zapT = 1.2; }
  private zapU = { value: 0 }; private zapTU = { value: 0 }; private zapT = 0; private burstPrev = false; private coreG = { value: 0 }; private noseG = { value: 1 }; private noseU = { value: 0 }; private chanU = { value: 1 }; private coreU = { value: 0 }; // Mark II: emissive-multiplikator för alla energikanaler (1 = oförändrat) och extra för kärnorna (maskerat)
  private markii = false; // Phantom = Mark II (standard)
  private wraithOn = false; // dev: Phantom Wraith visas (?wraith); lutningen följer reglaget varje bildruta
  private loadShip(): void {
    const loadId = ++this.shipLoadId; // ett äldre skepp som laddar klart efter ett byte ska inte läggas in
    if (import.meta.env.DEV) {
      this.hyperFx = null;
      this.hyperSurfaceOn = false;
      this.hyperSurface.value.set(0, 0, 0);
    }
    this.shipMeshUnit = modelUnit();
    const length = this.shipDef.length * this.shipMeshUnit; // samma längd som voxelskeppet
    const markii = this.shipModel === 'klinga'; // Phantom är Mark II (standard, ingen parameter)
    const wraith = markii; // delar materialvägen (PBR + Cloak-skugga) med Mark II
    this.markii = markii;
    this.wraithOn = wraith; this.wraithMats.length = 0; this.odSwap.length = 0; this.odSwapOn = false; this.odWarm = 0;
    const def = markii ? { ...SHIP_MODELS.klinga, tilt: TUNING.mkTilt } : SHIP_MODELS[this.shipModel];
    loadShipModel(import.meta.env.BASE_URL + 'models/' + def.file, length, THREE.MathUtils.degToRad(def.tilt ?? 0), def.rot).then((g) => {
      if (loadId !== this.shipLoadId) return;
      g.matrixAutoUpdate = false;
      const surfaceMode = hyperHud.enabled && markii
        ? ((import.meta.env.DEV ? new URLSearchParams(window.location.search).get('hyperfx') : null) ?? '4') : null; // ordinarie: '4' Surface Light. Bara dev: &hyperfx=0–3 tidigare varianter
      const surfaceHyper = surfaceMode === '3' || surfaceMode === '4';
      this.hyperSurfaceOn = surfaceHyper;
      this.hyperSurfaceShort = surfaceMode === '4';
      if (wraith) g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && m.isMeshStandardMaterial) { const od = this.markii && this.odPulseOn ? m.clone() : null; /* Overdrive: eget material med pulsens shader, används bara medan pulsen syns; i vila ritas skrovet med exakt den ursprungliga shadern */ glowWraith(m); const mask = this.markii ? buildCoreMask((o as THREE.Mesh).geometry) : null; if (mask) coreMaterial(m, mask, this.chanU, this.coreU, this.noseU, this.coreG, this.noseG, this.zapU, this.zapTU, surfaceHyper ? this.hyperSurface : undefined, surfaceMode === '4'); if (od && mask) { glowWraith(od); coreMaterial(od, mask, this.chanU, this.coreU, this.noseU, this.coreG, this.noseG, this.zapU, this.zapTU, surfaceHyper ? this.hyperSurface : undefined, surfaceMode === '4', this.odPulse, this.odPulseMode === '4' ? 4 : this.odPulseMode === '3' ? 3 : this.odPulseMode === '2' ? 2 : 1, this.odFlow); this.wraithMats.push(od); this.odSwap.push({ mesh: o as THREE.Mesh, rest: m, od }); } this.wraithMats.push(m); const aniso = this.renderer.capabilities.getMaxAnisotropy(); for (const t of [m.map, m.normalMap, m.metalnessMap, m.emissiveMap]) if (t) { t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; } } }); // dev: full anisotropi och mipmaps på Wraith-texturerna
      else if (def.neon) g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && m.isMeshStandardMaterial) glowNeon(m, this.neonBoost, this.chargeGlow); });
      hideLines(g); // före motorlågorna, som är genomskinliga
      if (def.magenta || wraith) g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.layers.enable(CLOAK_LAYER); }); // skeppets delar finns även i böjningslagret
      this.bolts = [];
      if (def.magenta || wraith) {
        const atlas = makeBoltAtlas();
        for (let i = 0; i < BOLT_CLUSTERS * BOLTS_PER; i++) {
          const tex = atlas.clone(); tex.needsUpdate = true; // egen utsnittsruta per yta
          tex.repeat.set(1 / BOLT_VARIANTS, 1);
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }));
          sp.visible = false; sp.frustumCulled = false; sp.renderOrder = 5;
          g.add(sp);
          this.bolts.push(sp);
        }
      }
      this.shipMesh = g;
      this.jets = new JetFlames(this.shipDef.length * this.shipMeshUnit, def.engineSide, { y: def.engineY, blue: def.blue, size: def.flameSize, energy: wraith ? false : def.energy, purple: wraith && !markii, teal: markii, tilt: THREE.MathUtils.degToRad(def.tilt ?? 0) });
      g.add(this.jets.group);
      if (import.meta.env.DEV && hyperHud.enabled && markii && !surfaceHyper) { this.hyperFx = makeHypershiftFx(this.shipDef.length * this.shipMeshUnit, ((v) => (v === '0' ? 0 : v === '1' ? 1 : 2))(new URLSearchParams(window.location.search).get('hyperfx'))); /* A/B: &hyperfx=0 = filamentvarianten, &hyperfx=1 = första Liquid Plasma, annars den förädlade */ g.add(this.hyperFx.field); }
      if (def.magenta || wraith) this.cloakWarm = 3; // Stealths maskshader kompilerades annars först vid första aktiveringen (en bildruta på 250–300 ms)
      if (this.odSwap.length) { this.odWarm = 3; this.odSwapOn = true; for (const p of this.odSwap) p.mesh.material = p.od; } // förvärmning: skeppets tre första ritade bildrutor (bakom laddningen/entrén) ritas med Overdrive-materialet med nollställd puls (ser exakt ut som viloläget), så att just den shadervariant som används i spel kompileras och texturerna laddas upp före första aktiveringen
      this.scene.add(g);
    }).catch((e) => console.warn('Skeppsmodellen gick inte att ladda, använder voxelskeppet', e));
  }

  /** Bana 1:s boss, tefatet (boss1ufo.glb). Lamporna och energikällan styrs via bossFx (se boss1ufo.ts). */
  private loadBoss(): void {
    new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'models/boss1ufo.glb').then((gltf) => {
      const fx = prepareBoss1Ufo(gltf.scene, this.scene.environment, TUNING.boss1Env, this.renderer.capabilities.getMaxAnisotropy());
      const g = new THREE.Group();
      g.add(gltf.scene);
      // energikällan under: ett mjukt blått sken (additiv sprite) som följer pulsen, så att den lyser utanför själva skivan
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, 'rgba(230,248,255,1)'], [0.1, 'rgba(140,210,255,0.9)'], [0.3, 'rgba(50,120,255,0.3)'], [1, 'rgba(10,40,200,0)']]), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
      core.position.set(0, BOSS1_MODEL.bottom - 0.015, 0);
      g.add(core);
      hideLines(g);
      g.visible = false;
      g.rotation.order = 'YXZ';
      this.scene.add(g);
      this.bossMesh = g; this.bossInner = gltf.scene; this.bossFx = fx; this.bossCore = core;
      gltf.scene.traverse((o) => { const mm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mm && mm.isMeshStandardMaterial) this.bossMats.push(mm); });
    }).catch((e) => console.warn('Bossmodellen gick inte att ladda', e));
  }

  /** +1 om rörelse i +theta går åt höger på skärmen, annars -1 (för lutning och lampsignaler). */
  private bossScreenDir(theta: number, at: THREE.Vector3): number {
    const fx = at.x - this.camera.position.x, fz = at.z - this.camera.position.z; // kamerans blickriktning i planet
    return Math.cos(theta) * -fz + -Math.sin(theta) * fx >= 0 ? 1 : -1; // tangent · höger, med höger = (-fz, fx)
  }

  /** Placerar bossen på banan, vänd mot kameran. Storlek: TUNING.boss1Size (diameter). */
  private placeBoss(boss: Boss, level: number, dt: number, game: Game): void {
    const g = this.bossMesh, fx = this.bossFx;
    if (!g || !fx) return;
    const ent = level === 1 && boss.active && boss.enter > 0 && game.entranceOn; // bana 1:s filmiska entré (boss1entrance.ts): ingen revöppning, bossen kommer ovanifrån
    const et = ent ? game.entr.t : 0;
    // Ut ur revan: först en mörk, liten gestalt långt inne, sedan glider den fram i full storlek.
    const p = 1 - boss.enter / ENTER_TIME;
    const t = Math.min(1, Math.max(0, (p - 0.45) / 0.55));
    const out = t * t * (3 - 2 * t);
    g.visible = level === 1 && boss.active && (ent ? et > 0 && this.warmed === 3 : out > 0); // under entrén visas den först när dess shaders är klara (annars hackar första bilden)
    if (!g.visible) return;
    // Hyperspeed Ambush: på cylinderns bortre sida (utanför den synliga bågen) döljs tefatet, och bara ljusstrimmans komet syns (läget är det riktiga; det är bara utseendet)
    const amb = level === 1 && boss.active && boss.ambush, ambMoving = amb && boss.ambushPhase >= PH_SURGE && boss.ambushPhase <= PH_BRAKE;
    if (ambMoving && Math.abs(angleDiff(boss.theta, this.camTheta)) > this.viewHalfArc + 0.05) { g.visible = false; return; }
    const size = bossShape().size;
    const theta = boss.theta, y = boss.y;
    // samma plan som ditt skepp: framför linjerna, med dem i bakgrunden
    const useBrain = level === 1 && TUNING.boss1Brain > 0 && (boss.enter <= 0 || ent);
    g.position.set(RADIUS * Math.sin(theta), y + (useBrain ? boss.bob : 0), RADIUS * Math.cos(theta)); // svävningen är bara utseende (träffytan följer boss.y)
    // under entrén kommer den bakifrån längs siktlinjen, så att den hela tiden sitter mitt i revan
    const away = g.position.distanceTo(this.camera.position);
    if (!ent) g.position.sub(this.camera.position).multiplyScalar((away + (1 - out) * 9) / away).add(this.camera.position);
    // Tefatet vänds inte mot spelaren: det vetter mot kameran, lutar (undersidan syns) och snurrar långsamt runt sin egen axel. En liten stamp och krängning ger tyngd.
    const cam = this.camera.position, camA = Math.atan2(cam.x - g.position.x, cam.z - g.position.z), sw = boss.swayT;
    const brain = level === 1 && TUNING.boss1Brain > 0 && (boss.enter <= 0 || ent); // hjärnan styr lutningen: bank i sidled, pitch med höjdfarten (grundlutningen oförändrad)
    g.rotation.set((TUNING.boss1Tilt * Math.PI) / 180 + 0.012 * Math.sin((sw * Math.PI * 2) / 9 + 1) + (brain ? boss.pitch : 0), camA + (brain ? boss.yaw * this.bossScreenDir(boss.theta, g.position) : 0), 0.018 * Math.sin((sw * Math.PI * 2) / 11) + (brain ? -boss.bank * this.bossScreenDir(boss.theta, g.position) : 0));
    g.scale.setScalar((size / BOSS1_MODEL.diameter) * (ent ? 1 : 0.2 + 0.8 * out));
    if (ambMoving) { const k = speedLevel(boss.velT, TUNING.boss1AmbushV); g.scale.x *= 1 + 0.9 * k; g.scale.y *= 1 - 0.08 * k; } // sträckningen är bara visuell: träffytan och modellen ändras inte
    this.bossSpin += (dt * TUNING.boss1Spin * (brain ? boss.spin : 1) * Math.PI) / 180;
    if (this.bossInner) this.bossInner.rotation.y = this.bossSpin;
    const eb = 1 + 1.6 * envBoost(ent ? et : this.wave && this.wave.clock >= 0 ? WAVE_START + this.wave.clock : 0); // skrovets reflexer förstärks kort vid vågen (bara tefatets egna material) och är sedan tillbaka
    for (const mm of this.bossMats) { mm.envMapIntensity = TUNING.boss1Env * eb; mm.roughness = TUNING.boss1Rough; mm.normalScale.setScalar(TUNING.boss1Normal); }
    // lampor och energikälla: standardmönstret (boss1ufo.ts) tills bossens AI styr dem. Före varje skottring laddar de.
    const charge = boss.enter <= 0 && boss.ringTimer < RING_CHARGE ? 1 - boss.ringTimer / RING_CHARGE : 0;
    idlePattern(fx, { time: this.time, out: boss.enter > 0 ? (ent ? 1 : out) : 1, rage: boss.rage, phase: level === 1 ? boss.phase : undefined, hit: boss.flash > 0 && Math.floor(this.time * 30) % 2 === 0, charge });
    if (level === 1 && TUNING.boss1Brain > 0 && boss.enter <= 0) movementSignals(fx, LAMP_ANGLES, boss.mode, boss.velT, this.bossSpin, this.bossScreenDir(boss.theta, g.position), charge, this.time, boss.tell, boss.tellDir);
    if (ent) { // entréns program tar lamporna och kärnan, och lämnar mjukt över till vanliga mönstret mot slutet
      const w = programWeight(et);
      for (let i = 0; i < fx.lamps.length; i++) fx.lamps[i] += (lampLevel(et, i, fx.lamps.length) - fx.lamps[i]) * w;
      fx.core += (coreLevel(et) - fx.core) * w;
    }
    if (amb) ambushSignals(fx, LAMP_ANGLES, boss.ambushPhase, boss.ambushT, this.time);
    if (level === 1 && boss.active && boss.tractor) tractorSignals(fx, LAMP_ANGLES, boss.tractorCharge, boss.tractorPull, this.time);
    if (level === 1 && boss.active && boss.plasma) plasmaSignals(fx, LAMP_ANGLES, boss.plasmaCharge, boss.plasmaBeam, this.time);
    if (level === 1 && boss.active && boss.burst) burstSignals(fx, LAMP_ANGLES, boss.burstCharge, this.time);
    if (level === 1 && boss.active && boss.repulsor) repulsorSignals(fx, LAMP_ANGLES, boss.repulsorCharge, this.time);
    if (level === 1 && boss.active && boss.shield && boss.shieldPhase === SH_WARN) repulsorSignals(fx, LAMP_ANGLES, boss.shieldLevel, this.time); // lamporna pulserar i takt under förvarningen
    if (level === 1 && boss.active && boss.enter <= 0 && (boss.phase > 0 || boss.phaseT < PHASE_FLASH_T)) phaseSignals(fx, boss.phase, boss.phaseT, this.time, boss.ambush || boss.tractor || boss.plasma || boss.burst || boss.repulsor || (boss.shield && boss.shieldPhase === SH_WARN)); // bossfaserna: starkare färg, instabil kärna och blinkande lampor (inte under en attackvarning), blixt vid fasbyte
    fx.apply(TUNING.boss1Glow);
    if (this.bossCore) {
      const sm = this.bossCore.material as THREE.SpriteMaterial;
      sm.opacity = Math.min(1, 0.12 + 0.2 * fx.core);
      const cs = 0.38 + 0.1 * fx.core; this.bossCore.scale.set(cs, cs, 1);
    }
  }

  /** Bana 1:s entré: förvärmning av shaders (en gång, medan varningen pågår), släpper vågen i rätt ögonblick och uppdaterar den (egen klocka, så efterglöden lever kvar efter överlämningen). */
  private updateBossWave(game: Game, dt: number, quality: number): void {
    const boss = game.boss, g = this.bossMesh;
    if (game.level !== 1 || !g) { if (this.wave) this.wave.reset(); return; }
    if (!this.wave) { this.wave = new Boss1Wave(); this.scene.add(this.wave.group); this.ambFx = new Boss1AmbushFx(); this.scene.add(this.ambFx.group); this.trFx = new Boss1TractorFx(); this.scene.add(this.trFx.group); this.plFx = new Boss1PlasmaFx(); this.scene.add(this.plFx.group); this.rpFx = new Boss1RepulsorFx(); this.scene.add(this.rpFx.group); this.shFx = new Boss1ShieldFx(); this.scene.add(this.shFx.group); }
    const w = this.wave, t = game.entr.t, ent = boss.active && boss.enter > 0 && game.entranceOn;
    if (this.warmed === 0) { // så fort bana 1:s tefat är laddat (långt före bossen): kompilera tefatets och vågens shaders parallellt (compileAsync blockerar inte bildrutan) och ladda upp texturerna
      this.warmed = 1; const was = g.visible; g.visible = true; w.reveal(true); this.ambFx?.reveal(true); this.trFx?.reveal(true); this.plFx?.reveal(true); this.rpFx?.reveal(true); this.shFx?.reveal(true);
      this.renderer.compileAsync(this.scene, this.camera).then(() => { this.warmed = 2; }, () => { this.warmed = 2; });
      g.visible = was; w.reveal(false); this.ambFx?.reveal(false); this.trFx?.reveal(false); this.plFx?.reveal(false); this.rpFx?.reveal(false); this.shFx?.reveal(false);
      for (const m of this.bossMats) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'] as const) { const tx = m[k]; if (tx) this.renderer.initTexture(tx); }
    } else if (this.warmed === 2) { // shaders klara: en osynlig 1×1-ritning laddar upp tefatets och vågens geometri, så att första riktiga bilden inte hackar
      this.warmed = 3; const was = g.visible; g.visible = true; w.reveal(true); this.ambFx?.reveal(true); this.trFx?.reveal(true); this.plFx?.reveal(true); this.rpFx?.reveal(true); this.shFx?.reveal(true);
      this.warmRT ??= new THREE.WebGLRenderTarget(1, 1);
      const prev = this.renderer.getRenderTarget(); this.renderer.setRenderTarget(this.warmRT); this.renderer.render(this.scene, this.camera); this.renderer.setRenderTarget(prev);
      g.visible = was; w.reveal(false); this.ambFx?.reveal(false); this.trFx?.reveal(false); this.plFx?.reveal(false); this.rpFx?.reveal(false); this.shFx?.reveal(false);
    }
    if (t < WAVE_START - 0.05 || !boss.active) { if (!this.waveArmed || w.active) { w.reset(); } this.waveArmed = true; }
    if (ent && this.waveArmed && t >= WAVE_START && this.warmed === 3) { // vågen släpps; nivån låses nu
      this.waveArmed = false;
      const q = TUNING.boss1WaveQ > 0 ? TUNING.boss1WaveQ : quality >= 0.7 ? 3 : quality >= 0.4 ? 2 : 1;
      w.release(q);
    }
    const sdir = this.bossScreenDir(boss.theta, g.position);
    w.update(dt, this.camera, g.position, ent ? t : ENTRANCE_TOTAL, boss.velT * sdir, boss.velY, ent && g.visible);
    if (w.active && !g.visible) w.reset();
  }

  /** Bana 1:s Hyperspeed Ambush: ljusstrimma, ringar, kantglöd och gnistor (boss1ambushfx.ts). Bara utseende. */
  private updateBossAmbush(game: Game, dt: number, quality: number): void {
    const fx = this.ambFx, b = game.boss;
    if (!fx) return;
    if (game.level !== 1 || !b.active || !b.ambush) { if (fx.active) fx.reset(); return; }
    const th = b.theta, c = Math.cos(th), s = Math.sin(th);
    this.tmpV.set(RADIUS * s, b.y, RADIUS * c);
    fx.update({
      dt, time: this.time, camera: this.camera, pos: this.tmpV, velX: b.velT * c, velY: b.velY, velZ: -b.velT * s,
      phase: b.ambushPhase, phaseT: b.ambushT, brakeLen: b.ambushBrake, speed: Math.abs(b.velT), vTop: TUNING.boss1AmbushV,
      uCam: angleDiff(th, this.camTheta), halfArc: this.viewHalfArc, bodyHalf: (bossShape().size / 2) * (1 + 0.9 * speedLevel(b.velT, TUNING.boss1AmbushV)), tier: TUNING.boss1WaveQ > 0 ? TUNING.boss1WaveQ : quality >= 0.7 ? 3 : quality >= 0.4 ? 2 : 1,
    });
  }

  /** Bana 1:s Tractor Beam: blå kon, kärnglöd och energipartiklar (boss1tractorfx.ts). Bara utseende. */
  private updateBossTractor(game: Game, quality: number): void {
    const fx = this.trFx, b = game.boss;
    if (!fx) return;
    if (game.level !== 1 || !b.active || !b.tractor) { if (fx.active) fx.reset(); return; }
    const th = b.theta;
    this.tmpV.set(RADIUS * Math.sin(th), b.y - bossShape().ry, RADIUS * Math.cos(th));
    fx.update({ dt: 0, time: this.time, camera: this.camera, pos: this.tmpV, phase: b.tractorPhase, charge: b.tractorCharge, pull: b.tractorPull, tier: TUNING.boss1WaveQ > 0 ? TUNING.boss1WaveQ : quality >= 0.7 ? 3 : quality >= 0.4 ? 2 : 1, viewH: this.renderer.domElement.height });
  }

  /** Bana 1:s Plasma Beam: orange stråle, siktlinje, kärna och partiklar (boss1plasmafx.ts). Bara utseende. */
  private updateBossPlasma(game: Game, quality: number): void {
    const fx = this.plFx, b = game.boss;
    if (!fx) return;
    if (game.level !== 1 || !b.active || !b.plasma) { if (fx.active) fx.reset(); return; }
    fx.update({ time: this.time, camera: this.camera, phase: b.plasmaPhase, phaseT: b.plasmaT, charge: b.plasmaCharge, beam: b.plasmaBeam, tier: TUNING.boss1WaveQ > 0 ? TUNING.boss1WaveQ : quality >= 0.7 ? 3 : quality >= 0.4 ? 2 : 1,
      theta: b.plasmaTheta, y0: b.plasmaY0, dir: b.plasmaDir, slope: b.plasmaSlope, len: plasmaLength(b.plasmaY0, b.plasmaSlope), viewH: this.renderer.domElement.height });
  }

  /** Bana 1:s Energy Shield: gyllene 3D-skal runt hela tefatet (boss1shieldfx.ts). Bara utseende; skalets ellips är exakt träffytan som absorberar skott. */
  private updateBossShield(game: Game, dt: number, quality: number): void {
    const fx = this.shFx, b = game.boss;
    if (!fx) return;
    if (game.level !== 1 || !b.active || !b.shield || b.shieldPhase === SH_OFF) { if (fx.active) fx.reset(); return; }
    const th = b.theta, sh = bossShape();
    this.tmpV.set(RADIUS * Math.sin(th), b.y, RADIUS * Math.cos(th));
    fx.update({ dt, time: this.time, pos: this.tmpV, theta: th, ax: sh.rx + SHIELD_PAD, ay: sh.ry + SHIELD_PAD + 0.5, phase: b.shieldPhase, phaseT: b.shieldT, level: b.shieldLevel, hitN: b.shieldHitN, hits: b.shieldHit, fade: TUNING.boss1ShieldFade, tier: TUNING.boss1WaveQ > 0 ? TUNING.boss1WaveQ : quality >= 0.7 ? 3 : quality >= 0.4 ? 2 : 1 });
  }

  /** Bana 1:s Repulsor Wave: turkos energikärna, expanderande front och 3D-skal, elektriska urladdningar och partiklar (boss1repulsorfx.ts). Bara utseende; fronten har exakt knuffens radie. */
  private updateBossRepulsor(game: Game, dt: number, quality: number): void {
    const fx = this.rpFx, b = game.boss;
    if (!fx) return;
    if (game.level !== 1 || !b.active || !b.repulsor || b.repulsorPhase === RP_OFF) { if (fx.active) fx.reset(); return; }
    const th = b.theta, sh = bossShape();
    this.tmpV.set(RADIUS * Math.sin(th), b.y, RADIUS * Math.cos(th));
    this.tmpV2.set(RADIUS * Math.sin(th), b.y + sh.eyeDy, RADIUS * Math.cos(th));
    fx.update({ dt, time: this.time, camera: this.camera, pos: this.tmpV, corePos: this.tmpV2, phase: b.repulsorPhase, phaseT: b.repulsorT, charge: b.repulsorCharge, range: TUNING.boss1RepulsorRange, warn: TUNING.boss1RepulsorCharge, tier: TUNING.boss1WaveQ > 0 ? TUNING.boss1WaveQ : quality >= 0.7 ? 3 : quality >= 0.4 ? 2 : 1 });
  }

  /** Bana 3:s boss, tefatet: svävar tungt framför dig (sker i spelets logik), snurrar långsamt runt sin lodräta axel och lutar mot kameran. */
  private ufoBoss: THREE.Group | null = null;
  private ufoBossInner: THREE.Object3D | null = null;
  private ufoBossLoading = false;
  private ufoBossSpin = 0;
  private ufoU: UfoUniforms = { uPulse: { value: 0.5 }, uMoon: { value: new THREE.Vector3(0, 0, 1) }, uDomeK: { value: 3 }, uCoreK: { value: 12 } };
  /** Riktiga objekt på tefatet: 14 lampor (sprites på kanten), kärnans sken (sprite under skrovet), ljusringen, och strålen (kon, fristående i scenen). */
  private ufoLamps: THREE.Mesh[] = [];
  private ufoBand: THREE.Mesh | null = null;
  private ufoCore: THREE.Sprite | null = null;
  private ufoHead = 0;
  private ufoRedT = 0;
  private ufoCharge = 0;
  private ufoPrevFlash = 0;
  private showUfoBoss(): void {
    if (this.ufoBossLoading) return;
    this.ufoBossLoading = true;
    new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'models/ufoboss.glb').then((gltf) => {
      gltf.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && m.isMeshStandardMaterial) glowUfoBoss(m, this.ufoU);
      });
      const g = new THREE.Group();
      g.add(gltf.scene);
      hideLines(g);
      g.visible = false;
      g.rotation.order = 'YXZ';
      this.scene.add(g);
      this.ufoBoss = g; this.ufoBossInner = gltf.scene;
      // Skrovet är som bredast i radie 0,95 vid höjd -0,08 (uppmätt på modellen). Ett tunt cyan streck (smal torus) ligger exakt på ytan där, och 14 små platta runda lampskivor ligger an mot skrovet på strecket. Barn till modellen: följer snurr, sväv och lutning.
      const BAND_Y = -0.08, BAND_R = 0.948;
      const band = new THREE.Mesh(new THREE.TorusGeometry(BAND_R, 0.006, 6, 96).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x30d0ff).multiplyScalar(2.5), fog: false }));
      band.position.y = BAND_Y; gltf.scene.add(band); this.ufoBand = band;
      const lampTex = (col: string): THREE.CanvasTexture => { const t = radialTexture([[0, '#ffffff'], [0.3, '#ffffff'], [0.55, col], [0.85, col], [1, 'rgba(0,0,0,0)']]); t.colorSpace = THREE.SRGBColorSpace; return t; };
      const texP = lampTex('#b040ff'), texC = lampTex('#30d0ff');
      const disc = new THREE.CircleGeometry(0.015, 20); // en tredjedel av förra storleken
      for (let i = 0; i < UFO_LAMPS; i++) {
        const a = (i / UFO_LAMPS) * Math.PI * 2;
        const lamp = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ map: i % 2 === 0 ? texP : texC, transparent: true, depthWrite: false, fog: false }));
        lamp.position.set(Math.cos(a) * (BAND_R + 0.008), BAND_Y, Math.sin(a) * (BAND_R + 0.008)); lamp.rotation.y = Math.PI / 2 - a; // vänd rakt utåt, ligger an mot skrovet
        gltf.scene.add(lamp); this.ufoLamps.push(lamp);
      }
      // kärnan: stor lila/vit glödande sprite strax under skrovet (nederkant -0,39), så att skivan inte döljer den. Barn till g: följer sväv och lutning.
      this.ufoCore = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(220,160,255,0.85)'], [0.6, 'rgba(150,70,255,0.3)'], [1, 'rgba(100,40,230,0)']]), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
      this.ufoCore.position.set(0, -0.62, 0); this.ufoCore.scale.set(1.1, 1.1, 1); g.add(this.ufoCore);
    }).catch((e) => console.warn('Tefatet gick inte att ladda', e));
  }
  private placeUfoBoss(boss: Boss, level: number, dt: number): void {
    const g = this.ufoBoss;
    if (!g) return;
    g.visible = level === 3 && boss.active;
    if (!g.visible) return;
    const L = bossShape().size, u = L / 1.9; // modellen är 1,9 i diameter
    g.position.set(RADIUS * Math.sin(boss.theta), boss.y, RADIUS * Math.cos(boss.theta));
    // Lutningen räknas från kameran (så att kupolen syns), men tefatet vrids inte mot spelaren: det snurrar bara runt sin egen axel.
    const cam = this.camera.position, camA = Math.atan2(cam.x - g.position.x, cam.z - g.position.z);
    const sw = boss.swayT;
    g.rotation.set((TUNING.ufoTilt * Math.PI) / 180 + 0.012 * Math.sin((sw * Math.PI * 2) / 9 + 1), camA, 0.018 * Math.sin((sw * Math.PI * 2) / 11)); // liten stamp och krängning: tungt
    g.scale.setScalar(u);
    this.ufoBossSpin += (dt * TUNING.ufoSpin * Math.PI) / 180;
    if (this.ufoBossInner) this.ufoBossInner.rotation.y = this.ufoBossSpin;
    const uu = this.ufoU, pulse = 0.5 + 0.5 * Math.sin(this.time * 2.2);
    uu.uPulse.value = pulse; uu.uDomeK.value = TUNING.ufoDome; uu.uCoreK.value = TUNING.ufoCore;
    uu.uMoon.value.copy(this.sun.position).normalize().transformDirection(this.camera.matrixWorldInverse); // åt månen (ljuset på bana 3) i kamerans rymd
    // lamporna: en i taget lyser extra starkt och släcks i en svans; vid träff blinkar alla rött kort
    this.ufoHead += dt * TUNING.ufoLampSpeed;
    if (boss.flash > this.ufoPrevFlash + 0.05) this.ufoRedT = 0.35;
    this.ufoPrevFlash = boss.flash; this.ufoRedT = Math.max(0, this.ufoRedT - dt);
    const red = this.ufoRedT > 0 && Math.floor(this.ufoRedT * 24) % 2 === 0, k = TUNING.ufoLampStrength;
    for (let i = 0; i < this.ufoLamps.length; i++) {
      const m = this.ufoLamps[i].material as THREE.MeshBasicMaterial;
      const d = (((this.ufoHead - i) % UFO_LAMPS) + UFO_LAMPS) % UFO_LAMPS;
      const run = TUNING.ufoLampSpeed > 0 ? Math.pow(Math.max(0, 1 - d / 4), 2) : 0; // 1 vid den som lyser just nu, tonar ut över fyra lampor
      if (red) m.color.setRGB(3, 0.3, 0.25); else m.color.setScalar(3 + 3 * run * k); // över 1 så att bloom tar dem; den mättade färgen ligger i texturen // över 1 så att bloom tar dem
    }
    if (this.ufoBand) (this.ufoBand.material as THREE.MeshBasicMaterial).color.setHex(red ? 0xff2010 : 0x30d0ff).multiplyScalar(red ? 4 : 2.5);
    // kärnan laddar före varje attack: den växer och lyser starkare under stråle-varningen och de sista sekunderna före en skottring
    const charge = boss.beam === 'warn' ? 1 : boss.spiralLeft > 0 ? 0.8 : boss.spiralTimer < 0.9 ? 1 - boss.spiralTimer / 0.9 : 0;
    this.ufoCharge += (charge - this.ufoCharge) * Math.min(1, dt * 10);
    if (this.ufoCore) {
      (this.ufoCore.material as THREE.SpriteMaterial).opacity = Math.min(1, (0.75 + 0.25 * pulse) * Math.min(1, TUNING.ufoCore / 12 + 0.3) + 0.5 * this.ufoCharge);
      const cs = 1.1 * (1 + 0.9 * this.ufoCharge); this.ufoCore.scale.set(cs, cs, 1);
    }
  }

  private boss2: THREE.Mesh | null = null;
  private boss2Loading = false;

  /** Bana 2:s boss laddas första gången banan visas. */
  private showBoss2(): void {
    if (this.boss2Loading) return;
    this.boss2Loading = true;
    loadInstancedModel(import.meta.env.BASE_URL + 'models/boss2.glb').then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) { m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 0.5; } // lyser svagt, som bana 1:s boss
      this.boss2 = new THREE.Mesh(geometry, material);
      this.boss2.visible = false;
      hideLines(this.boss2);
      this.scene.add(this.boss2);
    }).catch((e) => console.warn('Bana 2:s boss gick inte att ladda', e));
  }

  /** Svävar på sin plats och vrider sig mot dig, på samma sätt som bana 1:s boss. */
  private placeBoss2(boss: Boss, level: number, shipTheta: number, dt: number): void {
    const mesh = this.boss2;
    if (!mesh) return;
    // Gräver sig upp: sand och stenar kastas upp, sedan bryter bossen upp ur marken, skakande och lutad, till sin plats.
    const p = 1 - boss.enter / ENTER_TIME;
    const t = Math.min(1, Math.max(0, (p - 0.28) / 0.72));
    const sink = Math.min(1, boss.burrowT / SINK_TIME); // nedgrävningen är entrén baklänges
    const out = boss.burrow ? 1 - sink * sink * (3 - 2 * sink) : t * t * (3 - 2 * t);
    mesh.visible = level === 2 && boss.active && (boss.enter <= 0 || out > 0) && !(boss.burrow && out <= 0.001);
    if (!mesh.visible) return;
    const theta = boss.theta;
    const size = bossShape().size;
    this.boss2Fit ??= fitTable(mesh.geometry, size);
    const low = CITY_BASE_Y - bossShape().ry * 1.3; // helt nedgrävd
    const y = low + (boss.y - low) * out;
    const m = mesh.material as THREE.MeshStandardMaterial;
    const blink = boss.flash > 0 && Math.floor(this.time * 30) % 2 === 0;
    m.emissiveIntensity = boss.enter > 0 || boss.burrow ? 0.04 + 0.46 * out * out : blink ? 2.4 : boss.rage ? 0.5 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * 6)) : 0.5;
    const cam = this.camera.position;
    const camA = Math.atan2(cam.x - mesh.position.x, cam.z - mesh.position.z); // rakt mot kameran
    const dir = angleDiff(shipTheta, theta) >= 0 ? 1 : -1; // vilket håll skeppet är åt
    const tanA = Math.atan2(dir * Math.cos(theta), -dir * Math.sin(theta)); // längs banan, mot skeppet
    this.boss2Yaw += wrapAngle(camA + wrapAngle(tanA - camA) * 0.75 - this.boss2Yaw) * (1 - Math.exp(-dt * 5));
    // så långt ut som möjligt med varje punkt innanför cylindern, för just den här vridningen
    const at = (wrapAngle(this.boss2Yaw - theta) / (Math.PI * 2) + 1) * this.boss2Fit.length;
    const i = Math.floor(at), n = this.boss2Fit.length;
    const r = this.boss2Fit[i % n] + (this.boss2Fit[(i + 1) % n] - this.boss2Fit[i % n]) * (at - i);
    mesh.position.set(r * Math.sin(theta), y, r * Math.cos(theta));
    mesh.rotation.y = this.boss2Yaw;
    mesh.scale.setScalar(size);
    const strain = (1 - out) * (out > 0 ? 1 : 0) * (boss.burrow ? 0.6 : 1); // sliter sig upp: skakar och lutar
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = strain * 0.45;
    mesh.rotation.z = Math.sin(this.time * 38) * 0.05 * strain;
    mesh.position.x += Math.sin(this.time * 47) * 0.12 * strain;
  }

  private boss2Yaw = 0;
  private boss2Fit: number[] | null = null;

  private loadUfo(): void {
    loadInstancedModel(import.meta.env.BASE_URL + 'models/ufo.glb').then(({ geometry, material }) => {
      const ufos = new Map<string, THREE.InstancedMesh>();
      for (const [kind, tint] of Object.entries(UFO_TINTS)) {
        const m = (material as THREE.MeshStandardMaterial).clone();
        if (m.isMeshStandardMaterial) { m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 0.9; m.metalness = Math.min(m.metalness, 0.35); tintSaucer(m, kind, tint); }
        const mesh = new THREE.InstancedMesh(geometry, m, MAX_ENEMIES);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        hideLines(mesh);
        this.scene.add(mesh);
        ufos.set(kind, mesh);
      }
      this.ufos = ufos;
    }).catch((e) => console.warn('UFO-modellen gick inte att ladda, använder voxelfienderna', e));
  }

  /**
   * Bana 1:s Alien Enforcer (sköld, röd) och Alien Interceptor (spets, grön): nosen längs +x, ryggen mot kameran. Bara energidetaljerna i texturen lyser (shader, vald färg), pansaret är metalliskt.
   * Delad geometri och textur för alla instanser. Shadern kompileras och texturen laddas upp INNAN meshen tas i bruk (compileAsync + initTexture), så första fienden inte hackar;
   * tills dess ritas den gamla modellen. ?enforcer=2048 / ?interceptor=2048 laddar originaltexturen (för jämförelse).
   */
  private loadAlien(name: 'enforcer' | 'interceptor' | 'gemini' | 'hunter', rot: [number, number, number], glow: 'r' | 'g' | 'b' | 'h', set: (m: THREE.InstancedMesh) => void, gain = 1.5, emis = 2.0, look = { metal: 0.55, rough: 0.35, env: 1.6, contrast: 1 }): void {
    const big = GFX.enemyHiTex || new URLSearchParams(location.search).get(name) === '2048';
    loadInstancedModel(import.meta.env.BASE_URL + 'models/enemy_' + name + (big ? '.glb' : '_1024.glb'), rot).then(({ geometry, material }) => {
      if (glow === 'h') { hunterFace(geometry); geometry.applyMatrix4(HUNTER_FRAME); } // Hunter: ansiktet (aFace) beräknas på geometrin som förut; därefter läggs fronten längs +x och ryggen mot kameran (+z), se HUNTER_FRAME
      if (glow === 'b') domeDistance(geometry); // Gemini: avstånd från kupolens mitt, per hörn (engångsberäkning)
      const m = (material as THREE.MeshStandardMaterial).clone();
      if (m.isMeshStandardMaterial) {
        m.metalness = look.metal; m.roughness = look.rough; m.envMapIntensity = look.env; m.side = THREE.FrontSide;
        const lo = glow === 'r' ? 'min(diffuseColor.g, diffuseColor.b)' : 'min(diffuseColor.r, diffuseColor.b)', hi = glow === 'r' ? 'diffuseColor.r' : 'diffuseColor.g';
        m.onBeforeCompile = (shader) => {
          if (glow === 'b') { // Gemini: isblå glöd kring kupolens fot och på små vita detaljer (lampor, nitar); ingen färgnyans i texturen att gå på, så glöden styrs av kupolens avstånd
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDomeD; varying float vDomeD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDomeD = aDomeD;');
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDomeD;')
              .replace('#include <map_fragment>', ['#include <map_fragment>', 'float eGlow = smoothstep(0.82, 0.96, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) * 0.9 + exp(-pow((vDomeD - ' + DOME_RING.toFixed(3) + ') / 0.026, 2.0)) * 1.0 + (1.0 - smoothstep(0.0, ' + DOME_RING.toFixed(3) + ', vDomeD)) * 0.5;', 'diffuseColor.rgb = clamp((diffuseColor.rgb - 0.5) * ' + look.contrast.toFixed(2) + ' + 0.5, 0.0, 1.0) * ' + gain.toFixed(2) + ';'].join('\n'))
              .replace('#include <emissivemap_fragment>', ['#include <emissivemap_fragment>', 'totalEmissiveRadiance = vec3(0.3, 0.7, 1.0) * eGlow * ' + emis.toFixed(2) + ';'].join('\n'));
            return;
          }
          if (glow === 'h') { // Hunter: mörkt blågrönt metallpansar (silverplåten i texturen mörknas, silver kommer från reflexerna), gröna energikanaler som lyser och en bärnstensorange kärna (ansiktet, ur aFace)
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFace; varying float vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;');
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFace;')
              .replace('#include <map_fragment>', ['#include <map_fragment>', 'float hHi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));', 'float eG = smoothstep(0.3, 0.65, (diffuseColor.g - min(diffuseColor.r, diffuseColor.b)) / max(hHi, 0.001)) * smoothstep(0.3, 0.6, diffuseColor.g);', 'diffuseColor.rgb *= mix(vec3(0.78, 1.2, 1.1), vec3(' + gain.toFixed(2) + '), eG);', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.4, 0.03), clamp(vFace * 1.2, 0.0, 1.0));'].join('\n'))
              .replace('#include <emissivemap_fragment>', ['#include <emissivemap_fragment>', 'float hRim = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.5);', 'totalEmissiveRadiance = diffuseColor.rgb * (eG * ' + emis.toFixed(2) + ') + vec3(0.08, 0.5, 0.42) * hRim * 0.4 + vec3(0.012, 0.035, 0.032) + vec3(1.0, 0.4, 0.02) * clamp(vFace * 1.2, 0.0, 1.0) * ' + (emis * 2.4).toFixed(2) + ';'].join('\n'));
            return;
          }
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <map_fragment>', [
              '#include <map_fragment>',
              'float eHi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), eLo = ' + lo + ';',
              'float eGlow = smoothstep(0.3, 0.65, (' + hi + ' - eLo) / max(eHi, 0.001)) * smoothstep(0.3, 0.6, ' + hi + ');', // bara energidetaljerna
              'diffuseColor.rgb *= ' + gain.toFixed(2) + ';', // ljusare pansar (per modell: Interceptorns textur är redan ljus)
              ...(glow === 'r' ? ['#ifdef USE_COLOR', 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.52, 0.06) * eHi * ' + gain.toFixed(2) + ', eGlow * clamp((vColor.r - vColor.b) * 20.0, 0.0, 1.0));', '#endif'] : []), // Elite Enforcer: energikanalerna (och därmed deras glöd) i bärnsten i stället för rött; styrs per instans av instansfärgen
            ].join('\n'))
            .replace('#include <emissivemap_fragment>', ['#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * eGlow * ' + emis.toFixed(2) + ';'].join('\n'));
        };
        m.customProgramCacheKey = () => 'alien-' + glow + gain + emis + look.metal + look.rough + look.contrast;
      }
      const mesh = new THREE.InstancedMesh(geometry, m, MAX_ENEMIES);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ENEMIES * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage); // träffreaktion: vit (1) = oförändrat skrov, se hullFlash
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      if (m.map) this.renderer.initTexture(m.map); // texturen (med mipmaps) laddas upp nu
      // Förvärmning: en osynlig instans (nollmatris) ritas i några bildrutor, så att shadern kompileras (med scenens miljökarta) och geometrin laddas upp nu, under banintrot, inte vid första fienden.
      this.scene.add(mesh); mesh.count = 1;
      let frames = 0; const warm = (): void => { if (++frames < 3) requestAnimationFrame(warm); else { mesh.count = 0; set(mesh); } }; requestAnimationFrame(warm); // shadern är klar före första fienden
    }).catch((e) => console.warn('Modellen ' + name + ' gick inte att ladda, den gamla modellen ritas', e));
  }

  private loadTriangle(): void {
    loadInstancedModel(import.meta.env.BASE_URL + 'models/triangel.glb', TRIANGLE_ROT).then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) { m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 2.4; m.metalness = Math.min(m.metalness, 0.35); }
      const mesh = new THREE.InstancedMesh(geometry, material, MAX_ENEMIES);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      this.scene.add(mesh);
      this.tris = mesh;
    }).catch((e) => console.warn('Triangelmodellen gick inte att ladda, använder voxelfienderna', e));
  }

  /**
   * Bana 4:s fiende: vit/cyan stridsflygare. Cyan-ögat och de blå linjerna (de ljusblå områdena i texturen) lyser själva, och bloom tar dem.
   * Modellen antas ha nosen längs +x och sin breda sida mot kameran (+z), som triangeln: ändra FIENDE4_ROT om den visar fel håll.
   */
  private loadFiende4(): void {
    if (this.f4 || this.f4Loading) return;
    this.f4Loading = true;
    loadInstancedModel(import.meta.env.BASE_URL + 'models/fiende4.glb', FIENDE4_ROT).then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) {
        m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1;
        m.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            float blue = smoothstep(0.22, 0.5, emissiveColor.b - emissiveColor.r); // bara de ljusblå/cyan områdena i texturen: ögat och linjerna
            totalEmissiveRadiance = blue * emissiveColor.rgb * (3.6 + vGlow * 7.0); // vGlow: varningen före en salva`);
        };
        m.needsUpdate = true;
      }
      this.f4Glow = new THREE.InstancedBufferAttribute(new Float32Array(FIENDE4_MAX), 1);
      this.f4Glow.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aGlow', this.f4Glow);
      const mesh = new THREE.InstancedMesh(geometry, material, FIENDE4_MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      this.scene.add(mesh);
      this.f4 = mesh;
    }).catch((e) => console.warn('Fiende4 gick inte att ladda, använder de gamla fienderna', e));
  }
  private f4Loading = false;

  /**
   * Bana 4:s tunga drönare: vit med ring. Den lila kärnan och de cyan linjerna (de blåvioletta områdena i texturen) lyser själva, och bloom tar dem.
   * Ringen sitter ihop med resten av modellen, så hela drönaren snurrar sakta runt sin egen axel (mot kameran). Träffblixten lyser upp den en stund.
   */
  /** Bana 1:s topp har en tung drönare: modellen hämtas från start (ritas bara medan den finns). */
  preloadDrone(): void { this.loadDronare(); }
  private loadDronare(): void {
    if (this.drones || this.droneLoading) return;
    this.droneLoading = true;
    loadInstancedModel(import.meta.env.BASE_URL + 'models/dronare.glb', [0, 0, 0]).then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) {
        m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 1;
        m.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            float blue = smoothstep(0.22, 0.5, max(emissiveColor.b - emissiveColor.r, emissiveColor.b - emissiveColor.g)); // lila och cyan: blå klart över rött eller grönt
            totalEmissiveRadiance = blue * emissiveColor.rgb * (3.2 + vGlow);`);
        };
        m.needsUpdate = true;
      }
      this.droneGlow = new THREE.InstancedBufferAttribute(new Float32Array(DRONARE_MAX), 1);
      this.droneGlow.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aGlow', this.droneGlow);
      const mesh = new THREE.InstancedMesh(geometry, material, DRONARE_MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      this.scene.add(mesh);
      this.drones = mesh;
    }).catch((e) => console.warn('Drönaren gick inte att ladda', e));
  }

  /** En drönare: skivan vänd mot kameran, snurrar sakta runt sin egen axel (olika fas per drönare). */
  private writeDrone(i: number, en: { theta: number; y: number }, id: number): void {
    const m = this.drones!.instanceMatrix.array as Float32Array;
    const k = 13 * modelUnit() * ENEMY_SIZE * 0.55 * MOBILE_ENEMY_SCALE * TUNING.enemyScale * 1.15; // lite större än UFO:t
    const s = Math.sin(en.theta), c = Math.cos(en.theta);
    const a = this.time * 0.35 + id * 2.1, ca = Math.cos(a) * k, sa = Math.sin(a) * k;
    const o = i * 16; // X längs cylinderns tangent, Y uppåt, Z ut mot kameran; skivan vrids runt Z
    m[o] = c * ca; m[o + 1] = sa; m[o + 2] = -s * ca; m[o + 3] = 0;
    m[o + 4] = -c * sa; m[o + 5] = ca; m[o + 6] = s * sa; m[o + 7] = 0;
    m[o + 8] = s * k; m[o + 9] = 0; m[o + 10] = c * k; m[o + 11] = 0;
    m[o + 12] = RADIUS * s; m[o + 13] = en.y; m[o + 14] = RADIUS * c; m[o + 15] = 1;
  }

  private loadWarship(): void {
    loadInstancedModel(import.meta.env.BASE_URL + 'models/krigsskepp.glb', WARSHIP_ROT).then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) glowCore(m);
      const mesh = new THREE.InstancedMesh(geometry, material, FLEET_SIZE * 4); // plats för upp till fyra formationer (l2Fleets högst 4)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      this.scene.add(mesh);
      this.warships = mesh;
    }).catch((e) => console.warn('Krigsskeppet gick inte att ladda, använder voxelfienden', e));
  }

  /** Ett krigsskepp: nosen följer banan. Ingen rullning, så ledet ser lugnt och samlat ut. */
  private writeWarship(i: number, en: { theta: number; y: number; velTheta: number; velY: number; dir: number }): void {
    const m = this.warships!.instanceMatrix.array as Float32Array;
    const k = 13 * modelUnit() * ENEMY_SIZE * 0.39 * MOBILE_ENEMY_SCALE * TUNING.enemyScale; // mindre än UFO:t, så ledet känns lätt
    const s = Math.sin(en.theta), c = Math.cos(en.theta), side = en.dir;
    const pitch = Math.atan2(en.velY, Math.abs(en.velTheta) * RADIUS);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const X = [c * side * cp, sp, -s * side * cp], Y = [-c * side * sp, cp, s * side * sp], Z = [s * side, 0, c * side];
    const roll = WARSHIP_TILT * side, cb = Math.cos(roll), sb = Math.sin(roll);
    const o = i * 16;
    for (let j = 0; j < 3; j++) {
      m[o + j] = X[j] * k;
      m[o + 4 + j] = (Y[j] * cb + Z[j] * sb) * k;
      m[o + 8 + j] = (Z[j] * cb - Y[j] * sb) * k;
    }
    m[o + 3] = m[o + 7] = m[o + 11] = 0;
    m[o + 12] = RADIUS * s; m[o + 13] = en.y; m[o + 14] = RADIUS * c; m[o + 15] = 1;
  }

  private loadMoons(): void {
    loadInstancedModel(import.meta.env.BASE_URL + 'models/halvmane.glb').then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) glowRed(m);
      geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(MAX_ENEMIES).fill(1), 1).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(geometry, material, MAX_ENEMIES);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      this.scene.add(mesh);
      this.moons = mesh;
    }).catch((e) => console.warn('Halvmånemodellen gick inte att ladda', e));
  }

  /** En halvmåne: vänd mot kameran, lutar svagt i svängen. Kulan lyser starkare medan den laddar, och blänker till vid träff. */
  private writeMoon(i: number, en: { theta: number; y: number; velTheta: number; velY: number; charge: number; hitFlash: number }): void {
    const m = this.moons!.instanceMatrix.array as Float32Array;
    const k = 13 * modelUnit() * ENEMY_SIZE * 0.55 * MOBILE_ENEMY_SCALE * TUNING.enemyScale; // samma storlek som jägaren
    const s = Math.sin(en.theta), c = Math.cos(en.theta);
    const bank = Math.max(-0.35, Math.min(0.35, -en.velTheta * RADIUS * 0.03)), cb = Math.cos(bank), sb = Math.sin(bank);
    const X = [c, 0, -s], Z = [s, 0, c];
    const o = i * 16;
    for (let j = 0; j < 3; j++) { m[o + j] = X[j] * cb * k; m[o + 4 + j] = (j === 1 ? cb : 0) * k + X[j] * sb * k; m[o + 8 + j] = Z[j] * k; }
    m[o + 3] = m[o + 7] = m[o + 11] = 0;
    m[o + 12] = RADIUS * s; m[o + 13] = en.y; m[o + 14] = RADIUS * c; m[o + 15] = 1;
    // bara den som skjuter härnäst lyser starkt och pulserar; de andra lyser svagt
    const p = en.charge > 0 ? 1 - Math.min(1, en.charge / Math.max(0.3, TUNING.moonCharge)) : 0;
    const glow = en.charge > 0 ? 2.2 + 3 * p + (0.8 + 1.4 * p) * Math.sin(this.time * 24) : 0.35;
    (this.moons!.geometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute).array[i] = glow + en.hitFlash * 8;
  }

  /** Tefatet: en platt skiva som snurrar runt sin egen axel (vänd mot kameran) som en cirkelsågklinga, så att de röda ljusen bildar en ring. */
  private loadTefat(): void {
    loadInstancedModel(import.meta.env.BASE_URL + 'models/tefat.glb', [Math.PI / 2, 0, 0]).then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) glowRed(m); // de röda ljusen glöder och tar bloom
      geometry.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(MAX_ENEMIES).fill(4.5), 1));
      const mesh = new THREE.InstancedMesh(geometry, material, MAX_ENEMIES);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      this.scene.add(mesh);
      this.tefat = mesh;
    }).catch((e) => console.warn('Tefatmodellen gick inte att ladda', e));
  }

  private writeTefat(i: number, en: { theta: number; y: number; travel: number }): void {
    const m = this.tefat!.instanceMatrix.array as Float32Array;
    const k = 0.55 * 13 * modelUnit() * ENEMY_SIZE * 0.55 * MOBILE_ENEMY_SCALE * TUNING.enemyScale; // mindre än halvmånen
    const s = Math.sin(en.theta), c = Math.cos(en.theta), ca = Math.cos(en.travel), sa = Math.sin(en.travel);
    const X = [c, 0, -s], Y = [0, 1, 0], Z = [s, 0, c];
    const o = i * 16;
    for (let j = 0; j < 3; j++) { m[o + j] = (X[j] * ca + Y[j] * sa) * k; m[o + 4 + j] = (Y[j] * ca - X[j] * sa) * k; m[o + 8 + j] = Z[j] * k; }
    m[o + 3] = m[o + 7] = m[o + 11] = 0;
    m[o + 12] = RADIUS * s; m[o + 13] = en.y; m[o + 14] = RADIUS * c; m[o + 15] = 1;
  }

  private loadHunter(): void {
    loadInstancedModel(import.meta.env.BASE_URL + 'models/jagare.glb', HUNTER_ROT).then(({ geometry, material }) => {
      const m = material as THREE.MeshStandardMaterial;
      if (m.isMeshStandardMaterial) glowVeins(m);
      const mesh = new THREE.InstancedMesh(geometry, material, MAX_ENEMIES);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      hideLines(mesh);
      this.scene.add(mesh);
      this.hunters = mesh;
    }).catch((e) => console.warn('Jägarmodellen gick inte att ladda, använder voxelfienden', e));
  }

  /**
   * En jägare: nosen åt flygriktningen. Den svänger inte som ett plan utan fasvänder: dras ihop till en strimma grönt
   * ljus och vecklar ut sig vänd åt andra hållet.
   */
  private writeHunter(i: number, en: { theta: number; y: number; velTheta: number; velY: number; dir: number; charge: number }, id: number, dt: number): void {
    const m = this.hunters!.instanceMatrix.array as Float32Array;
    const k = 13 * modelUnit() * ENEMY_SIZE * 0.55 * MOBILE_ENEMY_SCALE * TUNING.enemyScale; // lika lång som UFO:t är bred
    if (!this.shownDir[id]) this.shownDir[id] = en.dir;
    if (this.warp[id] <= 0 && this.shownDir[id] !== en.dir) this.warp[id] = WARP_TIME;
    this.warp[id] = Math.max(0, this.warp[id] - dt);
    if (this.warp[id] < WARP_TIME / 2) this.shownDir[id] = en.dir; // byter håll när den är som smalast
    const open = this.warp[id] > 0 ? Math.abs(this.warp[id] / WARP_TIME - 0.5) * 2 : 1; // 1 = hel, 0 = strimma
    const side = this.shownDir[id];
    const wantPitch = en.charge > 0 ? 0 : Math.max(-0.25, Math.min(0.25, Math.atan2(en.velY, Math.abs(en.velTheta) * RADIUS + 6)));
    this.triPitch[id] += (wantPitch - this.triPitch[id]) * (1 - Math.exp(-9 * dt));
    const s = Math.sin(en.theta), c = Math.cos(en.theta);
    const cp = Math.cos(this.triPitch[id]), sp = Math.sin(this.triPitch[id]);
    const X = [c * side * cp, sp, -s * side * cp], Y = [-c * side * sp, cp, s * side * sp], Z = [s * side, 0, c * side];
    const roll = HUNTER_TILT * side, cb = Math.cos(roll), sb = Math.sin(roll);
    const long = k * Math.max(0.06, open), wide = k * (1 + (1 - open) * 0.7);
    const o = i * 16;
    for (let j = 0; j < 3; j++) {
      m[o + j] = X[j] * long;
      m[o + 4 + j] = (Y[j] * cb + Z[j] * sb) * wide;
      m[o + 8 + j] = (Z[j] * cb - Y[j] * sb) * wide;
    }
    m[o + 3] = m[o + 7] = m[o + 11] = 0;
    m[o + 12] = RADIUS * s; m[o + 13] = en.y; m[o + 14] = RADIUS * c; m[o + 15] = 1;
  }

  private green(e: ArrayLike<number>, x: number, y: number, z: number, k: number, r: number, g: number, b: number): void {
    if (this.greenCount >= MAX_PARTICLES) return;
    this.greenCount = this.puff(this.greenCount, this.greens.instanceMatrix.array as Float32Array, this.greens.instanceColor!.array as Float32Array, e, x, y, z, k, r, g, b);
  }

  /** Varningen före spjutskottet: ett starkt grönt ljus vid nosspetsen som växer, med gnistor som sugs in. */
  private writeCharges(e: ArrayLike<number>, game: Game): void {
    game.enemies.forEach((en, id) => { // fasvändningens ljus: en lodrät strimma
      if (!en.alive || this.warp[id] <= 0) return;
      const shut = 1 - Math.abs(this.warp[id] / WARP_TIME - 0.5) * 2;
      const x = RADIUS * Math.sin(en.theta), z = RADIUS * Math.cos(en.theta);
      for (let i = -4; i <= 4; i++) this.green(e, x, en.y + i * 0.42 * shut, z, (1.5 - Math.abs(i) * 0.27) * shut, 0.05, 2.4, 0.12);
      this.green(e, x, en.y, z, 0.8 * shut, 1.4, 3, 1.2);
    });
    for (const en of game.enemies) {
      if (!en.alive || en.charge <= 0 || en.kind !== 'jagare') continue; // laddningsgnistorna är jägarens
      const p = 1 - en.charge / HUNTER_CHARGE;
      const th = en.theta + (en.dir * hunterNose() * MOBILE_ENEMY_SCALE) / RADIUS;
      const x = RADIUS * Math.sin(th), z = RADIUS * Math.cos(th);
      const flick = 1 + 0.15 * Math.sin(this.time * 38);
      this.green(e, x, en.y, z, (1.8 + 3 * p) * flick, 0.02, 1.3, 0.05);
      this.green(e, x, en.y, z, (1 + 1.4 * p) * flick, 0.05, 2.6, 0.1);
      this.green(e, x, en.y, z, 0.35 + 0.7 * p, 1.4, 3, 1.2);
      for (let i = 0; i < 8; i++) {
        const f = (this.time * 2.2 + i / 8) % 1, ang = i * 2.4, r = (1 - f) * 2.2;
        const tm = th + (Math.cos(ang) * r) / RADIUS;
        this.green(e, RADIUS * Math.sin(tm), en.y + Math.sin(ang) * r, RADIUS * Math.cos(tm), 0.45 * f + 0.1, 0.1, 2.4, 0.15);
      }
    }
  }

  /**
   * En triangel: nosen pekar dit den flyger (vänder mjukt när riktningen byts), nosen lutar upp eller ner med
   * höjdfarten och den rullar i svängarna. Inget snurrande.
   */
  /** Träffreaktion på skrovet: skrovets färg multipliceras med högst 2,0 under HIT_FLASH s (färg, textur och material oförändrade). Återanvänder instansfärgen, inget nytt pass eller material. */
  private hullFlash(mesh: THREE.InstancedMesh, i: number, flash: number, elite = false): void {
    const k = 1 + 1.0 * Math.min(1, flash / HIT_FLASH), c = mesh.instanceColor!.array as Float32Array;
    c[i * 3] = k; c[i * 3 + 1] = k; c[i * 3 + 2] = elite ? k * 0.94 : k; // Elite Enforcer: 6 % mindre blått i instansfärgen är signalen till shadern (bärnstensfärgade kanaler); skrovet påverkas knappt
  }

  private writeTriangle(i: number, en: { theta: number; y: number; velTheta: number; velY: number; dir: number }, id: number, dt: number, mesh: THREE.InstancedMesh = this.tris!, smooth = false, heavy = false, agile = false, elite = false): void {
    const m = mesh.instanceMatrix.array as Float32Array;
    const k = 13 * modelUnit() * ENEMY_SIZE * 0.55 * MOBILE_ENEMY_SCALE * TUNING.enemyScale * (mesh === this.gem ? GEM_L1_SIZE : mesh === this.enf ? (elite ? 1 : ENF_L1_SIZE) : mesh === this.icp ? INT_L1_SIZE : mesh === this.hunt ? HUN_L1_SIZE : 1); // samma diameter som UFO:t; Gemini-modellen (ritas bara på bana 1) är 15 % mindre
    const ease = 1 - Math.exp(-(heavy ? 3 : agile ? 9 : 5) * dt); // heavy (Enforcer): tyngre lutning och krängning
    // nosen pekar dit fienden verkar röra sig på skärmen: egen fart minus kamerans, annars ser den ut att flyga baklänges
    const relTheta = en.velTheta - this.camVelTheta, relY = en.velY - this.camVelY;
    // nosen sitter fast åt flygriktningen. Riktningen byts bara utom bild, så vi sätter den direkt (ingen synlig vändning).
    if (smooth) { // enforcern vänder sig mot dig åt det håll den ligger närmast (kan ske i bild): mjuk girning
      const want = en.dir > 0 ? 0 : Math.PI; let d = want - this.triYaw[id]; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); this.triYaw[id] += d * (1 - Math.exp(-(heavy ? 3 : agile ? 11 : 6) * dt));
    } else this.triYaw[id] = en.dir > 0 ? 0 : Math.PI;
    const sideSpeed = Math.abs(relTheta) * RADIUS;
    const wantPitch = Math.max(-0.6, Math.min(0.6, Math.atan2(relY, sideSpeed + 1)));
    this.triPitch[id] += (wantPitch - this.triPitch[id]) * ease;
    const wantBank = Math.max(-0.9, Math.min(0.9, relY * (agile ? 0.34 : 0.18))); // lutar i svängar uppåt och nedåt
    this.triBank[id] += (wantBank - this.triBank[id]) * ease;
    const s = Math.sin(en.theta), c = Math.cos(en.theta);
    // banans axlar: T längs cylindern, U upp, N rakt ut
    const T = [c, 0, -s], N = [s, 0, c];
    const cy = Math.cos(this.triYaw[id]), sy = Math.sin(this.triYaw[id]);
    // nos (x) vänd framåt eller bakåt, sida (z) följer med
    let X = [T[0] * cy - N[0] * sy, 0, T[2] * cy - N[2] * sy];
    let Z = [T[0] * sy + N[0] * cy, 0, T[2] * sy + N[2] * cy];
    const cp = Math.cos(this.triPitch[id] * (cy >= 0 ? 1 : -1)), sp = Math.sin(this.triPitch[id] * (cy >= 0 ? 1 : -1));
    const Xp = [X[0] * cp, sp, X[2] * cp], Yp = [-X[0] * sp, cp, -X[2] * sp];
    const cb = Math.cos(this.triBank[id]), sb = Math.sin(this.triBank[id]);
    const Yb = [Yp[0] * cb + Z[0] * sb, Yp[1] * cb + Z[1] * sb, Yp[2] * cb + Z[2] * sb];
    const Zb = [Z[0] * cb - Yp[0] * sb, Z[1] * cb - Yp[1] * sb, Z[2] * cb - Yp[2] * sb];
    const o = i * 16;
    m[o] = Xp[0] * k; m[o + 1] = Xp[1] * k; m[o + 2] = Xp[2] * k; m[o + 3] = 0;
    m[o + 4] = Yb[0] * k; m[o + 5] = Yb[1] * k; m[o + 6] = Yb[2] * k; m[o + 7] = 0;
    m[o + 8] = Zb[0] * k; m[o + 9] = Zb[1] * k; m[o + 10] = Zb[2] * k; m[o + 11] = 0;
    m[o + 12] = RADIUS * s; m[o + 13] = en.y; m[o + 14] = RADIUS * c; m[o + 15] = 1;
  }

  /** En UFO: upprätt på sin plats på cylindern, snurrar långsamt runt sin egen lodräta axel (olika fas per fiende). */
  private writeUfo(mesh: THREE.InstancedMesh, i: number, theta: number, y: number, id: number): void {
    const m = mesh.instanceMatrix.array as Float32Array;
    const k = 13 * modelUnit() * ENEMY_SIZE * 0.55 * MOBILE_ENEMY_SCALE * TUNING.enemyScale; // diametern, ungefär som voxelfatet
    const a = this.time * 0.6 + id * 1.9;
    const ca = Math.cos(a) * k, sa = Math.sin(a) * k;
    const o = i * 16;
    m[o] = ca; m[o + 1] = 0; m[o + 2] = -sa; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = k; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = sa; m[o + 9] = 0; m[o + 10] = ca; m[o + 11] = 0;
    m[o + 12] = RADIUS * Math.sin(theta); m[o + 13] = y; m[o + 14] = RADIUS * Math.cos(theta); m[o + 15] = 1;
  }

  /** Lyfter modellens färger med egen glöd (samma textur som självlysande) så detaljerna syns även i mörker. */
  private setShipLift(v: number): void {
    if (this.shipLift === v) return;
    this.shipLift = v;
    const lift = (m: THREE.MeshStandardMaterial | undefined): void => {
      if (!m || !m.isMeshStandardMaterial) return;
      m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = v;
      m.metalness = Math.min(m.metalness, 0.35); // hög metall ser nästan svart ut i en mörk scen
      m.envMapIntensity = 1 + v;
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) { t.anisotropy = gfxAniso(8, this.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; } // skarpare i sneda vinklar
      m.needsUpdate = true;
    };
    this.shipMesh!.traverse((o) => lift((o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined));
    for (const p of this.odSwap) { lift(p.rest as THREE.MeshStandardMaterial); lift(p.od as THREE.MeshStandardMaterial); } // Overdrive-materialet och vilomaterialet får samma lyft: annars fick bara det som råkade sitta på meshen lyftet (det andra blev mörkt)
  }

  /** Lägger glb-skeppet på cylindern, vänt åt det håll skeppet flyger, med rullning och lutning. */
  private placeShipMesh(theta: number, y: number, facing: number, pitch: number, roll: number, extraOut = 0): void {
    const g = this.shipMesh!;
    const s = Math.sin(theta), c = Math.cos(theta);
    // vändningen är en sväng runt höjdaxeln (mot kameran, så att man ser ovansidan), med mjuk början och slut
    const p = this.shipTurn, yaw = Math.PI * this.yawCurve(p);
    const out = Math.sin(Math.PI * p) * (this.pivOn() ? 0 : TURN_ARC) + extraOut; // Alien Gravity Rotation: ingen svängbåge, vrids runt eget centrum // bågen ut mot kameran
    const ya = Math.cos(yaw), yb = Math.sin(yaw);
    const cp = Math.cos(facing * pitch), sp = Math.sin(facing * pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const w = (v: number[]) => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
    const wx = w([cp, sp, 0]), wy = w([-sp * cr, cp * cr, sr]), wz = w([sp * sr, -cp * sr, cr]);
    // facing = -1 vänder skeppet 180° runt höjdaxeln: nos och sida byter håll
    const off = ya * this.shipDef.centre * modelUnit(); // glb-skeppets mitt = voxelskeppets mitt, så skott och flamma stämmer
    const nose = [0, 1, 2].map((i) => ya * wx[i] + yb * wz[i]);
    const side = [0, 1, 2].map((i) => -yb * wx[i] + ya * wz[i]);
    // krängningen läggs runt planets egen nosaxel, så att nosen hålls plan
    const bc = Math.cos(this.turnBank), bs = Math.sin(this.turnBank);
    const up = [0, 1, 2].map((i) => bc * wy[i] + bs * side[i]);
    const wing = [0, 1, 2].map((i) => -bs * wy[i] + bc * side[i]);
    g.matrix.set(
      nose[0], up[0], wing[0], (RADIUS + out) * s + wx[0] * off,
      nose[1], up[1], wing[1], y + wx[1] * off,
      nose[2], up[2], wing[2], (RADIUS + out) * c + wx[2] * off,
      0, 0, 0, 1,
    );
    // större än fienderna, och något större när kameran backat ut på en smal skärm (men bara roten ur, annars blir det för stort)
    const k = (modelUnit() / this.shipMeshUnit) * TUNING.shipScale;
    this.setShipLift(TUNING.shipLift);
    g.matrix.scale(new THREE.Vector3(k, k, k));
    g.matrixWorldNeedsUpdate = true;
  }

  /** Kub med godtycklig rotation (tre axlar i världen). */
  private writeRotated(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, k: number,
    ex: number[], ey: number[], ez: number[], r: number, g: number, b: number): void {
    const m = mesh.instanceMatrix.array as Float32Array;
    const o = i * 16;
    m[o] = ex[0] * k; m[o + 1] = ex[1] * k; m[o + 2] = ex[2] * k; m[o + 3] = 0;
    m[o + 4] = ey[0] * k; m[o + 5] = ey[1] * k; m[o + 6] = ey[2] * k; m[o + 7] = 0;
    m[o + 8] = ez[0] * k; m[o + 9] = ez[1] * k; m[o + 10] = ez[2] * k; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const col = mesh.instanceColor!.array as Float32Array;
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }

  private setGlow(count: number): void {
    this.glow.count = count;
    this.glow.instanceMatrix.needsUpdate = true;
    this.glow.instanceColor!.needsUpdate = true;
  }

  private writeModel(i: number, model: VoxelModel, theta: number, y: number, facing: number, glow = 1, scale = 1): number {
    const t = this.tmp;
    const unit = modelUnit() * scale, size = cube() * scale;
    for (const v of model) {
      localToWorld(theta, y, facing, v.dx, v.dy, v.dz, t, 0, unit);
      this.writeBody(i++, t[0], t[1], t[2], size * (v.s ?? 1), theta, v.r * glow, v.g * glow, v.b * glow);
    }
    return i;
  }

  private city!: THREE.Object3D;
  private towers: CityTowers | null = null; // ?stad=gammal: reserv, Meshy-tornen ovanpå husens sockel
  private life = new CityLife(); private mood = newMood(); // Living City: stadens stämning (se citylife.ts)
  private hq: THREE.Object3D | null = null; // bana 1: Project Phantom i stadens mitt, innanför rondellen
  private cityShadows: { mesh: THREE.Mesh; setDir(x: number, z: number): void } | null = null; // skyskrapornas markskuggor (High och Ultra): skapas aldrig i Auto, Low eller Medium
  private metro: CityMetro | null = null; // bana 1: metropolen av fyra Meshy-byggnader (standard); laddas i bakgrunden
  private cylinder!: ReturnType<typeof makeCylinder>;
  private rings: ReturnType<typeof makeRing>[] = [];
  private desert: Desert | null = null;
  private ice: IceWorld | null = null;
  private volcano: VolcanoWorld | null = null;
  private neonBoost = { value: 1 }; // skepp 2: neonlinjerna lyser starkare medan railgunen laddar
  private chargeGlow = { value: 0 }; // skepp 2: hela planet lyser upp grönt medan railgunen laddar
  private railFx: ReturnType<typeof makeRailBeam> | null = null;
  private pulseFx: ReturnType<typeof makePulseRing> | null = null;
  private readonly noArc = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('energibage') === '0';
  private readonly arcBlue = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('energibage') === 'bla'; // provläge: Horizon Energy Arc, tunn blå båge i kajkantens färg
  private thinRing: THREE.TorusGeometry | null = null; // ringens ursprungliga rör medan den tunna energikonturen på bana 1 används
  private ringFull: THREE.TorusGeometry[] = []; // ringarnas vanliga rör, sparas när bana 3 byter till tunnare
  private sandstorm = makeStorm(IS_MOBILE ? 3 : 4);
  private stormTime = 0;
  private stormClock = 0;
  // felsökning av svart flimrande streck: ?utanbloom, ?utanstreck, ?utanring, ?utancylinder stänger av en sak i taget, för test
  /** Bana 1:s panoramiska stadssiluett (standard: diskret rörlig, 2). Dev-länkar för jämförelse (bara dev-bygget): &skylinestilla = fast i världen, &skylinegammal = den tidigare bakgrunden utan panorama. */
  private cityYaw = 0; private cityPrev: number | null = null; private cityCam = new THREE.Object3D(); // bana 1: stadsringens löpande vridning, kamerans vinkel förra bildrutan och kamerans läge i stadens vridna rum (för gallringen av skymda hus)
  private skyYaw = 0; private skyPrev: number | null = null; // bana 1: panoramats löpande vridning och kamerans vinkel förra bildrutan
  private skyMode = import.meta.env.DEV ? ((q) => q.has('skylinegammal') ? 0 : q.has('skylinestilla') ? 1 : 2)(new URLSearchParams(location.search)) : 2;
  /** Cylinderjämförelse på bana 1 (dev-länk &cyl=a|b|c): E = standard (Energy Containment Field). Jämförelselägen (bara dev): A = öppen arena, B = den ursprungliga cylindern, C = mycket diskret transparent energivägg med tunn kontur, D = tunn kontur + B:s lodräta linjer svagt, starkast vid sidorna, E = Energy Containment Field: kontur med kärna och turkosa segment + 16 lodräta linjer, starkast nära kameran. */
  private test = ((q) => ({ bloom: q.has('utanbloom'), lines: q.has('utanstreck'), ring: q.has('utanring'), cylinder: q.has('utancylinder') }))(new URLSearchParams(location.search));
  private forceStorm = new URLSearchParams(location.search).has('storm'); // ?storm: stormen ligger på hela tiden, för test
  /** 0–1: stormens styrka just nu. */
  storm = 0;
  private gems = makeCrystalMesh(80);
  private gemDummy = new THREE.Object3D();
  private shield = makeShieldMesh();
  private carry = makeCarriedShieldMesh();
  private shock = makeShockwave(RADIUS + 0.6);
  private plasmaStorm = makePlasma(RADIUS + 0.8);
  /** 0–1: hur djupt i slow motion bilden är. */
  slow = 0;
  private rift = makeRift();
  private sand = makeSandPlume();
  private space: THREE.Object3D[] = []; // stjärnor, golvglöd och nebulosa: bara på bana 1
  private ambient!: THREE.AmbientLight;
  private sun!: THREE.DirectionalLight;

  /** Byter miljö: bana 1 är staden, bana 2 öknen. */
  setLevel(level: number): void {
    this.tintEl.style.background = LEVEL_TINT[Math.min(LEVEL_TINT.length, Math.max(1, level)) - 1];
    const desert = level === 2, ice = level === 3, lava = level === 4;
    if (desert) this.showBoss2();
    if (ice) this.showUfoBoss();
    if (ice && !this.ice) { this.ice = makeIce(RADIUS, IS_MOBILE ? 400 : 1000); this.scene.add(this.ice.group); }
    if (this.ice) this.ice.group.visible = ice;
    if (lava) { this.loadFiende4(); this.loadDronare(); }
    if (lava && !this.volcano) { this.volcano = makeVolcano(RADIUS, IS_MOBILE ? 400 : 1000); this.scene.add(this.volcano.group); }
    if (this.volcano) this.volcano.group.visible = lava;
    if (desert && !this.desert) { this.desert = makeDesert(RADIUS, IS_MOBILE ? 350 : 800); this.scene.add(this.desert.group); }
    this.city.visible = !desert && !ice && !lava;
    if (this.towers) this.towers.group.visible = this.city.visible;
    if (this.metro) this.metro.group.visible = this.city.visible;
    if (this.blocks) this.blocks.visible = this.city.visible;
    // cylindern följer banans ljus: lila i staden, guld och koppar i öknen
    (this.cylinder.material.uniforms.uColor.value as THREE.Color).setRGB(desert ? 1.0 : ice ? 0.4 : lava ? 0.3 : 0.5, desert ? 0.52 : ice ? 0.85 : lava ? 0.055 : 0.2, desert ? 0.16 : ice ? 1.0 : lava ? 0.012 : 1.0); // bana 4: mörk röd (mörkt, inte ljust orange)
    for (const r of this.rings) {
      r.material.color.setRGB(desert ? 1.0 : ice ? 0.5 : lava ? 1.0 : 0.55, desert ? 0.55 : ice ? 1.25 : lava ? 0.28 : 0.26, desert ? 0.18 : ice ? 1.7 : lava ? 0.05 : 1.0);
      if (r.material.fog === ice) { r.material.fog = !ice; r.material.needsUpdate = true; } // isringen är självlysande och ska inte dimmas bort på bortre sidan
    }
    this.rings[1].visible = desert || ice || lava; // nedre ringen är dold bara på bana 1; övriga banor oförändrade
    if (this.thinRing) { this.rings[0].geometry.dispose(); this.rings[0].geometry = this.thinRing; this.thinRing = null; } // den tunna energikonturen (bana 1) lämnas tillbaka innan banans egna ringar räknas
    // bana 3: ringarna är lite tunnare (isblå och självlysande, så de tar bloom)
    this.rings.forEach((r, i) => {
      const slim = ice ? 0.07 : i === 0 && this.city.visible ? 0.055 : 0; // bana 3: lite tunnare; bana 1: övre ringen tunn och elegant
      if (slim) { if (!this.ringFull[i]) this.ringFull[i] = r.geometry; else r.geometry.dispose(); r.geometry = new THREE.TorusGeometry(RADIUS, slim, 6, 256).rotateX(Math.PI / 2); }
      else if (this.ringFull[i]) { r.geometry.dispose(); r.geometry = this.ringFull[i]; this.ringFull[i] = undefined as unknown as THREE.TorusGeometry; }
    });
    for (const o of this.space) o.visible = !desert && !ice && !lava;
    if (this.desert) this.desert.group.visible = desert;
    (this.scene.fog as THREE.Fog).color.set(desert ? 0x5a2414 : ice ? 0x0a2848 : lava ? 0x080201 : 0x061018);
    // I öknen kommer ljuset varmt och lågt från solens håll (vänster), med svagt lila motljus i skuggorna.
    this.ambient.color.set(desert ? 0x8a5a90 : ice ? 0x5878b0 : lava ? 0x2a0c06 : 0xffffff);
    this.sun.color.set(desert ? 0xffa050 : ice ? 0xb8dcff : lava ? 0xff6a30 : 0xffffff);
    this.sun.intensity = desert ? 3 : ice ? 2.7 : lava ? 1.2 : 1.2;
    if (desert || ice || lava) this.sun.position.set(-10, 1.5, -7); else this.sun.position.set(-3, 5, 2);
    this.levelKind = desert ? 'oken' : ice ? 'is' : lava ? 'lava' : 'stad';
    if (GFX.reflections === 'scene' || GFX.lighting === 'local') this.premiumLevel(this.levelKind);
  }

  /** Bana 1: de blinkande fönstrens tid, andel och takt (värdena kommer från panelen) skickas till stadens shader. */
  /** Bana 1:s varning: fönstren blinkar rött (0/1, kommer från manuset). */
  game1Alert = 0;
  private updateWindows(): void {
    let mcam: THREE.Camera = this.camera;
    { // stadsringen (hus, skyltar, trafik, markens vägnät och arenagolv) följer kameran delvis, så den rör sig med TUNING.cityRate av kamerans fart (0,8 = godkänt värde; reglaget "Stadens rotationshastighet" i dev-panelen). Räknas upp löpande, så varken kameraomslaget eller en ändring av reglaget ger något hopp; flyghastighet och fysik är orörda
      if (this.cityPrev !== null) this.cityYaw = (this.cityYaw + (1 - (TUNING.cityRate ?? CITY_RATE)) * angleDiff(this.camTheta, this.cityPrev)) % (2 * Math.PI); this.cityPrev = this.camTheta;
      const a = this.cityYaw, c = Math.cos(a), s = Math.sin(a), p = this.camera.position;
      if (this.metro) this.metro.group.rotation.y = a; if (this.blocks) { this.blocks.rotation.y = a; this.blocksUpd?.(p.x * c - p.z * s, p.x * s + p.z * c); } if (this.signs) { this.signs.mesh.rotation.y = a; this.signs.mesh.updateMatrix(); } if (this.traffic) { this.traffic.mesh.rotation.y = a; this.traffic.mesh.updateMatrix(); } this.ground.material.uniforms.uCityRot.value = a; if (this.havOn) this.ground.material.uniforms.uTime.value = this.time;
      if (this.hq) { this.hq.rotation.y = a + HQ_YAW; this.hq.visible = this.ground.visible; }
      if (this.cityShadows) { const sp = this.sun.position, dx = -sp.x, dz = -sp.z, m = this.cityShadows.mesh; m.rotation.y = a; m.visible = this.ground.visible; this.cityShadows.setDir(dx * c - dz * s, dx * s + dz * c); } // skuggorna pekar bort från solen i världen, omräknat till stadens vridna rum
      this.cityCam.position.set(p.x * c - p.z * s, p.y, p.z * c + p.x * s); mcam = this.cityCam as unknown as THREE.Camera; // gallringen räknar i stadens eget rum
    }
    this.metro?.update(this.time, TUNING.windowBlink, TUNING.windowBlinkSpeed, this.game1Alert, mcam, this.mood, this.cityYaw);
    const u = ((this.city as THREE.Mesh | undefined)?.material as THREE.Material | undefined)?.userData.windowUniforms;
    if (!u) return;
    u.uTime.value = this.time;
    u.uBlink.value = TUNING.windowBlink;
    u.uBlinkSpeed.value = TUNING.windowBlinkSpeed;
    u.uAlert.value = this.game1Alert;
    this.towers?.update(this.time, TUNING.windowBlink, TUNING.windowBlinkSpeed, this.game1Alert);
  }

  /** Stormen räknar bara tid medan bana 2 spelas, så den står still på startsidan. */
  private updateStorm(dt: number, game: Game): void {
    const played = Math.max(0, game.time - this.stormClock);
    this.stormClock = game.time;
    this.stormTime = game.level === 2 ? this.stormTime + played : 0;
    this.storm = game.level !== 2 ? 0 : this.forceStorm ? 1 : stormAmount(this.stormTime, TUNING.stormEvery);
    const u = this.sandstorm.material.uniforms;
    this.sandstorm.visible = this.storm > 0.001 && TUNING.stormStrength > 0;
    u.uTime.value += dt;
    u.uAmount.value = this.storm * TUNING.stormStrength;
    u.uPan.value = this.camTheta * 6;
    u.uAspect.value = this.camera.aspect;
  }

  /** Staden (en instanserad mesh med fönster i shadern) och två tunna ljusringar uppe och nere. Byggs en gång. */
  private writeTrack(): void {
    const mode = cityMode(location.search); // ?stad=: (standard) metropolen, gammal = blockhus + torn (reserv), ingen = bara blockhusen. Aldrig två system samtidigt.
    if (mode === 'metro') { this.city = new THREE.Group(); this.scene.add(this.city);
      if (import.meta.env.DEV && new URLSearchParams(location.search).get('hav') === '1') { // dev-provläge: hav och kajkant runt staden. Nivån följer grafikprofilen (Auto: efter stadens texturnivå); &havniva=1–4 tvingar en nivå
        const qh = new URLSearchParams(location.search), t = GFX.textureTier ?? pickMetroTier(location.search, IS_MOBILE, this.gpuName()), n = Number(qh.get('havniva')) || (GFX.preset === 'ultra' ? 4 : GFX.preset === 'high' ? 3 : GFX.preset === 'medium' ? 2 : GFX.preset === 'low' ? 1 : t === 'hog' ? 3 : 1); // Auto: nivå 3 på starka grafikkort, annars den lätta nivån 1 (nivå 2 kostade ca 0,9 fps på Intel HD 520)
        this.ground.material.defines.HAV = Math.min(4, Math.max(1, Math.round(n))); this.ground.material.uniforms.uHavN.value = makeWaterNormals(Math.min(this.renderer.capabilities.getMaxAnisotropy(), [4, 8, 16, 16][Math.min(4, Math.max(1, Math.round(n))) - 1])); if (qh.get('havspegel') === '1' || qh.get('havspegel') === '2' || qh.get('havspegel') === '3') this.ground.material.defines.HAVSKY = Number(qh.get('havspegel')); this.ground.material.needsUpdate = true; this.havOn = true;
        { // kajmur med verklig höjd (ett ritanrop, ca 770 trianglar): en låg mur längs kajens ytterkant med en turkos ljuslist under krönet
          const H = 0.32, R0 = 52.42, R1 = 52.7, seg = 128, wm = new THREE.ShaderMaterial({ side: THREE.DoubleSide, fog: false, vertexShader: 'varying float vH; varying float vTop; void main() { vH = position.y; vTop = normal.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float vH; varying float vTop; void main() { float l = vH - ' + (H * 0.72).toFixed(3) + '; vec3 c = vec3(0.03, 0.034, 0.06) * (0.7 + 0.5 * vTop) + vec3(0.04, 0.7, 0.75) * exp(-l * l * 900.0) * (1.0 - vTop) * 0.9; gl_FragColor = vec4(c, 1.0); }' });
          for (const g of [new THREE.CylinderGeometry(R1, R1, H, seg, 1, true).translate(0, H / 2, 0), new THREE.CylinderGeometry(R0, R0, H, seg, 1, true).translate(0, H / 2, 0), new THREE.RingGeometry(R0, R1, seg).rotateX(-Math.PI / 2).translate(0, H, 0)]) this.ground.add(new THREE.Mesh(g, wm)); }
        const hl = Number(this.ground.material.defines.HAV); if (hl >= 3 && qh.get('havrefl') !== '0') { const sz = this.renderer.getDrawingBufferSize(new THREE.Vector2()), k = hl >= 4 ? 1 : 0.5; // High: halv upplösning, Ultra: full
          this.havRT = new THREE.WebGLRenderTarget(Math.max(64, Math.round(sz.x * k)), Math.max(64, Math.round(sz.y * k)), { type: THREE.HalfFloatType }); this.ground.material.uniforms.uHavRefl.value = this.havRT.texture; this.ground.material.defines.HAVREFL = 1; } console.info('[stad] hav, nivå ' + this.ground.material.defines.HAV); }
      if (import.meta.env.DEV && new URLSearchParams(location.search).has('kvarter')) this.loadBlocks(); // dev-provläge: Neon City – Metropolitan Core (kvarter mellan rondellen och ytterringen); måste ligga före första stadsplanen
      this.loadMetro(); // blockhusen byggs inte alls
      this.loadHq(); // Project Phantom i stadens mitt
      if (!IS_MOBILE && !(import.meta.env.DEV && this.blocksOn) && !(import.meta.env.DEV && new URLSearchParams(location.search).get('holo') === '0')) { this.signs = makeCitySigns(planMetropolis(RADIUS), this.renderer.capabilities.getMaxAnisotropy()); this.scene.add(this.signs.mesh); } // Living City: företagsskyltar, PC, bana 1; dev: &holo=0 stänger av
    }
    else {
      const buildings = cityBuildings(RADIUS);
      this.city = makeCityMesh(buildings);
      this.scene.add(this.city);
      if (mode === 'gammal') this.loadTowers(buildings);
    }
    this.rings = [makeRing(RADIUS, HEIGHT, 0.11), makeRing(RADIUS, -0.55, 0.11)];
    this.rings[1].visible = false; // bana 1 (så spelet startar): den nedre ringen under husen är dold; setLevel visar den igen på bana 2–4
    this.scene.add(...this.rings);
    this.cylinder = makeCylinder(RADIUS, HEIGHT);
    this.scene.add(this.cylinder);
  }

  /** Dev-kandidat (&hq): Phantom HQ i stadens mitt. EN mesh (10 000 trianglar, ett ritanrop), modellens egna PBR-texturer; ljuset (turkosa kanaler, skylten, hangarerna) tas ur färgtexturen i materialets shaderkrok (modellen har ingen emissive-textur). Texturnivå: låg 512, medel 1024, hög originalet (4096). */
  private loadHq(): void {
    const tier = GFX.textureTier ?? pickMetroTier(location.search, IS_MOBILE, this.gpuName()); // texturnivå som staden: 512, 1024 eller original (4096)
    new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'models/project_phantom_pass' + (tier === 'hog' ? '' : tier === 'medel' ? '_1024' : '_512') + '.glb').then((gltf) => {
      const g = gltf.scene, box = new THREE.Box3().setFromObject(g), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const kx = HQ_W / size.x, ky = HQ_H / size.y, kz = HQ_D / size.z; // modellen är 1,90 lång, 0,73 djup och 0,65 hög; fronten med skylten vetter mot +z
      const aniso = gfxAniso(16, this.renderer.capabilities.getMaxAnisotropy()), scene = GFX.reflections === 'scene', env = scene ? this.sceneEnv('stad') : this.studioEnv ?? (this.studioEnv = this.makeStudioEnv());
      g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mat = m.material as THREE.MeshStandardMaterial;
        for (const t of [mat.map, mat.normalMap, mat.metalnessMap]) if (t) t.anisotropy = aniso;
        mat.fog = false; // stadens dimma gjorde byggnaden platt och suddig; den är stadens blickfång och ritas utan dimma
        mat.color.setScalar(0.9); mat.envMap = env; mat.envMapIntensity = scene ? 2.6 : 2.3; mat.normalScale.setScalar(1.2);
        const lite = tier !== 'hog'; // Auto, Low och Medium (512- och 1024-texturerna): enklare ljusmodell med samma texturer, miljöreflex och ljuskod. Den fysikbaserade ljusmodellen kostade ca 1 fps på Intel HD 520; High och Ultra behåller den.
        const hook = (sh: { vertexShader: string; fragmentShader: string }): void => {
          const aR = lite ? '/*HQR*/' : '#include <roughnessmap_fragment>', aM = lite ? '/*HQM*/' : '#include <metalnessmap_fragment>';
          if (lite) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n float roughnessFactor = 1.0; float metalnessFactor = 1.0; vec3 hqAlb = vec3(0.0);')
            .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n { vec4 hqMR = texture2D(specularMap, vSpecularMapUv); roughnessFactor = hqMR.g; metalnessFactor = hqMR.b; }\n/*HQR*/\n/*HQM*/\n hqAlb = diffuseColor.rgb; diffuseColor.rgb *= 1.0 - metalnessFactor;')
            .replace('#include <envmap_fragment>', '#ifdef ENVMAP_TYPE_PMREM\n outgoingLight += mix(vec3(0.04), hqAlb, metalnessFactor) * getIBLRadiance(normalize(vViewPosition), normal, roughnessFactor);\n#endif');
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vHqP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vHqP = position;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vHqP; float hqHang = 0.0; float hqTun = 0.0; float hqEdge = 0.0;')
            .replace(aR, aR + '\n { float ax = abs(vHqP.x); hqHang = smoothstep(0.27, 0.31, ax) * (1.0 - smoothstep(0.84, 0.88, ax)) * (1.0 - smoothstep(-0.115, -0.09, vHqP.y)) * (1.0 - smoothstep(0.24, 0.275, vHqP.z)) * smoothstep(-0.075, -0.058, vHqP.z); hqTun = step(0.417, ax) * step(ax, 0.783) * step(vHqP.y, -0.187) * step(-0.316, vHqP.y) * step(-0.335, vHqP.z) * step(vHqP.z, -0.05); hqHang = max(hqHang, hqTun); { float fx = max(ax - 0.78, 0.42 - ax), fy = (vHqP.y + 0.19) * 0.69, fd = max(max(fx, fy), (fx + fy) * 0.74), rear = step(vHqP.z, -0.293) * step(-0.318, vHqP.y); float fr = rear * step(0.0, fd) * (1.0 - smoothstep(0.03, 0.034, fd)); diffuseColor.rgb *= 1.0 - 0.6 * fr * (0.7 + 0.3 * smoothstep(0.0, 0.03, fd)); roughnessFactor = mix(roughnessFactor, 0.45, fr); hqEdge = rear * smoothstep(-0.0015, 0.0, fd) * (1.0 - smoothstep(0.0035, 0.0055, fd)); } diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.056, 0.066) * (0.75 + 0.25 * step(0.1, fract(vHqP.z * 22.0))), hqTun); roughnessFactor = mix(roughnessFactor, 1.0, hqHang); }') // hangarernas inre: bakom portöppningarna i fronten, under taket
            .replace(aM, aM + '\n metalnessFactor *= 1.0 - hqHang; // hangarernas inre speglar inte miljön: belysta matta ytor i kallvitt')
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          #ifdef USE_MAP
          { vec3 hc = texture2D(map, vMapUv).rgb; float hi = max(hc.r, max(hc.g, hc.b));
            float tq = smoothstep(0.08, 0.30, min(hc.g, hc.b) - hc.r); // turkosa ljuskanaler: grönt och blått tydligt över rött
            float lamp = smoothstep(0.82, 1.0, sin(vHqP.x * 120.0)) * smoothstep(-0.2, -0.12, vHqP.y) + step(vHqP.z, -0.06) * (0.35 * smoothstep(0.8, 1.0, sin(vHqP.z * 150.0)) - 0.25 * step(fract(vHqP.z * 22.0), 0.08)); // tunneln: ljusband och panelskarvar tvärs körriktningen // armaturrader i hangartaket
            totalEmissiveRadiance += hc * vec3(0.85, 0.95, 1.1) * 0.13 * ${import.meta.env.DEV && this.blocksOn ? '(1.0 + 2.2 * (1.0 - smoothstep(-0.3, -0.02, vHqP.z)))' : '1.0'} * (1.0 - hqHang) * (0.55 + 0.9 * smoothstep(-0.05, 0.25, vHqP.y)) + vec3(0.04, 0.9, 0.86) * tq * (0.5 + hi) * 1.35 + vec3(0.76, 0.87, 1.0) * hqHang * (1.0 - hqTun) * (0.1 + 0.42 * hi + 0.7 * lamp) * mix(0.16, 1.0, smoothstep(-0.04, 0.2, vHqP.z)) + vec3(0.76, 0.87, 1.0) * hqTun * (0.012 + 0.55 * step(-0.1915, vHqP.y) * smoothstep(0.55, 1.0, sin(vHqP.z * 110.0)) * smoothstep(0.0, 0.05, 0.16 - abs(abs(vHqP.x) - 0.6))) + vec3(0.04, 0.9, 0.86) * hqEdge * 0.85; }
          #endif`); };
        if (lite) { const lm = new THREE.MeshLambertMaterial({ map: mat.map, normalMap: mat.normalMap, specularMap: mat.metalnessMap, envMap: env, side: mat.side, fog: false }); lm.color.copy(mat.color); lm.envMapIntensity = mat.envMapIntensity; lm.normalScale.copy(mat.normalScale); lm.onBeforeCompile = hook; lm.customProgramCacheKey = () => 'projectphantomlite' + (scene ? 's' : ''); m.material = lm; }
        else { mat.onBeforeCompile = hook; mat.customProgramCacheKey = () => 'projectphantom8' + (scene ? 's' : ''); mat.needsUpdate = true; } });
      // PROJECT PHANTOM-skyltar: en stor ljusskylt över frontens skyltband och en motsvarande på bakväggen. Lägen uppmätta ur modellens geometri (frontbandet vid z 0,19–0,26 och y −0,06…0,03, bakväggen vid z −0,34).
      { const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 232; const cx = cv.getContext('2d')!; cx.fillStyle = '#04070b'; cx.fillRect(0, 0, 2048, 232); cx.strokeStyle = 'rgba(40,235,225,0.9)'; cx.lineWidth = 8; cx.strokeRect(6, 6, 2036, 220);
        cx.fillStyle = '#ffffff'; cx.font = '800 168px "Segoe UI", "Trebuchet MS", sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('PROJECT PHANTOM', 1024, 124, 1940);
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
        const sm = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.8, 0.84, 0.84), fog: false, toneMapped: false }), sg = new THREE.PlaneGeometry(HQ_SIGN_W / kx, HQ_SIGN_H / ky);
        const front = new THREE.Mesh(sg, sm); front.position.set(0, -0.04, 0.305); g.add(front); }
      const groundY = METRO_Y - 0.22, depth = HQ_D; // markplanet (makeCityGround): byggnaden står på marken
      g.position.set(-c.x * kx, groundY - box.min.y * ky, -c.z * kz); g.scale.set(kx, ky, kz);
      const wrap = new THREE.Group(); wrap.add(g);
      { // markkontakt: en mjuk mörk skugga på marken under och runt byggnaden (en plan yta, ingen ljuskälla eller skuggkarta)
        const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const cx = cv.getContext('2d')!, gr = cx.createRadialGradient(128, 64, 8, 128, 64, 128); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.62, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); cx.setTransform(1, 0, 0, 0.5, 0, 32); cx.fillStyle = gr; cx.fillRect(0, -64, 256, 256);
        const sh = new THREE.Mesh(new THREE.PlaneGeometry(HQ_W * 1.22, depth * 1.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, fog: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = groundY + 0.03; sh.renderOrder = -1; wrap.add(sh); }
      { // kallvitt ljus som spiller ut på marken framför de två hangarerna och ett turkost sken längs fronten (en plan yta, additiv; ingen ljuskälla)
        const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const cx = cv.getContext('2d')!; cx.fillStyle = '#000'; cx.fillRect(0, 0, 512, 128);
        const band = cx.createLinearGradient(0, 128, 0, 0); band.addColorStop(0, 'rgba(20,150,140,0.5)'); band.addColorStop(0.35, 'rgba(10,70,66,0.16)'); band.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = band; cx.fillRect(0, 0, 512, 128);
        cx.globalCompositeOperation = 'lighter'; for (const hx of [0.5 - 0.3 / 1.1, 0.5 + 0.3 / 1.1]) { const gr = cx.createRadialGradient(hx * 512, 128, 4, hx * 512, 128, 125); gr.addColorStop(0, 'rgba(200,222,255,0.95)'); gr.addColorStop(0.45, 'rgba(120,150,200,0.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 512, 128); }
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; const d = 6;
        const spill = new THREE.Mesh(new THREE.PlaneGeometry(HQ_W * 1.1, d), new THREE.MeshBasicMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.2, 1.2, 1.2) }));
        spill.rotation.x = -Math.PI / 2; spill.position.set(0, groundY + 0.05, (box.max.z - c.z) * kz + d / 2 - 0.4); spill.renderOrder = 2; wrap.add(spill);
        if (import.meta.env.DEV && this.blocksOn) { const back = spill.clone(); back.rotation.z = Math.PI; back.position.z = (box.min.z - c.z) * kz - d / 2 + 0.4; wrap.add(back); } } // kvartersprovläget: samma ljusspill bakom byggnaden (vid de bakre portarna), så den syns bakifrån; byggnaden själv är orörd // bildens nederkant (ljusast) hamnar närmast fronten
      wrap.visible = this.ground.visible; this.hq = wrap; this.scene.add(wrap);
      console.info(`[stad] Project Phantom, nivå ${tier}: ${(size.x * kx).toFixed(1)} × ${(size.z * kz).toFixed(1)} enheter, höjd ${(size.y * ky).toFixed(2)}`);
    }).catch((e) => console.warn('[stad] Project Phantom kunde inte laddas', e));
  }

  private gpuName(): string {
    const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  }

  /** Bana 1: metropolen laddas i bakgrunden. Nivå: ?stad=lag|medel|hog, annars mobil = låg, kraftigt grafikkort = hög, annars medel. Misslyckas laddningen ritas blockhusen i stället. */
  /** Dev-provläget ?kvarter: kvartershusen planeras, en del av höghusen flyttas in bland dem (samma plan för byggnader, skyltar och skuggor), och husen laddas i bakgrunden. &kvarterbudget=1 visar den föreslagna högre triangelbudgeten för High/Ultra, &kvartertorn=0 låter alla höghus stå kvar. */
  private blocksOn = false;
  private havOn = false;
  private havRT: THREE.WebGLRenderTarget | null = null;
  private havCam: THREE.PerspectiveCamera | null = null;
  /** Provläget &hav=1, High och Ultra: scenen ritas en gång till ur kamerans spegelbild under vattenytan; vattnet läser bilden som spegling. */
  private renderHavReflection(): void {
    if (!import.meta.env.DEV) return; // bara dev: koden rensas ur produktionsbygget
    const rt = this.havRT; if (!rt || !this.ground.visible) return;
    const cam = this.camera, v = (this.havCam ??= new THREE.PerspectiveCamera()), gy = this.ground.position.y, pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
    cam.updateMatrixWorld(); cam.matrixWorld.decompose(pos, quat, scl);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(quat), upv = new THREE.Vector3(0, 1, 0).applyQuaternion(quat), tgt = pos.clone().add(dir);
    v.position.set(pos.x, 2 * gy - pos.y, pos.z); v.up.set(upv.x, -upv.y, upv.z); v.lookAt(tgt.x, 2 * gy - tgt.y, tgt.z);
    v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse); v.updateMatrixWorld();
    (this.ground.material.uniforms.uHavTM.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const prev = this.renderer.getRenderTarget(); this.ground.visible = false;
    this.renderer.setRenderTarget(rt); this.renderer.clear(); this.renderer.render(this.scene, v); this.renderer.setRenderTarget(prev); this.ground.visible = true;
  }
  private blocks: THREE.Group | null = null; private blocksUpd: ((x: number, z: number) => void) | null = null;
  private loadBlocks(): void {
    if (!import.meta.env.DEV) return; // bara dev: koden rensas ur produktionsbygget
    const qp = new URLSearchParams(location.search), base = planBlocks(), hv = import.meta.env.DEV ? qp.get('husv2') : null, plan = hv === '2' || hv === '3' ? trimBlocks(diversifyBlocks(base)) : hv === '1' ? diversifyBlocks(base) : base; // &husv2=1: Building Diversity V2 (dev-provläge)
    if (qp.get('kvartertorn') !== '0') setPlanHook((p) => spreadTowers(p, base)); // höghusen placeras alltid efter grundplanen, så de står lika i alla provlägen
    this.blocksOn = true; setSignCap(0.62); { const gm = this.ground?.material as THREE.ShaderMaterial | undefined; if (gm?.defines) { if (!['0', 'prop'].includes(new URLSearchParams(location.search).get('stadsmiljo') ?? '')) { gm.defines.URBAN = 1; gm.needsUpdate = true; } } } // höghusens skyltar växer inte med de förstorade husen
    const tier = GFX.textureTier ?? pickMetroTier(location.search, IS_MOBILE, this.gpuName());
    import('./cityblocksrender').then((m) => m.loadCityBlocks(plan, tier, { env: GFX.reflections === 'scene' ? this.sceneEnv('stad') : undefined, aniso: gfxAniso(8, this.renderer.capabilities.getMaxAnisotropy()), quota: qp.get('kvarterbudget') === '1' ? m.BLOCK_QUOTA.forslag : undefined, towers: planMetropolis(RADIUS), urban: qp.get('stadsmiljo') !== '0', urbanOnly: qp.get('stadsmiljo') ?? '', polish: hv === '2' || hv === '3', mergeLod: hv === '3', green: import.meta.env.DEV && qp.get('stadgron') === '1' ? (hv === '2' || hv === '3' ? diversifyBlocks(base).filter((b) => !plan.some((o) => o.x === b.x && o.z === b.z)) : []) : undefined })).then((b) => {
      this.blocks = b.group; this.blocksUpd = b.update; b.group.visible = this.city.visible; this.scene.add(b.group);
      if (qp.has('debug')) (window as unknown as { __blockStats?: () => unknown }).__blockStats = () => ({ hus: b.instances, trianglar: b.triangles(), ritanrop: b.drawCalls() });
      console.info(`[stad] kvarter: ${b.instances} hus, ${b.triangles()} trianglar (+ ${b.propTriangles} gatumiljö), ${b.drawCalls()} ritanrop, nivå ${tier}`);
    }).catch((e) => console.warn('[stad] kvarteren kunde inte laddas', e));
  }

  private loadMetro(): void {
    const tier = GFX.textureTier ?? pickMetroTier(location.search, IS_MOBILE, this.gpuName());
    import('./citymetrorender').then((m) => m.loadCityMetro(this.renderer, RADIUS, tier, location.search, GFX.reflections === 'scene' ? this.sceneEnv('stad') : undefined)).then((t) => {
      this.metro = t; t.group.visible = this.city.visible; this.scene.add(t.group);
      this.ground.material.uniforms.uDetail.value = t.tier === 'lag' ? 0 : t.tier === 'hog' ? 2 : 1; // vägnätets detaljnivå följer stadens
      if (new URLSearchParams(location.search).has('debug')) (window as unknown as { __cityStats?: () => unknown }).__cityStats = () => t.stats(this.camera);
      console.info(`[stad] metropol, nivå ${t.tier}, ${t.count} byggnader`);
      if (import.meta.env.DEV) setTimeout(() => console.info('[stad] höghus: ' + (t.stats(this.camera) as { triangles: number }).triangles + ' trianglar'), 6000);
      if (import.meta.env.DEV && this.blocksOn) t.group.traverse((o) => { const u = ((o as THREE.Mesh).material as THREE.Material | undefined)?.userData?.uniforms as Record<string, { value: number }> | undefined; if (u?.uRim) { u.uRim.value = 0.28; u.uAlbedo.value = 1.9; u.uNeon.value *= 0.72; for (const k of ['uP0', 'uP1']) { const v = u[k].value as unknown as THREE.Vector3; if (v.y > v.x) v.set(0.16, 0.62, 1.0); else v.set(0.6, 0.16, 0.72); } /* neonbalans: svagare neon och kantglöd, grönt mot isblå turkos, mjukare magenta; fasaderna ljusare så glas och metall syns */ } }); // kvartersprovläget: höghusens siluetter och fasader ljusare, så de bortre inte blir svarta
      if (GFX.shadows !== 'off') import('./cityshadows').then((m) => { const sp = this.sun.position, sh = m.makeCityShadows(planMetropolis(RADIUS), METRO_Y - 0.22, Math.min(1.4, Math.hypot(sp.x, sp.z) / Math.max(0.5, sp.y)), GFX.shadows === 'high' ? 0.62 : 0.5); sh.mesh.visible = this.ground.visible; this.cityShadows = sh; this.scene.add(sh.mesh); console.info('[stad] skuggor: ' + GFX.shadows); });
    }).catch((e) => {
      console.warn('[stad] metropolen kunde inte laddas, blockhusen ritas i stället', e);
      const buildings = cityBuildings(RADIUS), old = makeCityMesh(buildings);
      old.visible = this.city.visible; this.scene.remove(this.city); this.city = old; this.scene.add(old);
    });
  }

  /** ?stad=gammal: laddar de gamla tornen (ovanpå blockhusen) i bakgrunden. Koden hämtas bara i det läget. */
  private loadTowers(buildings: ReturnType<typeof cityBuildings>): void {
    const tier = pickCityTier(location.search, IS_MOBILE, this.gpuName());
    import('./citytowerrender').then((m) => m.loadCityTowers(this.renderer, this.city as THREE.InstancedMesh, buildings, tier, location.search)).then((t) => {
      this.towers = t; t.group.visible = this.city.visible; this.scene.add(t.group);
      console.info(`[stad] gammal nivå ${t.tier}, ${t.count} torn`);
    }).catch((e) => console.warn('[stad] tornen kunde inte laddas, staden ritas som förut', e));
  }

  // --- en bildruta ------------------------------------------------------------------------

  draw(dt: number, game: Game, particles: Particles, quality: number): void {
    this.time += dt;
    this.phaseTier = TUNING.boss1WaveQ > 0 ? TUNING.boss1WaveQ : quality >= 0.7 ? 3 : quality >= 0.4 ? 2 : 1;
    this.recoil *= Math.exp(-dt * 22);
    this.applyPixelRatio(false, quality);

    // kroppar
    let n = 0;
    const ship = game.ship;
    // skyddet efter att du dykt upp syns som en sköld runt skeppet (se writeShield)
    const introHidden = game.introHold > 0 && !game.entryGo; // banintrot: skeppet syns inte förrän texten är borta
    if (this.shipMesh) this.shipMesh.visible = ship.alive && !introHidden;
    if (ship.alive && !introHidden) {
      // När skeppsmodellen har laddats tas reservskeppets lysande kuber bort, annars hänger de kvar på banan.
      if (this.shipMesh) { const turnTo = ship.facing > 0 ? 0 : 1;
        const tt = this.pivOn() ? TUNING.alrTime : TURN_TIME;
        let step = Math.max(-dt / tt, Math.min(dt / tt, turnTo - this.shipTurn));
        if (this.pivOn()) { // kritiskt dämpad fjäder: mjuk start/slut och inga ryck när målet byts mitt i en vändning (snabba omkastningar)
          const w = 6 / Math.max(0.1, TUNING.alrTime), before = this.shipTurn;
          this.pivVel += (w * w * (turnTo - this.shipTurn) - 2 * w * this.pivVel) * Math.min(dt, 0.05);
          this.shipTurn = Math.max(0, Math.min(1, this.shipTurn + this.pivVel * Math.min(dt, 0.05)));
          if (this.shipTurn === 0 || this.shipTurn === 1) this.pivVel = 0;
          if (Math.abs(turnTo - this.shipTurn) < 0.002 && Math.abs(this.pivVel) < 0.02) { this.shipTurn = turnTo; this.pivVel = 0; }
          step = this.shipTurn - before;
        } else this.shipTurn += step;
        // brant sväng: först rullar planet upp på vingen, sedan svänger nosen runt, sist rätar det upp sig
        const bankAmp = this.pivOn() ? 0 : TURN_BANK; // Gravity Pivot: ingen sväng-bankning
        const lean = Math.sign(step) * bankAmp * smooth(0, 0.28, this.shipTurn) * (1 - smooth(0.72, 1, this.shipTurn));
        this.turnBank += (lean - this.turnBank) * Math.min(1, dt * 18);
        // i sandstormen kränger och darrar planet i byarna. Bara i bilden: styrning och träffyta är oförändrade.
        const gust = this.storm * (0.65 + 0.35 * Math.sin(this.time * 1.3) * Math.sin(this.time * 0.47 + 2));
        const bob = gust * (Math.sin(this.time * 7.3) * 0.07 + Math.sin(this.time * 13.7 + 1) * 0.04);
        const sway = gust * (Math.sin(this.time * 3.1) * 0.22 + Math.sin(this.time * 8.9 + 2) * 0.08);
        const nod = gust * (Math.sin(this.time * 4.7 + 1) * 0.045 + Math.sin(this.time * 11.3) * 0.02);
        const done = ship.dodgeLeft > 0 ? 1 - ship.dodgeLeft / SWERVE_TIME : 0;
        const rise = ship.dodgePeak - ship.dodgeFrom;
        const way = Math.abs(rise) > 3 && this.shipModel !== 'klinga' ? Math.sign(rise) : 0; // Phantoms Cloak har ingen båge: rise följer bara din egen höjdändring, så ingen nosvridning // nosen följer bara en stor båge; i det lilla lyftet hålls den plan
        const nose = done > 0 && ship.dodgeFree ? way * Math.sin(Math.PI * done) * SWERVE_NOSE_FREE : done > 0 ? way * Math.sin(Math.PI * 2 * done) * Math.sin(Math.PI * done) * SWERVE_NOSE_ROLL : 0; // pekar ut på vägen dit och in på vägen hem
        const jolt = this.landing(ship);
        this.placeShipMesh(ship.theta + arriveOffset(ship) - (ship.facing * this.recoil) / RADIUS, ship.y + bob + jolt.y + (this.pivOn() ? 0.1 * Math.sin(this.time * 1.1) * (1 - Math.min(1, Math.hypot(ship.velTheta * RADIUS / 16, ship.velY / 11.5) * 2)) : 0), ship.facing, ship.pitch + nose + nod + jolt.nose, (this.pivOn() ? 0 : ship.roll) + (baseRollDeg(this.shipModel) * Math.PI) / 180 + sway + jolt.roll + (this.shipModel === 'klinga' ? 0 : Math.PI * 2 * smooth(0, 1, done))); // Phantom rullar inte: osynlighet i stället (se cloakShift)
        if (this.shipModel === 'klinga') this.cloakShift(ship.dodgeLeft > 0 ? CLOAK_TIME - ship.dodgeLeft : -1, ship.saves);
        if (this.wraithOn && this.shipMesh) { const mk = this.markii;
          let tiltDeg = TUNING.mkTilt;
          if (mk && TUNING.mkSmooth >= 1) { // Alien Smooth Flight: lutningen följer rörelsen, bara visuellt (ingen fysik, träffyta eller styrning läser den)
            const v = Math.min(1, Math.abs(ship.velY) / 10);
            let target = Math.min(30, TUNING.mkTilt + (30 - TUNING.mkTilt) * Math.pow(v, 0.9)); // Gravity Pivot: sammanlagd visuell bankning högst 30°, ingen stapling
            { const h = Math.min(1, Math.abs(ship.velTheta) * RADIUS / TUNING.shipSpeedAngular), hs = h * h * (3 - 2 * h); target = Math.min(30, Math.max(target, TUNING.mkTilt + MK_SPEED_TILT * hs)); } // lutningen ökar mjukt med den faktiska horisontella farten (15° i stillhet, 16° i full fart); den större av fart- och höjdlutningen gäller (ingen stapling), samma utjämning och tak
            const turning = this.shipTurn > 0.001 && this.shipTurn < 0.999;
            const rate = (target > this.mkTiltNow ? TUNING.mkRotSpeed : TUNING.mkReturn) / (turning ? 1 + 2 * TUNING.mkTurnSoft : 1);
            this.mkTiltNow += (target - this.mkTiltNow) * (1 - Math.exp(-dt * rate)); // bildfrekvensoberoende
            tiltDeg = this.mkTiltNow;
          } else if (mk) this.mkTiltNow = TUNING.mkTilt;
          const mir = Math.cos(Math.PI * this.yawCurve(this.shipTurn));
          let sy = 0, sp = 0;
          if (mk) { // Alien Flight Signature: liten motrotation vid acceleration, nosen vrids i diagonal flygning, motroll vid vertikal acceleration (bara visuellt, högst ca 4–5°)
            const fwd = ship.velTheta * RADIUS * ship.facing, k = 1 - Math.exp(-dt * 8);
            if (dt > 0) { this.mkAccH += (Math.max(-1, Math.min(1, ((fwd - this.mkFwdPrev) / dt) / 80)) - this.mkAccH) * k; this.mkAccY += (Math.max(-1, Math.min(1, ((ship.velY - this.mkVyPrev) / dt) / 80)) - this.mkAccY) * k; }
            this.mkFwdPrev = fwd; this.mkVyPrev = ship.velY;
            const on = TUNING.mkSig >= 1 && TUNING.mkSmooth >= 1;
            const tYaw = (on ? 0.07 : 0) * Math.max(-1, Math.min(1, ship.velY / 10)) * mir,
          tHoverRoll = this.pivOn() ? 0.035 * Math.sin(this.time * 1.1) * (1 - Math.min(1, Math.hypot(ship.velTheta * RADIUS / 16, ship.velY / 11.5) * 2)) : 0, tPitch = on ? -0.05 * this.mkAccH : 0;
            const r = 1 - Math.exp(-dt * TUNING.mkRotSpeed * 0.6);
            this.mkSigYaw += (tYaw - this.mkSigYaw) * r; this.mkSigPitch += (tPitch - this.mkSigPitch) * r;
            sy = this.mkSigYaw; sp = this.mkSigPitch - (this.pivOn() ? 0.6 * THREE.MathUtils.degToRad(25) * Math.sin(Math.PI * this.shipTurn) : 0); // nosen lutar mot kameran mitt i vändningen: ovansidan syns
            tiltDeg += THREE.MathUtils.radToDeg(tHoverRoll); // exp: svagt rullande svävning i stillhet
            if (on) tiltDeg += -4 * this.mkAccY * Math.max(0, 1 - (tiltDeg - TUNING.mkTilt) / 30); // motroll
          }
          const a = THREE.MathUtils.degToRad(tiltDeg) * mir; /* lutningen mot kameran speglas när skeppet vänds 180° (annars visas ovansidan olika åt höger och vänster) */ (this.shipMesh.userData.wrap as THREE.Object3D).rotation.set(a, sy, sp); this.jets!.group.rotation.set(a, sy, sp); for (const m of this.wraithMats) { const wantEnv = mk && TUNING.mkEnvNew >= 1 ? (this.studioEnv ??= this.makeStudioEnv()) : this.scene.environment; if (m.envMap !== wantEnv) { m.envMap = wantEnv; m.needsUpdate = true; } /* three r187: envMapIntensity gäller bara med eget envMap */ m.metalness = TUNING.mkMetal; m.roughness = TUNING.mkRough; m.envMapIntensity = TUNING.mkEnv; m.normalScale.set(TUNING.mkNormal, TUNING.mkNormal); m.emissiveIntensity = TUNING.mkEmis; m.color.set(WRAITH_TUNE.mkTint); } } // absolut vinkel ur modellens ursprungliga orientering, motorlågorna följer med; påverkar inget annat
        if (this.markii) { // C7.1: kanaler och kärnor följer energin (relativ 0,4–1,5); kärnornas Overdrive-nivå (1,64) är oförändrad mot C7 så att V-effekten bevaras
          const k0 = ship.arrive > 0 && (game.introHold <= 0 || game.entryGo) ? Math.min(1, ship.arrive / ARRIVE_TIME) : 0; // entrén: kraftig turkos energi som tonas ned till normalnivån medan skeppet bromsar (samma kurvor och masker, bara en högre energinivå; aldrig över Overdrive)
          const e = Math.max(this.jets!.energy, Math.min(1.4, this.jets!.energy + 0.55 * k0)), ch = lut(e, CH_LUT); // vertikal manöver höjer kärnorna något
          this.chanU.value = ch; this.coreG.value = lut(e, CORE_GLOW); energyU.value = lut(e, WIDE_ENERGY); /* dynamiska energikanaler: de breda kanalernas egen nivå */ this.coreU.value = lut(e, CORE_TOT) + 0.5 * Math.min(1, Math.abs(ship.velY) / 11.5) - ch; // C7.3: kärnornas totala multiplikator direkt (stilla 0,7, flygning 2,4, acceleration 3,2, Overdrive 4,2): tydlig skillnad mellan stilla och flygning
          this.noseU.value = lut(e, NOSE_TOT) - ch; this.noseG.value = this.coreG.value; { const pk = this.zapT > 0 ? Math.max(0, 1 - (1.2 - this.zapT) / 0.35) : 0; this.coreG.value += 1.6 * pk; this.coreU.value += 2.0 * pk; } // aktiveringspuls vid gravitationskärnorna (första ca 0,35 s) /* C7.5: nosens självlysande glöd följer samma kurva som kärnorna */ // C7.3: nosen tillbaka på C7.1-nivån (1,25) och konstant i stillhet/flygning; följer bara Overdrive (e > 1,1)
        }
        if (this.odPulseOn) { const t = game.burstT > 0 ? game.powerTime - game.burstT : -1, u = this.odPulse.value; if (t >= 0 && t < 0.6) { if (this.odPulseMode === '2' || this.odPulseMode === '3' || this.odPulseMode === '4') u.set(smooth(0, 0.12, t) * (1 - smooth(0.14, 0.3, t)), smooth(0.12, 0.24, t), smooth(0.12, 0.16, t) * (1 - smooth(0.3, 0.6, t))); else u.set(Math.min(1, t / 0.04) * (1 - smooth(0.42, 0.6, t)), smooth(0, 0.44, t), t); } else if (u.x !== 0 || u.z !== 0) u.set(0, 0, 0); } // 0–0,44 s svep från aktern till nosen, borta vid 0,6 s; läser Overdrives eget tillstånd
        if (this.odPulseMode === '4' || (import.meta.env.DEV && this.odPulseMode === '3')) { const f = this.odFlow.value, on = game.burstT > 0 && game.powerTime - game.burstT > 0.22 ? 1 : 0; f.x += (on - f.x) * (1 - Math.exp(-Math.min(dt, 0.1) * (on ? 9 : 11))); if (f.x < 0.002 && !on) f.x = 0; else f.y = (f.y + dt) % 600; } // aktiv fas: tonas in efter urladdningen, snabb mjuk återgång (ca 0,3 s) när Overdrive tar slut
        if (this.odSwap.length) { if (this.odWarm > 0 && this.shipMesh!.visible) this.odWarm--; const on = this.odWarm > 0 || this.odPulse.value.x !== 0 || this.odPulse.value.z !== 0 || this.odFlow.value.x !== 0; if (on !== this.odSwapOn) { this.odSwapOn = on; for (const p of this.odSwap) p.mesh.material = on ? p.od : p.rest; } }
        if (this.hyperSurfaceOn) {
          const active = hyperActiveT(), off = hyperOffT();
          const u = this.hyperSurface.value;
          if (this.hyperSurfaceShort) { // 0–0,38 s svep, full till 0,65 s, mjuk uttoning till 1,2 s; därefter helt borta och ingen återkomst vid avaktiveringen
            if (active >= 0 && active < 1.2) u.set(smooth(0, 0.10, active) * (1 - smooth(0.65, 1.2, active)), Math.min(1, active / 0.38), active);
            else if (u.x !== 0) u.set(0, 0, 0);
          }
          else if (active >= 0) u.set(smooth(0, 0.10, active), Math.min(1, active / 0.38), active);
          else if (off >= 0 && off < 0.75) {
            const k = 1 - smooth(0, 0.75, off);
            u.set(k * k, 1, 4 + off); // continuous phase across existing four-second demo
          } else if (u.x !== 0) u.set(0, 0, 0);
        }
        if (this.hyperFx) { const wr = this.shipMesh?.userData.wrap as THREE.Object3D | undefined; if (wr) this.hyperFx.field.rotation.copy(wr.rotation); this.hyperFx.update(this.time, hyperActiveT(), hyperOffT()); } // fältet får modellens egen lutning (annars sticker vingarna ut genom det lägre skalet) // HYPERSHIFT: följer provets tillstånd (bara utseende)
        { const od = game.burstT > 0; if (od && !this.burstPrev) this.zapT = 1.2; this.burstPrev = od; this.zapT = Math.max(0, this.zapT - dt); const el = 1.2 - this.zapT, fk = Math.min(1, Math.max(0, (1.2 - el) / 0.6)); this.zapU.value = this.zapT > 0 ? fk * fk * (3 - 2 * fk) : 0; this.zapTU.value = Math.min(1.25, el / 0.95 * 1.25) - 0.15; } // Overdrive aktiveras: en kort elektrisk urladdning över skrovet som tonas bort på ca 1,2 s (bara utseende)
        this.jets!.update(this.time, dt, game.burstT > 0 ? 1 : shipThrust(ship), game.burstT > 0, (this.pivOn() ? Math.sin(Math.PI * this.shipTurn) * TUNING.alrEnergy : 0), this.pivOn()); if (this.glow.count) this.setGlow(0); } /* överdrift: motorelden på full effekt (lång och blåvit) */
      else n = this.writeShip(n, ship.theta, ship.y, ship.facing, ship.pitch, ship.roll + (baseRollDeg(this.shipModel) * Math.PI) / 180);
    }
    else this.setGlow(0);
    this.enfFxN = 0; this.intFxN = 0; this.gemFxN = 0; this.hunFxN = 0;
    let t = 0, h = 0, w = 0, mo = 0, tf = 0, f4 = 0, dr = 0, ne = 0, ni = 0, ng = 0, nh = 0;
    for (const mesh of this.ufos?.values() ?? []) mesh.count = 0;
    for (let e = 0; e < MAX_ENEMIES; e++) {
      const en = game.enemies[e];
      if (!en.alive) continue;
      if (en.waiting && game.level === 2) continue; // bana 2: en väntande jägare står på andra sidan och ritas inte förrän den släpps in
      if (en.kind === 'dronare') { if (this.drones && dr < DRONARE_MAX) { this.droneGlow!.array[dr] = en.hitFlash * 8; this.writeDrone(dr++, en, e); } continue; } // bana 4: den tunga drönaren
      if (game.level === 4 && this.f4 && en.kind === 'spets') { if (f4 < FIENDE4_MAX) { const left = en.warnUntil - game.time; this.f4Glow!.array[f4] = left > 0 ? 1 - left / L4_WARN : en.shots > 0 ? 1 : 0; this.writeTriangle(f4++, en, e, dt, this.f4); } continue; } // bana 4: den nya fienden ersätter triangeln (typen spets); UFO:na ritas som vanligt
      if (this.warships && en.kind === 'krigsskepp' && w < FLEET_SIZE * 4) { this.writeWarship(w++, en); continue; }
      if (this.hunters && en.kind === 'jagare') { this.writeHunter(h++, en, e, dt); continue; }
      if (en.kind === 'halvmane') { if (this.moons) this.writeMoon(mo++, en); continue; }
      if (en.kind === 'tefat') { if (this.tefat) this.writeTefat(tf++, en); continue; }
      if (this.icp && game.level === 1 && en.kind === 'spets') { this.writeTriangle(ni++, en, e, dt, this.icp, true, false, true); this.hullFlash(this.icp, ni - 1, en.hitFlash);
        { const ib = en.ib; if (ib && (ib.bState === 1 || ib.flashT > 0) && this.intFxN < this.intFx.length) { const fx = this.intFx[this.intFxN++]; fx.theta = en.theta; fx.y = en.y; fx.dir = en.dir; fx.warn = ib.bState === 1 ? Math.max(0, Math.min(1, 1 - ib.bT / 0.5)) : -1; fx.flash = ib.flashT > 0 ? ib.flashT / 0.1 : 0; } }
        continue; } // bana 1: Interceptor; laddas den inte ritas triangeln (aldrig osynlig men träffbar)
      if (this.tris && TRIANGLE_KINDS.includes(en.kind)) { this.writeTriangle(t++, en, e, dt); continue; }
      if (this.hunt && game.level === 1 && en.kind === 'fat') { const tmp = this.enfTmp; tmp.theta = en.theta; tmp.y = en.y; tmp.velTheta = en.velTheta; tmp.velY = en.velY; tmp.dir = en.facing; this.writeTriangle(nh, tmp, e, dt, this.hunt, true); this.hullFlash(this.hunt, nh, en.hitFlash); nh++;
        { const hb = en.hb; if (hb && (hb.lState === 1 || hb.flashT > 0) && this.hunFxN < this.hunFx.length) { const fx = this.hunFx[this.hunFxN++]; fx.theta = en.theta; fx.y = en.y; fx.dir = en.facing; fx.charge = hb.lState === 1 ? Math.max(0, Math.min(1, 1 - hb.lT / hb.lWarn)) : -1; fx.flash = hb.flashT > 0 ? hb.flashT / 0.1 : 0; fx.side = hb.lSide; } } // Predator Lance: uppladdning och mynningsflamma vid klornas spetsar (ritas som puffar i writeShots)
        continue; } // bana 1: Hunter; annars det gamla fatet
      if (this.gem && game.level === 1 && en.kind === 'tvilling') { const tmp = this.enfTmp; tmp.theta = en.theta; tmp.y = en.y; tmp.velTheta = en.velTheta; tmp.velY = en.velY; tmp.dir = en.facing; this.writeTriangle(ng, tmp, e, dt, this.gem, true); this.hullFlash(this.gem, ng, en.hitFlash); ng++; { const gb = en.gb; if (gb && gb.cState === 1 && this.gemFxN < this.gemFx.length) { const fx = this.gemFx[this.gemFxN++]; fx.theta = en.theta; fx.y = en.y; fx.prog = Math.max(0, Math.min(1, 1 - gb.cT / gb.cWarn)); } } continue; } // bana 1: Gemini; annars det lila tefatet
      if (this.enf && game.level === 1 && en.kind === 'skold') { const tmp = this.enfTmp; tmp.theta = en.theta; tmp.y = en.y; tmp.velTheta = en.velTheta; tmp.velY = en.velY; tmp.dir = en.facing; this.writeTriangle(ne, tmp, e, dt, this.enf, true, true, false, en.elite); this.hullFlash(this.enf, ne, en.hitFlash, en.elite); ne++;
        const eb = en.eb; if (eb && (eb.state === ENF_CHARGE || eb.flashT > 0) && this.enfFxN < this.enfFx.length) { const fx = this.enfFx[this.enfFxN++]; fx.k = en.elite ? 1 : ENF_L1_SIZE; fx.theta = en.theta; fx.y = en.y; fx.dir = en.facing; fx.charge = eb.state === ENF_CHARGE ? Math.max(0, Math.min(1, 1 - eb.chargeT / 0.8)) : -1; fx.flash = eb.flashT > 0 ? eb.flashT / 0.16 : 0; fx.side = eb.state === ENF_CHARGE ? 0 : eb.flashSide; } // laddning och mynningsblixt vid de två vapenpiporna (ritas som puffar i writeShots)
        continue; }
      const saucer = this.ufos?.get(en.kind);
      if (saucer) { this.writeUfo(saucer, saucer.count++, en.theta, en.y, e); continue; }
      const model = getEnemyModel(en.kind);
      if (n + model.length <= BODY_CAPACITY) n = this.writeModel(n, model, en.theta, en.y, en.facing, 1, ENEMY_SIZE * TUNING.enemyScale);
    }
    for (const mesh of this.ufos?.values() ?? []) mesh.instanceMatrix.needsUpdate = true;
    if (this.tris) { this.tris.count = t; this.tris.instanceMatrix.needsUpdate = true; }
    if (this.icp) { this.icp.count = ni; this.icp.instanceMatrix.needsUpdate = true; this.icp.instanceColor!.needsUpdate = true; }
    if (this.hunt) { this.hunt.count = nh; this.hunt.instanceMatrix.needsUpdate = true; this.hunt.instanceColor!.needsUpdate = true; }
    if (this.gem) { this.gem.count = ng; this.gem.instanceMatrix.needsUpdate = true; this.gem.instanceColor!.needsUpdate = true; }
    if (this.enf) { this.enf.count = ne; this.enf.instanceMatrix.needsUpdate = true; this.enf.instanceColor!.needsUpdate = true; }
    if (this.drones) { this.drones.count = dr; this.drones.instanceMatrix.needsUpdate = true; this.droneGlow!.needsUpdate = true; }
    if (this.f4) { this.f4.count = f4; this.f4.instanceMatrix.needsUpdate = true; this.f4Glow!.needsUpdate = true; }
    if (this.warships) { this.warships.count = w; this.warships.instanceMatrix.needsUpdate = true; }
    if (this.hunters) { this.hunters.count = h; this.hunters.instanceMatrix.needsUpdate = true; }
    if (this.tefat) { this.tefat.count = tf; this.tefat.instanceMatrix.needsUpdate = true; }
    if (this.moons) { this.moons.count = mo; this.moons.instanceMatrix.needsUpdate = true; (this.moons.geometry.getAttribute('aGlow') as THREE.InstancedBufferAttribute).needsUpdate = true; }
    this.lasers.length = 0;
    this.balls.length = 0;
    this.shots.length = 0;
    { const s = game.ship, c = this.cryoShip; c.on = s.alive && s.cryoT > 0; c.theta = s.theta; c.y = s.y; c.age = CRYO_TIME - s.cryoT; c.left = s.cryoT; }
    for (const b of game.enemyBullets) {
      if (b.alive && b.kind === 'laser') { this.lasers.push(b); continue; }
      if (b.alive && b.kind === 'boll') { this.balls.push(b); continue; }
      if (b.alive) this.shots.push(b);
    }
    this.bodies.count = n;
    this.bodies.instanceMatrix.needsUpdate = true;
    this.bodies.instanceColor!.needsUpdate = true;

    this.writeDebris(particles, game);
    this.updateCamera(dt, ship.theta, ship.velTheta, ship.y);
    this.placeBoss(game.boss, game.level, dt, game);
    this.updateBossWave(game, dt, quality);
    this.updateBossAmbush(game, dt, quality);
    this.updateBossTractor(game, quality);
    this.updateBossPlasma(game, quality);
    this.updateBossRepulsor(game, dt, quality);
    this.updateBossShield(game, dt, quality);
    this.placeBoss2(game.boss, game.level, ship.theta, dt);
    this.placeUfoBoss(game.boss, game.level, dt);
    if (game.level === 1 && !game.entranceOn) this.rift.update(game.boss, this.camera, this.time); else this.rift.mesh.visible = false; // bana 2 kommer ur sanden
    this.sand.update(game.boss, game.level, this.time);
    if (this.desert) this.desert.update(this.time, this.camTheta, this.camera.position);
    if (this.ice && game.level === 3) this.ice.update(this.time, this.camTheta, this.camera.position);
    if (this.volcano && game.level === 4) this.volcano.update(this.time, this.camTheta, this.camera.position);
    if (this.railFx && this.pulseFx) {
      const rail = game.rail, full = rail.charging && rail.charge >= TUNING.railCharge;
      const k = rail.charging ? Math.min(1, rail.charge / Math.max(0.01, TUNING.railCharge)) : 0, beat = full ? 0.25 * Math.sin(this.time * 22) : 0; // pulserar när den är fulladdad
      this.neonBoost.value = 1 + 2.5 * k + (full ? 0.6 * Math.sin(this.time * 22) : 0);
      this.chargeGlow.value = k > 0 ? k * (1.1 + beat) : 0;
      this.railFx.update(rail, this.time);
      this.pulseFx.update(game.pulse, TUNING.shockRadius);
    }
    this.updateStorm(dt, game);
    this.game1Alert = game.cityAlert;
    if (game.level === 1) this.life.update(dt, { level: game.level, bossActive: game.boss.active, entranceOn: game.entranceOn, entrT: game.entr.t, bossDone: game.bossDone, bossTheta: game.boss.theta }, this.mood); // stadens stämning ur spelets befintliga tillstånd (läser bara)
    this.updateWindows();
    if (this.signs) { if (this.signs.mesh.visible) this.signsReady = true; if (this.signsReady) this.signs.mesh.visible = game.level === 1; } // visas först när atlasen är laddad, och bara på bana 1
    if (this.traffic) { this.traffic.mesh.visible = game.level === 1; if (game.level === 1) this.traffic.update(this.time); }
    if (game.level === 1) { if (this.skyPrev === null) this.skyYaw = SKY_DRIFT * this.camTheta; else this.skyYaw = (this.skyYaw + SKY_DRIFT * angleDiff(this.camTheta, this.skyPrev)) % SKY_PERIOD; this.skyPrev = this.camTheta; this.citySky.update(this.time, this.camera.position, TUNING.citySkyGlow, this.skyMode, this.skyMode === 2 ? this.skyYaw : 0); } // panoramats vridning räknas upp löpande ur kamerans rörelse (samma 90 % som förut); den omslagna kameravinkeln gav ett sidohopp på 0,7 bildbredder en gång per varv. Hålls inom en bildperiod (en tredjedels varv), så värdet växer aldrig
    if (import.meta.env.DEV && this.ground.material.uniforms.uHavYaw) this.ground.material.uniforms.uHavYaw.value = game.level === 1 && this.skyMode === 2 ? this.skyYaw : 0; // provläget &havspegel=1: havets horisontspeglingar följer panoramats vridning
    this.ground.material.uniforms.uSky.value = game.level === 1 && this.skyMode > 0 ? 1 : 0; // markens violetta atmosfäriska övergång mot horisonten, följer panoramaläget (låg tidigare av misstag inuti kommentaren ovan och kördes aldrig)
    this.backdrop.rotation.y = this.camTheta * 0.85; // bakgrunden rör sig långsammare än banan = djup

    // ljus: skeppet lyser upp banan runt sig, explosioner blixtrar till
    localToWorld(ship.theta, ship.y, 1, 0, 0, 7, this.tmp);
    this.shipLight.position.set(this.tmp[0], this.tmp[1], this.tmp[2]);
    this.shipLight.intensity = ship.alive ? 2 : 0;
    localToWorld(ship.theta, ship.y, 1, 0, 3, 4.5, this.tmp); // 3 enheter ovanför och 4,5 framför skeppet, mot kameran
    this.fillLight.position.set(this.tmp[0], this.tmp[1], this.tmp[2]);
    this.fillLight.intensity = ship.alive ? (this.markii ? TUNING.mkFill * TUNING.mkDirect : TUNING.shipFill) : 0; // på hela tiden, även under inflygningen, så skrovet ser lika ljust ut
    this.boomLight.intensity *= Math.exp(-9 * dt);

    // glow
    // Glöden tonas ut mjukt när kvaliteten sjunker (full över 0,5, borta under 0,3) i stället för att slås av och på:
    // annars blixtrar hela bilden till varje gång kvaliteten korsar gränsen.
    const bloomTarget = Math.min(1, Math.max(0, (quality - 0.3) / 0.2));
    this.bloomFade += (bloomTarget - this.bloomFade) * (1 - Math.exp(-1.5 * dt));
    this.bloomAllowed = this.bloomFade > 0.02;
    this.updateLook();
    this.cylinder.material.uniforms.uLines.value = this.test.lines ? 0 : game.level >= 2 ? TUNING.desertLines : 0.4; // bana 1: lodräta strecken ca 60 % svagare
    this.cylinder.material.uniforms.uMajor.value = game.level === 1 ? TUNING.cityMajorLines : 1; // bana 1: de starka strecken tonas ner
    const slimBarrier = game.level === 1; // bana 1: Liquid Quantum Field. Ingen cylindervägg och inga lodräta linjer; ringen ritas som ett smalt energiband (kärna, filament, energiknutar, ljusreflexer) på den främre bågen och tonas ut mot ändarna
    const rm = this.rings[0].material as THREE.MeshBasicMaterial & { userData: { uNear?: { value: number }; uCamD?: { value: number } } };
    const ut: { value: number } = (rm.userData as { uT?: { value: number } }).uT ?? { value: 0 }; ut.value = this.time % 1000; // Liquid Quantum Field (bana 1): tid för energins flöde
    if (!rm.userData.uNear) {
      rm.userData.uNear = { value: 0 }; rm.userData.uCamD = { value: 0 }; rm.userData.uT = ut; const un = rm.userData.uNear, ud = rm.userData.uCamD;
      rm.onBeforeCompile = (sh) => {
        sh.uniforms.uNear = un; sh.uniforms.uCamD = ud; sh.uniforms.uT = ut;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vC; varying float vDepth; varying vec3 vWp; varying vec3 vNv; varying vec3 vVp;').replace('#include <project_vertex>', 'vC = position.y * 2.2222;\n#include <project_vertex>\nvDepth = -mvPosition.z; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vNv = normalMatrix * normal; vVp = mvPosition.xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDepth; varying vec3 vWp; varying vec3 vNv; varying vec3 vVp; varying float vC; uniform float uNear, uCamD, uT;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif (uNear > 0.5) { float yv = vC * 0.45; float px = fwidth(yv); float an = atan(vWp.z, vWp.x); float cell = (an / 6.2831853 + 0.5) * 20.0 - uT * 0.11; float id = mod(floor(cell), 20.0); float q = fract(cell); float h = fract(sin(id * 12.9898 + 1.0) * 43758.5453), h2 = fract(sin(id * 78.233 + 2.0) * 12543.531); float ds = (q - (0.3 + 0.4 * h)) * 15.08; float life = smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(uT * (0.45 + 0.25 * h2) + h * 6.2831853)); float cz = exp(-pow(ds / (1.3 + 0.9 * h2), 2.0)) * life; float sp = 1.0 - 0.94 * cz; float fwd = max(0.009, 0.95 * px) * (1.0 + 1.4 * cz); float e1 = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(an * 5.0 - uT * 0.5), 2.0), e2 = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(an * 7.0 + uT * 0.4 + 1.7), 2.0), e3 = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(an * 3.0 - uT * 0.3 + 4.0), 2.0); float o1 = 0.2 * e1 * sp * sin(an * 52.0 + uT * 1.6), o2 = 0.25 * e2 * sp * sin(an * 37.0 - uT * 1.1 + 2.0), o3 = -0.16 * e3 * sp * sin(an * 66.0 + uT * 2.1 + 5.0); float f1 = exp(-pow((yv - o1) / fwd, 2.0)), f2 = exp(-pow((yv - o2) / fwd, 2.0)), f3 = exp(-pow((yv - o3) / fwd, 2.0)); float r1 = 0.5 + 0.5 * sin(an * 70.0 - uT * 4.2), r2 = 0.5 + 0.5 * sin(an * 58.0 - uT * 3.4 + 2.1), r3 = 0.5 + 0.5 * sin(an * 83.0 - uT * 5.0 + 4.4); { float a2 = r1 * r1, a4 = a2 * a2; r1 = a4 * a4 * a2; a2 = r2 * r2; a4 = a2 * a2; r2 = a4 * a4 * a2; a2 = r3 * r3; a4 = a2 * a2; r3 = a4 * a4 * a2; } float wv = exp(-pow((abs(ds) - (1.0 - life) * 6.0) / 0.7, 2.0)) * life * (1.0 - life) * 4.0 * smoothstep(0.0, 0.14, q) * smoothstep(1.0, 0.86, q); float kc = exp(-pow(yv / max(0.012, 0.9 * px), 2.0)) * (0.45 + 0.25 * sin(an * 9.0 - uT * 0.8) * sin(an * 4.0 + uT * 0.37)); float knot = exp(-pow(ds / (0.22 + 0.12 * h2), 2.0)) * exp(-pow(yv / max(0.04, 1.8 * px), 2.0)) * life; float ew = smoothstep(0.0, 0.14, q) * smoothstep(1.0, 0.86, q); float taper = exp(-abs(ds) / (1.6 + 1.4 * h)) * life * ew; float glow = exp(-pow(ds / 1.0, 2.0)) * exp(-pow(yv / 0.1, 2.0)) * life * 0.5; float fs = f1 * 0.55 + f2 * 0.5 + f3 * 0.42; float rf = f1 * r1 + f2 * r2 + f3 * r3; float kn = clamp(cz * 1.6 + taper * 0.6, 0.0, 1.0); vec3 tq = vec3(0.0, 0.85, 0.72); vec3 qc = mix(vec3(0.15, 0.1, 0.66), tq * 0.8, kn) * kc + mix(vec3(0.24, 0.2, 0.9), tq, kn) * fs * (0.7 + 1.5 * taper + 0.9 * wv) + vec3(0.25, 0.9, 0.85) * rf * 0.75 + tq * knot * 1.5 + vec3(0.0, 0.45, 0.48) * glow; qc *= min(1.0, 1.0 / max(max(qc.r, qc.g), max(qc.b, 0.001))); gl_FragColor = vec4(qc, smoothstep(1.0, 0.75, abs(vC))); }\nif (uNear > 0.5) gl_FragColor.a *= smoothstep(uCamD - 26.0, uCamD - 44.0, vDepth);');
        if (import.meta.env.DEV && this.arcBlue) { // samma nät, material och blandning; bara färgberäkningen byts: en tunn sammanhängande linje i yttervägens blå kantfärg (citymaterial: 0.1, 0.75, 1.0) med något ljusare kärna och svag glöd
          const i0 = sh.fragmentShader.indexOf('if (uNear > 0.5) { float yv'), end = 'smoothstep(1.0, 0.75, abs(vC))); }', i1 = sh.fragmentShader.indexOf(end, i0);
          if (i0 >= 0 && i1 > i0) sh.fragmentShader = sh.fragmentShader.slice(0, i0) + 'if (uNear > 0.5) { float yv = vC * 0.45; float px = fwidth(yv); float cw = max(0.032, 1.7 * px); float c1 = yv / cw, g1 = yv / max(0.14, 5.0 * px); float core = exp(-c1 * c1), glow = exp(-g1 * g1); vec3 bl = vec3(0.1, 0.75, 1.0); vec3 qc = bl * (core * 1.0 + glow * 0.42) + vec3(0.5, 0.9, 1.0) * core * core * 0.35; qc *= min(1.0, 1.0 / max(max(qc.r, qc.g), max(qc.b, 0.001))); gl_FragColor = vec4(qc, smoothstep(1.0, 0.75, abs(vC))); }' + sh.fragmentShader.slice(i1 + end.length);
        }
      };
      rm.needsUpdate = true;
    }
    rm.userData.uNear.value = slimBarrier ? 1 : 0; rm.userData.uCamD!.value = -new THREE.Vector3(0, this.rings[0].position.y, 0).applyMatrix4(this.camera.matrixWorldInverse).z; rm.transparent = slimBarrier;
    this.cylinder.visible = !slimBarrier;
    if (slimBarrier && !this.thinRing) { this.thinRing = this.rings[0].geometry; this.rings[0].geometry = new THREE.CylinderGeometry(RADIUS, RADIUS, 0.9, 256, 1, true) as unknown as THREE.TorusGeometry; } // ett smalt band (0,9 högt) i ringens ställe ger yta åt filament och glöd; radie och höjd är desamma
    else if (!slimBarrier && this.thinRing) { this.rings[0].geometry.dispose(); this.rings[0].geometry = this.thinRing; this.thinRing = null; }
    { const add = slimBarrier; rm.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending; rm.depthWrite = !add; }
    this.cylinder.material.uniforms.uFade.value = game.level === 1 ? 1 : 0; // och ut mot botten (bara bana 1)
    if (this.test.ring) for (const r of this.rings) r.visible = false;
    if (import.meta.env.DEV && this.noArc && game.level === 1) this.rings[0].visible = false; // provläge &energibage=0: energibågen ritas inte alls (inget ritanrop, ingen shader, ingen glöd). Spelets övre gräns ligger i spellogiken och är orörd
    if (this.test.cylinder) this.cylinder.visible = false;
    if (import.meta.env.DEV && this.fpsOpt) { // Dev-provläget &fpsopt=1: bildkedjans målbilder har stencilbuffert bara medan cylindern ritas. Stencilen används enbart av cylinderns lodräta streck (hideLines); på bana 1 ritas cylindern inte, och då kostar stencilen mycket utan att synas. Byts bara när behovet ändras (banbyte): målbilderna frigörs och skapas om av Three.js vid nästa ritning, med samma storlek, format och kantutjämning
      const need = this.cylinder.visible; if (need !== this.stencilOn) { this.stencilOn = need; for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) { rt.stencilBuffer = need; rt.dispose(); } } }
    this.bloom.enabled = !this.test.bloom && this.bloomAllowed && TUNING.bloomStrength > 0;
    this.bloom.strength = TUNING.bloomStrength * this.bloomFade * (IS_MOBILE ? 0.6 : 1); // på telefon blir glöden större i förhållande till bilden, så den dras ner
    this.bloom.radius = TUNING.bloomRadius;
    this.bloom.threshold = TUNING.bloomThreshold;
    if (GFX.post === 'extended') { this.bloom.strength *= 1.3; this.bloom.threshold = Math.min(0.98, TUNING.bloomThreshold + 0.1); } // kraftigare glöd men bara från det som verkligen lyser: neon och energi glöder mer, ytorna runt omkring mindre (högre kontrast)
    if (GFX.anisotropy !== null && (this.anisoT -= dt) <= 0) { this.anisoT = 3; const a = Math.min(GFX.anisotropy, this.renderer.capabilities.getMaxAnisotropy()); this.scene.traverse((o) => { const ms = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[] | undefined; if (!ms) return; for (const m of Array.isArray(ms) ? ms : [ms]) for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap]) if (t && t.anisotropy < a) { t.anisotropy = a; t.needsUpdate = true; } }); } // enhetlig texturfiltrering: var tredje sekund höjs alla modellers texturer till profilens nivå (även sådana som laddas senare); Auto har ingen nivå och hoppar över detta
    // Vinjetten är en CSS-overlay (kostar inget). Färgsplittringen är ett helskärmssteg som bara körs vid stora
    // explosioner, aldrig på mobil, och aldrig när kvaliteten sjunkit.
    this.focusOn(game.ship.theta, game.ship.y);
    this.updateBlasts(dt, this.camera.matrixWorld.elements);
    const ca = this.trauma * this.trauma * TUNING.chroma * 0.03 + this.slow * 0.006;
    this.finish.enabled = !this.test.bloom && !IS_MOBILE && quality >= 0.5 && ca > 0.0004;
    this.finish.uniforms.uCA.value = ca;
    if (this.warpOn) { // världsförankrad vid aktiveringspunkten: punkten projiceras till bilden varje bildruta
      const t = hyperActiveT(), u = this.warpU.value;
      if (t >= 0 && (this.warpPrev < 0 || t < this.warpPrev)) { this.warpTheta = game.ship.theta; this.warpY = game.ship.y; }
      this.warpPrev = t;
      if (t >= 0 && t < 0.8 && !this.test.bloom) {
        this.camera.updateMatrixWorld(); // kameran flyttades nyss (updateCamera) men dess matriser räknas annars om först vid ritningen: utan detta projicerades punkten med FÖRRA bildrutans kamera (snett under fart)
        const inv = 1 - t / 0.8, p = (this.warpMode === '4' && this.shipMesh ? this.tmpV.setFromMatrixPosition(this.shipMesh.matrix) : this.tmpV.set(Math.sin(this.warpTheta) * RADIUS, this.warpY, Math.cos(this.warpTheta) * RADIUS)).project(this.camera); // V4: skeppets ritade läge DENNA bildruta (satt av placeShipMesh ovan), ingen eftersläpning
        u.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, 0.02 + 0.55 * (1 - inv * inv * inv), Math.min(1, t / 0.04) * inv * Math.sqrt(inv));
        this.warpA.value.set(this.camera.aspect, t);
      } else if (u.w !== 0) u.w = 0;
    }
    this.vignetteEl.style.opacity = String(Math.min(1, TUNING.vignette + this.slow * 0.6));
    if (this.cloakWarm > 0 && this.shipMesh && this.shipMesh.visible && !this.cloakPass.enabled) { // förvärmning bakom laddningen: Stealth-passets egen maskritning körs tre gånger mot sin lilla målbild (ingenting visas: styrkan nollställs direkt, så utdatasteget läser inte masken)
      this.cloakWarm--; this.cloakPass.render(this.renderer, null as unknown as THREE.WebGLRenderTarget, null as unknown as THREE.WebGLRenderTarget); this.cloakPass.setStrength(false);
    }
    if (import.meta.env.DEV && this.havRT) this.renderHavReflection();
    this.composer.render();
  }

  private zoomed = false;
  /** Testläge (bara dev, &ram=kant): projektionen skjuts nedåt (bara en bildförskjutning via setViewOffset, kameraavstånd och FOV orörda) så att ringvägens främsta yttre kant hamnar ca 7,5 px över nederkanten. */
  private readonly havKant = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('havkant') === '1'; // dev-provläge: samma bildförskjutning, men så att kajens ytterkant hamnar 4 % över nederkanten (vattenremsa i förgrunden)
  private readonly kantPct = import.meta.env.DEV && typeof location !== 'undefined' ? ({ '3': 0.03, '4': 0.04, '5': 0.05, '6': 0.06, '7': 0.07 } as Record<string, number>)[new URLSearchParams(location.search).get('havkant') ?? ''] ?? 0 : 0; // dev-provlägen &havkant=3|4|5|6|7: bilden skjuts uppåt en fast andel av höjden
  private readonly ramKant = import.meta.env.DEV && typeof location !== 'undefined' && (this.havKant || this.kantPct > 0 || new URLSearchParams(location.search).get('ram') === 'kant');
  private kantDy = 0;
  private applyKant(): void {
    const fr = this.frameRect(), tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const cur = -(this.camY - (CITY_BASE_Y - 0.22)) / ((this.camDist - (this.havKant ? 4.7 : 3.6)) * tanV); // ringvägens närkant (radie 51,6) i bildens y-koordinat (−1 = nederkant)
    const dy = this.kantPct > 0 ? -this.kantPct * fr.h : Math.max(this.havKant ? -0.2 * fr.h : 0, ((cur - (-(1 - (2 * (this.havKant ? 0.04 * fr.h : 7.5)) / fr.h))) / 2) * fr.h); // havkant: bilden får även skjutas uppåt (högst 20 % av höjden) // pixlar nedåt
    if (!this.camera.view?.enabled || Math.abs(dy - this.kantDy) > 0.01) { this.camera.setViewOffset(fr.w, fr.h, 0, -dy, fr.w, fr.h); this.kantDy = dy; }
  }

  /** Slow motion: bilden zoomar in på planet och drar det in mot mitten, så att det syns helt. */
  private focusOn(theta: number, y: number): void {
    if (this.zoomed) { this.camera.clearViewOffset(); this.zoomed = false; }
    let sl = this.slow;
    if (this.shipModel === 'klinga') { // Phantom: mjuk inzoomning till ungefär dubbel storlek under hela förloppet, och mjukt tillbaka
      const now = performance.now() / 1000, dt = Math.min(0.1, now - this.zoomNow); this.zoomNow = now;
      this.pZoom += (Math.max(this.slow, this.zoomTarget) - this.pZoom) * (1 - Math.exp(-5 * dt));
      sl = this.pZoom < 0.004 ? 0 : this.pZoom;
    }
    if (sl <= 0) { if (this.ramKant) this.applyKant(); return; }
    this.camera.updateMatrixWorld();
    const p = new THREE.Vector3(RADIUS * Math.sin(theta), y, RADIUS * Math.cos(theta)).project(this.camera);
    const zoom = 1 + (this.shipModel === 'klinga' ? 1.0 : 0.6) * sl, w = this.frameRect().w, h = this.frameRect().h;
    const px = ((p.x + 1) / 2) * w, py = ((1 - p.y) / 2) * h; // planets plats utan zoom
    const at = (from: number, size: number) => { // var utsnittet börjar för att planet ska hamna en bit närmare mitten
      const on = from + (size / 2 - from) * 0.7 * sl;
      return Math.min(size * (1 - 1 / zoom), Math.max(0, from - on / zoom));
    };
    this.camera.setViewOffset(w, h, at(px, w), at(py, h) - (this.ramKant ? this.kantDy / zoom : 0), w / zoom, h / zoom);
    this.zoomed = true;
  }

  private writeDebris(p: Particles, game: Game): void {
    const unit = cube() * 5; // en puff är mycket större än en kub: eld är ett moln, inte en klump
    const m = this.debris.instanceMatrix.array as Float32Array;
    const col = this.debris.instanceColor!.array as Float32Array;
    const e = this.camera.matrixWorld.elements; // kamerans högerled, uppåt och bakåt: puffen vänds mot kameran
    let n = 0;
    this.greenCount = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const life = p.life[i];
      if (life <= 0) continue;
      const frac = life / p.maxLife[i]; // 1 = nyfödd, 0 = slocknad
      if (p.color[i * 3 + 1] > p.color[i * 3] * 1.4) { // bara jägarens explosion är grön: den krymper bort i det täckande lagret
        this.green(e, p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2], unit * p.size[i] * Math.sqrt(frac), p.color[i * 3] * 0.6, p.color[i * 3 + 1], p.color[i * 3 + 2] * 0.6);
        continue;
      }
      const k = unit * p.size[i] * (1.5 - 0.7 * frac); // eld sväller medan den bleknar
      const a = p.rot[i * 2] * 0.3;
      const ca = Math.cos(a) * k, sa = Math.sin(a) * k;
      const o = n * 16;
      m[o] = e[0] * ca + e[4] * sa; m[o + 1] = e[1] * ca + e[5] * sa; m[o + 2] = e[2] * ca + e[6] * sa; m[o + 3] = 0;
      m[o + 4] = e[4] * ca - e[0] * sa; m[o + 5] = e[5] * ca - e[1] * sa; m[o + 6] = e[6] * ca - e[2] * sa; m[o + 7] = 0;
      m[o + 8] = e[8] * k; m[o + 9] = e[9] * k; m[o + 10] = e[10] * k; m[o + 11] = 0;
      m[o + 12] = p.pos[i * 3]; m[o + 13] = p.pos[i * 3 + 1]; m[o + 14] = p.pos[i * 3 + 2]; m[o + 15] = 1;
      // additiv blandning: mörkare = mer genomskinlig. Vitgult först, sedan orange, sist mörkt rött.
      const glow = frac * frac * (3 - 2 * frac) * 0.55;
      const cool = 0.35 + 0.65 * frac;
      col[n * 3] = p.color[i * 3] * glow * (1 + 1.5 * frac);
      col[n * 3 + 1] = p.color[i * 3 + 1] * glow * cool * (1 + 1.5 * frac);
      col[n * 3 + 2] = p.color[i * 3 + 2] * glow * cool * cool * (1 + 1.5 * frac);
      n++;
    }
    n = this.writeLasers(n, m, col, e);
    n = this.writeBalls(n, m, col, e);
    n = this.writeShots(n, m, col, e);
    this.writeCharges(e, game);
    n = this.writeBeamFlare(n, m, col, e, game);
    n = this.writeBurstFlare(n, m, col, e, game);
    n = this.writePhaseFx(n, m, col, e, game);
    this.updateBeam(game);
    if (game.ship.arrive <= 0 && !this.markii) n = this.writeBlinker(n, m, col, e, game); // Mark II har ingen röd blinkande lampa (bara dekoration)
    else if (!this.markii) n = this.writeArrivalStreaks(n, m, col, e, game); // Phantom (Mark II): inga fartstreck, bara energidetaljerna på skrovet lyser under entrén
    n = this.writeTracers(n, m, col, e, game);
    n = this.writeCrystals(n, m, col, e, game);
    this.placeShield(game);
    this.placeCarriedShield(game);
    this.shock.update(game.wave);
    this.plasmaStorm.update(game.plasmaStorm, game.time, this.camera);
    this.greens.count = this.greenCount;
    this.greens.instanceMatrix.needsUpdate = true;
    this.greens.instanceColor!.needsUpdate = true;
    this.debris.count = n;
    this.debris.instanceMatrix.needsUpdate = true;
    this.debris.instanceColor!.needsUpdate = true;
  }

  /** En glödpuff vänd mot kameran. Skriver till instansbuffern och returnerar nästa plats. */
  private puff(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, x: number, y: number, z: number, k: number, r: number, g: number, b: number): number {
    const o = n * 16;
    m[o] = e[0] * k; m[o + 1] = e[1] * k; m[o + 2] = e[2] * k; m[o + 3] = 0;
    m[o + 4] = e[4] * k; m[o + 5] = e[5] * k; m[o + 6] = e[6] * k; m[o + 7] = 0;
    m[o + 8] = e[8] * k; m[o + 9] = e[9] * k; m[o + 10] = e[10] * k; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    col[n * 3] = r; col[n * 3 + 1] = g; col[n * 3 + 2] = b;
    return n + 1;
  }

  /** Liten röd varningslampa under buken som tänds mjukt en gång varannan sekund. */
  /** Skeppets entré: tre ljusa fartstreck bakom skeppet (gnistor på rad) som är långa när det kommer in i full fart och krymper när det bromsar. */
  private writeArrivalStreaks(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, game: Game): number {
    const ship = game.ship;
    if (!ship.alive || ship.arrive <= 0 || (game.introHold > 0 && !game.entryGo)) return n;
    const k = Math.min(1, ship.arrive / ARRIVE_TIME) ** 2; // 1 vid start, 0 när det är framme
    const th0 = ship.theta + arriveOffset(ship);
    const len = 1 + 15 * k, COUNT = 26;
    for (const dy of [-0.5, 0, 0.5]) {
      for (let i = 0; i < COUNT; i++) {
        if (n + 1 > MAX_PARTICLES) return n;
        const f = i / COUNT, fade = (1 - f) * (1 - f) * (0.25 + 0.75 * k); // ljusast närmast skeppet
        const th = th0 - (ship.facing * (1.6 + f * len)) / RADIUS;
        n = this.puff(n, m, col, e, (RADIUS + 0.25) * Math.sin(th), ship.y + dy * (0.6 + 0.5 * (1 - f)), (RADIUS + 0.25) * Math.cos(th), 0.28 * TUNING.modelScale * (1 - 0.5 * f), 0.7 * fade, 1.5 * fade, 2.2 * fade);
      }
    }
    return n;
  }

  private writeBlinker(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, game: Game): number {
    const ship = game.ship, t = this.time % 2.2;
    if (!ship.alive || n + 2 > MAX_PARTICLES || t > 0.4) return n;
    const glow = Math.sin((Math.PI * t) / 0.4); // tänds och släcks mjukt
    // bukens undersida på skeppsmodellen, som andel av längden (uppmätt på modellen)
    const unit = modelUnit(), len = this.shipDef.length * TUNING.shipScale;
    const along = ship.facing * (this.shipDef.centre + 0.04 * len) * unit, up = -0.128 * len * unit;
    const s = Math.sin(ship.theta), c = Math.cos(ship.theta);
    const roll = ship.roll + (baseRollDeg(this.shipModel) * Math.PI) / 180;
    const r = RADIUS + up * Math.sin(roll) + 0.25; // lite framför skrovet, så den inte skyms
    const x = r * s + along * c, y = ship.y + up * Math.cos(roll), z = r * c - along * s;
    n = this.puff(n, m, col, e, x, y, z, 0.22 * TUNING.modelScale, 1.2 * glow, 0.05 * glow, 0.03 * glow);
    return this.puff(n, m, col, e, x, y, z, 0.09 * TUNING.modelScale, 1.6 * glow, 0.3 * glow, 0.2 * glow);
  }

  /**
   * Dina skott som spårljus: ett enda skarpt, långt streck per kanon (vit het kärna, orange kant, svans som
   * bleknar), plus en liten het spets. Strecket är en plan som sträcks längs flygriktningen och vänds mot kameran.
   * Svansen är aldrig längre än skottet har flugit, så strecket växer ut ur nosen.
   */
  private writeTracers(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, game: Game): number {
    const view = [-e[8], -e[9], -e[10]]; // kamerans blickriktning
    this.streakN[0] = 0; this.streakN[1] = 0; this.streakN[2] = 0;
    const sprite = this.shipModel === 'klinga' && this.phantomOk;
    const nsv = PHANTOM_NEW_SHOTS && this.newShotLoaded >= 3 ? (game.burstT > 0 ? 2 : game.weaponT > 0 ? 1 : 0) : -1; // D2.2: vilken av de tre nya skottbilderna (-1 = D2.1)
    const shipLen = this.shipDef.length * modelUnit() * TUNING.shipScale; // Phantom: skottet ritas som den egna bilden, exakt som den är (additiv blandning, svart = osynligt)
    const smat = this.streaks.material as THREE.MeshBasicMaterial, want = sprite ? (nsv >= 0 ? this.newShotTex[0] : this.phantomTex) : this.tracerTex;
    if (smat.map !== want) { smat.map = want; smat.needsUpdate = true; }
    if (nsv >= 0) for (let k = 1; k < 3; k++) { const mm = this.streakSet[k].material as THREE.MeshBasicMaterial; if (mm.map !== this.newShotTex[k]) { mm.map = this.newShotTex[k]; mm.needsUpdate = true; } }
    for (const b of game.bullets) {
      const bm = nsv >= 0 ? Math.max(0, b.mode) : -1, k = bm > 0 ? bm : 0; // skottets egna läge vid avfyringen (inte spelarens aktuella)
      if (!b.alive || n + 4 > MAX_PARTICLES || this.streakN[k] + b.gunCount > STREAKS) continue;
      let s = this.streakN[k]; const sm = this.streakSm[k], sc = this.streakSc[k];
      const vt = b.velTheta * RADIUS, speed = Math.hypot(vt, b.velY) || 1;
      const length = Math.min(sprite ? 4.6 : 3.8, (TUNING.bulletLife - b.life) * speed + 0.3) * (sprite ? PHANTOM_SHOT_LEN : 1) * TUNING.modelScale * (0.92 + 0.16 * ((Math.abs(b.y) * 13.7 + b.theta * 31) % 1)); // lite olika långa, så salvan inte ser mekanisk ut
      const width = 0.3 * TUNING.modelScale;
      const nsLen = bm >= 0 ? Math.min(NEW_SHOT_LEN[bm] * shipLen, (TUNING.bulletLife - b.life) * speed + 0.3) : 0; // D2.2: fast längd (andel av skeppet), bara begränsad av skottets ålder precis vid mynningen
      let gi = 0;
      const sepDir = this.gunSepDir(b.y, b.guns[0].y - b.guns[1].y, b.guns[0].out - b.guns[1].out); // vilken kanon som ligger högst i bilden just nu
      const single = this.shipModel === 'klinga'; // Phantom: ett skott ur nosen i stället för ett ur vardera spjutspets (träffen räknas redan i mitten, så skadan är densamma)
      for (const gun of single ? b.guns.slice(0, 1).map(() => ({ theta: 0, y: 0, out: 0 })) : b.guns.slice(0, b.gunCount)) {
        const first = gi++ === 0;
        const len = bm >= 0 ? nsLen : first ? length : length * 0.72; // andra kanonens streck är kortare, så de två inte smälter ihop vid vågrät eld
        const th = b.theta + gun.theta, y = b.y + gun.y + (single || gi === 3 ? 0 : (first ? sepDir : -sepDir) * GUN_SEPARATION * TUNING.modelScale), r = RADIUS + gun.out; // litet lodrätt avstånd, bara i bilden: mitt i bild ligger kanonerna annars exakt bakom varandra
        const sn = Math.sin(th), cs = Math.cos(th);
        const dx = (vt / speed) * cs, dy = b.velY / speed, dz = -(vt / speed) * sn; // flygriktningen i världen
        let sx = dy * view[2] - dz * view[1], sy = dz * view[0] - dx * view[2], sz = dx * view[1] - dy * view[0]; // sidled: vinkelrätt mot flygriktning och blick
        const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
        const hx = r * sn, hz = r * cs, o = s * 16;
        sm[o] = dx * len; sm[o + 1] = dy * len; sm[o + 2] = dz * len; sm[o + 3] = 0;
        const wd = sprite ? len * (bm >= 0 ? NEW_SHOT_ASPECT * NEW_SHOT_WID[bm] : PHANTOM_ASPECT * PHANTOM_SHOT_WID / PHANTOM_SHOT_LEN) : width; // bildens proportioner (ungefär 5:1) behålls
        sm[o + 4] = sx * wd; sm[o + 5] = sy * wd; sm[o + 6] = sz * wd; sm[o + 7] = 0;
        sm[o + 8] = view[0]; sm[o + 9] = view[1]; sm[o + 10] = view[2]; sm[o + 11] = 0;
        sm[o + 12] = hx - dx * len * 0.5; sm[o + 13] = y - dy * len * 0.5; sm[o + 14] = hz - dz * len * 0.5; sm[o + 15] = 1;
        if (sprite && bm >= 0) { sc[s * 3] = 1; sc[s * 3 + 1] = 1; sc[s * 3 + 2] = 1; } else if (sprite) { const od = game.burstT > 0; sc[s * 3] = od ? 0.6 : 1; sc[s * 3 + 1] = od ? 1.35 : 1; sc[s * 3 + 2] = od ? 1.45 : 1; } // Phantom i Overdrive: samma bild, intensivare energisken (färgmultiplikatorn, inga extra partiklar)
        s++;
        this.streakN[k] = s;
        if (sprite) continue; // bilden har sin egen glöd: ingen extra spets eller glöd ovanpå
        n = this.puff(n, m, col, e, hx, y, hz, 0.58 * TUNING.modelScale, ...[1.5, 0.6, 0.1] as [number, number, number]); // varm glöd runt spetsen
        n = this.puff(n, m, col, e, hx, y, hz, 0.34 * TUNING.modelScale, ...[4.4, 4.0, 3.2] as [number, number, number]); // het vit spets
      }
    }
    for (let k = 0; k < 3; k++) { const mm = this.streakSet[k]; mm.count = this.streakN[k]; if (k === 0 || mm.count > 0 || mm.userData.dirty) { mm.instanceMatrix.needsUpdate = true; mm.instanceColor!.needsUpdate = true; } mm.userData.dirty = mm.count > 0; }
    return n;
  }

  /** Bossens skott: energiklot med vit het kärna, flammande rött skal och en glödande svans. De växer medan de flyger. */
  private writeBalls(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>): number {
    const TAIL = 7;
    for (const b of this.balls) {
      if (n + TAIL + 3 > MAX_PARTICLES) break;
      const g = 0.45 + Math.min(1.6, b.age * 0.5); // växer
      const vt = b.velTheta * RADIUS, speed = Math.hypot(vt, b.velY) || 1;
      const length = Math.min(g * 2.4, b.age * speed);
      const phase = b.velY * 7 + b.velTheta * 90; // olika för varje klot, så de inte flimrar i takt
      for (let i = TAIL; i >= 1; i--) {
        const f = i / TAIL, k = 1 - f * 0.85, back = f * length;
        const th = b.theta - ((vt / speed) * back) / RADIUS;
        const y = b.y - (b.velY / speed) * back + Math.sin(this.time * 22 + phase - i * 1.3) * 0.14 * g * f;
        n = this.puff(n, m, col, e, RADIUS * Math.sin(th), y, RADIUS * Math.cos(th), g * (0.25 + 0.8 * k), 1.1 * k, 0.1 * k * k, 0.12 * f * k);
      }
      const x = RADIUS * Math.sin(b.theta), z = RADIUS * Math.cos(b.theta);
      const flare = 1 + 0.16 * Math.sin(this.time * 31 + phase);
      n = this.puff(n, m, col, e, x, b.y, z, g * 1.55 * flare, 1.7, 0.08, 0.1);
      n = this.puff(n, m, col, e, x, b.y, z, g * 0.9 / flare, 2.8, 0.8, 0.2);
      n = this.puff(n, m, col, e, x, b.y, z, g * 0.45, 3, 2.7, 2.2);
    }
    return n;
  }

  /**
   * Fiendeskott som glödande ljus, var sort med egen form och färg:
   * minor = pulserande röda klot, långa skott = smala lila strålar, droppar = gröna droppar med kort svans.
   */
  /** Enforcers laddning och mynningsblixt: några få puffar vid de faktiska vapenpiporna (framtill, uppe och nere på nosen). */
  private enfFx = Array.from({ length: 4 }, () => ({ theta: 0, y: 0, dir: 1, charge: 0, flash: 0, side: 0, k: 1 }));
  private enfFxN = 0;
  private intFx = Array.from({ length: 6 }, () => ({ theta: 0, y: 0, dir: 1, warn: 0, flash: 0 }));
  private intFxN = 0;
  private hunFx = Array.from({ length: 4 }, () => ({ theta: 0, y: 0, dir: 1, charge: 0, flash: 0, side: 0 }));
  private hunFxN = 0;
  private gemFx = Array.from({ length: 4 }, () => ({ theta: 0, y: 0, prog: 0 }));
  private gemFxN = 0;
  private cryoShip = { on: false, theta: 0, y: 0, age: 0, left: 0 };
  private writeShots(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>): number {
    const MS = TUNING.modelScale;
    const K0 = enforcerScale();
    for (let q = 0; q < this.enfFxN; q++) {
      const fx = this.enfFx[q], K = K0 * fx.k;
      if (n + 12 > MAX_PARTICLES) break;
      for (const sd of [1, -1]) {
        const mth = fx.theta + (fx.dir * ENF_MUZZLE_FWD * K) / RADIUS, my = fx.y + sd * ENF_MUZZLE_UP * K;
        const x = RADIUS * Math.sin(mth), z = RADIUS * Math.cos(mth);
        if (fx.charge >= 0) { // laddning: en växande, flimrande röd glöd i pipan med het kärna mot slutet
          const c = fx.charge, fl = 1 + 0.25 * Math.sin(this.time * 47 + sd * 2 + q);
          n = this.puff(n, m, col, e, x, my, z, (0.18 + 0.7 * c) * fl * MS, 0.9 + 1.6 * c, 0.05 + 0.2 * c * c, 0.03 + 0.1 * c);
          if (c > 0.35) n = this.puff(n, m, col, e, x, my, z, (0.1 + 0.3 * c) * MS, 2.6, 1.6 + c, 1.2 + c);
        } else if (fx.side === sd) { // mynningsblixt från pipan som sköt: kort, kraftig, rödvit
          const f = fx.flash;
          n = this.puff(n, m, col, e, x, my, z, (0.4 + 1.9 * f) * MS, 1.2 * f + 0.4, 0.1, 0.05);
          n = this.puff(n, m, col, e, x, my, z, (0.2 + 0.8 * f) * MS, 3, 2.2 * f, 1.6 * f);
          const th2 = mth + (fx.dir * 0.9 * f) / RADIUS; n = this.puff(n, m, col, e, RADIUS * Math.sin(th2), my, RADIUS * Math.cos(th2), 0.5 * f * MS, 2.4 * f, 0.35 * f, 0.15 * f);
        }
      }
    }
    for (let q = 0; q < this.hunFxN; q++) { // Hunters Predator Lance: bärnstensorange uppladdning vid de två pipspetsarna (växande glöd, het gulvit kärna, gnistor) och en kort, intensiv mynningsflamma
      const fx = this.hunFx[q], HU = hunterUnit();
      if (n + 8 > MAX_PARTICLES) break;
      for (const sd of [1, -1]) {
        const mth = fx.theta + (fx.dir * HUN_MUZZLE_FWD * HU) / RADIUS, my = fx.y + sd * HUN_MUZZLE_UP * HU, x = RADIUS * Math.sin(mth), z = RADIUS * Math.cos(mth);
        if (fx.charge >= 0) {
          const c = fx.charge, fl = 1 + 0.3 * Math.sin(this.time * 58 + sd * 2.3 + q);
          n = this.puff(n, m, col, e, x, my, z, (0.14 + 0.5 * c * c) * fl * MS, 1.1 + 1.5 * c, 0.4 + 0.5 * c, 0.03);
          if (c > 0.3) n = this.puff(n, m, col, e, x, my, z, (0.07 + 0.22 * c) * MS, 2.6, 1.9 + c, 0.6 + c);
        } else if (fx.side === sd) {
          const f = fx.flash;
          n = this.puff(n, m, col, e, x, my, z, (0.3 + 1.2 * f) * MS, 1.8 * f + 0.4, 0.8 * f + 0.1, 0.03);
          n = this.puff(n, m, col, e, x, my, z, (0.14 + 0.5 * f) * MS, 3, 2.6 * f, 1.0 * f);
          const th2 = mth + (fx.dir * 0.8 * f) / RADIUS; n = this.puff(n, m, col, e, RADIUS * Math.sin(th2), my, RADIUS * Math.cos(th2), 0.3 * f * MS, 2.6 * f, 1.3 * f, 0.1 * f);
        }
      }
    }
    for (let q = 0; q < this.intFxN; q++) { // Interceptors förvarning (växande grön gnista med het kärna vid nosen) och mynningsblixt
      const fx = this.intFx[q];
      if (n + 4 > MAX_PARTICLES) break;
      const mth = fx.theta + (fx.dir * 0.46 * K0 * INT_L1_SIZE) / RADIUS, x = RADIUS * Math.sin(mth), z = RADIUS * Math.cos(mth);
      if (fx.warn >= 0) {
        const c = fx.warn, fl = 1 + 0.3 * Math.sin(this.time * 63 + q * 2);
        n = this.puff(n, m, col, e, x, fx.y, z, (0.15 + 0.75 * c * c) * fl * MS, 0.05, 0.7 + 1.5 * c, 0.2 + 0.3 * c);
        n = this.puff(n, m, col, e, x, fx.y, z, (0.08 + 0.3 * c) * MS, 1.2 + 1.5 * c, 3, 1.2 + 1.5 * c);
      } else if (fx.flash > 0) {
        n = this.puff(n, m, col, e, x, fx.y, z, (0.3 + 0.9 * fx.flash) * MS, 0.1, 2.2 * fx.flash + 0.3, 0.4 * fx.flash);
      }
    }
    for (let q = 0; q < this.gemFxN; q++) { // Geminis förvarning: en kristallring som växer in mot en skarp, flimrande kärna
      const fx = this.gemFx[q];
      if (n + 8 > MAX_PARTICLES) break;
      const c = fx.prog, x = RADIUS * Math.sin(fx.theta), z = RADIUS * Math.cos(fx.theta), fl = 1 + 0.25 * Math.sin(this.time * 55 + q);
      n = this.puff(n, m, col, e, x, fx.y, z, (0.12 + 0.55 * c) * fl * MS * GEM_L1_SIZE, 0.1, 0.5 + 0.9 * c, 1.2 + 1.6 * c);
      n = this.puff(n, m, col, e, x, fx.y, z, (0.08 + 0.28 * c) * MS, 1 + 1.6 * c, 2.4, 3);
      const R = 1.7 * (1 - c) + 0.35;
      for (let k = 0; k < 6; k++) { const a = k * (Math.PI / 3) + this.time * 3.2, th = fx.theta + (Math.cos(a) * R) / RADIUS; n = this.puff(n, m, col, e, RADIUS * Math.sin(th), fx.y + Math.sin(a) * R, RADIUS * Math.cos(th), 0.1 * MS, 0.8, 2, 3); }
    }
    { const c = this.cryoShip; // Cryo-effekten på skeppet: en diskret isblå puls vid träffen och några svaga gnistor som kretsar utanför skrovet (täcker inte sikten)
      if (c.on && n + 10 < MAX_PARTICLES) {
        const fade = Math.min(1, c.left / 0.4);
        if (c.age < 0.28) { const f = c.age / 0.28, R = 0.8 + 2.6 * f; for (let k = 0; k < 8; k++) { const a = k * (Math.PI / 4), th = c.theta + (Math.cos(a) * R) / RADIUS; n = this.puff(n, m, col, e, RADIUS * Math.sin(th), c.y + Math.sin(a) * R, RADIUS * Math.cos(th), 0.14 * (1 - f * 0.6) * MS, 0.5 * (1 - f), 1.6 * (1 - f), 2.6 * (1 - f)); } }
        for (let k = 0; k < 3; k++) { const a = this.time * 4 + k * 2.094, th = c.theta + (Math.cos(a) * 1.5) / RADIUS; n = this.puff(n, m, col, e, RADIUS * Math.sin(th), c.y + Math.sin(a) * 1.1, RADIUS * Math.cos(th), 0.09 * MS, 0.3 * fade, 1.0 * fade, 1.7 * fade); }
      } }
    for (const b of this.shots) {
      if (n + 24 > MAX_PARTICLES) break;
      const vt = b.velTheta * RADIUS, speed = Math.hypot(vt, b.velY) || 1;
      /** en puff så här långt bakom skottet */
      const tail = (back: number, size: number, r: number, g: number, bl: number) => {
        const th = b.theta - ((vt / speed) * back) / RADIUS;
        n = this.puff(n, m, col, e, RADIUS * Math.sin(th), b.y - (b.velY / speed) * back, RADIUS * Math.cos(th), size * MS, r, g, bl);
      };
      if (b.kind === 'spjut') { // spjutet: en smal, sammanhängande grön stråle med ljus kärna
        const length = Math.min(8, b.age * speed + 0.3);
        const part = (back: number, size: number, r: number, g: number, bl: number) => {
          const th = b.theta - ((vt / speed) * back) / RADIUS;
          this.green(e, RADIUS * Math.sin(th), b.y - (b.velY / speed) * back, RADIUS * Math.cos(th), size * MS, r, g, bl);
        };
        for (let i = 47; i >= 0; i--) { const f = i / 48, k = 1 - f * f; part(f * length, 0.6 * k + 0.08, 0.02, 1.6, 0.06); }
        for (let i = 47; i >= 0; i--) { const f = i / 48, k = 1 - f * f; part(f * length, 0.24 * k + 0.03, 0.9 * k, 3, 0.7 * k); }
        part(0, 1.2, 0.1, 2.8, 0.2);
        part(0, 0.45, 1.8, 3, 1.5);
      } else if (b.kind === 'gift') { // bana 2:s boss: tjockt, grönt giftklot med het vit kärna och en dragande, flimrande svans
        const length = Math.min(4.5, b.age * speed + 0.3), pulse = 1 + 0.15 * Math.sin(this.time * 18 + b.velY);
        for (let i = 14; i >= 1; i--) { const f = i / 15, k = 1 - f; tail(f * length, 0.3 + 0.9 * k, 0.1 * k, 1.6 * k + 0.1, 0.15 * k); }
        tail(0, 1.9 * pulse, 0.2, 1.7, 0.2);
        tail(0, 1.1, 0.7, 3, 0.5);
        tail(0, 0.5, 2.6, 3, 2.4);
      } else if (b.kind === 'burst') { // Plasma Burst (bana 1): kraftigt lila klot med vitglödande kärna, pulserande glöd, en kort flimrande svans och elektriska bågar. Glödens storlek följer träffradien (BURST_R).
        const length = Math.min(3.2, b.age * speed + 0.3), pulse = 1 + 0.14 * Math.sin(this.time * 16 + b.age * 11 + b.theta * 20), sz = BURST_R * 4.2;
        for (let i = 9; i >= 1; i--) { const f = i / 10, k = 1 - f; tail(f * length, sz * (0.3 + 0.7 * k), 1.0 * k, 0.22 * k, 1.9 * k); }
        tail(0, sz * 1.05 * pulse, 1.2, 0.3, 2.2);
        tail(0, sz * 0.6, 2.0, 1.1, 3.0);
        tail(0, sz * 0.3, 3, 2.9, 3.3);
        const nx = -b.velY / speed, ny = vt / speed; // vinkelrätt mot färdriktningen (i båge/höjd-planet): bågarna hoppar ut från klotet
        for (let i = 0; i < 3; i++) {
          const ph = this.time * 38 + i * 2.1 + b.age * 7;
          if (Math.sin(ph * 1.7) > 0.55) continue; // blixtrar till och från
          const off = Math.sin(ph) * BURST_R * (0.7 + 0.3 * i), back = 0.1 + 0.6 * ((i * 0.37 + this.time * 3.1) % 1);
          const th = b.theta - ((vt / speed) * back) / RADIUS + (nx * off) / RADIUS, y = b.y - (b.velY / speed) * back + ny * off;
          n = this.puff(n, m, col, e, RADIUS * Math.sin(th), y, RADIUS * Math.cos(th), 0.32 * MS, 2.4, 1.9, 3.2);
        }
      } else if (b.kind === 'tung') { // Enforcers Heavy Plasma Bolt: en smal, skarp rödvit kärna med en kort, spetsig elektrisk svans och några hoppande bågar (inte ett runt eldklot)
        const length = Math.min(1.5, b.age * speed + 0.2), pulse = 1 + 0.1 * Math.sin(this.time * 26 + b.age * 13);
        for (let i = 7; i >= 1; i--) { const f = i / 8, k = 1 - f; tail(f * length, 0.2 + 0.5 * k * k, 2.3 * k, 0.16 * k, 0.07 * k); } // tät, spetsig svans (puffarna överlappar)
        tail(0, 1.05 * pulse, 0.9, 0.05, 0.03); // kontrollerad rödglöd
        tail(0, 0.62, 2.6, 0.3, 0.12);
        tail(0, 0.3, 3, 2.7, 2.4); // skarp vitvarm kärna
        const nx = -b.velY / speed, ny = vt / speed;
        for (let i = 0; i < 2; i++) {
          const ph = this.time * 41 + i * 2.7 + b.age * 9;
          if (Math.sin(ph * 1.9) > 0.4) continue; // bågarna blixtrar till och från
          const off = Math.sin(ph) * 0.5, back = 0.12 + 0.55 * ((i * 0.43 + this.time * 3.3) % 1);
          const th = b.theta - ((vt / speed) * back) / RADIUS + (nx * off) / RADIUS, y = b.y - (b.velY / speed) * back + ny * off;
          n = this.puff(n, m, col, e, RADIUS * Math.sin(th), y, RADIUS * Math.cos(th), 0.2 * MS, 3, 1.1, 0.8);
        }
      } else if (b.kind === 'cryo') { // Geminis Cryo Pulse: skarp vit/isblå kristallkärna med roterande skärvor, kall elektrisk glöd och en kort, avsmalnande svans
        const length = Math.min(1.6, b.age * speed + 0.2);
        for (let i = 5; i >= 1; i--) { const f = i / 6, k = 1 - f; tail(f * length, 0.1 + 0.34 * k, 0.08 * k + 0.02, 0.9 * k + 0.1, 2 * k + 0.3); }
        tail(0, 0.72, 0.1, 0.75, 1.8);
        tail(0, 0.32, 1.7, 2.8, 3.2);
        const nx = -b.velY / speed, ny = vt / speed;
        for (let k = 0; k < 4; k++) { const a = this.time * 5.5 + k * (Math.PI / 2), off = 0.42 + 0.1 * Math.sin(a * 2), th = b.theta + (nx * Math.cos(a) * off) / RADIUS; n = this.puff(n, m, col, e, RADIUS * Math.sin(th), b.y + (ny * Math.cos(a) + Math.sin(a)) * off * 0.7, RADIUS * Math.cos(th), 0.09 * MS, 1.3, 2.5, 3); }
      } else if (b.kind === 'lans') { // Hunters Predator Lance: långsmal, spetsig lans: het vitgul kärna, bärnstensorange sken, kort avsmalnande svans och diskreta små elektriska gnistor
        // sammanhängande spjut: täta, överlappande puffar (avståndet mindre än puffens storlek), smal och avsmalnande bakåt, ingen stor rund boll
        const length = Math.min(1.7, b.age * speed + 0.3);
        for (let i = 9; i >= 1; i--) { const f = i / 10, k = 1 - f; tail(f * length, 0.19 + 0.12 * k, 1.5 * k + 0.12, 0.62 * k + 0.05, 0.03 * k); } // bärnstensorange, avtar mot svansens spets
        tail(-0.34, 0.13, 3, 2.2, 0.8); // vass spets framåt
        tail(0, 0.24, 3, 2.7, 1.3); // het gulvit kärna
        const nx = -b.velY / speed, ny = vt / speed;
        for (let i = 0; i < 1; i++) {
          const ph = this.time * 47 + i * 2.9 + b.age * 11;
          if (Math.sin(ph * 1.6) > 0.2) continue; // blixtrar till och från
          const off = Math.sin(ph) * 0.3, back = 0.15 + 0.5 * ((i * 0.41 + this.time * 3.7) % 1);
          const th = b.theta - ((vt / speed) * back) / RADIUS + (nx * off) / RADIUS, y = b.y - (b.velY / speed) * back + ny * off;
          n = this.puff(n, m, col, e, RADIUS * Math.sin(th), y, RADIUS * Math.cos(th), 0.1 * MS, 3, 2.1, 0.7);
        }
      } else if (b.kind === 'plasmasalva') { // Interceptors Rapid Plasma Burst: smal vitgrön kärna, elektriskt grönt sken och en kort, avsmalnande svans (inga bågar; skiljer sig från Enforcers röda bult)
        const length = Math.min(1.2, b.age * speed + 0.2);
        for (let i = 4; i >= 1; i--) { const f = i / 5, k = 1 - f; tail(f * length, 0.1 + 0.34 * k, 0.04 * k, 1.5 * k + 0.1, 0.3 * k); }
        tail(0, 0.5, 0.05, 1.1, 0.25);
        tail(0, 0.26, 2.2, 3, 2.2);
      } else if (b.kind === 'plasma') { // tefatets plasmaklot: lila eller cyan (som lamporna) med het vit kärna och en kort, mjuk svans
        const [cr, cg, cb] = b.tint === 0 ? [0.7, 0.25, 1.0] : [0.2, 0.8, 1.0];
        const length = Math.min(2.2, b.age * speed + 0.2), pulse = 1 + 0.15 * Math.sin(this.time * 14 + b.age * 9);
        for (let i = 6; i >= 1; i--) { const f = i / 7, k = 1 - f; tail(f * length, 0.25 + 0.6 * k, cr * 1.4 * k, cg * 1.4 * k, cb * 1.4 * k); }
        tail(0, 1.25 * pulse, cr * 1.7, cg * 1.7, cb * 1.7);
        tail(0, 0.5, 2.6, 2.6, 3);
      } else if (b.kind === 'mina') {
        const pulse = 1 + 0.22 * Math.sin(this.time * 12 + b.velY * 3);
        tail(0, 1.15 * pulse, 1.8, 0.22, 0.04);
        tail(0, 0.62, 3, 1.0, 0.15);
        tail(0, 0.3 / pulse, 3, 2.7, 1.8);
      } else if (b.kind === 'lang') {
        const length = Math.min(2.8, b.age * speed + 0.2);
        for (let i = 11; i >= 1; i--) {
          const f = i / 12, k = 1 - f;
          tail(f * length, 0.2 + 0.4 * k, 1.3 * k + 0.25, 0.2 * k, 2.2 * k + 0.4);
        }
        tail(0, 0.4, 2.8, 2.2, 3);
      } else { // droppe (och klot): rund framtill, smalnar av bakåt
        const blue = b.kind === 'klot';
        for (let i = 6; i >= 1; i--) {
          const k = 1 - i / 7;
          tail(i * 0.22, 0.2 + 0.7 * k, blue ? 0.3 * k : 0.2 * k, blue ? 0.45 * k : 1.7 * k, blue ? 2 * k : 0.25 * k);
        }
        tail(0, 1.0, blue ? 0.5 : 0.4, blue ? 0.7 : 2.0, blue ? 2.4 : 0.35);
        tail(0, 0.4, 2.4, 3, 2.2);
      }
    }
    return n;
  }

  private static readonly BEAM_SEG = 48;

  /** Bygger lasern: tre band med mjuk kant (mörk kant, ljus mitt), additiv blandning så de lyser. */
  private makeBeam(): void {
    const S = Renderer.BEAM_SEG;
    const layers: { w: number; rgb: [number, number, number] }[] = [
      { w: 1.1, rgb: [0.9, 0.08, 0.04] }, // sken
      { w: 0.5, rgb: [1.0, 0.3, 0.18] }, // själva strålen
      { w: 0.16, rgb: [1.0, 0.95, 0.9] }, // vit het kärna
    ];
    for (const l of layers) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array((S + 1) * 3 * 3), col = new Float32Array((S + 1) * 3 * 3);
      const idx: number[] = [];
      for (let i = 0; i < S; i++) {
        const a = i * 3, b = (i + 1) * 3;
        idx.push(a, a + 1, b, b, a + 1, b + 1, a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
      }
      geo.setIndex(idx);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      }));
      mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.beamLayers.push({ mesh, pos, col, w: l.w, rgb: l.rgb });
    }
  }

  /** Lasern från ögat: smal blinkande sikteslinje under varningen, sedan en riktig stråle med het kärna som flimrar och bleknar mot slutet. */
  private updateBeam(game: Game): void {
    const b = game.boss;
    const show = b.active && b.beam !== 'off';
    for (const l of this.beamLayers) l.mesh.visible = show;
    if (!show) return;
    const fire = b.beam === 'fire';
    const S = Renderer.BEAM_SEG;
    const eyeY = b.y + bossShape().eyeDy;
    const warm = fire ? 1 : Math.min(1, b.beamT / BEAM_WARN);
    const flick = fire ? 0.88 + 0.12 * Math.sin(this.time * 70) + 0.05 * Math.sin(this.time * 23) : (Math.floor(this.time * 14) % 2 === 0 ? 1 : 0.45);
    // varning: bara en smal, svagare linje (inget sken); strålen: alla tre lagren
    const grow = fire ? 1 : 0.2;
    this.beamLayers.forEach((l, li) => {
      const on = fire || li > 0;
      const k = !on ? 0 : fire ? 1 : li === 1 ? 0.45 * (0.4 + 0.6 * warm) : 0.8 * warm;
      for (let i = 0; i <= S; i++) {
        const t = i / S, dist = t * BEAM_LENGTH;
        const y = Math.min(HEIGHT, Math.max(3, eyeY + b.beamSlope * dist));
        const th = b.beamTheta + (b.beamDir * dist) / RADIUS;
        const x = RADIUS * Math.sin(th), z = RADIUS * Math.cos(th);
        const w = l.w * grow * (i === 0 ? 0.6 : 1 - 0.25 * t); // lite smalare mot slutet
        const f = k * flick * (1 - t * t) * 3; // bleknar mot slutet, ljusare än 1 så glöden (bloom) tar
        const o = i * 9;
        l.pos[o] = x; l.pos[o + 1] = y - w; l.pos[o + 2] = z;
        l.pos[o + 3] = x; l.pos[o + 4] = y; l.pos[o + 5] = z;
        l.pos[o + 6] = x; l.pos[o + 7] = y + w; l.pos[o + 8] = z;
        l.col[o] = 0; l.col[o + 1] = 0; l.col[o + 2] = 0; // mörk kant = genomskinlig vid additiv blandning
        l.col[o + 3] = l.rgb[0] * f; l.col[o + 4] = l.rgb[1] * f; l.col[o + 5] = l.rgb[2] * f;
        l.col[o + 6] = 0; l.col[o + 7] = 0; l.col[o + 8] = 0;
      }
      const geo = l.mesh.geometry;
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    });
  }

  /** Ögats glöd: laddar under varningen och blixtrar när strålen går. */
  private writeBeamFlare(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, game: Game): number {
    const b = game.boss;
    if (!b.active || b.beam === 'off' || n + 2 > MAX_PARTICLES) return n;
    const fire = b.beam === 'fire';
    const eyeY = b.y + bossShape().eyeDy;
    const ex = RADIUS * Math.sin(b.beamTheta), ez = RADIUS * Math.cos(b.beamTheta);
    const warm = fire ? 1 : Math.min(1, b.beamT / BEAM_WARN);
    const flick = fire ? 1 : 0.7 + 0.3 * Math.sin(this.time * 40);
    n = this.puff(n, m, col, e, ex, eyeY, ez, fire ? 2.2 : 0.7 + 1.3 * warm, 3.0 * flick, 0.5 * flick, 0.3 * flick);
    n = this.puff(n, m, col, e, ex, eyeY, ez, fire ? 1.0 : 0.3 + 0.5 * warm, 3.0, 2.2 * warm, 1.8 * warm);
    return n;
  }

  /** Plasma Burst: energin samlas under tefatet under förvarningen (lila glöd, inflygande gnistor) och en mynningsblixt när skotten går. */
  /**
   * Bossfasernas gnistor, rök och fasbytets ringvåg: bara glödpuffar i den befintliga partikelpoolen (inga nya shaders, modeller eller ritanrop). Allt är ren funktion av klockan (inget tillstånd),
   * med en fast budget per kvalitetsnivå (phaseFxBudget). Fas 2: enstaka elektriska urladdningar. Fas 3: täta urladdningar (blå och orangea), rök och glöd från två skadepunkter.
   */
  private writePhaseFx(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, game: Game): number {
    const b = game.boss;
    if (game.level !== 1 || !b.active || b.enter > 0 || (b.phase <= 0 && b.phaseT >= PHASE_FLASH_T)) return n;
    const ph = Math.max(1, b.phase), lim = n + phaseFxBudget(ph, this.phaseTier);
    if (lim + 2 > MAX_PARTICLES) return n;
    const sz = bossShape().size, rr = sz * 0.5, th = b.theta, t = this.time;
    const x = RADIUS * Math.sin(th), z = RADIUS * Math.cos(th), tx = Math.cos(th), tz = -Math.sin(th), cy = b.y + b.bob + BOSS1_MODEL.lampY * (sz / BOSS1_MODEL.diameter);
    const rim = (a: number, k: number, up: number): [number, number, number] => [x + tx * Math.cos(a) * rr * k, cy + up + Math.sin(a) * rr * 0.32 * k, z + tz * Math.cos(a) * rr * k];
    // fasbytet: ljusblixt i mitten och en ringvåg som expanderar (blått i fas 2, varmt i fas 3)
    if (b.phaseT < PHASE_FLASH_T) {
      const s = b.phaseT / PHASE_FLASH_T, inv = 1 - s, warm = b.phase >= 2, N = this.phaseTier >= 2 ? 14 : 8;
      if (n + 1 <= lim) n = this.puff(n, m, col, e, x, cy, z, sz * 0.55 * (0.5 + inv), (warm ? 3.2 : 1.6) * inv * inv, (warm ? 1.7 : 2.6) * inv * inv, (warm ? 0.5 : 3.6) * inv * inv);
      const r0 = 0.45 + 1.7 * Math.pow(s, 0.65);
      for (let i = 0; i < N && n + 1 <= lim; i++) { const p = rim((i / N) * Math.PI * 2, r0, 0); n = this.puff(n, m, col, e, p[0], p[1], p[2], sz * 0.11, (warm ? 3.4 : 1.4) * inv * inv, (warm ? 1.9 : 2.6) * inv * inv, (warm ? 0.6 : 3.8) * inv * inv); }
    }
    if (b.phase <= 0) return n;
    // elektriska urladdningar: korta kraftiga blixtar längs skrovkanten (tidsfönster, deterministiska)
    const rate = b.phase >= 2 ? TUNING.boss1P3Spark : TUNING.boss1P2Spark, life = 0.2;
    if (rate > 0) {
      const s1 = Math.floor(t * rate), s0 = Math.floor((t - life) * rate);
      for (let s = s1; s > s0 && s > s1 - 6; s--) {
        const age = t - s / rate, k = Math.pow(Math.max(0, 1 - age / life), 1.5), a = hash01(s * 1.7) * Math.PI * 2, warm = b.phase >= 2 && hash01(s * 4.3) < 0.5;
        const c: [number, number, number] = warm ? [5.5, 2.8, 0.8] : [2.2, 3.6, 5.6];
        if (n + 13 > lim) break;
        let pa = a, pk = 1.0, pu = 0, q = rim(pa, pk, pu); // en tunn, hackig båge utåt från skrovkanten: fyra hörn med tre tätt satta puffar emellan (ser ut som en blixt, inte som pärlor), starkast vid skrovet
        n = this.puff(n, m, col, e, q[0], q[1], q[2], sz * 0.13, c[0] * k, c[1] * k, c[2] * k);
        let idx = 0;
        for (let v = 0; v < 4; v++) {
          const na = pa + 0.34 * (hash01(s * 2.2 + v * 5.1) - 0.5), nk = pk + 0.15 + 0.07 * hash01(s * 3.7 + v), nu = pu + rr * 0.24 * (hash01(s * 1.1 + v * 9.3) - 0.5), p1 = rim(na, nk, nu);
          for (let i = 1; i <= 3; i++) { const u = i / 3, f = k * (1 - 0.07 * idx), sc = sz * (0.075 - 0.004 * idx); idx++; n = this.puff(n, m, col, e, q[0] + (p1[0] - q[0]) * u, q[1] + (p1[1] - q[1]) * u, q[2] + (p1[2] - q[2]) * u, sc, c[0] * f, c[1] * f, c[2] * f); }
          pa = na; pk = nk; pu = nu; q = p1;
        }
      }
    }
    // fas 3: rök och glöd från två skadepunkter (additiv blandning: svag grå-orange dimma som stiger och sväller)
    if (b.phase >= 2 && this.phaseTier >= 2) {
      for (let j = 0; j < 2; j++) {
        const a = j === 0 ? 1.1 : 3.9, base = rim(a, 0.9, 0), flick = 0.7 + 0.3 * Math.sin(t * 23 + j * 2);
        if (n + 1 <= lim) n = this.puff(n, m, col, e, base[0], base[1], base[2], sz * 0.11, 3.4 * flick, 1.3 * flick, 0.2 * flick);
        for (let i = 0; i < 5 && n + 1 <= lim; i++) {
          const f = (t * 0.55 + i / 5 + j * 0.37) % 1;
          n = this.puff(n, m, col, e, base[0] + tx * f * sz * 0.1 * (j ? -1 : 1), base[1] + f * sz * 0.55, base[2] + tz * f * sz * 0.1 * (j ? -1 : 1), sz * (0.09 + 0.26 * f), 0.7 * (1 - f), 0.5 * (1 - f), 0.38 * (1 - f));
        }
      }
    }
    return n;
  }

  private writeBurstFlare(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, game: Game): number {
    const b = game.boss;
    if (game.level !== 1 || !b.active || !b.burst || n + 12 > MAX_PARTICLES) return n;
    const c = b.burstCharge, th = b.theta, cy = b.y + bossShape().eyeDy;
    const x = RADIUS * Math.sin(th), z = RADIUS * Math.cos(th), tx = Math.cos(th), tz = -Math.sin(th);
    const flick = 0.85 + 0.15 * Math.sin(this.time * 33);
    n = this.puff(n, m, col, e, x, cy, z, (0.6 + 2.2 * c) * flick, 1.2 * c, 0.3 * c, 2.2 * c);
    n = this.puff(n, m, col, e, x, cy, z, 0.3 + 1.0 * c, 2.0 * c, 1.2 * c, 3.0 * c);
    for (let i = 0; i < 6; i++) { // gnistor som dras in mot kärnan
      const f = (this.time * 1.6 + i / 6) % 1, a = this.time * 5 + i * 1.047, r = 3.4 * (1 - f) * (b.burstPhase === 1 ? 1 : 0.4);
      n = this.puff(n, m, col, e, x + tx * Math.cos(a) * r, cy + Math.sin(a) * r, z + tz * Math.cos(a) * r, 0.28, 2.2 * c * f, 1.5 * c * f, 3.2 * c * f);
    }
    if (b.burstFlash > 0.02) n = this.puff(n, m, col, e, x, cy, z, 3.2 * b.burstFlash, 2.6 * b.burstFlash, 1.4 * b.burstFlash, 3.2 * b.burstFlash);
    return n;
  }

  /** Kristaller: slipade stenar som snurrar och guppar, med ett svagt sken. De blinkar när de snart försvinner. */
  private writeCrystals(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>, game: Game): number {
    let count = 0;
    const d = this.gemDummy;
    for (const c of game.crystals) {
      if (!c.alive || n + 2 > MAX_PARTICLES || count >= this.gems.instanceMatrix.count) continue;
      if (c.life < 1.5 && Math.floor(this.time * 10) % 2 === 0) continue; // blinkar före det är slut
      const x = RADIUS * Math.sin(c.theta), z = RADIUS * Math.cos(c.theta);
      const phase = c.theta * 20;
      const y = c.y + Math.sin(this.time * 3 + phase) * 0.12;
      d.position.set(x, y, z);
      d.rotation.set(0.25, this.time * 2.2 + phase, 0.18);
      d.scale.setScalar(0.55);
      d.updateMatrix();
      this.gems.setMatrixAt(count++, d.matrix);
      n = this.puff(n, m, col, e, x, y, z, 0.7, 0.02, 0.2, 0.38); // svagt sken runt stenen
      const spark = Math.max(0, Math.sin(this.time * 4 + phase * 3)) ** 12; // en glimt då och då i spetsen
      if (spark > 0.05) n = this.puff(n, m, col, e, x, y + 0.22, z, 0.26 * spark, 2.4, 2.8, 3);
    }
    this.gems.count = count;
    this.gems.instanceMatrix.needsUpdate = true;
    return n;
  }

  /** Skölden efter att du dykt upp: en bubbla runt skeppet, lite avlång som planet. Blinkar de sista två sekunderna. */
  private placeShield(game: Game): void {
    const ship = game.ship, sh = this.shield;
    sh.visible = ship.alive && ship.shield > 0 && !(ship.shield < 2 && Math.floor(this.time * 8) % 2 === 0);
    if (!sh.visible) return;
    const R = 2.2 * TUNING.shipScale;
    sh.position.set(RADIUS * Math.sin(ship.theta), ship.y, RADIUS * Math.cos(ship.theta));
    sh.rotation.y = ship.theta;
    sh.scale.set(R * 1.15, R * 0.7, R * 0.7);
    sh.material.uniforms.uTime.value = this.time;
  }

  /** Den burna skölden (roulettens SHIELD): en tunn guldgrön ring runt skeppet som pulserar, tydligt annorlunda än den blå bubblan efter en död. */
  private placeCarriedShield(game: Game): void {
    const ship = game.ship, m = this.carry;
    m.visible = ship.alive && ship.carried;
    if (!m.visible) return;
    const R = 2.4 * TUNING.shipScale * (1 + 0.03 * Math.sin(this.time * 5));
    m.position.set(RADIUS * Math.sin(ship.theta), ship.y, RADIUS * Math.cos(ship.theta));
    m.rotation.y = ship.theta;
    m.scale.set(R, R, R);
  }

  /** Laserstrålar: en rad röda glödpuffar bakåt längs färdriktningen, vitrosa i spetsen och allt rödare och mindre bakåt. */
  private writeLasers(n: number, m: Float32Array, col: Float32Array, e: ArrayLike<number>): number {
    const SEG = 14;
    for (const b of this.lasers) {
      if (n + SEG > MAX_PARTICLES) break;
      const s = Math.sin(b.theta), c = Math.cos(b.theta);
      const vx = b.velTheta * RADIUS, vy = b.velY;
      const len = Math.hypot(vx, vy) || 1;
      // färdriktningen i världen: längs cylindern (T) och upp
      const dx = (vx / len) * c, dy = vy / len, dz = (-vx / len) * s;
      for (let i = 0; i < SEG; i++) {
        const t = i / SEG;
        const k = cube() * 2.4 * (1 - 0.75 * t);
        const o = n * 16;
        m[o] = e[0] * k; m[o + 1] = e[1] * k; m[o + 2] = e[2] * k; m[o + 3] = 0;
        m[o + 4] = e[4] * k; m[o + 5] = e[5] * k; m[o + 6] = e[6] * k; m[o + 7] = 0;
        m[o + 8] = e[8] * k; m[o + 9] = e[9] * k; m[o + 10] = e[10] * k; m[o + 11] = 0;
        const back = i * 0.26;
        m[o + 12] = RADIUS * s - dx * back; m[o + 13] = b.y - dy * back; m[o + 14] = RADIUS * c - dz * back; m[o + 15] = 1;
        const f = (1 - t) ** 1.4 * 1.0;
        col[n * 3] = 3.0 * f; col[n * 3 + 1] = (0.25 + 0.5 * (1 - t) ** 3) * f; col[n * 3 + 2] = (0.2 + 0.5 * (1 - t) ** 4) * f;
        n++;
      }
    }
    return n;
  }

  /** Respawn: kameran klipper direkt till återkomstplatsen i sidled (annars svepte den upp till ett halvt varv över banan med ca 12 rad/s när du dött långt bort). Höjd, följsamhet och skakning är oförändrade. */
  snapCamera(theta: number): void { this.camTheta = wrapAngle(theta); this.camVelTheta = 0; }

  private updateCamera(dt: number, shipTheta: number, shipVel: number, shipY: number): void {
    // Kameran släpar efter skeppet och tittar lite framåt, vilket ger känsla av fart.
    const target = shipTheta + shipVel * TUNING.camLead; // lite före skeppet i flygriktningen
    const oldTheta = this.camTheta;
    this.camTheta = wrapAngle(this.camTheta + angleDiff(target, this.camTheta) * (1 - Math.exp(-TUNING.camFollow * dt)));
    if (dt > 0) this.camVelTheta += (angleDiff(this.camTheta, oldTheta) / dt - this.camVelTheta) * (1 - Math.exp(-8 * dt));
    const s = Math.sin(this.camTheta), c = Math.cos(this.camTheta);
    const wantFov = this.ramWorld ? THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(TUNING.camFov / 2)) * Renderer.REF_ASPECT) / this.camera.aspect)) : TUNING.camFov; // worldscale: konstant horisontellt synfält
    if (Math.abs(this.camera.fov - wantFov) > 1e-6) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
    const dist = RADIUS + this.camDist;
    const back = this.camDist / 28;
    const fog = this.scene.fog as THREE.Fog;
    fog.near = 32 * back; fog.far = 150 * back; // dimman följer med, så banan inte försvinner
    // Kameran står utanför cylindern och följer skeppets höjd, och tittar rakt in mot banan (aldrig uppifrån).
    // Ryms inte hela höjden (bred, låg skärm som en liggande telefon) följer kameran skeppet så mycket som behövs.
    const halfSeen = this.camDist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const follow = Math.max(TUNING.camFollowY, Math.min(1, Math.max(0, 1 - (halfSeen - 1.2) / 8)));
    const wantY = HEIGHT / 2 + (shipY - HEIGHT / 2) * follow + TUNING.camHeight;
    const oldY = this.camY;
    this.camY += (wantY - this.camY) * (1 - Math.exp(-4 * dt));
    if (dt > 0) this.camVelY += ((this.camY - oldY) / dt - this.camVelY) * (1 - Math.exp(-8 * dt));
    this.camera.position.set(dist * s, this.camY, dist * c);

    this.trauma = Math.max(0, this.trauma - TUNING.shakeDecay * dt);
    const amp = this.trauma * this.trauma * TUNING.shakeStrength * (this.camDist / 30); // närmare kamera: mindre utslag, så skakningen känns lika
    const t = this.time;
    const nx = (Math.sin(t * 47.1) + Math.sin(t * 23.7 + 1.3)) * 0.5;
    const ny = (Math.sin(t * 41.3 + 2.1) + Math.sin(t * 19.9)) * 0.5;
    this.camera.position.x += c * nx * amp;
    this.camera.position.z += -s * nx * amp;
    this.camera.position.y += ny * amp;
    this.camera.lookAt(RADIUS * s, this.camY - ny * amp, RADIUS * c);
  }
}

/** Slingbilderna: BOLT_VARIANTS färdiga, taggiga elektriska slingor (vit-cyan kärna, blå ytterkant med sken) i en rad. Ritas en gång med fast slumpföljd. */
function makeBoltAtlas(): THREE.CanvasTexture {
  const cell = 128, c = document.createElement('canvas');
  c.width = cell * BOLT_VARIANTS; c.height = cell;
  const g = c.getContext('2d')!;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let v = 0; v < BOLT_VARIANTS; v++) {
    const ox = v * cell, paths: [number, number][][] = [];
    const walk = (x: number, y: number, ang: number, steps: number, step: number): void => { // en ringlande, taggig linje
      const pts: [number, number][] = [[x, y]];
      for (let i = 0; i < steps; i++) { ang += (rnd() - 0.5) * 1.9; x += Math.cos(ang) * step * (0.6 + rnd() * 0.8); y += Math.sin(ang) * step * (0.6 + rnd() * 0.8); pts.push([x, y]); if (i > 1 && rnd() < 0.18 && steps > 6) walk(x, y, ang + (rnd() < 0.5 ? 1 : -1) * (0.7 + rnd() * 0.8), Math.floor(steps / 2.5), step * 0.85); }
      paths.push(pts);
    };
    walk(cell * (0.18 + rnd() * 0.12), cell * (0.3 + rnd() * 0.4), (rnd() - 0.5) * 1.2, 11, 9);
    const stroke = (w: number, col: string, blur: number): void => {
      g.save(); g.beginPath(); g.rect(ox, 0, cell, cell); g.clip();
      g.strokeStyle = col; g.lineWidth = w; g.shadowColor = 'rgba(40,110,255,1)'; g.shadowBlur = blur;
      for (const p of paths) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(ox + x, y) : g.moveTo(ox + x, y))); g.stroke(); }
      g.restore();
    };
    stroke(6, 'rgba(20,70,255,0.35)', 10); // sken
    stroke(3, 'rgba(50,130,255,0.95)', 6); // blå ytterkant
    stroke(1.2, 'rgba(225,252,255,1)', 2); // vit-cyan kärna
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Himmel: lodrät toning från lila till nästan svart. */
function makeSky(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 2; c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#02050c'); grad.addColorStop(0.5, '#0a1a26'); grad.addColorStop(1, '#020309');
  g.fillStyle = grad; g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Några hundra stjärnor långt bort. */
function makeStars(): THREE.Points {
  const n = 700;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), r = 110 + Math.random() * 40;
    pos[i * 3] = r * Math.sin(b) * Math.cos(a); pos[i * 3 + 1] = r * Math.cos(b); pos[i * 3 + 2] = r * Math.sin(b) * Math.sin(a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x6a7498, size: 1.3, sizeAttenuation: false, fog: false }));
}

/** Genomskinlig cylinderyta som ger banan en kropp. */
/** Mjuk rund glöd: mitten ljus, kanten genomskinlig. Används för eld och gnistor. */
/** Spårljusstreck: ljust i spetsen (höger) och bleknar bakåt (vänster), tunn vit kärna med orange kant. */
/** Mjuk rund blixt, vit på svart: färgen kommer från instansen. */
function makeBlastTexture(): THREE.Texture {
  const S = 128;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeTracerTexture(): THREE.Texture {
  const W = 256, H = 32;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = ((y + 0.5) / H) * 2 - 1;
    const ramp = Math.pow(u, 1.5); // svansen bleknar långsammare
    const cap = Math.min(1, (1 - u) * 14 + 0.0) ; // rundad främre ände
    const core = Math.exp(-Math.pow(v / 0.32, 2)), rim = Math.exp(-Math.pow(v / 0.7, 2));
    const a = Math.min(1, (core + rim * 0.55) * ramp) * (u > 0.93 ? Math.max(0, 1 - Math.pow(Math.abs(v), 2) * (1 + (u - 0.93) * 40)) * cap + (1 - cap) : 1);
    const i = (y * W + x) * 4;
    img.data[i] = 255; img.data[i + 1] = Math.round(150 + 105 * core); img.data[i + 2] = Math.round(40 + 190 * core); img.data[i + 3] = Math.round(255 * Math.max(0, Math.min(1, a)));
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Vingspetsarna på en skeppsmodell: medelvärdet av punkterna längst ut i sidled (de yttersta 10 % av spännvidden), i gruppens egna mått (nosen längs +x).
 * Uppmätt på själva modellen, inte gissat. Ger null om modellen saknar mesh.
 */
function makePuff(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.3, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.12)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Svag nebulosa: stora mjuka färgfläckar långt bort. Hänger i en grupp som roteras långsamt för parallax. */
function makeBackdrop(): THREE.Group {
  const group = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.5)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.15)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  // [vinkel från rakt bakom banan, höjd, storlek, färg, styrka]
  const blobs: [number, number, number, number, number][] = [
    [-0.9, 14, 150, 0x3a1a6a, 0.22], [-0.2, 24, 190, 0x0f4a6a, 0.16], [0.7, 12, 160, 0x5a1a4a, 0.14], [1.6, 20, 170, 0x14305a, 0.16],
  ];
  for (const [angle, y, size, color, opacity] of blobs) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    const a = Math.PI + angle;
    m.position.set(170 * Math.sin(a), y, 170 * Math.cos(a));
    m.scale.set(size, size * 0.6, 1);
    group.add(m);
  }
  return group;
}

/** Mjuk glödande skiva under banan som grundar den i rymden. */
function makeFloorGlow(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grad.addColorStop(0, 'rgba(22,70,150,0.06)'); grad.addColorStop(0.3, 'rgba(18,52,120,0.045)'); grad.addColorStop(0.65, 'rgba(34,24,86,0.02)'); grad.addColorStop(1, 'rgba(0,0,0,0)'); // djupblå, mörk gradient: ljusast i mitten, mot violett ut mot kanten
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(RADIUS * 2.2, 48),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = -0.6;
  return m;
}
