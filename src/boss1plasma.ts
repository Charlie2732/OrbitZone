// Bana 1:s boss, Plasma Beam: ren logik (geometri, sikte, tider). Ingen rendering och ingen beroende av spelets tillstånd, så allt kan testas.
// En rak stråle i cylinderns koordinater: båge s (enheter längs ytan, åt det håll bossen skjuter) och höjd y(s) = y0 + lutning · s.
// Utgångspunkten y0 är kärnan under tefatet (bossShape().eyeDy). Siktlinjen, strålen och träffytan använder exakt samma s och y(s): därför stämmer de överens
// även längs cylinderns krökning (båge = radie · vinkel, ritningen sätter ut punkterna med samma båge).
// Förloppet: AIM (målsökning, siktlinjen följer en framräknad punkt) → LOCK (riktningen låst, siktlinjen står still) → FIRE (stråle, träffar) → FADE → RECOVER.

import { RADIUS, angleDiff } from './world';

export const PL_OFF = 0, PL_AIM = 1, PL_LOCK = 2, PL_FIRE = 3, PL_FADE = 4, PL_RECOVER = 5;

/** Tider (s): uppladdningen (AIM + LOCK) är PLASMA_CHARGE; riktningen låses vid PLASMA_LOCK_AT; sedan 0,45 s med stilla siktlinje innan strålen. */
export const PLASMA_CHARGE = 0.5, PLASMA_LOCK_AT = 0.15, PLASMA_FIRE = 1.0, PLASMA_FADE = 0.25, PLASMA_RECOVER = 0.3;
/** Strålens längd längs ytan (enheter), halva tjockleken (träffytan OCH den synliga bredden), högsta lutning (höjd per enhet) och höjdgränserna där den slutar. */
export const PLASMA_LEN = 36, PLASMA_HALF = 0.7, PLASMA_SLOPE_MAX = 1.3, PLASMA_Y_LO = 2.0, PLASMA_Y_HI = 17.5;
/** Val: lägsta/högsta avstånd till dig (enheter), första gången, vila efter en genomförd/avbruten attack (s), faktor när bossen är arg. */
export const PLASMA_MIN_D = 6, PLASMA_MAX_D = 34, PLASMA_FIRST = 1.5, PLASMA_COOL_ABORT = 1.5, PLASMA_COOL_RAGE = 0.7;
/** Lägsta avstånd längs ytan (enheter) för att sikta alls: närmare än så är du rakt under/över och hör till Tractor Beam. */
export const PLASMA_MIN_AHEAD = 5;
/** Hur länge (s) din senast observerade acceleration antas fortsätta, högsta acceleration (gånger toppfarten per s), hur länge bossen högst väntar på att stå still efter uppladdningen, och marginalen (enheter) till strålens ände. */
export const PLASMA_ACC_T = 0.3, PLASMA_ACC_MAX = 8, PLASMA_BRAKE_MAX = 0.2, PLASMA_REACH_MARGIN = 1;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const sstep = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Höjden på strålen på avståndet s från utgångspunkten. */
export function plasmaY(y0: number, slope: number, s: number): number { return y0 + slope * Math.max(0, s); }

/** Strålens verkliga längd: ner till PLASMA_LEN, men den slutar där den lämnar banans höjdspann (både ritning och träff använder den). */
export function plasmaLength(y0: number, slope: number): number {
  if (Math.abs(slope) < 1e-6) return PLASMA_LEN;
  const lim = slope > 0 ? (PLASMA_Y_HI - y0) / slope : (PLASMA_Y_LO - y0) / slope;
  return clamp(lim, 0, PLASMA_LEN);
}

/** Träffar strålen ett skepp på båge s (längs skjutriktningen från utgångspunkten) och höjd y? Samma mått som den synliga strålen. */
export function inPlasma(s: number, y: number, y0: number, slope: number, pad = 0): boolean {
  return s > -1 && s < plasmaLength(y0, slope) && Math.abs(y - plasmaY(y0, slope, s)) < PLASMA_HALF + pad;
}

/** Lutningen så att en rak stråle från höjden y0 går genom höjden targetY på avståndet ahead (båge). Begränsad till ±PLASMA_SLOPE_MAX. */
export function aimSlope(y0: number, targetY: number, ahead: number): number {
  return clamp((targetY - y0) / Math.max(PLASMA_MIN_AHEAD, Math.abs(ahead)), -PLASMA_SLOPE_MAX, PLASMA_SLOPE_MAX);
}

