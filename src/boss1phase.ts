// Bana 1:s boss: tre stridsfaser efter bossens återstående HP (ren logik, ingen rendering). Ersätter den gamla binära "arg"-flaggan (rage) på bana 1:
// varje faktor här läses på ETT ställe och multipliceras aldrig ovanpå en annan, så inget staplas. Fas 1 har faktor 1 överallt (nuvarande beteende).
import { TUNING } from './tuning';

export const PHASE_CONTROLLED = 0, PHASE_AGGRESSIVE = 1, PHASE_DESPERATE = 2;
/** Golv för de korta vilorna (s): Plasma Beam och Plasma Burst blir aldrig snabbare än så här, hur fasen än är (om grundvärdet inte redan är lägre). */
export const COOL_FLOOR_BEAM = 0.9, COOL_FLOOR_BURST = 1.2;

export interface PhaseFactors {
  /** Faktor på de offensiva vilorna (Beam, Burst, Tractor, Ambush). */
  cool: number;
  /** Faktor på Energy Shields och Repulsor Waves vilor. */
  util: number;
  /** Faktor på de offensiva chanserna per beslut (Beam, Burst, Ambush). */
  chance: number;
  comboCool: number; comboChance: number; comboAmbush: number;
  flank: number; modeMin: number; lineMax: number;
  /** Fart och acceleration i vanlig rörelse (tonas ned mot 1 när bossen närmar sig dig, se nearFade). */
  speed: number; accel: number;
}

/** Fasen ur återstående HP-andel. Går bara framåt (prev): bossen blir aldrig mindre desperat av att något annat ändras. */
export function phaseFromHp(frac: number, prev: number, a: number, b: number): number {
  const p = frac < b ? PHASE_DESPERATE : frac < a ? PHASE_AGGRESSIVE : PHASE_CONTROLLED;
  return Math.max(prev, p);
}

/** Skriver fasens faktorer (utan att allokera). Alla värden kommer från TUNING (debugpanelen). */
export function phaseFactorsInto(o: PhaseFactors, phase: number): PhaseFactors {
  const T = TUNING;
  if (phase <= 0) { o.cool = 1; o.util = 1; o.chance = 1; o.comboCool = T.boss1ComboCool; o.comboChance = T.boss1ComboChance; o.comboAmbush = T.boss1ComboAmbush; o.flank = 1; o.modeMin = 1; o.lineMax = 1; o.speed = 1; o.accel = 1; }
  else if (phase === 1) { o.cool = T.boss1P2Cool; o.util = T.boss1P2Util; o.chance = T.boss1P2Chance; o.comboCool = T.boss1P2ComboCool; o.comboChance = T.boss1P2ComboChance; o.comboAmbush = T.boss1P2ComboAmbush; o.flank = T.boss1P2Flank; o.modeMin = T.boss1P2ModeMin; o.lineMax = T.boss1P2LineMax; o.speed = T.boss1P2Speed; o.accel = T.boss1P2Accel; }
  else { o.cool = T.boss1P3Cool; o.util = T.boss1P3Util; o.chance = T.boss1P3Chance; o.comboCool = T.boss1P3ComboCool; o.comboChance = T.boss1P3ComboChance; o.comboAmbush = T.boss1P3ComboAmbush; o.flank = T.boss1P3Flank; o.modeMin = T.boss1P3ModeMin; o.lineMax = T.boss1P3LineMax; o.speed = T.boss1P3Speed; o.accel = T.boss1P3Accel; }
  return o;
}
export const newFactors = (): PhaseFactors => phaseFactorsInto({} as PhaseFactors, 0);

/** Vilan efter fasfaktorn, med golv: en faktor under 1 sänker aldrig vilan under golvet (om grundvärdet inte redan är lägre). Faktor 1 eller över = grundvärdet × faktorn. */
export function coolWithFloor(base: number, f: number, floor: number): number { return f >= 1 ? base * f : Math.max(base * f, Math.min(base, floor)); }

/** Fartfaktorn tonas ned mot 1 när bossen närmar sig dig: noll effekt vid near (13) eller närmare, full vid far (18) eller längre bort. Högre fart ger aldrig sämre avståndshållning. */
export function nearFade(d: number, near: number, far: number): number { const w = Math.max(0.5, far - near); const x = (d - near) / w; return x <= 0 ? 0 : x >= 1 ? 1 : x; }

/** Övergången: ljusblixt, kärnspik och ringvåg i så här många sekunder (bara utseende; spelet fortsätter hela tiden). */
export const PHASE_FLASH_T = 0.9;
/** Högsta antal glödpuffar fasens effekter skriver per bildruta (budget i den befintliga partikelpoolen) för kvalitetsnivå 1–3. */
export function phaseFxBudget(phase: number, tier: number): number { if (phase <= 0) return 0; const base = phase >= 2 ? 64 : 30; return Math.round(base * (tier >= 3 ? 1 : tier === 2 ? 0.65 : 0.4)); }

/** Det minsta av ufots effekter som fasernas utseende behöver (ritarens Boss1UfoFx uppfyller det). */
export interface PhaseFxTarget { lamps: Float32Array; core: number; tint: { setRGB(r: number, g: number, b: number): unknown } }
/** Billig deterministisk "slump" 0..1 ur ett tal (inga allokeringar, ingen global slumpström: utseendet påverkar aldrig spelet). */
export function hash01(n: number): number { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }

/**
 * Fasernas utseende ovanpå ufots vanliga lamp- och kärnmönster (samma material och uniformer, ingen ny shader).
 * Fas 2: lite starkare färg. Fas 3: instabil kärna (hack och dropp), lampor som blinkar och slocknar (inte medan en attack varnar: varningslamporna ska vara tydliga), varm färgglimt.
 * Övergången (phaseT < PHASE_FLASH_T): kärnspik och alla lampor tänds kort (lamporna lämnas ifred under en attack).
 */
export function phaseSignals(fx: PhaseFxTarget, phase: number, phaseT: number, time: number, busy: boolean): void {
  if (phase >= 1) fx.tint.setRGB(0.06, 0.4, 1);
  if (phase >= 2) {
    const slot = Math.floor(time * 9), drop = hash01(slot * 1.37) < 0.14 ? 0.2 : 1, stutter = Math.max(0, Math.sin(time * 13) * Math.sin(time * 5.3 + 1));
    fx.core *= (0.55 + 0.75 * stutter) * drop;
    if (!busy) { const bl = Math.floor(time * 11); for (let i = 0; i < fx.lamps.length; i++) if (hash01(i * 7.1 + bl * 3.3) < 0.22) fx.lamps[i] *= 0.08; }
    const w = hash01(Math.floor(time * 6) * 2.9) < 0.3 ? 0.5 + 0.5 * Math.sin(time * 40) : 0.15;
    fx.tint.setRGB(0.02 + 0.55 * w, 0.32 + 0.18 * w, 1 - 0.5 * w);
  }
  if (phaseT >= 0 && phaseT < PHASE_FLASH_T) {
    const s = 1 - phaseT / PHASE_FLASH_T;
    fx.core += 3.5 * s * s;
    if (!busy) for (let i = 0; i < fx.lamps.length; i++) fx.lamps[i] = Math.max(fx.lamps[i], 2.6 * s);
  }
}
