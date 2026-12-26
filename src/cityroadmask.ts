// Bana 1: stadens vägnät som förberäknad mask. Räknas en gång vid start till en textur, så att markens shader bara gör EN texturläsning per fragment i stället för att räkna vägarna per bildruta.
// Layouten kommer från cityroads.ts. Detaljerna (smala skarpa kanter, kantsten, slitage, övergångsställen, rondellens markeringar) ligger i masken, inte i shadern. Kanaler (8 bitar):
//   R vägytan (täckning × ytans ljushet: kantsten lite ljusare, mitten mörkare, svag variation)   G cyan kant   B magenta kant   A markeringar (streckad mittlinje, övergångsställen, rondellens streck)
// Texturen täcker marken −MASK_EXT … +MASK_EXT (enheter) i x och z; allt utanför ligger på kanttexlarna som är 0 (clamp).
import * as THREE from 'three';
import { ROAD, HQ_GATE, gateDist, MALL_STREET } from './cityroads';

export const MASK_EXT = 43.5;
export const MASK_SIZE = 1024;
const TAU = Math.PI * 2;
const sstep = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (x: number): number => x - Math.floor(x);
const hash = (x: number, y: number): number => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const W = 0.06; // kantlinjens halva bredd (enheter): smal och skarp

/** Vägarnas geometri i punkten (x, z): returnerar [dA, dR, dC, r, phi] (avstånd till arm, ring och rondell, radie, vinkel). */
function geo(x: number, z: number, out: number[]): void {
  const r = Math.hypot(x, z), phi = Math.atan2(x, z), span = ROAD.swirlTo - ROAD.swirlFrom;
  const s = Math.max(0, Math.min(1, (r - ROAD.swirlFrom) / span)), ss = s * s * (3 - 2 * s), dphi = (ROAD.sweep * 6 * s * (1 - s)) / span;
  let a = phi - ROAD.sweep * ss; a -= (Math.PI / 2) * Math.floor(a / (Math.PI / 2) + 0.5); // fyrfaldig symmetri
  out[0] = (r * a) / Math.sqrt(1 + r * r * dphi * dphi); out[1] = r - ROAD.ring; out[2] = r - ROAD.hub; out[3] = r; out[4] = phi;
}

/** Avstånd (enheter) från punkten till närmaste vägyta (arm, ytterring, rondell inkl. dess platta mitt); negativt = på vägen. */
/** Portvägarna mellan rondellen och Project Phantoms portar ritas i masken (standard). Dev-provläget &mall=1 stänger av dem: köpcentrumet har inga genomfarter. */
let GATES = true;
export function setRoadGates(on: boolean): void { GATES = on; }
/** Huvudinfarten till Horizon Bay Mall (provläget &mall=1): ritas i masken och räknas som väg. Av som standard. */
let STREET = false;
export function setMallStreet(on: boolean): void { STREET = on; }
/** Avstånd från punkten till huvudinfartens kant (negativt = på gatan); 1e9 när gatan är av eller punkten ligger utanför dess sträckning. */
export function mallStreetGap(x: number, z: number): number { return STREET && z >= MALL_STREET.z0 && z <= MALL_STREET.z1 ? Math.abs(x) - MALL_STREET.half : 1e9; }
const streetD = (x: number, z: number): number => z >= MALL_STREET.z0 && z <= MALL_STREET.z1 ? Math.abs(x) : 1e9;
export function roadClearance(x: number, z: number): number {
  const g = [0, 0, 0, 0, 0]; geo(x, z, g);
  const dRing = Math.abs(g[1]) - ROAD.ringHalf, dHub = g[3] < ROAD.hub + ROAD.hubHalf ? -1 : Math.abs(g[2]) - ROAD.hubHalf;
  const dArm = g[3] >= ROAD.armIn - 0.5 && g[3] <= ROAD.armOut + 0.5 ? Math.abs(g[0]) - ROAD.armHalf : 1e9;
  return Math.min(dRing, dHub, dArm, STREET ? streetD(x, z) - MALL_STREET.half : 1e9);
}