/** En axel (vinkel eller höjd) framåt T sekunder: din fart v och acceleration a (observerade) antas ge a i högst PLASMA_ACC_T s (inbromsning stannar vid noll, fart begränsas till vmax), sedan konstant fart. */
export function predictAxis(x: number, v: number, a: number, T: number, vmax: number): number {
  const ac = clamp(a, -vmax * PLASMA_ACC_MAX, vmax * PLASMA_ACC_MAX), ta = Math.min(Math.max(0, T), PLASMA_ACC_T);
  let xx = x, vv = v;
  if (ac * v < 0) { const ts = Math.min(ta, -v / ac); xx += v * ts + 0.5 * ac * ts * ts; vv = ts < ta ? 0 : v + ac * ta; }
  else { vv = clamp(v + ac * ta, -vmax, vmax); xx += ((v + vv) / 2) * ta; }
  return xx + vv * Math.max(0, T - ta);
}

/**
 * Var du (på bossens fördröjda bild) förväntas vara när strålen tänds: bildens läge, fart (rad/s, enh/s) och acceleration, framräknat lag (bildens ålder) + remaining (tid kvar till eld).
 * vmaxT i rad/s och vmaxY i enh/s är skeppets toppfarter; höjden hålls inom [yLo, yHi].
 */
export function predictShip(theta: number, y: number, vt: number, vy: number, at: number, ay: number, lag: number, remaining: number, vmaxT: number, vmaxY: number, yLo: number, yHi: number): { theta: number; y: number } {
  const T = Math.max(0, lag + remaining);
  return { theta: predictAxis(theta, vt, at, T, vmaxT), y: clamp(predictAxis(y, vy, ay, T, vmaxY), yLo, yHi) };
}

/** Riktning, avstånd längs ytan och lutning från utgångspunkten (oTheta, y0) mot en punkt (tTheta, tY), och om strålen faktiskt når den (inom längden och lutningsgränsen). */
export function plasmaAimAt(oTheta: number, y0: number, tTheta: number, tY: number, dirHint?: 1 | -1): { dir: 1 | -1; ahead: number; slope: number; ok: boolean } {
  const signed = angleDiff(tTheta, oTheta) * RADIUS, dir: 1 | -1 = dirHint ?? (signed >= 0 ? 1 : -1), ahead = signed * dir;
  const raw = (tY - y0) / Math.max(PLASMA_MIN_AHEAD, Math.abs(ahead)), slope = clamp(raw, -PLASMA_SLOPE_MAX, PLASMA_SLOPE_MAX);
  const ok = ahead >= PLASMA_MIN_AHEAD && Math.abs(raw) <= PLASMA_SLOPE_MAX && ahead <= plasmaLength(y0, slope) - PLASMA_REACH_MARGIN;
  return { dir, ahead, slope, ok };
}

/** Utseendets kurvor (rena funktioner av fas och tid): uppladdningen 0..1, siktlinjens styrka 0..1 (stiger och låses) och strålens styrka 0..1. */
export function plasmaCharge(phase: number, t: number): number {
  if (phase === PL_AIM) return sstep(0, 1, t / PLASMA_LOCK_AT) * 0.7;
  if (phase === PL_LOCK) return 0.7 + 0.3 * sstep(PLASMA_LOCK_AT, PLASMA_CHARGE, PLASMA_LOCK_AT + t);
  return phase === PL_FIRE || phase === PL_FADE ? 1 : 0;
}
export function plasmaBeamLevel(phase: number, t: number): number {
  if (phase === PL_FIRE) return sstep(0, 0.07, t) * (1 - 0.12 * sstep(PLASMA_FIRE - 0.25, PLASMA_FIRE, t));
  if (phase === PL_FADE) return 1 - sstep(0, PLASMA_FADE, t);
  return 0;
}

/** Lamporna och energikällan under Plasma Beam: orange jakt som snabbas upp under uppladdningen, het kärna vid eld. Läggs ovanpå standardmönstret. Bara utseende. */
export function plasmaSignals(fx: { lamps: Float32Array; core: number; setCore(level: number): void }, lampAngles: readonly number[], charge: number, beam: number, time: number): void {
  const c = clamp(charge, 0, 1), b = clamp(beam, 0, 1);
  if (c <= 0 && b <= 0) return;
  for (let i = 0; i < lampAngles.length; i++) {
    const chase = 0.5 + 0.5 * Math.sin(time * (6 + 22 * c) - i * 0.9);
    fx.lamps[i] += c * (0.2 + 0.9 * chase) + b * 0.5;
  }
  fx.setCore(fx.core * (1 + 1.6 * c + 0.8 * b));
}
