// Bossen: läge och mått. Än så länge gör den bara en sak: svävar långsamt fram och tillbaka, och förstör skeppet om du flyger in i den.
import { HEIGHT, modelUnit } from './world';
import { ENEMY_SIZE } from './enemies';
import { TUNING } from './tuning';

export class Boss {
  active = false; // sätts av ?boss
  theta = 0;
  y = HEIGHT * 0.58;
  hp = 1; maxHp = 1;
  flash = 0; // sekunder kvar av träffblinkningen
  /** Sekunder kvar av entrén ur revan. Under tiden kan bossen varken skada eller skadas. */
  enter = 0;
  /** Hela entréns längd (s): bana 1:s tefat har den filmiska entrén (boss1entrance.ts), övriga ENTER_TIME. */
  enterTotal = 3.5;
  /** Attacker: tid till nästa skottring och nästa laser, och laserns läge. */
  ringTimer = 3; laserTimer = 6;
  beam: 'off' | 'warn' | 'fire' = 'off';
  beamT = 0; beamSlope = 0; beamDir: 1 | -1 = 1; beamTheta = 0;
  /** Bana 2: bossen gräver ner sig och är borta en stund. burrowT = sekunder sedan nedgrävningen började; nextBurrow = tid till nästa. */
  burrow = false; burrowT = 0; nextBurrow = BURROW_EVERY;
  /** Hur länge just den här nedgrävningen varar, och var förra gången den kom upp (1 = framför dig, -1 = bakom). */
  goneFor = GONE_TIME; lastSide = 1;
  /** Fart (enheter/s) i sidled och höjd. Bossen flyger med fart och tröghet, den hoppar inte. */
  velT = 0; velY = 0;
  /** Klocka för det lugna slingrandet, och vila mellan väjningar. */
  swayT = 0; dodgeRest = 0;
  /** Bana 1:s hjärna (boss1movement.ts): lutning i sidled och höjd (radianer, bara utseendet) och nuvarande läge. */
  bank = 0; pitch = 0; mode = 'hover';
  /** Bara utseendet (boss1movement.ts): vridning (yaw, radianer), rotationsfart (1 = vanlig), svävning (enheter, sidoeffekt mot träffytan under 0,16) och förtecknet före ett ryck (0..1) med riktning. */
  yaw = 0; spin = 1; bob = 0; tell = 0; tellDir = 0;
  /** Bana 1:s Hyperspeed Ambush (boss1ambush.ts): pågår (frys ring och laser), fas (PH_* i boss1ambush.ts), sekunder i fasen, riktning (±1), inbromsningens längd (s) och oträffbar/ofarlig under hög fart. Bara utseende och skydd: bossens träffyta ändras aldrig. */
  ambush = false; ambushPhase = 0; ambushT = 0; ambushDir: 1 | -1 = 1; ambushBrake = 0.7; ghost = false;
  /** Bana 1:s Tractor Beam (boss1tractor.ts): pågår (frys ring och laser), fas (TR_* i boss1tractor.ts), sekunder i fasen, dragkraftens/strålens styrka 0..1 och uppladdningen av kärnan 0..1 (bara utseendet). */
  tractor = false; tractorPhase = 0; tractorT = 0; tractorPull = 0; tractorCharge = 0;
  /** Den opportunistiska varianten (du flög in under bossen): starkare dragkraft. */
  tractorStrong = false;
  /** Bana 1:s Plasma Beam (boss1plasma.ts): pågår (inga samtidiga attacker), fas (PL_*), sekunder i fasen, skjutriktning (±1) och lutning (höjd per enhet längs ytan), uppladdning och strålens styrka 0..1 (bara utseendet). */
  plasma = false; plasmaPhase = 0; plasmaT = 0; plasmaDir: 1 | -1 = 1; plasmaSlope = 0; plasmaCharge = 0; plasmaBeam = 0;
  /** Strålens utgångspunkt (låst när riktningen låses): vinkel och höjd för energikällan under tefatet. */
  plasmaTheta = 0; plasmaY0 = 0;
  /** Bana 1:s Plasma Burst (boss1burst.ts): pågår (inga samtidiga attacker), fas (BU_*), sekunder i fasen, mönster (BP_*), uppladdning 0..1 och mynningsblixt 0..1 (bara utseendet). burstOut/burstN: skotten som avfyras den här tick:en (theta, y, fart i sidled, fart i höjd, färg), hämtas av spelet. */
  burst = false; burstPhase = 0; burstT = 0; burstPattern = 0; burstCharge = 0; burstFlash = 0;
  burstOut = new Float64Array(40); burstN = 0;
  /** Bana 1:s Repulsor Wave (boss1repulsor.ts): pågår (inga samtidiga attacker), fas (RP_*), sekunder i fasen, uppladdning 0..1. hitsTaken räknar träffar på bossen (för aktiveringen). */
  repulsor = false; repulsorPhase = 0; repulsorT = 0; repulsorCharge = 0; hitsTaken = 0;
  /** Bana 1:s Energy Shield (boss1shield.ts): flagga (parallell med bossens läge), fas (SH_*), sekunder i fasen, synlig styrka 0..1. shieldHitN räknar absorberade skott; shieldHit = de senaste träffpunkterna (sidled, höjd) relativt bossens mitt, för träffvågorna (bara utseende). */
  /** Attackkombinationer (boss1movement.ts): hjärnan sätter comboWatch medan en uppföljning väntar; spelet räknar då burstNear = levande Burst-projektiler nära skeppet (så att uppföljningen aldrig läggs ovanpå dem). */
  comboWatch = false; burstNear = 0;
  /** Bana 1:s bossfaser (boss1phase.ts): 0 = kontrollerad, 1 = aggressiv, 2 = desperat; sekunder sedan senaste fasbytet (99 = inget) för utseendet. */
  phase = 0; phaseT = 99;
  shield = false; shieldPhase = 0; shieldT = 0; shieldLevel = 0; shieldHitN = 0; shieldHit = new Float32Array(16);
  /** Bana 3: hur mycket tefatet följt din höjd (mjukt, högst ±2). */
  trackY = 0;
  /** Bana 3: plasmaspiralen. Tid till nästa, tid kvar av pågående, snurrriktning, vinkel och tid till nästa skottomgång. */
  spiralTimer = 3; spiralLeft = 0; spiralDir: 1 | -1 = 1; spiralAngle = 0; volleyT = 0;
  /** Bana 3: hur hårt tefatet trycker på (-0,5 lugn … 1 hård, följer hur du klarar dig) och hur länge du stått still (s). */
  pressure = 0; stillT = 0;
  /** Under halva livet blir bossen arg: den rör sig och attackerar fortare. */
  get rage(): boolean { return this.active && this.hp < this.maxHp * 0.5; }
}

