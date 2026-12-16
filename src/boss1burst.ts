// Bana 1:s boss, Plasma Burst: ren logik (mönster, framförhållning per projektil, öppningar, tider). Ingen rendering och inget beroende av spelets tillstånd.
// Tre mönster: SALVA (4 skott i rad, var och ett med egen framförhållning), SOLFJÄDER (3–5 skott i en vinkel med bred öppning mellan) och GARDIN (en lodrät vägg av skott med en lucka).
// Projektilerna är vanliga tvådimensionella skott (båge · höjd) i spelets pool; flygtiden räknas ut så att skottet möter din förväntade plats, och skotten skjuts bara om det går.
import { RADIUS, angleDiff } from './world';
import { predictShip } from './boss1plasma';

export const BU_OFF = 0, BU_WARN = 1, BU_FIRE = 2, BU_RECOVER = 3;
export const BP_SALVO = 0, BP_FAN = 1, BP_CURTAIN = 2;

/** Tider (s): förvarning, tid mellan skotten i en salva, återhämtning; första gången, vila efter genomförd/avbruten attack och faktor när bossen är arg. */
export const BURST_WARN = 0.45, BURST_SALVO_GAP = 0.12, BURST_RECOVER = 0.3, BURST_FIRST = 3, BURST_COOL_ABORT = 1.5, BURST_COOL_RAGE = 0.7;
/** Projektilernas fart (enheter/s) per mönster, träffradie (den synliga glöden ritas efter den), livstid (s) och högsta antal levande. */
export const BURST_V = [20, 16, 13] as const;
export const BURST_R = 0.42, BURST_LIFE = 3.5, BURST_MAX_LIVE = 24;
/** Salvans skott; solfjäderns avstånd mellan skotten vid din plats (enheter) och största vinkel mellan två skott; gardinens linjeavstånd och antal linjer. */
export const SALVO_N = 4, FAN_GAP = 5.2, FAN_MAX_STEP = 0.7, FAN_FULL_STEP = 0.4, CURTAIN_STEP = 4.1, CURTAIN_LINES = 5;
/** Längsta flygtid som räknas som nåbar (s), kortaste avstånd till målet (enheter), och lägsta avstånd bossen väljer attacken på / högsta. */
export const BURST_T_MAX = 3.0, BURST_MIN_D = 4, BURST_PICK_MIN_D = 7, BURST_PICK_MAX_D = 30;
/** Lägsta fria bredd (enheter) som en öppning måste ha för att den räknas som en verklig öppning. */
export const BURST_OPEN_MIN = 1.6;

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export interface ShipBelief { theta: number; y: number; vt: number; vy: number; at: number; ay: number }
export interface Aim { vx: number; vy: number; t: number; dx: number; dy: number; dist: number }

/**
 * Ett skott från (oTheta, oY) med farten speed som möter din förväntade plats: flygtiden t löser |p(lag + t) − o| = speed · t (fixpunkt).
 * dx, dy är vektorn (enheter) till mötespunkten. Returnerar false om skottet inte hinner ikapp (t > BURST_T_MAX), eller målet är för nära.
 */
export function interceptShot(oTheta: number, oY: number, s: ShipBelief, lag: number, speed: number, vmaxT: number, vmaxY: number, yLo: number, yHi: number, out: Aim): boolean {
  let t = 0.5, dist = 0, dx = 0, dy = 0, ok = false;
  for (let i = 0; i < 8; i++) {
    const p = predictShip(s.theta, s.y, s.vt, s.vy, s.at, s.ay, lag, t, vmaxT, vmaxY, yLo, yHi);
    dx = angleDiff(p.theta, oTheta) * RADIUS; dy = p.y - oY; dist = Math.hypot(dx, dy);
    const nt = dist / speed;
    ok = Math.abs(nt - t) < 0.02; t = nt;
    if (t > BURST_T_MAX + 1) break;
  }
  out.t = t; out.dx = dx; out.dy = dy; out.dist = dist; out.vx = (speed * dx) / Math.max(1e-6, dist); out.vy = (speed * dy) / Math.max(1e-6, dist);
  return ok && t <= BURST_T_MAX && dist >= BURST_MIN_D;
}

/** Solfjäderns skott: antal och vinkelsteg för avståndet D till mötespunkten, så att skotten är minst FAN_GAP isär vid din plats. n = 0 om du är för nära. */
export function fanLayout(D: number): { n: number; step: number } {
  const step = FAN_GAP / Math.max(1e-6, D);
  if (step <= FAN_FULL_STEP) return { n: 5, step };
  if (step <= FAN_MAX_STEP) return { n: 3, step };
  return { n: 0, step };
}

/** Skottens vinkelförskjutningar för ett antal skott (symmetriskt kring mitten, mittskottet = 0). */
export function fanOffsets(n: number): number[] { const o: number[] = []; for (let i = 0; i < n; i++) o.push(i - (n - 1) / 2); return o; }

/**
 * Gardinens linjer: höjder (absoluta) på CURTAIN_LINES linjer med CURTAIN_STEP mellan, mittlinjen på yP. En av grannlinjerna (sida g = ±1) utelämnas: luckan.
 * Luckan väljs på den sida där det finns mest fri höjd för skeppet (inom [shipLo, shipHi]); returnerar null om ingen sida har en verklig öppning (BURST_OPEN_MIN).
 * clearance = hur långt från en linje skeppets mitt måste vara för att inte träffas (träffradierna).
 */
export function curtainLines(yP: number, shipLo: number, shipHi: number, clearance: number, preferSide = 0): { ys: number[]; gapY: number; free: number } | null {
  const freeOn = (g: number): number => {
    const a = yP + g * clearance, b = yP + g * (2 * CURTAIN_STEP - clearance); // fria området: från mittlinjens kant till nästa linjes kant (granne utelämnad)
    const lo = Math.max(Math.min(a, b), shipLo), hi = Math.min(Math.max(a, b), shipHi);
    return Math.max(0, hi - lo);
  };
  const f1 = freeOn(1), f2 = freeOn(-1);
  const g = preferSide !== 0 && freeOn(preferSide) >= BURST_OPEN_MIN ? preferSide : f1 >= f2 ? 1 : -1, free = g === 1 ? f1 : f2;
  if (free < BURST_OPEN_MIN) return null;
  const ys: number[] = [];
  for (let i = -(CURTAIN_LINES - 1) / 2; i <= (CURTAIN_LINES - 1) / 2; i++) if (i !== g) ys.push(yP + i * CURTAIN_STEP);
  return { ys, gapY: yP + g * CURTAIN_STEP, free };
}

/** Lamporna och energikällan under Plasma Burst: lila jakt som snabbas upp under förvarningen. Läggs ovanpå standardmönstret. Bara utseende. */
export function burstSignals(fx: { lamps: Float32Array; core: number; setCore(level: number): void }, lampAngles: readonly number[], charge: number, time: number): void {
  const c = clamp(charge, 0, 1);
  if (c <= 0) return;
  for (let i = 0; i < lampAngles.length; i++) {
    const chase = 0.5 + 0.5 * Math.sin(time * (7 + 24 * c) + i * 0.9);
    fx.lamps[i] += c * (0.25 + 0.9 * chase);
  }
  fx.setCore(fx.core * (1 + 1.4 * c));
}
