// Planets två kanoner: spetsarna på de långa sidospjuten i skeppsmodellen. Bara geometri, så att den går att testa.
import { modelUnit, RADIUS } from './world';
import type { ShipDef } from './ships';
import { TUNING, baseRollDeg } from './tuning';

/** Spjutspetsarna uppmätta i modellen, som andelar av planets längd från mitten: framåt, upp och ut åt sidan. */
const TIPS = [
  { x: 0.3086, y: -0.0975, z: 0.2383 },
  { x: 0.2688, y: -0.0978, z: -0.2437 },
];

export interface GunTip { along: number; up: number; out: number }

/**
 * Var spetsarna är just nu, i världsenheter från planets plats: längs banan, uppåt och ut mot kameran.
 * Följer planets riktning, lutning och krängning (även varvet i väjningen).
 */
/** Det lodräta avståndet (bara i bilden) mellan de två kanonernas skott och mynningsblixtar, så att de inte ligger exakt bakom varandra mitt i bild. */
export const GUN_SEPARATION = 0.2;

export function gunTips(def: ShipDef, facing: 1 | -1, pitch: number, shipRoll: number): GunTip[] {
  const roll = shipRoll + (baseRollDeg(def.id) * Math.PI) / 180; // grundlutningen mot kameran: mynningarna följer med planet
  const length = def.length * modelUnit() * TUNING.shipScale, centre = def.centre * modelUnit();
  const cp = Math.cos(facing * pitch), sp = Math.sin(facing * pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  return TIPS.map((t) => {
    const x = t.x * length + centre, y = t.y * length, z = t.z * length;
    return {
      along: facing * (x * cp + z * sp * sr) - y * sp * cr,
      up: facing * (x * sp - z * cp * sr) + y * cp * cr,
      out: facing * z * cr + y * sr,
    };
  });
}

/** Spetsen i banans mått (vinkel och avstånd ut). Planet är rakt men banan rund, så det räcker inte att dela med radien. */
export const onTrack = (tip: GunTip): { angle: number; out: number } =>
  ({ angle: Math.atan2(tip.along, RADIUS + tip.out), out: Math.hypot(RADIUS + tip.out, tip.along) - RADIUS });
