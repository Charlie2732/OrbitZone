// Bana 1: stadens mitt. Vägnätet förberäknas till en mask (cityroadmask.ts) som markens shader (citymaterial.ts, makeCityGround) läser med EN texturläsning: inga objekt, ingen geometri, inga ljuskällor.
// Layout (enheter, från cylinderns mitt): en ytterring, en stor central rondell med lysande ringar och fyra svängda armar mellan dem (vinkeln glider med radien: propellerbladsform).
// Konstanterna ligger här så att ett test kan kontrollera att vägarna ryms innanför byggnadsraderna.
export const ROAD = {
  ring: 41, ringHalf: 1.15, // ytterringen: mittradie och halv bredd
  hub: 7.0, hubHalf: 1.0, // den stora rondellen i mitten
  armHalf: 0.85, armIn: 6.2, armOut: 41.3, // armarna: halv bredd, var de börjar och slutar (överlappar rondell och ring)
  swirlFrom: 7.5, swirlTo: 41, sweep: 0.55, // armens vridning (radianer) från rondellen till ringen
  plaza: [4.9, 3.3, 1.7], // lysande ringar inne i rondellen (växelvis cyan och magenta)
} as const;

/** Vägarnas yttersta radie (kant på ytterringen). */
export const ROAD_OUTER = ROAD.ring + ROAD.ringHalf;
