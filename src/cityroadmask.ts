// Bana 1: stadens vägnät som förberäknad mask. Räknas en gång vid start till en textur, så att markens shader bara gör EN texturläsning per fragment i stället för att räkna vägarna per bildruta.
// Layouten kommer från cityroads.ts. Detaljerna (smala skarpa kanter, kantsten, slitage, övergångsställen, rondellens markeringar) ligger i masken, inte i shadern. Kanaler (8 bitar):
//   R vägytan (täckning × ytans ljushet: kantsten lite ljusare, mitten mörkare, svag variation)   G cyan kant   B magenta kant   A markeringar (streckad mittlinje, övergångsställen, rondellens streck)
// Texturen täcker marken −MASK_EXT … +MASK_EXT (enheter) i x och z; allt utanför ligger på kanttexlarna som är 0 (clamp).
import * as THREE from 'three';
import { ROAD } from './cityroads';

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

/** Maskens fyra värden i punkten (x, z). aa = kantens mjukhet (enheter, ≈ en texel). Rena beräkningar, testbara. */
export function roadSample(x: number, z: number, aa: number, out: Float32Array | number[] = [0, 0, 0, 0]): Float32Array | number[] {
  const g = [0, 0, 0, 0, 0]; geo(x, z, g);
  const dA = g[0], dR = g[1], dC = g[2], r = g[3], phi = g[4];
  const inArm = r >= ROAD.armIn && r <= ROAD.armOut ? 1 : 0;
  const mA = (1 - sstep(ROAD.armHalf - aa, ROAD.armHalf + aa, Math.abs(dA))) * inArm;
  const mR = 1 - sstep(ROAD.ringHalf - aa, ROAD.ringHalf + aa, Math.abs(dR));
  const mC = 1 - sstep(ROAD.hubHalf - aa, ROAD.hubHalf + aa, Math.abs(dC));
  const plazaR = ROAD.hub - ROAD.hubHalf, plaza = 1 - sstep(plazaR - aa, plazaR + aa, r); // rondellens platta mitt
  const road = Math.max(mA, mR, mC);
  const line = (d: number): number => Math.exp(-(d / W) * (d / W));
  const eA = line(Math.abs(dA) - ROAD.armHalf) * inArm * (1 - Math.max(mR, mC));
  const eR = line(Math.abs(dR) - ROAD.ringHalf) * (1 - mA);
  const eC = line(Math.abs(dC) - ROAD.hubHalf) * (1 - mA);
  let cyan = eA * (dA >= 0 ? 1 : 0) + eR * (r <= ROAD.ring ? 1 : 0) + eC * (r >= ROAD.hub ? 1 : 0);
  let mag = eA * (dA <= 0 ? 1 : 0) + eR * (r >= ROAD.ring ? 1 : 0) + eC * (r <= ROAD.hub ? 1 : 0);
  ROAD.plaza.forEach((pr, k) => { const l = line(r - pr) * 0.85 * plaza; if (k % 2 === 0) cyan += l; else mag += l; }); // rondellens ringar
  // markeringar: streckad mittlinje på armarna och ringen, övergångsställen där armarna möter rondellen och ringen, streck runt rondellens mitt
  const dashA = mA * Math.exp(-((dA / 0.1) ** 2)) * (fract(r * 0.9) >= 0.5 ? 1 : 0) * (1 - mC) * (1 - mR);
  const dashR = mR * Math.exp(-((dR / 0.1) ** 2)) * (fract((phi / TAU) * 37) >= 0.5 ? 1 : 0) * (1 - mA);
  const zebraZone = (r > ROAD.hub + ROAD.hubHalf + 0.4 && r < ROAD.hub + ROAD.hubHalf + 1.3) || (r < ROAD.ring - ROAD.ringHalf - 0.4 && r > ROAD.ring - ROAD.ringHalf - 1.3) ? 1 : 0;
  const zebra = mA * zebraZone * (Math.abs(dA) < ROAD.armHalf - 0.12 ? 1 : 0) * (fract(dA * 2.4) >= 0.5 ? 1 : 0) * 0.9;
  const ticks = plaza * (r > plazaR - 0.55 && r < plazaR - 0.12 ? 1 : 0) * (fract((phi / TAU) * 24) >= 0.72 ? 1 : 0) * 0.8;
  const mark = dashA + dashR + zebra + ticks;
  // ytan: inifrån räknat avstånd till närmaste kant (kantsten ljusare), mitten något mörkare, svag variation (slitage) i fläckar
  const inside = Math.max(mA ? ROAD.armHalf - Math.abs(dA) : -1, mR ? ROAD.ringHalf - Math.abs(dR) : -1, mC ? ROAD.hubHalf - Math.abs(dC) : -1);
  const kerb = 1 - sstep(0, 0.32, Math.max(0, inside)), v = hash(Math.floor(x * 3), Math.floor(z * 3)) - 0.5;
  const surf = Math.min(1, road * (0.8 + 0.3 * kerb + 0.1 * v) + plaza * 0.55 * (1 - road) * (0.9 + 0.2 * v));
  out[0] = surf; out[1] = Math.min(1, cyan); out[2] = Math.min(1, mag); out[3] = Math.min(1, mark);
  return out;
}

