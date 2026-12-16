// Bana 1:s boss, tefatet: Hyperspeed Ambush. Ren logik utan three.js, så att den går att testa i vitest.
// Bossen laddar upp (sårbar), accelererar extremt snabbt och flyger FYSISKT ett varv runt cylindern bort från dig,
// och kommer tillbaka från motsatt håll med en hård inbromsning, 14 enheter från dig. Ingen teleportering:
// bossens läge och fart är kontinuerliga hela vägen. Under hög fart (över GHOST_V) tar den ingen skada och skadar inget.
// Hjärnan (boss1movement.ts) äger tillståndet och anropar hjälparna här.
import { RADIUS, angleDiff, wrapAngle } from './world';
/** Platsens följning: samma värden som entréns (boss1entrance.ts; ett test håller dem lika). Egna kopior, så att modulerna inte importerar varandra i en ring. */
export const SLOT_W = 3.2, SLOT_AMAX = 38, SLOT_VMAX = 24, CLEAR_PUSH = 12.5, CLEAR_DY = 4.5;
/** Landningsplatsen får mer spelrum än entréns (bossen bromsar redan med flera hundra enheter/s²): den hinner undan ett snabbt riktningsbyte. Utskjutningen gäller oavsett höjd, eftersom du byter höjd på en halv sekund. */
export const AMBUSH_SLOT_AMAX = 110, AMBUSH_SLOT_VMAX = 34, AMBUSH_SLOT_W = 5, AMBUSH_PUSH_GAIN = 3;

/** Faserna (b.ambushPhase): 0 av, 1 laddning, 2 språng, 3 svep, 4 inbromsning, 5 återhämtning. */
export const PH_OFF = 0, PH_CHARGE = 1, PH_SURGE = 2, PH_CRUISE = 3, PH_BRAKE = 4, PH_RECOVER = 5;
/** Tider (s, spelklocka): förvarning (bossen är sårbar), uppvarvning, och återhämtning (sårbar, ingen attack). */
export const AMBUSH_CHARGE = 1.1, AMBUSH_SURGE = 0.8, AMBUSH_RECOVER = 1.8;
/** Inbromsningens nominella längd (s). Själva längden räknas ut så att bossen når sin plats exakt (se brakePos). */
export const AMBUSH_BRAKE = 0.7;
/** Avståndet (enheter) bakom dig där bossen landar: mål 14, aldrig närmare än CLEAR_MIN (10, se boss1entrance.ts). */
export const AMBUSH_SLOT = 14;
/** Flyger du mot sidan bossen landar på lägger den till så här mycket avstånd per enhet/s du närmar dig (högst AMBUSH_EXTRA_MAX): du får alltid minst ca 1,2 s att reagera, och bossen landar aldrig närmare bildens kant än ca 22 enheter. */
export const AMBUSH_CLOSING_GAIN = 0.4, AMBUSH_EXTRA_MAX = 6;
/** Under språng, svep och inbromsning (b.ghost) är bossen oträffbar och ofarlig: ett skott eller en krock mot något som far 100–170 enheter/s är ingen färdighet. Laddning och återhämtning är den fast och sårbar.
 *  Landar den medan du står i dess träffyta förblir den oträffbar och ofarlig tills du lämnat ytan, högst AMBUSH_GRACE s: ingen av er kan skada den andra, så skyddet ger ingen gratis skada. */
export const AMBUSH_GRACE = 1.5;
/** Fartnivån där utseendet börjar märkas (enheter/s). */
export const GHOST_V = 40;
/** Så länge (s) bossen räknar med att du fortsätter åt samma håll medan du är osynlig (Phantom). */
export const CLOAK_COAST = 1.2;
/** Första gången tidigast så här efter att hjärnan startat (s), och vila därefter (s, vanlig och arg boss). */
export const AMBUSH_FIRST = 14, AMBUSH_COOL_RAGE = 16 / 24;

const TWO_PI = Math.PI * 2;
const C = TWO_PI * RADIUS;

/** Kvarvarande väg (enheter) från bossen till målet om den fortsätter åt dir (±1) runt cylindern: 0 … omkretsen. */
export function distAlong(bossTheta: number, goalTheta: number, dir: 1 | -1): number {
  const a = (((goalTheta - bossTheta) * dir) % TWO_PI + TWO_PI) % TWO_PI;
  return a * RADIUS;
}

