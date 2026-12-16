// Bana 1:s boss, Repulsor Wave: ren logik (faser, tider, vågfrontens radie, knuffens storlek och riktning). Ingen rendering och inget beroende av spelets tillstånd.
// Bossen laddar (förvarning), släpper en expanderande chockvåg i alla riktningar och återhämtar sig. Samma radiefunktion styr den synliga fronten och knuffen:
// i det ögonblick fronten når skeppet får skeppet sin ENDA knuff från den vågen (mjuk förflyttning, ingen fart som skeppet måste styra bort).
export const RP_OFF = 0, RP_CHARGE = 1, RP_WAVE = 2, RP_RECOVER = 3;

/** Tider (s): vågens expansion, återhämtning efter vågen, knuffens längd, vila efter avbruten attack, faktor när bossen är arg. */
export const REPULSOR_WAVE_T = 0.45, REPULSOR_RECOVER = 0.5, REPULSOR_PUSH_T = 0.55, REPULSOR_COOL_ABORT = 3, REPULSOR_COOL_RAGE = 0.7;
/** Aktivering: tid (s, riktig tid) bossens bild av dig ska ha legat inom närhetsavståndet, fönstret (s) för träffarna, chans per beslut, och hur länge bossen därefter håller sig borta (s). */
export const REPULSOR_NEAR_T = 0.4, REPULSOR_HIT_WINDOW = 1.5, REPULSOR_CHANCE = 0.7, REPULSOR_AWAY_T = 2.2;
/** Knuffens minsta sidokomponent (0..1) när du ligger rakt över/under bossen, minsta avstånd (enheter) som kraften räknas från, och marginalen över hustaken. */
export const REPULSOR_MIN_SIDE = 0.5, REPULSOR_D_MIN = 3, REPULSOR_ROOF_MARGIN = 0.4;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Mjuk 0..1-kurva (noll fart i båda ändar). */
export const sstep01 = (u: number): number => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

/** Vågfrontens radie (enheter) vid tiden t (s) sedan vågen släpptes: snabb start som mattas av mot räckvidden. */
export function repulsorRadius(t: number, range: number): number {
  const u = clamp(t / REPULSOR_WAVE_T, 0, 1);
  return range * (1 - (1 - u) * (1 - u));
}

/** Uppladdningen 0..1 (kärnan växer mot slutet); stängs av efter vågen. */
export function repulsorCharge(phase: number, t: number, warn: number): number {
  if (phase === RP_CHARGE) { const u = clamp(t / Math.max(0.01, warn), 0, 1); return u * u * (3 - 2 * u); }
  if (phase === RP_WAVE) return 1;
  if (phase === RP_RECOVER) return 1 - clamp(t / REPULSOR_RECOVER, 0, 1);
  return 0;
}

export interface Push { s: number; nx: number; ny: number }
/**
 * Knuffen för ett skepp vid (dx, dy) enheter från bossens mitt: total förflyttning s (enheter) och enhetsriktning (nx sidled, ny höjd) bort från bossen.
 * Kraften avtar linjärt från full (nära bossen) till 0 vid räckvidden. Rakt över/under bossen får riktningen minst REPULSOR_MIN_SIDE i sidled.
 * Förflyttningen är noll utanför räckvidden. side = vilket håll sidokomponenten får om du ligger exakt över/under (skeppets riktning bort från mitten, 1 om okänt).
 */
export function repulsorPush(dx: number, dy: number, range: number, force: number, out: Push, side = 1): Push {
  const d = Math.hypot(dx, dy);
  out.s = 0; out.nx = side >= 0 ? 1 : -1; out.ny = 0;
  if (d >= range || force <= 0) return out;
  let nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : 0;
  const sg = Math.abs(dx) > 0.05 ? Math.sign(dx) : (side >= 0 ? 1 : -1);
  nx = sg * Math.max(Math.abs(nx), REPULSOR_MIN_SIDE);
  ny = Math.sign(ny || 0) * Math.sqrt(Math.max(0, 1 - nx * nx));
  out.nx = nx; out.ny = ny;
  out.s = force * clamp((range - d) / Math.max(1e-6, range - REPULSOR_D_MIN), 0, 1);
  return out;
}

/** Hur stor del (0..1) av knuffen som är klar efter u = tid / REPULSOR_PUSH_T: mjuk start och mjukt slut (ingen teleportering). */
export const pushProgress = (u: number): number => sstep01(u);

/** Lamporna under uppladdningen: hela ringen pulserar i takt (allt tänds och släcks tillsammans, allt snabbare), kärnan glöder. Skilt från Plasma Bursts jagande lampor. */
export function repulsorSignals(fx: { lamps: Float32Array; core: number; setCore(level: number): void }, lampAngles: readonly number[], charge: number, time: number): void {
  const c = clamp(charge, 0, 1);
  if (c <= 0) return;
  const beat = 0.5 + 0.5 * Math.sin(time * (6 + 26 * c));
  for (let i = 0; i < lampAngles.length; i++) fx.lamps[i] += c * (0.2 + 1.1 * beat);
  fx.setCore(fx.core * (1 + 1.8 * c));
}
