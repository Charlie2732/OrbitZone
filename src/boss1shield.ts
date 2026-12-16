// Bana 1:s boss, Energy Shield: ren logik (faser, tider, nivåkurva). Ingen rendering och inget beroende av spelets tillstånd.
// Skölden är en parallell flagga ovanpå bossens läge (den startar inget eget läge): bossen rör sig och använder Plasma Beam, Plasma Burst och Tractor Beam som vanligt medan den är aktiv.
// Den tar bara emot skeppets vanliga skott (entities.ts hitBoss); bomber, missiler, railgun och stötvågor går igenom. Släcks vid Hyperspeed Ambush och Repulsor Wave.
export const SH_OFF = 0, SH_WARN = 1, SH_ON = 2, SH_FADE = 3;

/** Vila efter avbruten sköld (s), faktor på vilan när bossen är arg, och skalets marginal runt träffytan (enheter). */
export const SHIELD_COOL_ABORT = 4, SHIELD_COOL_RAGE = 0.7, SHIELD_PAD = 1.1;
/** Sköldens träffräknare: tidsfönstret rymmer högst så här många träffar (ringbuffert). */
export const SHIELD_HIT_RING = 16;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Sköldens synliga styrka 0..1: växer fram under förvarningen, full under absorptionen, löses upp under upplösningen. */
export function shieldLevel(phase: number, t: number, warn: number, fade: number): number {
  if (phase === SH_WARN) { const u = clamp(t / Math.max(0.01, warn), 0, 1); return u * u * (3 - 2 * u); }
  if (phase === SH_ON) return 1;
  if (phase === SH_FADE) return 1 - clamp(t / Math.max(0.01, fade), 0, 1);
  return 0;
}

/** Tar skölden emot skeppets skott just nu? Bara under den aktiva fasen (inte under förvarningen eller upplösningen). */
export const shieldAbsorbs = (shield: boolean, phase: number): boolean => shield && phase === SH_ON;
