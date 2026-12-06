// Alla värden som påverkar spelkänslan. Allt annat i spelet läser härifrån varje bildruta,
// så panelen (panel.ts) kan ändra dem live. Lägg aldrig känsloförändrande tal någon annanstans.

export interface Tuning {
  shipSpeedAngular: number; // rad/s runt cylindern
  shipSpeedVertical: number; // enheter/s upp/ner
  accelInertia: number; // hög = snabb acceleration
  brakeInertia: number; // låg = lång glidning
  fireRate: number; // skott/s
  bulletSpeed: number; // rad/s
  bulletLife: number; // s
  explosionCubes: number; // fragment per förstört objekt
  explosionSpeed: number; // enheter/s
  explosionLife: number; // s
  shakeStrength: number;
  shakeDecay: number; // 1/s
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  enemySpeed: number; // rad/s
}

export interface TuningDef {
  key: keyof Tuning;
  group: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number; // standardvärde
}

export const TUNING_DEFS: TuningDef[] = [
  { key: 'shipSpeedAngular', group: 'Skepp', label: 'Fart runt (rad/s)', min: 0.2, max: 4, step: 0.05, value: 1.6 },
  { key: 'shipSpeedVertical', group: 'Skepp', label: 'Fart upp/ner', min: 1, max: 20, step: 0.5, value: 8 },
  { key: 'accelInertia', group: 'Skepp', label: 'Acceleration', min: 0.5, max: 30, step: 0.1, value: 5 },
  { key: 'brakeInertia', group: 'Skepp', label: 'Inbromsning (lågt = glid)', min: 0.5, max: 30, step: 0.1, value: 2 },
  { key: 'fireRate', group: 'Skott', label: 'Eldhastighet (/s)', min: 1, max: 40, step: 0.5, value: 12 },
  { key: 'bulletSpeed', group: 'Skott', label: 'Skotthastighet (rad/s)', min: 1, max: 10, step: 0.1, value: 4 },
  { key: 'bulletLife', group: 'Skott', label: 'Skottets livslängd (s)', min: 0.2, max: 3, step: 0.05, value: 0.8 },
  { key: 'explosionCubes', group: 'Explosion', label: 'Kuber per explosion', min: 0, max: 300, step: 1, value: 90 },
  { key: 'explosionSpeed', group: 'Explosion', label: 'Spridningsfart', min: 1, max: 40, step: 0.5, value: 10 },
  { key: 'explosionLife', group: 'Explosion', label: 'Livslängd (s)', min: 0.2, max: 4, step: 0.05, value: 1.2 },
  { key: 'shakeStrength', group: 'Skakning', label: 'Styrka', min: 0, max: 4, step: 0.05, value: 1 },
  { key: 'shakeDecay', group: 'Skakning', label: 'Avtagande (/s)', min: 0.5, max: 10, step: 0.1, value: 2.5 },
  { key: 'bloomStrength', group: 'Glow', label: 'Styrka', min: 0, max: 4, step: 0.05, value: 1.2 },
  { key: 'bloomRadius', group: 'Glow', label: 'Radie', min: 0, max: 1.5, step: 0.05, value: 0.6 },
  { key: 'bloomThreshold', group: 'Glow', label: 'Tröskel', min: 0, max: 1, step: 0.01, value: 0.55 },
  { key: 'enemySpeed', group: 'Fiende', label: 'Fart (rad/s)', min: 0, max: 3, step: 0.05, value: 0.5 },
];

export const TUNING = {} as Tuning;

export function resetTuning(): void {
  for (const d of TUNING_DEFS) TUNING[d.key] = d.value;
}
resetTuning();