/** Inbromsningens läge: kvarvarande avstånd till målet (enheter) efter u = tid/längd (0..1). Noll fart och acceleration i slutet, och farten i början matchar svepet. */
export function brakePos(d0: number, u: number): number {
  const x = u < 0 ? 0 : u > 1 ? 1 : u;
  return d0 * (1 - 2 * x + 2 * x * x * x - x * x * x * x);
}

/** Hela varvets längd (enheter) från ett startavstånd framför dig till landningsplatsen bakom dig. */
export const LAP_LENGTH = C - 2 * AMBUSH_SLOT;

/**
 * Landningsplatsen: en kritiskt dämpad följare (samma teknik som entréns plats) med fartmatchning, begränsad acceleration och fart
 * och en mjuk utskjutning om den kommer för nära skeppet. Följer bossens bild av skeppet (aldrig det verkliga läget).
 */
export class AmbushSlot {
  t = 0; v = 0;
  init(theta: number, v: number): void { this.t = theta; this.v = v; }
  /** goal = önskad plats (rad), vF = skeppets filtrerade fart (enheter/s), ship = skeppets läge (rad), away = ±1 åt vilket håll platsen ska skjutas om den hamnar på skeppet. */
  step(dt: number, goal: number, vF: number, ship: number, away: 1 | -1): void {
    const e = angleDiff(goal, this.t) * RADIUS;
    const W = AMBUSH_SLOT_W;
    let a = W * W * e + 2 * W * (vF - this.v);
    const dxs = angleDiff(this.t, ship) * RADIUS;
    if (Math.abs(dxs) < CLEAR_PUSH) a += (dxs === 0 ? away : Math.sign(dxs)) * (CLEAR_PUSH - Math.abs(dxs)) * W * W * AMBUSH_PUSH_GAIN;
    a = Math.max(-AMBUSH_SLOT_AMAX, Math.min(AMBUSH_SLOT_AMAX, a));
    this.v = Math.max(-AMBUSH_SLOT_VMAX, Math.min(AMBUSH_SLOT_VMAX, this.v + a * dt));
    this.t = wrapAngle(this.t + (this.v * dt) / RADIUS);
  }
}

// ---------- utseendets kurvor (rena funktioner av bossens fas och fart) ----------
/** Lamporna och energikällan under Ambush (läggs ovanpå standardmönstret): laddningen drar upp en snabbare och ljusare jakt, och under hög fart lyser de starkt. Återhämtningen dämpas av hjärnans vanliga recover-läge. */
export function ambushSignals(fx: { lamps: Float32Array; core: number; setCore(level: number): void }, lampAngles: readonly number[], phase: number, t: number, time: number): void {
  const c = chargeLevel(phase, t), fast = phase === PH_SURGE || phase === PH_CRUISE || phase === PH_BRAKE ? 1 : 0;
  if (c <= 0 && fast === 0) return;
  for (let i = 0; i < lampAngles.length; i++) {
    const chase = 0.5 + 0.5 * Math.sin(time * (6 + 18 * c) - i * 0.9);
    fx.lamps[i] += c * (0.25 + 1.1 * chase) + fast * (0.9 + 0.5 * Math.sin(time * 40 + i));
  }
  fx.setCore(fx.core * (1 + 0.9 * c + 0.5 * fast));
}
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth3 = (x: number): number => { const c = clamp01(x); return c * c * (3 - 2 * c); };

/** Laddningen 0..1 under fasen (kärnan och ringarna). Före fasen 0; efter laddningen 1 tills språnget tar över. */
export function chargeLevel(phase: number, t: number): number {
  if (phase === PH_CHARGE) return smooth3(t / AMBUSH_CHARGE);
  if (phase === PH_SURGE) return 1 - smooth3(t / 0.35);
  return 0;
}
/** Hur hård farten ser ut 0..1 (sträckning, ljusstrimma, lampor): 0 vid GHOST_V/4, 1 vid toppfart. */
export function speedLevel(speed: number, vTop: number): number { return clamp01((Math.abs(speed) - GHOST_V * 0.25) / Math.max(1, vTop - GHOST_V * 0.25)); }
/** Chockringens ålder (s) sedan bossen nådde sin plats; negativt före landningen. */
export function shockAge(phase: number, t: number): number { return phase === PH_RECOVER ? t : -1; }