/** Maskens fyra värden i punkten (x, z). aa = kantens mjukhet (enheter, ≈ en texel). Rena beräkningar, testbara. */
export function roadSample(x: number, z: number, aa: number, out: Float32Array | number[] = [0, 0, 0, 0]): Float32Array | number[] {
  const g = [0, 0, 0, 0, 0]; geo(x, z, g);
  const dA = g[0], dR = g[1], dC = g[2], r = g[3], phi = g[4];
  const inArm = r >= ROAD.armIn && r <= ROAD.armOut ? 1 : 0;
  const mA = (1 - sstep(ROAD.armHalf - aa, ROAD.armHalf + aa, Math.abs(dA))) * inArm;
  const mR = 1 - sstep(ROAD.ringHalf - aa, ROAD.ringHalf + aa, Math.abs(dR));
  const mC = 1 - sstep(ROAD.hubHalf - aa, ROAD.hubHalf + aa, Math.abs(dC));
  const plazaR = ROAD.hub - ROAD.hubHalf, plaza = 1 - sstep(plazaR - aa, plazaR + aa, r); // rondellens platta mitt
  const dS = STREET ? streetD(x, z) : 1e9, mS = 1 - sstep(MALL_STREET.half - aa, MALL_STREET.half + aa, dS); // huvudinfarten (0 utan provläget)
  let road = Math.max(mA, mR, mC, mS);
  const line = (d: number): number => Math.exp(-(d / W) * (d / W));
  const eA = line(Math.abs(dA) - ROAD.armHalf) * inArm * (1 - Math.max(mR, mC, mS));
  const eR = line(Math.abs(dR) - ROAD.ringHalf) * (1 - Math.max(mA, mS));
  const eC = line(Math.abs(dC) - ROAD.hubHalf) * (1 - Math.max(mA, mS));
  const eS = dS < 1e8 ? line(dS - MALL_STREET.half) * (1 - Math.max(mR, mC, mA)) : 0;
  let cyan = eA * (dA >= 0 ? 1 : 0) + eR * (r <= ROAD.ring ? 1 : 0) + eC * (r >= ROAD.hub ? 1 : 0);
  let mag = eA * (dA <= 0 ? 1 : 0) + eR * (r >= ROAD.ring ? 1 : 0) + eC * (r <= ROAD.hub ? 1 : 0);
  cyan += eS * (x >= 0 ? 1 : 0); mag += eS * (x < 0 ? 1 : 0);
  ROAD.plaza.forEach((pr, k) => { const l = line(r - pr) * 0.85 * plaza; if (k % 2 === 0) cyan += l; else mag += l; }); // rondellens ringar
  // markeringar: streckad mittlinje på armarna och ringen, övergångsställen där armarna möter rondellen och ringen, streck runt rondellens mitt
  const dashA = mA * Math.exp(-((dA / 0.1) ** 2)) * (fract(r * 0.9) >= 0.5 ? 1 : 0) * (1 - mC) * (1 - mR);
  const dashR = mR * Math.exp(-((dR / 0.1) ** 2)) * (fract((phi / TAU) * 37) >= 0.5 ? 1 : 0) * (1 - mA);
  const zebraZone = (r > ROAD.hub + ROAD.hubHalf + 0.4 && r < ROAD.hub + ROAD.hubHalf + 1.3) || (r < ROAD.ring - ROAD.ringHalf - 0.4 && r > ROAD.ring - ROAD.ringHalf - 1.3) ? 1 : 0;
  const zebra = mA * zebraZone * (Math.abs(dA) < ROAD.armHalf - 0.12 ? 1 : 0) * (fract(dA * 2.4) >= 0.5 ? 1 : 0) * 0.9;
  const ticks = plaza * (r > plazaR - 0.55 && r < plazaR - 0.12 ? 1 : 0) * (fract((phi / TAU) * 24) >= 0.72 ? 1 : 0) * 0.8;
  let mark = dashA + dashR + zebra + ticks;
  if (mS > 0) mark += mS * Math.exp(-((dS / 0.1) ** 2)) * (fract(z * 0.9) >= 0.5 ? 1 : 0) * (1 - mC) * (1 - mR) * (1 - mA); // streckad mittlinje som armarnas
  if (GATES) { // vägarna mellan rondellen och Project Phantoms portar
    const dK = gateDist(x, z), mK = 1 - sstep(HQ_GATE.half - aa, HQ_GATE.half + aa, dK); road = Math.max(road, mK);
    cyan += line(dK - HQ_GATE.half) * (1 - mC) * 0.9; mark += mK * Math.exp(-((dK / 0.1) ** 2)) * (fract(Math.abs(z) * 0.9) >= 0.5 ? 1 : 0) * (1 - mC); }
  // ytan: inifrån räknat avstånd till närmaste kant (kantsten ljusare), mitten något mörkare, svag variation (slitage) i fläckar
  const inside = Math.max(mA ? ROAD.armHalf - Math.abs(dA) : -1, mR ? ROAD.ringHalf - Math.abs(dR) : -1, mC ? ROAD.hubHalf - Math.abs(dC) : -1, mS ? MALL_STREET.half - dS : -1);
  const kerb = 1 - sstep(0, 0.32, Math.max(0, inside)), v = hash(Math.floor(x * 3), Math.floor(z * 3)) - 0.5;
  const surf = Math.min(1, road * (0.8 + 0.3 * kerb + 0.1 * v) + plaza * 0.55 * (1 - road) * (0.9 + 0.2 * v));
  out[0] = surf; out[1] = Math.min(1, cyan); out[2] = Math.min(1, mag); out[3] = Math.min(1, mark);
  return out;
}