export const BURROW_EVERY = 10; // så länge bossen är framme innan den gräver ner sig, ungefär (s)
export const SINK_TIME = 1.4; // den sjunker ner i sanden
export const GONE_TIME = 3; // och är borta så här länge innan den bryter upp igen
export const ENTER_TIME = 3.5; // varning, revan öppnas, bossen glider ut

/** Laserstrålens längd, tjocklek (halva) och tider i sekunder. */
export const BEAM_LENGTH = 30; // kort nog att inte kröka sig långt runt cylindern
export const BEAM_HALF = 0.5;
export const BEAM_WARN = 1.2; // varning före strålen, så du hinner flytta dig
export const BEAM_FIRE = 0.8;
export const RING_COUNT = 18; // kulor i en hel skottring (luckan tas ur dem)
export const RING_CHARGE = 0.7; // så länge före en ring börjar ögat slutas

/** Bossens mått i världsenheter (ungefär 2,5 UFO:n bred). Träffytan är en ellips som följer kroppen, inte de spretiga piggarna. */
let scorpion = false;
/** Bana 2:s boss är en femtedel större och har sin svaga punkt i mitten (kärnan), inte i ett öga. */
export function setScorpion(on: boolean): void { scorpion = on; }

/** Bana 3:s boss, tefatet: en stor skiva (modellen är 1,9 i diameter och 0,72 hög). size = diametern i enheter (panelen). Kärnan under är svag punkt och skotten och strålen utgår från den. */
let ufoBoss = false;
export function setUfoBoss(on: boolean): void { ufoBoss = on; }

/** Bana 1:s boss, tefatet (boss1ufo.glb): en bred, låg skiva. size = diametern (enheter, boss1Size). Träffytan är en platt ellips efter skrovet; den svaga punkten är energikällan under (träff där tar tre gånger så mycket) och skotten utgår därifrån. */
let ufo1 = false;
export function setBoss1Ufo(on: boolean): void { ufo1 = on; }

export function bossShape(): { size: number; rx: number; ry: number; eyeDx: number; eyeDy: number; eyeR: number } {
  if (ufoBoss) { const L = TUNING.ufoSize; return { size: L, rx: L * 0.5, ry: L * 0.2, eyeDx: 0, eyeDy: -L * 0.27, eyeR: L * 0.14 }; } // kärnan under är svag punkt (träff där tar tre gånger så mycket) och skotten och strålen utgår från den // måtten uppskattade från modellens mått
  if (ufo1) { const L = TUNING.boss1Size; return { size: L, rx: L * 0.47, ry: L * 0.19, eyeDx: 0, eyeDy: -L * 0.125, eyeR: L * 0.09 }; }
  const size = 13 * modelUnit() * ENEMY_SIZE * 0.55 * 2.5 * (scorpion ? 1.25 : 1);
  // Ögat sitter på sidan mot skeppet (bossen är vriden mot dig), lite över mitten. Måtten är uppskattade från bilden.
  return { size, rx: size * 0.38, ry: size * 0.3, eyeDx: scorpion ? 0 : size * 0.18, eyeDy: scorpion ? 0 : size * 0.04, eyeR: size * 0.09 };
}

/** Bossens mellanläge i höjd: mitt på banan. */
export const BOSS_BASE_Y = HEIGHT * 0.58;
