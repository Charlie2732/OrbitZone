// Bana 1: stadens mitt. Vägnätet förberäknas till en mask (cityroadmask.ts) som markens shader (citymaterial.ts, makeCityGround) läser med EN texturläsning: inga objekt, ingen geometri, inga ljuskällor.
// Layout (enheter, från cylinderns mitt): en ytterring, en stor central rondell med lysande ringar och fyra svängda armar mellan dem (vinkeln glider med radien: propellerbladsform).
// Konstanterna ligger här så att ett test kan kontrollera att vägarna ryms innanför byggnadsraderna.
export const ROAD = {
  ring: 41, ringHalf: 1.15, // ytterringen: mittradie och halv bredd
  hub: 18.0, hubHalf: 1.0, // den stora rondellen i mitten: Project Phantom (30 × 11,5 enheter) står innanför den
  armHalf: 0.85, armIn: 17.2, armOut: 41.3, // armarna: halv bredd, var de börjar och slutar (överlappar rondell och ring)
  swirlFrom: 7.5, swirlTo: 41, sweep: 0.55, // armens vridning (radianer) från rondellen till ringen
  plaza: [4.9, 3.3, 1.7], // lysande ringar inne i rondellen (växelvis cyan och magenta)
} as const;

/** Vägarnas yttersta radie (kant på ytterringen). */
export const ROAD_OUTER = ROAD.ring + ROAD.ringHalf;

/** Anslutningarna mellan rondellen och Project Phantoms fyra portar. Rak väg genom porten (x = ±gx) och en cirkelbåge (radie rho) som tangerar både den raka vägen och rondellen. */
export const HQ_GATE = (() => { const gx = 9.54, rho = 2.5, half = 0.85, R = 18.0, cx = gx + rho, cz = Math.sqrt((R - rho) ** 2 - cx * cx), a0 = Math.atan2(cz, cx); return { gx, rho, half, R, cx, cz, a0 }; })();
/** Avstånd till anslutningsvägens mittlinje (1e9 utanför dess sträckning). */
export function gateDist(x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z), G = HQ_GATE;
  if (az <= G.cz) return az > 4.5 ? Math.abs(ax - G.gx) : 1e9;
  const vx = ax - G.cx, vz = az - G.cz; return Math.atan2(vz, vx) >= G.a0 ? Math.abs(Math.hypot(vx, vz) - G.rho) : 1e9;
}

/** Dev-provläget &mall=1: huvudinfarten till Horizon Bay Mall. Rak tvåfilig gata längs x = 0 (framför huvudentrén) från rondellen (z0) över ringvägen till yttervägens innerkant (z1). */
export const MALL_STREET = { half: 0.85, z0: 17.2, z1: 49.95 } as const;