// ---- Stadens mitt: markpaneler, energikanaler och den centrala energiplattformen (bara texeldata; markshadern är oförändrad) ----
// Stora mörka industriytor i radiella band följer vägarnas svängda geometri (olika täthet och färg per område), några få neonkanter, en diskret energikanal och två noder per område. Allt hålls minst DETAIL_GAP från vägytan.
export const DETAIL_GAP = 0.45; // minsta avstånd (enheter) från vägytan till en panelkant eller kanal
const BANDS = [9.6, 19, 29, 38.6]; // tre radiella band (gränser i radie): få, stora ytor
const FILL = [0.95, 0.7, 0.85, 0.55]; // andel fyllda industriytor per område: variation mellan de fyra områdena
const lineW = (d: number, w: number): number => Math.exp(-(d / w) * (d / w));

/** Detaljernas bidrag i punkten (x, z) i out = [R ton, G cyan, B magenta, A markering], max-sammanslaget med det som redan ligger i out. */
export function detailSample(x: number, z: number, out: Float32Array | number[]): void {
  const r = Math.hypot(x, z), phi = Math.atan2(x, z);
  let dR = 0, dG = 0, dB = 0, dA = 0;
  if (r < ROAD.hub - ROAD.hubHalf - 0.05) { // central energiplattform (ringarna vid 1,7 / 3,3 / 4,9 ritas av vägmasken och rörs inte)
    const gap = (rr: number): number => Math.min(1, Math.abs(r - rr) / 0.3), ringsFree = gap(1.7) * gap(3.3) * gap(4.9);
    const core = 1 - sstep(0.9, 1.25, r); dR = Math.max(dR, core * 0.9); dG = Math.max(dG, core * 0.85); dB = Math.max(dB, core * 0.85); // lysande kärna
    const spoke = (lineW(((fract((phi / TAU) * 8 + 0.5) - 0.5) * TAU * r) / 8, 0.06) * (r > 1.95 && r < 3.05 || r > 3.6 && r < 4.65 ? 1 : 0)) * ringsFree; // åtta ekrar
    const k = Math.floor((phi / TAU) * 8 + 0.5); if (k % 2 === 0) dG = Math.max(dG, spoke * 0.85); else dB = Math.max(dB, spoke * 0.85);
    const seg = (rr: number, n: number, on: number): number => lineW(r - rr, 0.1) * (fract((phi / TAU) * n) < on ? 1 : 0);
    dG = Math.max(dG, seg(4.15, 16, 0.62) * ringsFree * 0.9); dB = Math.max(dB, seg(2.5, 12, 0.6) * ringsFree * 0.9); // segmenterade ringar mellan de släta
    dR = Math.max(dR, 0.2 * (1 - sstep(5.3, 5.5, r)) * (1 - core)); // plattan under något ljusare än omgivningen
  }
  const clear = sstep(DETAIL_GAP - 0.1, DETAIL_GAP + 0.1, roadClearance(x, z));
  if (clear > 0 && r > BANDS[0] - 0.6 && r < BANDS[BANDS.length - 1] + 0.6) {
    const span = ROAD.swirlTo - ROAD.swirlFrom, sw = Math.max(0, Math.min(1, (r - ROAD.swirlFrom) / span)), ss = sw * sw * (3 - 2 * sw);
    const q = (phi - ROAD.sweep * ss) / (Math.PI / 2), gI = ((Math.floor(q) % 4) + 4) % 4, t = fract(q), arcW = (Math.PI / 2) * r; // område (0–3) och läge inom det (0 = en arm, 1 = nästa)
    const armGap = ROAD.armHalf + 0.6, wid = arcW - 2 * armGap, tt = (t * arcW - armGap) / wid; // 0..1 mellan de två armarnas marginaler
    let b = -1; for (let i = 0; i < BANDS.length - 1; i++) if (r >= BANDS[i] && r < BANDS[i + 1]) b = i;
    const cyanArea = gI % 2 === 0; // områdets huvudfärg (växlar mellan områdena)
    let pR = 0, pG = 0, pB = 0;
    if (b >= 0 && tt > 0 && tt < 1) {
      const n = 2 * Math.max(1, Math.round(wid / 28)), c = Math.min(n - 1, Math.floor(tt * n)), cellW = wid / n, u = (tt * n - c) * cellW;
      const h = hash(gI * 17 + b * 3.1 + 1, c * 5.7 + 2);
      if (h < FILL[gI]) { // stor mörk industriyta
        const dU = Math.min(u, cellW - u), dRad = Math.min(r - BANDS[b], BANDS[b + 1] - r), db = Math.min(dU, dRad) - 0.25; // infattad kant: fog på 0,25 mellan ytorna
        const tone = 0.2 + 0.16 * hash(gI + c * 3.3, b + 9); // mörk ton som varierar per yta
        const rim = lineW(db - 0.12, 0.16) * 0.16; // ljusare kant (fasning)
        const gx = Math.abs(fract(u / 4.2 + 0.31 * b) - 0.5) * 4.2, gy = Math.abs(fract(r / 3.4 + 0.4 * c) - 0.5) * 3.4; // grunda plåtfogar (mörkare, ingen neon)
        const seam = (lineW(gx - 2.1 + 0.001, 0.05) + lineW(gy - 1.7 + 0.001, 0.05)) * 0.07 * sstep(0.5, 1.2, db);
        pR = sstep(0, 0.1, db) * Math.max(0, tone + rim - seam);
        if (h < FILL[gI] * 0.28) { const e = lineW(db, 0.05) * 0.42; if (cyanArea) pG = e; else pB = e; } // bara några få ytor har neonkant
      }
      // en diskret, streckad energikanal längs områdets mitt (mellan två celler)
      const dMid = Math.abs(tt - 0.5) * wid, dash = fract((r - BANDS[0]) / 4.5) < 0.55 ? 1 : 0, ch = lineW(dMid, 0.06) * dash * (r > BANDS[0] + 1 && r < BANDS[BANDS.length - 1] - 1 ? 1 : 0) * 0.5;
      if (cyanArea) pG = Math.max(pG, ch); else pB = Math.max(pB, ch);
      for (let i = 1; i < BANDS.length - 1; i++) { // ett fåtal lysande noder (två per område)
        const node = Math.exp(-(((r - BANDS[i]) ** 2 + dMid ** 2) / 0.12));
        if (cyanArea) pG = Math.max(pG, node * 0.9); else pB = Math.max(pB, node * 0.9);
      }
    }
    dR = Math.max(dR, pR * clear); dG = Math.max(dG, pG * clear); dB = Math.max(dB, pB * clear);
  }
  out[0] = Math.max(out[0], dR); out[1] = Math.max(out[1], Math.min(1, dG)); out[2] = Math.max(out[2], Math.min(1, dB)); out[3] = Math.max(out[3], dA);
}

