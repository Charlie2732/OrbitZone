// Bana 1:s boss, Tractor Beam: ren logik (ingen three.js), så den kan testas i vitest.
// Bossen lägger sig rakt ovanför skeppet, laddar kärnan undertill (förvarning, ingen dragkraft) och tänder en blå stråle.
// Strålen är en kon rakt nedåt. Dragkraften verkar exakt i konen (samma mått som den synliga strålen) och läggs som extra fart ovanpå din egen styrning:
// du behåller full kontroll. Dragkraften har ett tak under skeppets egen toppfart (i sidled och höjd), så alla skepp kan flyga ur den. Strålen ger ingen skada;
// kontakt med tefatet följer de vanliga skaderegler (krock = förlorat liv).
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Faser (boss.tractorPhase): 0 av, 1 lägger sig ovanför, 2 laddar (förvarning), 3 strålen, 4 tonar ut, 5 återhämtning. */
export const TR_OFF = 0, TR_POS = 1, TR_CHARGE = 2, TR_BEAM = 3, TR_FADE = 4, TR_RECOVER = 5;

/** Strålens mått (enheter): längd nedåt från tefatets undersida, konens halva bredd överst (W0) och hur mycket den växer per enhet nedåt (WK). */
export const TRACTOR_LEN = 8, TRACTOR_W0 = 2.6, TRACTOR_WK = 0.3;
/** Höjden (från tefatets undersida ner till skeppet) när bossen lagt sig, säkerhetsmarginal i höjdutrymmet, och sidoavståndet där förvarningen ändå avbryts. */
export const TRACTOR_H0 = 4, TRACTOR_MARGIN = 0.5;
/** Följa dig: hur långt framför din fart den siktar (s, med tak i enheter), sidoavståndet där den anser att den tappat dig och hur länge (s) det måste gälla, hur nära din mitt den ska stå när strålen tänds, och längsta extra väntan efter förvarningen (s) innan den ger upp. */
export const TRACTOR_LEAD_T = 0.5, TRACTOR_LEAD_MAX = 6, TRACTOR_ABORT_X = 16, TRACTOR_LOST_T = 0.4, TRACTOR_REACH = 2.5, TRACTOR_WAIT_MAX = 0.8, TRACTOR_BRAKE_MAX = 1.2;
/** Tider (s): förvarning, strålens längd, dragkraftens ramp in och ut, återhämtning, tid för att lägga sig, första gången och vila (×TRACTOR_COOL_RAGE när bossen är arg). */
export const TRACTOR_WARN = 1.5, TRACTOR_BEAM = 4, TRACTOR_RAMP_IN = 0.8, TRACTOR_FADE = 0.4, TRACTOR_RECOVER = 1.4, TRACTOR_POS_MAX = 3.2;
/** Så länge (s) Tractor Beam väntar när Hyperspeed Ambush är redo att väljas. */
export const TRACTOR_YIELD = 5;
export const TRACTOR_FIRST = 10, TRACTOR_COOL_RAGE = 0.7;
/** Dragkraftens toppfart (enh/s) uppåt och mot mitten, och högsta andel av skeppets egen toppfart (så att det alltid går att komma loss). */
export const PULL_UP = 6, PULL_LAT = 7, PULL_UP_CAP = 0.5, PULL_LAT_CAP = 0.45;
/** Den opportunistiska varianten (du flög själv in under bossen): kort förvarning, snabbare ramp, starkare men fortfarande klart under skeppets toppfart. Startar inom 3,5–7 enheter under undersidan och 70 % av konens halvbredd, efter 0,3 s i sträck. */
export const TRACTOR_OPP_OUT = 0.15, TRACTOR_OPP_FADE = 0.12; // motanfallet: ingen tidsbaserad vila och ingen återhämtning. Det är klart när du varit utanför konen i 0,15 s, tonar ut på 0,12 s och kan genast utlösas av nästa passage.
export const TRACTOR_PRED_V_MIN = 4, TRACTOR_PRED_X = 2, TRACTOR_PRED_ABORT = 6, TRACTOR_PRED_MARGIN = 0.05; // förutsägande motanfall: lägsta fart (u/s), tillåtet fel (u) vid tändning, avbrottsgräns (u), säkerhetsmarginal (s)
export const TRACTOR_OPP_WARN = 0.4, TRACTOR_OPP_RAMP = 0.25, TRACTOR_OPP_H_MIN = 1.5, TRACTOR_OPP_H_MAX = 7, TRACTOR_OPP_X = 0.7, TRACTOR_OPP_SUSTAIN = 0.15;
export const TRACTOR_GRIP_T = 0.35, TRACTOR_GRIP_D = 14; // motanfallet bromsar skeppets rörelsemängd (fart runt och upp/ner) de första 0,35 s i strålen: fart × e^(−14·t), så du fångas även i full fart och måste bygga upp farten på nytt för att fly
// KÄND BEGRÄNSNING (motanfallet): 5 enh/s rakt upp motverkas bara av att styra nedåt (11,5 enh/s) tillsammans med sidled; enbart sidled räcker inte. Är skeppet redan lågt, nära taken, finns ingen plats nedåt och att styra ned vid 0 s reaktionstid ger krasch i staden (vid ca 0,25 s reaktionstid klarade det sig i mätningarna). Gäller alla fyra skepp. Medvetet godkänt: flyg högt när du går in under tefatet.
export const PULL_UP_V_STRONG = 5, PULL_COL0 = 0.3, PULL_COL1 = 0.6, PULL_STRONG = 1.0, // motanfallet: 5 enh/s rakt upp i en smal mittkolonn (full inom 30 % av halvbredden, noll bortom 60 %), svagare sidodragning
   PULL_UP_CAP_STRONG = 0.85, PULL_LAT_CAP_STRONG = 0.8;