/** Bygger maskens texeldata i tidsskivor: stegen() räknar högst ms millisekunder och returnerar true när allt är klart. En grov förgallring hoppar över texlar långt från alla vägar. */
export function roadMaskBuilder(size: number): { data: Uint8Array; step(ms: number): boolean } {
  const data = new Uint8Array(size * size * 4), st = (MASK_EXT * 2) / size, tmp = new Float32Array(4), g = [0, 0, 0, 0, 0];
  const CS = 8, cs = Math.ceil(size / CS), near = new Uint8Array(cs * cs); // grovt rutnät: är någon väg inom ~2 enheter?
  for (let cj = 0; cj < cs; cj++) for (let ci = 0; ci < cs; ci++) {
    const x = (ci * CS + CS / 2) * st - MASK_EXT, z = (cj * CS + CS / 2) * st - MASK_EXT; geo(x, z, g);
    const margin = CS * st * 0.75 + 2.2, ring = Math.abs(g[1]) - ROAD.ringHalf, hub = Math.abs(g[2]) - ROAD.hubHalf;
    const arm = g[3] >= ROAD.armIn - 1 && g[3] <= ROAD.armOut + 1 ? Math.abs(g[0]) - ROAD.armHalf : 1e9;
    near[cj * cs + ci] = Math.min(arm, ring, hub) < margin || g[3] < ROAD.hub + 1 ? 1 : 0;
  }
  let j = 1;
  return {
    data,
    step(ms: number): boolean {
      const t0 = performance.now();
      while (j < size - 1) {
        const z = (j + 0.5) * st - MASK_EXT;
        for (let i = 1; i < size - 1; i++) {
          if (!near[((j / CS) | 0) * cs + ((i / CS) | 0)]) continue;
          const x = (i + 0.5) * st - MASK_EXT;
          if (x * x + z * z > (ROAD.ring + ROAD.ringHalf + 1.5) ** 2) continue;
          roadSample(x, z, st * 0.75, tmp);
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

/**
 * Maskens textur: linjär, mipmappad och anisotropisk (marken ses i låg vinkel), ingen färgrymd (data). Den skapas tom och fylls i korta tidsskivor (≈ 5 ms) i bakgrunden,
 * så att starten inte får någon märkbar paus; när allt är klart laddas den upp en gång. Tills dess syns ingen väg (bakom studiointrot).
 */
export function makeRoadMask(size = MASK_SIZE): THREE.DataTexture {
  const b = roadMaskBuilder(size), t = new THREE.DataTexture(b.data, size, size, THREE.RGBAFormat);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 8;
  const run = (): void => { if (b.step(5)) { t.needsUpdate = true; } else setTimeout(run, 0); };
  setTimeout(run, 0);
  return t;
}