/** Bygger maskens texeldata i tidsskivor: stegen() räknar högst ms millisekunder och returnerar true när allt är klart. En grov förgallring hoppar över texlar långt från alla vägar. */
export function roadMaskBuilder(size: number): { data: Uint8Array; step(ms: number): boolean } {
  const data = new Uint8Array(size * size * 4), st = (MASK_EXT * 2) / size, tmp = new Float32Array(4), g = [0, 0, 0, 0, 0];
  const CS = 8, cs = Math.ceil(size / CS), near = new Uint8Array(cs * cs); // grovt rutnät: är någon väg inom ~2 enheter?
  for (let cj = 0; cj < cs; cj++) for (let ci = 0; ci < cs; ci++) {
    const x = (ci * CS + CS / 2) * st - MASK_EXT, z = (cj * CS + CS / 2) * st - MASK_EXT; geo(x, z, g);
    const margin = CS * st * 0.75 + 2.2, ring = Math.abs(g[1]) - ROAD.ringHalf, hub = Math.abs(g[2]) - ROAD.hubHalf;
    const arm = g[3] >= ROAD.armIn - 1 && g[3] <= ROAD.armOut + 1 ? Math.abs(g[0]) - ROAD.armHalf : 1e9;
    near[cj * cs + ci] = Math.min(arm, ring, hub, STREET ? streetD(x, z) - MALL_STREET.half : 1e9) < margin || g[3] < ROAD.hub + 1 ? 1 : 0;
  }
  let j = 1;
  return {
    data,
    step(ms: number): boolean {
      const t0 = performance.now();
      while (j < size - 1) {
        const z = (j + 0.5) * st - MASK_EXT;
        for (let i = 1; i < size - 1; i++) {
          const x = (i + 0.5) * st - MASK_EXT, r2 = x * x + z * z;
          if (r2 > (ROAD.ring + ROAD.ringHalf + 1.5) ** 2) continue;
          if (near[((j / CS) | 0) * cs + ((i / CS) | 0)]) roadSample(x, z, st * 0.75, tmp); else tmp.fill(0); // vägarna först (oförändrade), sedan detaljerna ovanpå
          if (r2 < (ROAD.ring - ROAD.ringHalf) ** 2) detailSample(x, z, tmp);
          const o = (j * size + i) * 4;
          data[o] = Math.round(tmp[0] * 255); data[o + 1] = Math.round(tmp[1] * 255); data[o + 2] = Math.round(tmp[2] * 255); data[o + 3] = Math.round(tmp[3] * 255);
        }
        j++;
        if (performance.now() - t0 > ms) return false;
      }
      return true;
    },
  };
}
/** Hela masken på en gång (för test). */
export function buildRoadMaskData(size: number): Uint8Array { const b = roadMaskBuilder(size); while (!b.step(1e9)); return b.data; }