/** Begränsad förföljelse under den snabba uppladdningen: sidofart, framförhållning (enheter), avstånd där den tappat dig, och längsta extra väntan. */
export const TRACTOR_OPP_CHASE_V = 6, TRACTOR_OPP_LEAD_MAX = 2, TRACTOR_OPP_ABORT_X = 9, TRACTOR_OPP_WAIT_MAX = 0.15;

const sstep = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Konens halva bredd på avståndet h under tefatets undersida. */
export function coneHalf(h: number): number { return TRACTOR_W0 + TRACTOR_WK * h; }
/** Är punkten (sidled dx, avstånd h under undersidan) inne i konen där dragkraften verkar? */
export function inCone(dx: number, h: number): boolean { return h > 0 && h < TRACTOR_LEN && Math.abs(dx) < coneHalf(h); }

/** Högsta höjd skeppet kan ha för att bossen ska få plats ovanför: bossens mitt (skeppets höjd + träffytans halvhöjd + TRACTOR_H0) måste rymmas under bossens högsta mitt (yHi). */
export function tractorMaxShipY(yHi: number, ry: number): number { return yHi - ry - TRACTOR_H0 - TRACTOR_MARGIN; }

export interface PullOut { vx: number; vy: number }
/**
 * Dragkraften på ett skepp: dx = sidled från strålens mitt (positivt = skeppet till höger om bossen), h = avstånd nedåt från tefatets undersida,
 * strength = 0..1 (ramp) gånger reglaget, shipA/shipV = skeppets toppfart runt och upp/ner. Resultat: extra fart (vx mot mitten, vy uppåt) i enh/s.
 * Kraften är störst nära tefatet och i mitten, tonar mjukt ut mot konens kant (ingen kant att haka upp sig på) och är 0 utanför konen.
 */
export function pullVelocity(dx: number, h: number, strength: number, shipA: number, shipV: number, out: PullOut, strong = false): PullOut {
  out.vx = 0; out.vy = 0;
  if (strength <= 0 || !inCone(dx, h)) return out;
  const w = coneHalf(h), q = Math.abs(dx) / w, edge = 1 - sstep(0.7, 1, q);
  const prox = 0.4 + 0.6 * Math.pow(1 - h / TRACTOR_LEN, 1.3);
  const k = strength * (strong ? PULL_STRONG : 1);
  const up = strong ? Math.min(PULL_UP_V_STRONG * strength, PULL_UP_CAP_STRONG * shipV) : Math.min(PULL_UP * k, PULL_UP_CAP * shipV), lat = Math.min(PULL_LAT * k, (strong ? PULL_LAT_CAP_STRONG : PULL_LAT_CAP) * shipA);
  out.vy = strong ? up * (1 - sstep(PULL_COL0, PULL_COL1, q)) : up * prox * edge; // motanfallet: full fart i mittkolonnen, ingen närhetsdämpning; verkar hela vägen upp till tefatet (ingen utfasning): kommer du inte loss krockar du med det
  out.vx = -Math.sign(dx) * lat * prox * sstep(0.05, 0.5, q) * edge;
  return out;
}

/** Utseendets kurvor (rena funktioner av fas och tid): laddningen 0..1 och strålens styrka 0..1. */
export function tractorCharge(phase: number, t: number, warn = TRACTOR_WARN): number {
  if (phase === TR_CHARGE) return sstep(0, 1, t / warn);
  return phase === TR_BEAM || phase === TR_FADE ? 1 : 0;
}

/** Tefatets lampor och energikälla under Tractor Beam (läggs ovanpå standardmönstret): laddningen ger en snabbare, ljusare jakt och en starkare kärna; strålen håller kärnan het. Bara utseende. */
export function tractorSignals(fx: { lamps: Float32Array; core: number; setCore(level: number): void }, lampAngles: readonly number[], charge: number, pull: number, time: number): void {
  const c = clamp01(charge);
  if (c <= 0 && pull <= 0) return;
  for (let i = 0; i < lampAngles.length; i++) {
    const chase = 0.5 + 0.5 * Math.sin(time * (5 + 16 * c) - i * 0.9);
    fx.lamps[i] += c * (0.2 + 0.9 * chase) + pull * 0.35;
  }
  fx.setCore(fx.core * (1 + 1.3 * c + 0.4 * clamp01(pull)));
}