/** Avkodar en PNG som skrivits av scripts/citytex/buildroadmask.mjs (RGBA 8 bitar, filter 0, ingen färgrymd/gamma/premultiplicering): rena rådata, identiska med buildRoadMaskData. */
export async function decodeMaskPng(buf: ArrayBuffer): Promise<{ size: number; data: Uint8Array }> {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let p = 8, w = 0, h = 0; const idat: Uint8Array[] = [];
  while (p < u8.length) {
    const l = dv.getUint32(p), t = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
    if (t === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); if (u8[p + 16] !== 8 || u8[p + 17] !== 6 || u8[p + 20] !== 0) throw new Error('maskens PNG måste vara RGBA 8 bitar utan interlace'); }
    if (t === 'IDAT') idat.push(u8.subarray(p + 8, p + 8 + l));
    p += 12 + l;
  }
  const comp = new Uint8Array(idat.reduce((n, c) => n + c.length, 0)); let o = 0; for (const c of idat) { comp.set(c, o); o += c.length; }
  const raw = new Uint8Array(await new Response(new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const stride = w * 4, data = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) { if (raw[y * (stride + 1)] !== 0) throw new Error('filter stöds inte'); data.set(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), y * stride); }
  return { size: w, data };
}

/**
 * Maskens textur: linjär, mipmappad och anisotropisk (marken ses i låg vinkel), ingen färgrymd (data). Den färdiga masken (public/city/roadmask.png, genererad offline av
 * scripts/citytex/buildroadmask.mjs) hämtas och packas upp till rådata en gång (inget bygge vid start); misslyckas det byggs den som förut i korta tidsskivor.
 */
export function makeRoadMask(size = MASK_SIZE): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(size * size * 4), size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 8;
  const fallback = (): void => { const b = roadMaskBuilder(size); const run = (): void => { if (b.step(5)) { (t.image.data as Uint8Array).set(b.data); t.needsUpdate = true; } else setTimeout(run, 0); }; setTimeout(run, 0); };
  if (typeof fetch === 'undefined' || typeof DecompressionStream === 'undefined') { fallback(); return t; }
  fetch(import.meta.env.BASE_URL + (GATES ? 'city/roadmask.png' : 'city/roadmask_mall.png')) // utan portvägar (provläget &mall=1): egen färdig mask (node scripts/citytex/buildroadmask.mjs mall)
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then(decodeMaskPng)
    .then((m) => { if (m.size !== size) throw new Error('fel storlek'); (t.image.data as Uint8Array).set(m.data); t.needsUpdate = true; })
    .catch((e) => { console.warn('[stad] vägmasken kunde inte laddas, bygger den i stället', e); fallback(); });
  return t;
}
