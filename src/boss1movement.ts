// Bana 1:s boss (tefatet): hjärnan som styr hur den rör sig. Ren logik utan three.js, så den kan testas i vitest.
//
// Principer:
// - Bossen ser bara det en människa ser: skeppets läge, fart och riktning (en fördröjd bild, ca 0,22 s) och skott i luften.
//   Den läser aldrig dina knapptryckningar (typen Observation innehåller ingen Input).
// - Allt går med fart och acceleration (aldrig direkt på positionen), så den kan inte teleportera eller vända på ett ögonblick.
// - Beslut tas 5 gånger i sekunden (nyttopoäng + slump med fast frö), rörelsen räknas i simuleringens steg (120 Hz).
// - Reaktionstid, observation och beslut går i riktig tid (dt / timeScale); fysiken i spelets tid, så slow motion fungerar.
// - Ingen minnesallokering i step(): alla buffertar skapas en gång.
// Förberett för traktorstrålen: läget 'lock' (hjärnan väntar på kommando), stationAbove() och canStartAttack().
import { BOSS_BASE_Y, bossShape, type Boss } from './boss';
import { RADIUS, angleDiff, wrapAngle } from './world';
import { TUNING } from './tuning';
import { phaseFromHp, phaseFactorsInto, newFactors, coolWithFloor, nearFade, COOL_FLOOR_BEAM, COOL_FLOOR_BURST, type PhaseFactors } from './boss1phase';
import { SH_OFF, SH_WARN, SH_ON, SH_FADE, SHIELD_COOL_ABORT, SHIELD_HIT_RING, shieldLevel } from './boss1shield';
import { RP_OFF, RP_CHARGE, RP_WAVE, RP_RECOVER, REPULSOR_WAVE_T, REPULSOR_RECOVER, REPULSOR_COOL_ABORT, REPULSOR_NEAR_T, REPULSOR_HIT_WINDOW, REPULSOR_CHANCE, REPULSOR_AWAY_T, repulsorCharge } from './boss1repulsor';
import { BU_OFF, BU_WARN, BU_FIRE, BU_RECOVER, BP_SALVO, BP_FAN, BP_CURTAIN, BURST_SALVO_GAP, BURST_RECOVER, BURST_FIRST, BURST_COOL_ABORT, BURST_V, BURST_R, BURST_PICK_MIN_D, SALVO_N, interceptShot, fanLayout, fanOffsets, curtainLines, type ShipBelief, type Aim } from './boss1burst';
import { PL_AIM, PL_LOCK, PL_FIRE, PL_FADE, PL_RECOVER, PL_OFF, PLASMA_CHARGE, PLASMA_LOCK_AT, PLASMA_FIRE, PLASMA_FADE, PLASMA_RECOVER, PLASMA_MIN_D, PLASMA_MAX_D, PLASMA_FIRST, PLASMA_COOL_ABORT, PLASMA_BRAKE_MAX, plasmaCharge, plasmaBeamLevel, predictShip, plasmaAimAt } from './boss1plasma';
import { TRACTOR_OPP_OUT, TRACTOR_OPP_FADE, TRACTOR_PRED_V_MIN, TRACTOR_PRED_X, TRACTOR_PRED_ABORT, TRACTOR_PRED_MARGIN, TRACTOR_OPP_WARN, TRACTOR_OPP_RAMP, TRACTOR_OPP_H_MIN, TRACTOR_OPP_H_MAX, TRACTOR_OPP_X, TRACTOR_OPP_SUSTAIN, TRACTOR_OPP_CHASE_V, TRACTOR_OPP_LEAD_MAX, TRACTOR_OPP_ABORT_X, TRACTOR_OPP_WAIT_MAX, TR_OFF, TR_POS, TR_CHARGE, TR_BEAM, TR_FADE, TR_RECOVER, TRACTOR_H0, TRACTOR_WARN, TRACTOR_BEAM, TRACTOR_RAMP_IN, TRACTOR_FADE, TRACTOR_RECOVER, TRACTOR_POS_MAX, TRACTOR_LEAD_T, TRACTOR_LEAD_MAX, TRACTOR_ABORT_X, TRACTOR_LOST_T, TRACTOR_REACH, TRACTOR_WAIT_MAX, TRACTOR_BRAKE_MAX, TRACTOR_FIRST, TRACTOR_YIELD, TRACTOR_LEN, coneHalf, tractorMaxShipY, tractorCharge } from './boss1tractor';
import { LAP_LENGTH, AmbushSlot, AMBUSH_CHARGE, AMBUSH_SURGE, AMBUSH_RECOVER, AMBUSH_BRAKE, AMBUSH_SLOT, AMBUSH_CLOSING_GAIN, AMBUSH_EXTRA_MAX, AMBUSH_FIRST, CLOAK_COAST, PH_OFF, PH_CHARGE, PH_SURGE, PH_CRUISE, PH_BRAKE, PH_RECOVER, distAlong, brakePos } from './boss1ambush';

export type Boss1Mode = 'hover' | 'pursue' | 'reposition' | 'flank' | 'retreat' | 'dash' | 'evade' | 'recover' | 'search' | 'lock' | 'ambush' | 'tractor' | 'plasma' | 'repulsor';

/** Det bossen får veta om spelet. Inget om knapptryckningar. visible = false medan Phantom är osynlig. */
export interface Observation {
  theta: number; y: number; velTheta: number; velY: number; facing: 1 | -1;
  alive: boolean; visible: boolean;
  /** Bossens höjdgränser (mittpunktens lägsta och högsta) och träffytans halva mått. */
  yLo: number; yHi: number; rx: number; ry: number;
}
export interface BulletLike { alive: boolean; theta: number; y: number; velTheta: number; velY: number; life: number }

/** Predictive Interception: flykt åt samma håll i så här lång tid (s) före första försöket, minsta fart (enh/s), avstånd (enh) då den får starta, vila (s) efter, och högsta förutsägelse (enh) framåt. */
export const IC_FLEE_T = 2.5, IC_MIN_V = 8, IC_D_MIN = 8, IC_D_MAX = 55, IC_COOL = 8, IC_FIRST = 8, IC_LEAD_MAX = 40, IC_EXTRA = 6, MAN_LOCK = 10; // MAN_LOCK: gemensam spärr (s) mellan avslutad Ambush/Interception och nästa // IC_EXTRA: extra landningsavstånd (enh) vid interception: du ska hinna se och reagera
export const SAMPLE_HZ = 30; // hur ofta bossen "tittar"
export const DECIDE_EVERY = 0.2; // beslut 5 gånger i sekunden
const BUF = 16;
const FIRE_RANGE = 34; // Phantoms skott når ca 36 enheter
export const OUT_OF_LINE_MAX = 2.2; // det gamla värdet (gäller bara när taktiska positionsbyten är av; annars TUNING.boss1OutMax)
export const TAC_REPICK = 2.2;
/** Avståndsgränser (enheter) som hör ihop med det önskade stridsavståndet 16–24: jakt, ryck, sidolåsning och uppsnabbad jakt börjar först utanför det. */
const DASH_LEN = 20; // ett ryck är ca 20 enheter (toppfart 21, kryssfart 12 vid inbromsningen)
const PURSUE_FROM = 22, DASH_FROM = 26, FAR_D = 28, CHASE_FROM = 24;
/** Mjukt max/min (bredd 2): kontinuerligt, ingen knyck i målet. */
const softMax = (a: number, b: number): number => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + 4));
const softMin = (a: number, b: number): number => a + b - softMax(a, b);
/** Så nära tak och golv ligger bossen aldrig vid en taktisk höjdplats: den måste kunna väja åt båda hållen. */
const EVADE_ROOM = 2.5; // sedan ompositionerar bossen sig in i skottlinjen (s)

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const smooth3 = (x: number): number => x * x * (3 - 2 * x);
/** Mjuk rörelse: målet lågpassfiltreras (s), hastighetsmålet mättas mjukt (tanh), accelerationen filtreras (jerk-gräns). */
export const TARGET_TAU = 0.1, VEL_GAIN = 2.2, VEL_TAU = 0.14, ACC_TAU = 0.07;
/** Undanmanövrar: kurvor (quintic = minimum-jerk, noll hastighet och acceleration i båda ändar). Bågen är en krökt bana: sidorörelsen är försenad mot höjdrörelsen. */
export const EVADE_TYPES = ['vertikal', 'diagonal', 'båge', 'sidosteg'] as const;
export type EvadeType = (typeof EVADE_TYPES)[number];
const qs = (x: number): number => x * x * x * (10 - 15 * x + 6 * x * x);
const qsp = (x: number): number => 30 * x * x * (1 - x) * (1 - x);
const S_V = 1.875, S_A = 5.7735;
const ARC_LAG = 0.3;
/** Förtecknet före ett ryck (s): lamporna pulsar, farten hålls. */
export const DASH_TELL = 0.09;
/** Utseendet: fjädrar (egenfrekvens rad/s, dämpning) för bank, pitch och yaw; svävning (enheter, period s); rotationsökning vid snabba manövrar. */
export const BANK_W = 7.5, BANK_Z = 0.7, PITCH_W = 6.5, PITCH_Z = 0.7, YAW_W = 5, YAW_Z = 0.8;
export const BOB_AMP = 0.15, BOB_PERIOD = 3.6, SPIN_BOOST = 2.0;
const MIN_DUR: Record<Boss1Mode, number> = { hover: 0.6, pursue: 0.6, reposition: 0.7, flank: 1.6, retreat: 0.8, dash: 0, evade: 0, recover: 0, search: 0.4, lock: 0, ambush: 0, tractor: 0, plasma: 0, repulsor: 0 };

export class Boss1Brain {
  mode: Boss1Mode = 'hover';
  /** Sekunder (spelets tid) i nuvarande läge, och sekunder (riktig tid) ur skottlinjen. */
  modeT = 0; outT = 0;
  /** Riktig tid sedan start, vila tills nästa väjning och nästa ryck/flankering kan komma (s). */
  t = 0; evadeRest = 0; dashCool = 3; flankCool = 9;
  /** Bossens bild av skeppet (fördröjd, fryst när skeppet är osynligt). */
  bTheta = 0; bY = 0; bVt = 0; bVy = 0; bFace: 1 | -1 = 1; bVisible = true;
  /** Spelarprofil (glidande medelvärden 0..1): står still, flyr, siktar på bossen. */
  still = 0; flee = 0; aim = 0;
  /** Antal väjningar och ryck hittills, för test och debug. aimEvades = väjningar för att skeppet siktar på bossen (utan att skott avlossats än). */
  evades = 0; dashes = 0; judgedCount = 0; aimEvades = 0;
  /** Hur länge skeppet legat i skottlinje mot bossen i sträck (s), tills bossen reagerar, och om det redan bedömts. */
  aimT = 0; /** Av = bara skott utlöser väjning (test och felsökning). */ aimAware = true; private aimGap = 0; private aimReact = 0; private aimJudged = false;

  private seed = 1; private rseed = 1; // rseed: egen slumpström för reaktionstidens variation, så att den inte beror på hur rörelsen råkar utvecklas
  private sa = 0; da = 0; primed = false;
  private sTheta = new Float64Array(BUF); private sY = new Float64Array(BUF); private sVt = new Float64Array(BUF); private sVy = new Float64Array(BUF);
  private sFace = new Int8Array(BUF); private sVis = new Uint8Array(BUF);
  private head = 0;
  private slotDist = 14; private slotFollow = 0.45; private slotYOff = 0; private inline = false;
  /** Taktiska attackplatser: sida (1 = framför din nos, -1 = bakom), höjdavstånd (0 = jämsides), tid sedan senaste val (s, riktig tid), tid i din skottlinje i sträck (s), historik. */
  private tacSide: 1 | -1 = 1; private tacY = 0; private tacT = 0; inT = 0; private tacHist: number[] = []; tacMoves = 0; lastSlot = 0;
  private nX = 0; private nY = 0;
  private accT = 0; private accY = 0;
  private rv = 0; private ra = 0; // utdata från axisStep (inga allokeringar)
  private tRelSm = 0; private tYSm = 0; private tgtInit = false;
  private dashV0 = 0; private endV = 0; private dashInit = false; private tellT = 0; private tUp = 0.4; private tDown = 0.5;
  private evadeDq = 0; private evadeDx = 0; private evadeLag = 0; private evadeV0 = 0; private evadeA0 = 0; private evadeT = 0; private evadeDur = 0.66;
  private fT = 0; private accF = 0; private offX = 0; // följarens hastighet och acceleration under en väjning, och utsvängningens läge (tillsammans med rörelsekurvan blir det bossens fart)
  private rseed3 = 1; private hist: { type: number; dir: number }[] = [];
  /** Antal väjningar per typ och den senaste (test och debug). */
  typeCount: Record<string, number> = {}; /** Väjningar bossen avstod från för att ingen säker manöver fanns. */ abstained = 0; lastEvade = { type: 'vertikal' as EvadeType, dy: 0, dx: 0, lag: 0, T: 0 };
  private bankV = 0; private pitchV = 0; private yawV = 0; private spinB = 0; private bobPhase = 0;
  private dashDir: 1 | -1 = 1; private phase = 0; private phaseT = 0; private holdFor = 0.2;
  private recoverLeft = 0;
  private flankSide: 1 | -1 = 1;
  /** Hyperspeed Ambush (boss1ambush.ts): vila till nästa (s, riktig tid), antal hittills, egen slumpström (påverkar inte de övriga besluten), fasens tid, riktning, bromsens mått, platsen, skeppets filtrerade fart, tid osynlig och hållning efter landningen. */
  /** Test och felsökning: startar Ambush vid nästa beslut (ignorerar vilan och slumpen, men inte kraven på ett lugnt läge). */ forceAmbush = false;
  /** Predictive Interception: hur länge (s) du flytt åt samma håll, riktning, vila (s), pågår, din fart när den startade (enh/s, kan bli fel om du byter håll), antal. */
  fleeT = 0; private fleeDir = 0; interceptCool = IC_FIRST; manLock = 0; private icept = false; private icTry = false; private icV = 0; intercepts = 0;
  ambushCool = AMBUSH_FIRST; ambushes = 0; private aseed = 1; private aT = 0; private aDir: 1 | -1 = 1; private aV0 = 0; private aD0 = 0; private aTd = AMBUSH_BRAKE;
  private readonly aSlot = new AmbushSlot(); private aVF = 0; private invisT = 0; private ambushHold = false; private holdRel = 0;
  /** Tractor Beam (boss1tractor.ts): vila till nästa (s, riktig tid), antal hittills, egen slumpström, fasens tid, höjden när förvarningen började, tid utanför strålen, och rörelsens mål (sätts av tractorTargets). */
  /** Test och felsökning: startar Tractor Beam vid nästa beslut (ignorerar vilan och slumpen, men inte kraven på höjdutrymme och ett lugnt läge). */ forceTractor = false;
  /** Hur länge (s, riktig tid) Hyperspeed Ambush varit redo att väljas utan att ha startat: Tractor Beam väntar på den, högst TRACTOR_YIELD s, så att ingen av dem trängs undan. */ ambushReadyT = 0;
  tractorCool = TRACTOR_FIRST; tractors = 0; private trseed = 1; private tT = 0; private tY0 = 0; private tOut = 0; private tOpp = false; private oppT = 0; oppArmed = true; private tPred = false; private tLost = 0; private tWait = 0; private tBraking = false; private tBrakeT = 0;
  /** Plasma Beam (boss1plasma.ts): vila till nästa (s, riktig tid), egen slumpström och fasens tid. */
  /** Test och felsökning: startar Plasma Beam vid nästa beslut (ignorerar vilan och slumpen, men inte kraven på läge och synlighet). */
  forcePlasma = false;
  plasmaCool = PLASMA_FIRST;
  /** Plasma Burst (boss1burst.ts): vila (s, riktig tid), test: tvinga fram (och mönster, -1 = fritt val), egen slumpström och mönsterhistorik. */
  /** Repulsor Wave (boss1repulsor.ts): vila (s, riktig tid), test: tvinga fram, egen slumpström, fasens tid, tidpunkter för träffar på bossen, hur länge bilden av dig legat nära och hur länge bossen håller sig borta efter vågen. */
  repCool = 6; forceRepulsor = false; private rpseed = 1; private rpT = 0; private rpHitN = 0; private rpHitSeen = 0; private rpAbsSeen = 0; private readonly rpHits = new Float64Array(16); private rpNearT = 0; awayT = 0;
  /** Energy Shield (boss1shield.ts): vila (s, riktig tid), test: tvinga fram, egen slumpström, fasens tid och tidpunkter för träffar. */
  /** Attackkombinationer: vila som bara blockerar nya kombinationer, planerad uppföljning (-1 ingen, 0 Beam, 1 Burst, 2 Tractor), kombinationens nummer (0 Ambush+Beam, 1 Ambush+Burst, 2 Ambush+Tractor, 3 Repulsor+Beam, 4 Burst+Tractor), om förstasteget är slut, tid sedan dess (s, riktig tid), historik, egen slumpström. comboGo: uppföljningen försöker starta (hoppar över slumpen men aldrig vilorna). */
  /** Bossfas (boss1phase.ts) och sekunder kvar av fasbytets attackpaus; pf = fasens faktorer (skrivs om varje tick, staplas aldrig). */
  bossPhase = 0; transT = 0; private readonly pf: PhaseFactors = newFactors();
  comboCool = 12; private cFollow = -1; private cId = 0; private cArmed = false; private cT = 0; private cHist1 = -1; private cHist2 = -1; private cseed = 1; private comboGo = false;
  comboPlanned = 0; ambushFollows = 0; comboCancelled = 0; readonly comboFired = [0, 0, 0, 0, 0]; /** Test: tvinga uppföljningen (0–2) vid nästa Ambush. */ forceCombo = -1;
  get comboFollow(): number { return this.cFollow; } get comboArmed(): boolean { return this.cArmed; }
  shCool = 10; forceShield = false; private shseed = 1; private shT = 0; private shHitN = 0; private readonly shHits = new Float64Array(SHIELD_HIT_RING);
  burstCool = BURST_FIRST; forceBurst = false; forcePattern = -1; private bseed = 1; private uT = 0; private uK = 0; private uLast1 = -1; private uLast2 = -1;
  private plseed = 1; private pT = 0; private pRelX0 = 0; private pRelY0 = 0; private pTgtTheta = 0; private pTgtY = 0; private pWait = 0;
  private tgX = 0; private tgY = 0; private tvx = 0; private tvy = 0;
  private locked = false;
  private lastLife = new Float32Array(0); private lastTh = new Float64Array(0); private wasAlive = new Uint8Array(0);
  private judged = new Uint8Array(0); private reactAt = new Float64Array(0);
  private aboveTheta = 0; private aboveY = 0;

  constructor(seed = 1) { this.reset(seed); }

  /** Börjar om (ny boss, ny bana, omstart). Samma frö ger exakt samma beteende. */
  reset(seed: number): void {
    this.bossPhase = 0; this.transT = 0; phaseFactorsInto(this.pf, 0); this.cseed = ((seed ^ 0x6a09e667) >>> 0) || 1; this.comboCool = TUNING.boss1ComboFirst; this.cFollow = -1; this.cArmed = false; this.cT = 0; this.cHist1 = -1; this.cHist2 = -1; this.comboGo = false; this.comboPlanned = 0; this.ambushFollows = 0; this.comboCancelled = 0; this.comboFired.fill(0); this.forceCombo = -1;
    this.shseed = ((seed ^ 0x2f6a1d3b) >>> 0) || 1; this.shCool = TUNING.boss1ShieldFirst; this.shT = 0; this.shHitN = 0; this.forceShield = false;
    this.rpseed = ((seed ^ 0x1b873593) >>> 0) || 1; this.repCool = TUNING.boss1RepulsorFirst; this.rpT = 0; this.rpHitN = 0; this.rpHitSeen = 0; this.rpAbsSeen = 0; this.rpNearT = 0; this.awayT = 0; this.forceRepulsor = false;
    this.resetAmbush(seed); this.resetTractor(seed); this.plseed = ((seed ^ 0x7f4a7c15) >>> 0) || 1; this.plasmaCool = PLASMA_FIRST; this.pT = 0; this.bseed = ((seed ^ 0x3c6ef372) >>> 0) || 1; this.burstCool = BURST_FIRST; this.uT = 0; this.uK = 0; this.uLast1 = -1; this.uLast2 = -1; this.seed = (seed >>> 0) || 1; this.rseed = ((seed ^ 0x9e3779b9) >>> 0) || 1; this.rseed3 = ((seed ^ 0x7f4a7c15) >>> 0) || 1; this.hist = []; this.typeCount = {}; this.abstained = 0;
    this.mode = 'hover'; this.modeT = 0; this.outT = 0; this.t = 0; this.evadeRest = 0; this.dashCool = 3; this.flankCool = 9;
    this.still = 0; this.flee = 0; this.aim = 0; this.evades = 0; this.dashes = 0; this.judgedCount = 0; this.aimEvades = 0; this.aimT = 0; this.aimGap = 0; this.aimJudged = false;
    this.sa = 0; this.da = 0; this.primed = false; this.head = 0; this.bVisible = true;
    this.slotDist = 14; this.slotFollow = 0.45; this.slotYOff = 0; this.inline = false; this.nX = 0; this.nY = 0; this.tacSide = 1; this.tacY = 0; this.tacT = 0; this.inT = 0; this.tacHist = []; this.tacMoves = 0; this.lastSlot = 0;
    this.accT = 0; this.accY = 0; this.phase = 0; this.phaseT = 0; this.recoverLeft = 0; this.locked = false;
    this.tgtInit = false; this.tellT = 0; this.dashInit = false; this.evadeT = 0; this.bankV = 0; this.pitchV = 0; this.yawV = 0; this.spinB = 0; this.bobPhase = 0;
    this.judged.fill(0); this.reactAt.fill(-1); this.lastLife.fill(0); this.wasAlive.fill(0);
  }

  /** Skeppet har flyttats (död och ny start): glöm den gamla bilden. */
  forgetShip(): void { this.primed = false; this.sa = 0; }

  private rand(): number {
    let x = this.seed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.seed = x || 1;
    return x / 4294967296;
  }
  private rand2(): number {
    let x = this.rseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.rseed = x || 1;
    return x / 4294967296;
  }
  private rand3(): number { // egen ström för manövervalet: ändrar inte när eller hur ofta bossen väjer
    let x = this.rseed3; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.rseed3 = x || 1;
    return x / 4294967296;
  }
  private gauss(): number { return (this.rand() + this.rand() + this.rand() - 1.5) * 2; }

  // ---------- förberedelse för framtida attacker (traktorstrålen) ----------
  /** Fryser besluten tills release(): en framtida attack tar över rörelsen. */
  lock(): void { this.locked = true; this.mode = 'lock'; this.modeT = 0; }
  release(): void { this.locked = false; this.enter('recover'); }
  /** Får en ny attack starta nu? Inte under ryck, väjning, återhämtning eller osynlighet. */
  canStartAttack(_b: Boss): boolean {
    return !this.locked && this.bVisible && (this.mode === 'hover' || this.mode === 'pursue' || this.mode === 'reposition');
  }
  /** Plats ovanför skeppet för en strål: false om det inte finns höjd (då ska bossen välja en annan taktik). Resultatet i aboveTheta/aboveY. */
  stationAbove(obs: Observation): boolean {
    const y = this.bY + obs.ry + 3.2;
    if (y > obs.yHi) return false;
    this.aboveTheta = this.bTheta; this.aboveY = y;
    return true;
  }
  get stationTheta(): number { return this.aboveTheta; }
  get stationY(): number { return this.aboveY; }

  // ---------- ett simuleringssteg ----------
  /** dt = spelets tid (kan vara kortare i slow motion), rdt = riktig tid. */
  step(dt: number, rdt: number, b: Boss, obs: Observation, bullets: readonly BulletLike[]): void {
    this.t += rdt; this.modeT += dt;
    this.phaseTick(b, rdt);
    this.guardT = Math.max(0, this.guardT - rdt); this.evadeRest = Math.max(0, this.evadeRest - rdt); this.dashCool = Math.max(0, this.dashCool - rdt); this.flankCool = Math.max(0, this.flankCool - rdt);
    if (this.lastLife.length !== bullets.length) this.allocBullets(bullets.length); // en gång (poolens storlek ändras inte)
    if (!this.primed) this.prime(obs);
    this.sa += rdt;
    const period = 1 / SAMPLE_HZ;
    while (this.sa >= period) { this.sa -= period; this.sample(obs); this.profile(b, obs); this.scan(b, obs, bullets); }
    this.readBelief(); // bilden glider mjukt mellan två titt-tillfällen (ingen trappa)
    this.tractorCool = Math.max(0, this.tractorCool - rdt); this.plasmaCool = Math.max(0, this.plasmaCool - rdt); this.burstCool = Math.max(0, this.burstCool - rdt);
    this.comboCool = Math.max(0, this.comboCool - rdt); this.comboTick(b, rdt); this.shCool = Math.max(0, this.shCool - rdt); this.repCool = Math.max(0, this.repCool - rdt); this.awayT = Math.max(0, this.awayT - rdt); this.repulsorWatch(b, rdt);
    this.updateOpp(b, obs, rdt);
    this.tryPredictive(b, obs); // snabb passage under tefatet: tajmar strålen mot var du kommer att vara
    this.ambushReadyT = this.ambushCool <= 0 && TUNING.boss1Ambush > 0 ? this.ambushReadyT + rdt : 0;
    this.ambushCool = Math.max(0, this.ambushCool - rdt); this.interceptCool = Math.max(0, this.interceptCool - rdt); this.manLock = Math.max(0, this.manLock - rdt); this.invisT = this.bVisible ? 0 : this.invisT + rdt;
    this.da += rdt;
    if (this.da >= DECIDE_EVERY) { this.da -= DECIDE_EVERY; this.decide(b, obs); }
    // skottlinjen: bedöms på bossens bild av skeppet, aldrig på den verkliga positionen
    const inLine = this.inFireLine(b, obs);
    this.outT = inLine || !this.bVisible ? 0 : Math.min(15, this.outT + rdt);
    this.inT = inLine && this.bVisible ? this.inT + rdt : Math.min(0, this.inT + rdt); this.tacT += rdt;
    b.mode = this.mode; b.tell = 0;
    this.move(b, obs, dt);
    this.burstStep(b, obs, dt);
    this.shieldStep(b, dt);
    if (b.plasma) { b.plasmaTheta = b.theta; b.plasmaY0 = b.y + bossShape().eyeDy; } // utgångspunkten följer tefatet efter denna tick:s rörelse
  }

  private allocBullets(n: number): void { this.lastLife = new Float32Array(n); this.lastTh = new Float64Array(n); this.wasAlive = new Uint8Array(n); this.judged = new Uint8Array(n); this.reactAt = new Float64Array(n).fill(-1); }
  private prime(obs: Observation): void {
    for (let i = 0; i < BUF; i++) this.writeSample(i, obs, true);
    this.head = BUF - 1; this.primed = true; this.readBelief();
  }
  private writeSample(i: number, obs: Observation, fresh: boolean): void {
    if (fresh) { this.sTheta[i] = obs.theta; this.sY[i] = obs.y; this.sVt[i] = obs.velTheta; this.sVy[i] = obs.velY; this.sFace[i] = obs.facing; this.sVis[i] = obs.visible && obs.alive ? 1 : 0; }
  }
  private sample(obs: Observation): void {
    const prev = this.head, next = (this.head + 1) % BUF;
    if (obs.alive && obs.visible) this.writeSample(next, obs, true);
    else { // osynligt eller dött: senast sedda läget ligger kvar
      this.sTheta[next] = this.sTheta[prev]; this.sY[next] = this.sY[prev]; this.sVt[next] = this.sVt[prev]; this.sVy[next] = this.sVy[prev]; this.sFace[next] = this.sFace[prev]; this.sVis[next] = 0;
    }
    this.head = next;
    this.readBelief();
  }
  /** Bossens bild av skeppet: exakt TUNING.boss1React sekunder gammal, interpolerad mellan två titt-tillfällen. */
  private readBelief(): void {
    const j = clamp((TUNING.boss1React - this.sa) * SAMPLE_HZ, 1, BUF - 2), j0 = Math.floor(j), fr = j - j0;
    const n = (this.head - j0 + BUF * 2) % BUF, o = (this.head - j0 - 1 + BUF * 2) % BUF; // n = nyare, o = äldre
    this.bTheta = wrapAngle(this.sTheta[n] + angleDiff(this.sTheta[o], this.sTheta[n]) * fr);
    this.bY = this.sY[n] + (this.sY[o] - this.sY[n]) * fr; this.bVt = this.sVt[n] + (this.sVt[o] - this.sVt[n]) * fr; this.bVy = this.sVy[n] + (this.sVy[o] - this.sVy[n]) * fr;
    const k = fr < 0.5 ? n : o;
    this.bFace = this.sFace[k] === -1 ? -1 : 1; this.bVisible = this.sVis[k] === 1;
  }

  private profile(b: Boss, obs: Observation): void {
    if (!this.bVisible) { this.fleeT = 0; return; }
    const relX = angleDiff(b.theta, this.bTheta) * RADIUS, vx = this.bVt * RADIUS, s = relX >= 0 ? 1 : -1, a = 0.05;
    const fd = Math.abs(vx) >= IC_MIN_V && vx * s < 0 ? (vx >= 0 ? 1 : -1) : 0; // flykt: du åker bort från bossen med minst IC_MIN_V, åt samma håll
    if (fd !== 0 && fd === this.fleeDir) this.fleeT += 1 / SAMPLE_HZ; else { this.fleeT = 0; this.fleeDir = fd; }
    this.still += ((Math.abs(vx) < 2 && Math.abs(this.bVy) < 1.5 ? 1 : 0) - this.still) * a;
    this.flee += ((vx * s < -6 ? 1 : 0) - this.flee) * a;
    this.aim += ((this.bFace * s > 0 && Math.abs(b.y - this.bY) < obs.ry + 1.5 ? 1 : 0) - this.aim) * a;
    // siktmedvetenhet: bossen ser att skeppet ligger i skottlinje mot den (läge och riktning, inte knapptryckningar). Efter en stund bedöms det en gång som ett hot.
    const aimed = this.bFace * s > 0 && Math.abs(relX) < FIRE_RANGE && Math.abs(b.y - this.bY) < obs.ry + 1.2, per = 1 / SAMPLE_HZ;
    if (aimed) { if (this.aimT === 0) this.aimReact = 0.45 + 0.4 * this.rand(); this.aimT += per; this.aimGap = 0; }
    else { this.aimGap += per; if (this.aimGap > 0.5) { this.aimT = 0; this.aimJudged = false; } }
    if (this.aimJudged && this.aimT >= this.aimReact + 2.5) { this.aimJudged = false; this.aimReact = this.aimT + 0.1 * this.rand(); } // ligger siktet kvar är det ett nytt hot var 2,5:e sekund
    if (aimed && !this.aimJudged && this.aimT >= this.aimReact) { this.aimJudged = true; this.aimEvade(b, obs); }
  }

  /** Skeppet har siktat på bossen en stund: väjchansen (en gång per sådan period). */
  private aimEvade(b: Boss, obs: Observation): void {
    if (!this.aimAware || !this.canEvade()) return;
    if (this.rand() >= TUNING.boss1Evade) return;
    if (this.startEvade(b, obs, b.y - this.bY >= 0 ? 1 : -1, 1.0, 1.2)) this.aimEvades++;
  }

  /** Skott i luften: nya skott upptäcks (poolen återanvänds, så life som ökar eller ett hopp betyder nytt skott) och bedöms en gång var. */
  private scan(b: Boss, obs: Observation, bullets: readonly BulletLike[]): void {
    for (let i = 0; i < bullets.length; i++) {
      const bu = bullets[i];
      if (!bu.alive) { this.wasAlive[i] = 0; continue; }
      const isNew = !this.wasAlive[i] || bu.life > this.lastLife[i] + 1e-4 || Math.abs(angleDiff(bu.theta, this.lastTh[i])) * RADIUS > 3.5;
      this.wasAlive[i] = 1; this.lastLife[i] = bu.life; this.lastTh[i] = bu.theta;
      if (isNew) { this.judged[i] = 0; this.reactAt[i] = -1; }
      if (this.judged[i]) continue;
      const speed = Math.abs(bu.velTheta) * RADIUS;
      if (speed < 1) continue;
      const ahead = angleDiff(b.theta, bu.theta) * RADIUS * Math.sign(bu.velTheta); // positivt = bossen ligger framför skottet
      if (ahead < 1.5 || ahead > FIRE_RANGE) continue;
      const closing = -b.velT * Math.sign(bu.velTheta), tA = ahead / Math.max(speed * 0.5, speed + closing), dyArrive = b.y - (bu.y + bu.velY * tA); // träfftiden räknas på skottets och bossens gemensamma fart (flyger bossen mot skottet kommer det tidigare)
      if (Math.abs(dyArrive) > obs.ry + 0.8) continue; // skottet skulle ändå missa: inte ett hot
      if (this.reactAt[i] < 0) { // hotet upptäcks nu: reaktionstid, ibland sen
        this.reactAt[i] = this.t + TUNING.boss1React * (0.85 + 0.3 * this.rand2()) + (this.rand2() < 0.2 ? 0.25 * this.rand2() : 0);
        this.guardT = Math.max(this.guardT, this.reactAt[i] - this.t + 0.5); // ett skott som skulle träffa är på väg: bossen sänker sin sidofart (rusar inte rakt in i det) tills väjchansen är avgjord
        continue;
      }
      if (this.t < this.reactAt[i]) continue;
      this.judged[i] = 1; this.judgedCount++; // bedöms här, en enda gång
      this.tryEvade(b, obs, dyArrive, tA);
    }
  }

  private canEvade(): boolean {
    if (this.evadeRest > 0 || this.locked || this.mode === 'recover' || this.mode === 'evade' || this.mode === 'dash' || this.mode === 'lock' || this.mode === 'ambush' || this.mode === 'tractor' || this.mode === 'plasma' || this.mode === 'repulsor') return false;
    return true;
  }

  /** Planerar en manöver (alla fyra typerna, även den vertikala): hur långt (dq, dx), hur länge (T), och om den är säker. Kurvan rullas ut numeriskt; är accelerationen (vektorn i höjd och sidled) eller farten för hög förlängs manövern tills den håller. Godtas bara om den håller fart- och accelerationsgränserna, rymmer sig i höjd, inte går in i skeppets ruta och hinner undan skottet. */
  private plan(type: number, dir: 1 | -1, sx: number, b: Boss, obs: Observation, need: number, tA: number, dy0 = NaN, shrink = 1): { ok: boolean; dq: number; dx: number; lag: number; T: number; yAt: number } {
    const AC = Math.max(1, TUNING.boss1EvadeAccel), ACAP = AC * 0.88, VC = (S_V * 3.0) / Math.sqrt((S_A * 3.0) / AC); // gränserna: vektoracceleration boss1EvadeAccel (med marginal) och samma högsta fart som förut
    const room = dir > 0 ? obs.yHi - b.y : b.y - obs.yLo;
    let dy = dir * clamp(room, 1.5, 3.0) * shrink, dx = 0, lag = 0; // shrink < 1: kortare väjning när höjdutrymmet (tak, golv) eller rörelsemängden gör den vanliga för lång
    if (type === 1) dx = sx * (1.0 + 0.5 * this.rand3());
    else if (type === 2) { dx = sx * (0.9 + 0.3 * this.rand3()); lag = ARC_LAG; }
    else if (type === 3) { dy = dir * clamp(need + 0.7, 1.5, 2.2); if (Math.abs(dy) > room) return { ok: false, dq: 0, dx: 0, lag: 0, T: 0, yAt: 0 }; dx = sx * (1.4 + 0.5 * this.rand3()); }
    const AXC = Math.max(4, TUNING.boss1Accel * 1.45 * (0.92 - 0.25) - Math.max(0, this.accT * Math.sign(dx))); // sidoaccelerationen ovanpå den som redan pågår håller sig inom vanliga gränser (följningen får bara 25 % av sin gräns under manövern)
    const v0 = b.velY, a0 = this.accY, k1 = 1 - lag, af0 = this.accT;
    const solveDq = (T: number): number => dir * clamp(dir * (dy - T * (0.5 * v0 + (a0 * T) / 7)), 1.2, 3.4); // rörelsen den redan har ger lika mycket av förflyttningen
    let T = 0.4;
    for (let k = 0; k < 4; k++) {
      const dq = solveDq(T);
      T = Math.max(0.3, Math.sqrt((S_A * Math.hypot(dq, Math.abs(dx))) / AC), (S_V * Math.hypot(dq, Math.abs(dx) / k1)) / VC, Math.sqrt((S_A * Math.abs(dx)) / AXC) / k1);
    }
    const relX = angleDiff(b.theta, this.bTheta) * RADIUS, relY = b.y - this.bY, boxX = obs.rx + 2.6 + Math.abs(this.bVt * RADIUS) * 0.3, boxY = obs.ry + 2.2;
    const roll = (Tn: number): { dq: number; acc: number; spd: number; yAt: number; minRoom: number; box: boolean } => {
      const dq = solveDq(Tn), N = 48;
      let yPos = 0, offX = 0, pvy = v0, pvx = 0, acc = 0, spd = 0, yAt = 0, minRoom = 1e9, box = false;
      for (let i = 1; i <= N; i++) {
        const x = i / N, tm = x * Tn, h = Tn / N, xl = clamp((x - lag) / k1, 0, 1);
        const vy = (dq * qsp(x)) / Tn + (v0 + a0 * tm) * (1 - qs(x)), vx = (dx * qsp(xl)) / (Tn * k1);
        acc = Math.max(acc, Math.hypot((vy - pvy) / h, (vx - pvx) / h + af0 * Math.max(0, 1 - tm / 0.2))); // följningens avtagande acceleration räknas med
        spd = Math.max(spd, Math.hypot(vy, vx));
        pvy = vy; pvx = vx; yPos += vy * h; offX += vx * h;
        if (Math.abs(relX + offX) < boxX - 0.5 && Math.abs(relY + yPos) < boxY - 0.5) box = true; // inte in i skeppets ruta
        minRoom = Math.min(minRoom, dir > 0 ? obs.yHi - (b.y + yPos) : b.y + yPos - obs.yLo);
        if (tm <= tA) yAt = yPos;
      }
      return { dq, acc, spd, yAt, minRoom, box };
    };
    let rr = roll(T);
    for (let it = 0; it < 10; it++) { // för hög acceleration eller fart: förläng manövern tills gränserna håller
      const f = Math.max(Math.sqrt(rr.acc / ACAP), rr.spd / (VC * 1.1));
      if (f <= 1) break;
      T *= Math.min(1.3, f * 1.01); rr = roll(T);
    }
    // om det är värt att försöka avgör grinden i tryEvade (som förut); här kontrolleras att manövern är säker. De andra typerna får inte hinna sämre undan än den vertikala (sidosteget: den höjd som behövs)
    let ok = rr.acc <= ACAP * 1.03 && rr.spd <= VC * 1.15 && !rr.box && rr.minRoom >= 0.2;
    if (!Number.isNaN(dy0)) ok = ok && dir * (dy0 + rr.yAt) >= obs.ry; // hela manövern (med bossens rörelsemängd) måste faktiskt ge säkert höjdavstånd till skottet när det är framme
    if (type === 3) ok = ok && dir * rr.yAt >= need - 0.1; else if (type !== 0) ok = ok && dir * rr.yAt >= dir * this.plan0Y - 0.15;
    if (type !== 0 && this.plan0T > 0 && T > this.plan0T + 0.2) ok = false; // inte mycket långsammare än den rena väjningen
    return { ok, dq: rr.dq, dx, lag, T, yAt: rr.yAt };
  }
  private plan0T = 0; private plan0Y = 0;

  /** Startar den bästa säkra manövern. Finns ingen säker manöver inom gränserna avstår bossen från att väja (false). */
  private startEvade(b: Boss, obs: Observation, want: 1 | -1, need = 1.0, tA = 1.2, dy0 = NaN): boolean {
    let dir = want;
    if (b.y + dir * 2 > obs.yHi) dir = -1; else if (b.y + dir * 2 < obs.yLo) dir = 1;
    const relX = angleDiff(b.theta, this.bTheta) * RADIUS, relY = b.y - this.bY, dist = Math.hypot(relX, relY), away = relX >= 0 ? 1 : -1;
    const sx = dist > 18 ? -away : away; // långt bort: mot skeppet (håller sig inom räckvidd), nära: bort från det
    const roomDir = dir > 0 ? obs.yHi - b.y : b.y - obs.yLo;
    const tNeed = Math.sqrt((2 * Math.max(0.3, need)) / Math.max(1, TUNING.boss1EvadeAccel)) + 0.08, slack = tA - tNeed;
    const tight = clamp((0.35 - slack) / 0.35, 0, 1), cramped = roomDir < 2.3 ? 1 : 0, closing = this.bVt * RADIUS * -away > 4 ? 1 : 0, calm = Math.abs(this.bVt * RADIUS) < 2 ? 1 : 0;
    const base = [0.5, 0.48, 0.44 + 0.1 * (1 - tight), 0.34];
    base[0] += 0.35 * tight - 0.15 * cramped; base[1] += 0.1 * tight + 0.15 * cramped + (dist > 18 ? 0.2 : 0) + 0.1 * calm; base[2] += -0.4 * tight + 0.2 * cramped + 0.2 * closing; base[3] += -0.4 * tight + 0.15 * calm - (dist < 9 ? 0.3 : 0);
    const pen = [0.45, 0.2, 0.1];
    this.plan0T = 0;
    const mk = (k: number): ReturnType<Boss1Brain['plan']> => { const p = this.plan(k, dir, sx, b, obs, need, tA, dy0); if (p.ok || Number.isNaN(dy0)) return p; const q = this.plan(k, dir, sx, b, obs, need, tA, dy0, 0.55); return q.ok ? q : p; };
    const p0 = mk(0); this.plan0T = p0.T; this.plan0Y = p0.yAt;
    let best = -1, bs = -1e9, bp = p0;
    for (let k = 0; k < 4; k++) {
      const p = k === 0 ? p0 : need > 1.3 && k === 3 ? { ok: false, dq: 0, dx: 0, lag: 0, T: 0, yAt: 0 } : mk(k);
      if (!p.ok) continue;
      let s = base[k] + 0.12 * this.rand3();
      for (let h = 0; h < this.hist.length; h++) { if (this.hist[h].type === k) s -= pen[h]; if (h === 0 && this.hist[h].dir === dir) s -= 0.1; }
      if (s > bs) { bs = s; best = k; bp = p; }
    }
    if (best < 0) { this.abstained++; return false; }
    this.hist.unshift({ type: best, dir }); if (this.hist.length > 3) this.hist.pop();
    this.typeCount[EVADE_TYPES[best]] = (this.typeCount[EVADE_TYPES[best]] ?? 0) + 1;
    this.lastEvade = { type: EVADE_TYPES[best], dy: bp.dq, dx: bp.dx, lag: bp.lag, T: bp.T };
    this.evades++;
    this.evadeV0 = b.velY; this.evadeA0 = this.accY; this.evadeDq = bp.dq; this.evadeDx = bp.dx; this.evadeLag = bp.lag; this.evadeDur = bp.T;
    this.fT = b.velT; this.accF = this.accT; this.offX = 0;
    this.evadeRest = TUNING.boss1Rest;
    this.enter('evade');
    return true;
  }

  /** Väjningsmöjligheter: de som passerat väjchansen, de som kom för sent, och de bossen avstod från för att ingen manöver (åt något håll) hann undan. */
  evadeChances = 0; evadeLate = 0; evadeAbstain = 0; private guardT = 0;
  private tryEvade(b: Boss, obs: Observation, dyArrive: number, tA: number): void {
    if (!this.canEvade()) return;
    const dyP = dyArrive + b.velY * clamp(tA, 0, 0.35); // dit bossen är på väg: rörelsemängden bär den en bit till
    const need = obs.ry + 0.9 - Math.abs(dyP); // så långt måste den flytta sig i sidled (höjd)
    const tNeed = Math.sqrt((2 * Math.max(0.3, need)) / Math.max(1, TUNING.boss1EvadeAccel)) + 0.08;
    if (tA < tNeed) { this.evadeLate++; return; } // för sent: omöjligt, så den försöker inte
    if (this.rand() >= TUNING.boss1Evade) return; // väjchansen
    this.evadeChances++;
    let dir: 1 | -1 = dyP >= 0 ? 1 : -1; // bort från skottet
    if (this.rand() < 0.1) dir = dir === 1 ? -1 : 1; // ibland fel håll (godtas bara om den manövern ändå hinner undan)
    if (this.startEvade(b, obs, dir, need, tA, dyArrive)) return;
    if (!this.startEvade(b, obs, dir === 1 ? -1 : 1, need, tA, dyArrive)) this.evadeAbstain++; // åt andra hållet: rörelsemängden kan göra det snabbare
  }

  // ---------- beslut ----------
  private inFireLine(b: Boss, obs: Observation): boolean {
    const relX = angleDiff(b.theta, this.bTheta) * RADIUS, ahead = relX * this.bFace;
    return ahead > 0 && ahead < FIRE_RANGE && Math.abs(b.y - this.bY) < obs.ry + 1.0;
  }

  /** Önskat sidoavstånd: slumpat mellan två tuning-värden (ordningen spelar ingen roll). */
  private dRand(a: number, b: number): number { return Math.min(a, b) + Math.abs(b - a) * this.rand(); }
  private enter(m: Boss1Mode): void {
    this.mode = m; this.modeT = 0;
    this.inline = false; this.slotYOff = 0; this.slotFollow = 0.45; this.slotDist = 14;
    switch (m) {
      case 'hover': this.slotDist = this.dRand(TUNING.boss1DistHoverLo, TUNING.boss1DistHoverHi); break;
      case 'pursue': this.slotDist = this.dRand(TUNING.boss1DistPursueLo, TUNING.boss1DistPursueHi); this.slotFollow = 0.8; break;
      case 'reposition': this.slotDist = this.dRand(TUNING.boss1DistRepoLo, TUNING.boss1DistRepoHi); this.slotFollow = 0.2 + 0.7 * this.rand(); break;
      case 'retreat': this.slotDist = this.dRand(TUNING.boss1DistRetreatLo, TUNING.boss1DistRetreatHi); break;
      case 'flank': this.slotDist = -this.dRand(TUNING.boss1DistFlankLo, TUNING.boss1DistFlankHi); this.flankSide = this.rand() < 0.5 ? 1 : -1; this.flankCool = 12; break;
      case 'dash': this.phase = 0; this.phaseT = 0; this.holdFor = 0.1 + 0.2 * this.rand(); this.dashCool = 4; this.dashes++; this.tellT = DASH_TELL; this.dashInit = false; break;
      case 'evade': this.phase = 0; this.phaseT = 0; this.evadeT = 0; break;
      case 'recover': this.recoverLeft = (1.2 + 0.4 * this.rand()) * (TUNING.boss1Recover / 1.4); break;
      default: break;
    }
    if (m !== 'flank' && m !== 'search') { this.slotYOff = this.tacY; if (this.tacY !== 0) this.slotFollow = 1; } // den taktiska platsen gäller tills bossen väljer en ny (även efter återhämtning och väjning)
    if (m === 'flank') this.flankCool = TUNING.boss1FlankCool * this.pf.flank;
  }
  /**
   * Taktiskt val av attackplats: sida (framför/bakom din nos) och nivå (jämsides/ovanför/under), utifrån vad du gör (siktar du på den? står du still? flyger du framåt?),
   * var det finns höjdutrymme, och vad den gjorde senast. Allt på bossens fördröjda bild av dig (aldrig din verkliga position eller dina knappar, osynlig = fryst bild).
   * leave = den har legat för länge i din skottlinje: jämsides-framför utesluts.
   */
  private pickSlot(obs: Observation, leave: boolean): void {
    this.tacT = 0;
    if (TUNING.boss1Tactics <= 0) { this.tacSide = 1; this.tacY = 0; return; }
    const vf = this.bVt * RADIUS * this.bFace, fwd = clamp(vf / 8, 0, 1), roomUp = obs.yHi - EVADE_ROOM - (this.bY + 5), roomDn = this.bY - 5 - (obs.yLo + EVADE_ROOM); // höjdplatserna lämnar utrymme att väja åt båda hållen
    const sideSc = [0.6 + 0.25 * fwd - 0.35 * this.aim, 0.25 + 0.45 * this.aim + 0.25 * this.still + 0.15 * (vf > 6 ? 1 : 0)];
    const lvlSc = [0.2, roomUp < 0 ? -9 : 0.28 + 0.3 * this.aim + 0.2 * clamp(roomUp / 5, 0, 1), roomDn < 0 ? -9 : 0.25 + 0.3 * this.aim + 0.2 * clamp(roomDn / 5, 0, 1)];
    let best = 0, bs = -1e9;
    for (let c = 0; c < 6; c++) {
      const side = c < 3 ? 0 : 1, lvl = c % 3;
      let s = sideSc[side] + lvlSc[lvl] + 0.4 * this.rand();
      if (c === this.tacHist[0]) s -= 0.6; else if (c === this.tacHist[1]) s -= 0.25;
      if (leave && c === 0) s -= 0.8;
      if (s > bs) { bs = s; best = c; }
    }
    this.tacHist.unshift(best); if (this.tacHist.length > 2) this.tacHist.pop();
    const lvl = best % 3; this.tacSide = best < 3 ? 1 : -1; this.tacY = lvl === 0 ? 0 : (lvl === 1 ? 1 : -1) * (5 + 2 * this.rand());
    this.lastSlot = best; this.tacMoves++;
  }
  private enterInline(): void { this.tacSide = 1; this.tacY = 0; this.enter('reposition'); this.inline = true; this.slotDist = this.dRand(TUNING.boss1DistRepoLo, TUNING.boss1DistRepoHi); this.slotFollow = 1; this.slotYOff = (this.rand() - 0.5) * 0.8; }

  private decide(b: Boss, obs: Observation): void {
    const m = this.mode;
    if (this.locked || m === 'dash' || m === 'evade' || m === 'recover' || m === 'lock' || m === 'ambush' || m === 'tractor' || m === 'plasma' || m === 'repulsor') return;
    if (!this.bVisible) { if (m !== 'search') this.enter('search'); return; }
    if (m === 'search') { this.enterInline(); return; } // skeppet syntes igen (efter reaktionstiden): in i skottlinjen
    if (this.tryOpportunistic(b)) return; // du flög själv in under bossen: snabbt motanfall (före lägenas minimitider: det är en reaktion)
    if (this.tryComboFollow(b, obs)) return; // en planerad uppföljning (efter Ambush, Repulsor eller Burst): sekventiell, med egen förvarning
    if (this.tryRepulsor(b)) return; // närstrid och intensiv beskjutning: chockvågen skapar avstånd (försvar, före de andra attackerna)
    if (this.plasmaCool > 0.6 && this.tryBurst(b, obs, Math.hypot(angleDiff(b.theta, this.bTheta) * RADIUS, b.y - this.bY))) return; // Plasma Burst fyller luckorna medan Plasma Beam vilar (den byter inget läge, så lägenas minimitider gäller inte)
    this.tryShield(b); // parallell flagga: ändrar inget läge och avbryter inget beslut
    const mm = TUNING.boss1ModeMin * this.pf.modeMin;
    if (this.modeT < MIN_DUR[m] * mm) return;
    if (m === 'reposition' && this.inline && this.outT > 0 && this.modeT < 4) return; // ompositioneringen in i skottlinjen avbryts inte förrän den är framme
    const tac = TUNING.boss1Tactics > 0;
    if (this.outT > (tac ? TUNING.boss1OutMax : OUT_OF_LINE_MAX) && !(m === 'reposition' && this.inline)) { this.enterInline(); return; } // lång tid utanför: tillbaka så att du kan skjuta (det är inte standard längre)
    if (m === 'flank' && this.modeT >= MIN_DUR.flank * mm) { if (tac) { this.pickSlot(obs, false); this.enter('reposition'); } else this.enterInline(); return; }
    const relX = angleDiff(b.theta, this.bTheta) * RADIUS, relY = b.y - this.bY, d = Math.hypot(relX, relY);
    if (!b.burst && this.tryIntercept(b, obs, relX, d)) return; // Predictive Interception: bara efter lång flykt, återanvänder Ambush
    if (!b.burst && this.tryAmbush(b, obs, relX, d)) return; // egen slumpström: de övriga besluten är oförändrade (ingen av dem startar under en Plasma Burst)
    if (!b.burst && this.tryTractor(b, obs, d)) return; // också egen slumpström
    if (!b.burst && this.tryPlasma(b, obs, d)) return; // Plasma Beam: egen slumpström
    if (this.tryBurst(b, obs, d)) return; // Plasma Burst: egen slumpström, efter Plasma Beam (huvudvapnet får alltid första chansen)
    if (tac && this.inT > TUNING.boss1LineMax * this.pf.lineMax && (m === 'hover' || m === 'pursue' || m === 'reposition' || m === 'retreat')) { this.pickSlot(obs, true); this.inT = -1; this.enter('reposition'); return; } // för länge i din skottlinje: ny attackplats
    const aggro = TUNING.boss1Aggro; // bana 1:s skottring är borttagen: inga ringtimer-villkor i attackvalet
    const noise = (): number => this.rand() * 0.3;
    let best = 'hover' as Boss1Mode, bs = (tac ? 0.35 : 0.45) + (!tac && this.inFireLine(b, obs) ? 0.25 : 0) + noise() - (m === 'hover' ? (tac ? 0.3 : 0.15) : 0);
    const consider = (mm: Boss1Mode, s: number): void => { const v = s + noise() - (m === mm ? 0.3 : 0); if (v > bs) { bs = v; best = mm; } };
    if (this.awayT <= 0 || d > PURSUE_FROM) consider('pursue', 0.2 + 0.6 * clamp((d - PURSUE_FROM) / 10, 0, 1) + 0.3 * this.flee); // efter chockvågen jagar den inte tillbaka in på nära håll // jakt först när den ligger längre bort än det önskade stridsavståndet
    consider('reposition', (tac ? 0.4 : 0.25) + 0.2 * this.still + 0.2 * this.aim);
    const rAt = TUNING.boss1RetreatAt;
    consider('retreat', 0.05 + 0.9 * clamp((rAt - d) / 4, 0, 1) + 0.2 * this.aim * (d < rAt + 1 ? 1 : 0));
    if (this.flankCool <= 0 && d < (tac ? 32 : 28) && (this.still > 0.5 || tac)) consider('flank', (tac ? 0.65 : 0.55) * aggro);
    if (!b.burst && this.awayT <= 0 && this.dashCool <= 0 && !(d > 24 && this.flee > 0.3) && this.dashPathClear(b, obs)) consider('dash', ((tac ? 0.35 : 0.1) + 0.6 * clamp((d - DASH_FROM) / 8, 0, 1) + 0.4 * this.flee) * aggro);
    if (best === 'dash') {
      const want = angleDiff(this.bTheta + (this.bFace * 12) / RADIUS, b.theta) * RADIUS;
      this.dashDir = d < 7 ? (relX >= 0 ? 1 : -1) : want >= 0 ? 1 : -1;
      if (!this.dashClear(b, obs, this.dashDir)) { this.enter('hover'); return; }
    }
    if (tac && (best === 'hover' || best === 'pursue' || best === 'reposition' || best === 'retreat') && (this.tacT > TAC_REPICK || (this.aim > 0.5 && this.tacSide === 1 && this.tacY === 0 && this.tacT > 0.8))) this.pickSlot(obs, false); // taktiskt byte av plats: tillräckligt länge på den förra, eller du siktar på den framifrån
    this.enter(best);
  }

  private dashPathClear(b: Boss, obs: Observation): boolean { return this.dashClear(b, obs, 1) || this.dashClear(b, obs, -1); }
  /** Ett ryck är ca DASH_LEN enheter. Det får inte korsa skeppets ruta (utom på säkert höjdavstånd). */
  private dashClear(b: Boss, obs: Observation, dir: 1 | -1): boolean {
    const relX = angleDiff(b.theta, this.bTheta) * RADIUS, relY = Math.abs(b.y - this.bY);
    if (relY >= obs.ry + 3.4) return true;
    const end = relX + dir * DASH_LEN, box = obs.rx + 3;
    if (Math.abs(end) > TUNING.boss1MaxDist + 4) return false; // ryckets slut ska ligga inom synfältet
    return (relX > box && end > box) || (relX < -box && end < -box) || (Math.abs(relX) > box && Math.abs(end) > box && relX * end > 0);
  }

  // ---------- rörelse ----------
  private axisStep(v: number, acc: number, err: number, vmax: number, a: number, d: number, dt: number): void {
    // målföljning i tre mjuka steg: (1) hastighetsmål som mättas mjukt mot vmax (supraellips, vässare knä än tanh så att den hinner ikapp), (2) accelerationsbehov som mättas mjukt mot gränsen, (3) accelerationen filtreras (jerk)
    const sx = (VEL_GAIN * err) / Math.max(0.01, vmax), vw = (vmax * sx) / Math.cbrt(1 + Math.abs(sx) ** 3); // mjuk mättnad: linjär nära målet, böjer av mot vmax
    const lim = Math.abs(vw) > Math.abs(v) && vw * v >= 0 ? a : d;
    const aCmd = lim * Math.tanh((vw - v) / VEL_TAU / lim);
    const jerk = lim * 8;
    acc += clamp((aCmd - acc) * (1 - Math.exp(-dt / ACC_TAU)), -jerk * dt, jerk * dt);
    this.rv = v + acc * dt; this.ra = acc;
  }

  private move(b: Boss, obs: Observation, dt: number): void {
    const cruise = TUNING.boss1Speed, a = TUNING.boss1Accel, brk = TUNING.boss1Accel * 1.45;
    const R = RADIUS;
    const relX = angleDiff(b.theta, this.bTheta) * R, relY = b.y - this.bY;
    // hovrande brus: en utjämnad slumpvandring, inte en upprepad sinus
    const sc = TUNING.boss1Chaos, k = 1 - Math.exp(-dt / 1.3), amp = this.mode === 'search' ? 2.2 : 1;
    this.nX += (-this.nX * k + Math.sqrt(2 * k) * this.gauss() * 1.6 * sc * amp); this.nY += (-this.nY * k + Math.sqrt(2 * k) * this.gauss() * 0.7 * sc);
    this.nX = clamp(this.nX, -5 * sc * amp, 5 * sc * amp); this.nY = clamp(this.nY, -2 * sc, 2 * sc);
    // önskat läge relativt skeppets bild: framför dess nos (+) eller bakom (-)
    // långt bort stannar den på sin nuvarande sida (den jagar efter, i stället för att försöka köra om skeppet)
    const far = Math.hypot(relX, relY) > FAR_D && this.mode !== 'flank' && this.mode !== 'retreat', side = far || this.awayT > 0 ? (relX * this.bFace >= 0 ? 1 : -1) : this.tacSide; // efter chockvågen backar bossen bort på sin sida (korsar inte förbi dig)
    let tBase = this.bFace * side * Math.abs(this.slotDist);
    if (this.slotDist < 0 && !far) tBase = this.bFace * this.slotDist; // flankering: bakom
    let tRel = tBase + this.nX + clamp(this.bVt * R * 0.3, -5, 5);
    if (tBase !== 0 && (this.mode === 'hover' || this.mode === 'pursue' || this.mode === 'reposition' || this.mode === 'retreat' || this.mode === 'flank')) { // mjukt min- och maxavstånd efter brus och framförhållning (rör inte sidbyten: tecknet behålls; väjning, Tractor, Ambush och Plasma Beam går inte hit)
      const s0 = tBase >= 0 ? 1 : -1, mag = softMin(softMax(s0 * tRel, TUNING.boss1MinDist), TUNING.boss1MaxDist);
      tRel = s0 * mag;
    }
    const em = this.tacY !== 0 && this.mode !== 'flank' ? EVADE_ROOM : 0;
    let tY = clamp(BOSS_BASE_Y + (this.bY - BOSS_BASE_Y) * this.slotFollow + this.slotYOff + this.nY, obs.yLo + em, obs.yHi - em);
    const boxX = obs.rx + 2.6 + Math.abs(this.bVt * R) * 0.3, boxY = obs.ry + 2.2;
    if (this.mode === 'flank') { // 1 s förvarning: först i höjdled åt sidan (lamporna visar det), sedan runt skeppet
      const off = this.flankSide * (boxY + 0.8);
      tY = clamp(this.bY + off, obs.yLo, obs.yHi);
      if (this.modeT < 1.0) tRel = relX;
    }
    if (this.mode === 'search') tRel = this.bFace * 12 + this.nX;
    if (this.ambushHold) tRel = this.holdRel; // efter Ambush: bossen blir där den landade (relativt dig) medan den återhämtar sig
    // korsar bossen skeppets ruta? Då först i höjdled (inte rakt igenom skeppet)
    const crossing = relX * tRel < 0 || Math.abs(relX) < boxX;
    if (crossing) { // hela tiden tills den är förbi (ingen fram-och-tillbaka vid rutans kant)
      let up = relY >= 0 ? 1 : -1;
      const cand = this.bY + up * (boxY + 0.8);
      if (cand > obs.yHi || cand < obs.yLo) up = -up; // inget utrymme åt det hållet
      tY = clamp(this.bY + up * (boxY + 0.8), obs.yLo, obs.yHi);
    }
    // mjukt mål: filtreras så att varken bildens uppdatering eller ett lägesbyte ger en trappa eller ett hopp i målet
    const tRaw = tRel; // målet före filtret (för avståndskorrigeringen: ett sidbyte räknas direkt, inte först när filtret hunnit ikapp)
    if (!this.tgtInit) { this.tRelSm = tRel; this.tYSm = tY; this.tgtInit = true; }
    const kt = 1 - Math.exp(-dt / TARGET_TAU);
    this.tRelSm += (tRel - this.tRelSm) * kt; this.tYSm += (tY - this.tYSm) * kt;
    tRel = this.tRelSm; tY = this.tYSm;
    // spärr: bossen stannar vid rutans kant tills den är på säkert höjdavstånd (efter filtret, så att den alltid gäller)
    if (Math.abs(relY) < boxY) { if (relX >= 0 && tRel < boxX) tRel = boxX; else if (relX < 0 && tRel > -boxX) tRel = -boxX; }
    let errX = tRel - relX, errY = tY - b.y;
    let vmaxX = cruise, vmaxY = cruise * 0.67, ax = a, dx = brk, ay = a, dy = brk;
    if (this.bossPhase > 0 && (this.mode === 'hover' || this.mode === 'pursue' || this.mode === 'reposition' || this.mode === 'flank' || this.mode === 'retreat')) { // fas 2 och 3: snabbare vanlig rörelse, tonad ned mot 1 när bossen närmar sig dig (högre fart ger aldrig sämre avståndshållning); bossens bild och framräkning, inte sanningen
      const dn = Math.min(Math.hypot(relX, relY), Math.hypot(relX - this.bVt * R * TUNING.boss1React, relY)), w = nearFade(dn, TUNING.boss1PhaseNear, TUNING.boss1PhaseFar), sf = 1 + (this.pf.speed - 1) * w, af = 1 + (this.pf.accel - 1) * w;
      vmaxX *= sf; vmaxY *= sf; ax *= af; ay *= af; dx *= af; dy *= af;
    }
    // långt bort: den hinner ikapp (annars lämnar den bild när du flyger iväg fortare än kryssfarten)
    if (this.mode === 'hover' || this.mode === 'pursue' || this.mode === 'reposition' || this.mode === 'search') vmaxX += Math.max(0, TUNING.boss1Dash - cruise) * clamp((Math.hypot(relX, relY) - CHASE_FROM) / 8, 0, 1); // upp till rycktoppfarten (21) på 32 enheters avstånd
    // avståndskorrigering: på nära håll kan bossen få högre toppfart BORT från dig (upp till rycktoppfarten; accelerationen och bromsförmågan är de vanliga gränserna). Extra fart ges aldrig mot dig: bara när målet ligger längre bort på samma sida. Läser bara bossens bild (Phantom).
    if (TUNING.boss1AwayBoost > 0 && (this.mode === 'hover' || this.mode === 'pursue' || this.mode === 'reposition' || this.mode === 'retreat')) {
      const rp = relX - this.bVt * R * TUNING.boss1React, dd = Math.min(Math.hypot(relX, relY), Math.hypot(rp, relY)), k = clamp((TUNING.boss1AwayFrom - dd) / Math.max(0.5, TUNING.boss1AwayFrom - TUNING.boss1AwayFull), 0, 1);
      const sg = relX >= 0 ? 1 : -1, closing = this.bVt * R * sg, g = Math.max(clamp(closing / 3, 0, 1), clamp((TUNING.boss1AwayNear - dd) / 3, 0, 1)); // bara när du närmar dig (bossens bild av din fart) eller redan ligger riktigt nära: en stilla spelare på normalt stridsavstånd påverkas inte
      if (k > 0 && g > 0) {
        if (errX * sg > 0 && tRel * sg > 0 && tRaw * sg > 0 && rp * sg > 0) { vmaxX = Math.max(vmaxX, cruise + Math.max(0, TUNING.boss1Dash - cruise) * k * g); } // bort på samma sida, även enligt den framräknade platsen: bossen flyger aldrig förbi dig med extra fart
      }
    }
    if (this.guardT > 0 && (this.mode === 'hover' || this.mode === 'pursue' || this.mode === 'reposition' || this.mode === 'retreat' || this.mode === 'search')) { vmaxX = Math.min(vmaxX, cruise * 0.3); vmaxY = Math.min(vmaxY, cruise * 0.2); }
    switch (this.mode) {
      case 'recover': {
        vmaxX = cruise * 0.3; vmaxY = cruise * 0.2;
        this.recoverLeft -= dt;
        if (this.ambushHold) { this.aT += dt; b.ambushT = this.aT; }
        if (this.recoverLeft <= 0) { if (this.ambushHold) { this.ambushEnd(b); this.manLock = MAN_LOCK; this.cArmed = this.cFollow >= 0; this.cT = 0; } this.enter('hover'); } // Ambush klar: en planerad uppföljning börjar vänta (utgångstiden räknas härifrån)
        break;
      }
      case 'dash': {
        if (this.tellT > 0) { // förtecken: lamporna pulsar och farten hålls en kort stund (ingen ny rörelse än)
          this.tellT -= dt; b.tell = clamp(1 - this.tellT / DASH_TELL, 0, 1); b.tellDir = this.dashDir;
          this.accT = 0; this.accY = 0;
          this.integrate(b, obs, dt);
          return;
        }
        const peak = TUNING.boss1Dash, da = TUNING.boss1DashAccel, db = TUNING.boss1DashBrake;
        if (!this.dashInit) { // rycket börjar från den fart bossen har (stillastående, framåt eller åt motsatt håll)
          this.dashInit = true; this.dashV0 = b.velT * this.dashDir; this.phase = 0; this.phaseT = 0;
          this.tUp = Math.max(0.15, (1.5 * Math.max(0.01, peak - this.dashV0)) / da); // kubisk kurva: högsta accelerationen = boss1DashAccel
        }
        this.phaseT += dt;
        let v = peak;
        if (this.phase === 0) { const x = Math.min(1, this.phaseT / this.tUp); v = this.dashV0 + (peak - this.dashV0) * smooth3(x); if (x >= 1) { this.phase = 1; this.phaseT = 0; } }
        // rycket bromsar mjukt ner till kryssfart, och återhämtningen tar sedan ner farten till sin gräns (ingen abrupt begränsning)
        else if (this.phase === 1) { if (this.phaseT >= this.holdFor) { this.phase = 2; this.phaseT = 0; this.endV = cruise; this.tDown = Math.max(0.15, (1.5 * Math.max(0.01, peak - this.endV)) / db); } }
        else { const x = Math.min(1, this.phaseT / this.tDown); v = peak + (this.endV - peak) * smooth3(x); if (x >= 1) this.enter('recover'); }
        const nv = v * this.dashDir; this.accT = (nv - b.velT) / dt; b.velT = nv;
        this.axisStep(b.velY, this.accY, errY, vmaxY * 0.6, ay, dy, dt); b.velY = this.rv; this.accY = this.ra;
        this.integrate(b, obs, dt);
        return;
      }
      case 'evade': { // quintic-kurvor (minimum-jerk) i höjd och i sidled ovanpå den vanliga följningen: samma hastighet och acceleration som innan, mjukt in och ut
        this.evadeT += dt;
        const T = this.evadeDur, x = Math.min(1, this.evadeT / T), s = qs(x), xl = clamp((x - this.evadeLag) / (1 - this.evadeLag), 0, 1);
        const nvy = (this.evadeDq * qsp(x)) / T + (this.evadeV0 + this.evadeA0 * this.evadeT) * (1 - s);
        const vqx = (this.evadeDx * qsp(xl)) / (T * (1 - this.evadeLag));
        this.accY = (nvy - b.velY) / dt; b.velY = nvy;
        const e = smooth3(clamp(x / 0.2, 0, 1)) * smooth3(clamp((1 - x) / 0.2, 0, 1)); // 0 i ändarna, 1 mitt i: följningen lugnas mjukt under manövern (inte ett hopp i hastighetsgränsen)
        const vmaxE = vmaxX * (1 - e) + Math.max(1, Math.min(vmaxX, cruise * 0.5) - Math.abs(vqx)) * e; // och manöverns egen sidofart räknas in, så att totalfarten inte ökar
        const fs = 1 - 0.75 * e; // följningens gränser lugnas mjukt medan manövern pågår
        this.axisStep(this.fT, this.accF, tRel + this.offX - relX, vmaxE, ax * fs, dx * fs, dt); this.fT = this.rv; this.accF = this.ra;
        this.offX += vqx * dt;
        const nvt = this.fT + vqx; this.accT = (nvt - b.velT) / dt; b.velT = nvt;
        this.integrate(b, obs, dt);
        if (x >= 1) { b.velY = 0; this.accY = 0; b.velT = this.fT; this.accT = this.accF; this.enter('recover'); }
        return;
      }
      case 'ambush': this.ambushStep(b, obs, dt); return;
      case 'repulsor': this.repulsorTargets(b, obs, dt); errX = this.tgX; errY = this.tgY; vmaxX = this.tvx; vmaxY = this.tvy; break;
      case 'plasma': this.plasmaTargets(b, obs, dt); errX = this.tgX; errY = this.tgY; vmaxX = this.tvx; vmaxY = this.tvy; break;
      case 'tractor': this.tractorTargets(b, obs, dt, relX, relY); errX = this.tgX; errY = this.tgY; vmaxX = this.tvx; vmaxY = this.tvy; break; // följer den vanliga rörelsen (axisStep + integrate) med egna mål
      case 'lock': vmaxX = 0.01; vmaxY = 0.01; break;
      default: break;
    }
    this.axisStep(b.velT, this.accT, errX, vmaxX, ax, dx, dt); b.velT = this.rv; this.accT = this.ra;
    this.axisStep(b.velY, this.accY, errY, vmaxY, ay, dy, dt); b.velY = this.rv; this.accY = this.ra;
    this.integrate(b, obs, dt);
  }

  // ---------- Bossfaser (boss1phase.ts) ----------
  /** Fasen ur bossens HP (bara framåt). Ett fasbyte ger en kort paus i NYA attackstarter (transT); pågående attacker, rörelse, träffar och din kontroll påverkas inte. */
  private phaseTick(b: Boss, rdt: number): void {
    const np = TUNING.boss1Phases > 0 ? phaseFromHp(b.maxHp > 0 ? b.hp / b.maxHp : 1, this.bossPhase, TUNING.boss1PhaseA, TUNING.boss1PhaseB) : 0;
    if (np !== this.bossPhase) { if (np > this.bossPhase) { this.transT = TUNING.boss1PhaseTrans; b.phaseT = 0; } this.bossPhase = np; }
    this.transT = Math.max(0, this.transT - rdt); b.phase = this.bossPhase; b.phaseT = Math.min(99, b.phaseT + rdt);
    phaseFactorsInto(this.pf, this.bossPhase);
  }

  // ---------- Attackkombinationer ----------
  private crand(): number { let x = this.cseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.cseed = x || 1; return x / 4294967296; }
  /** Faktor på chansen för Plasma Beam och Plasma Burst medan Energy Shield är aktiv (skölden är ett anfallsfönster). Vilorna ändras aldrig. */
  private shieldBoost(b: Boss, d: number): number { return TUNING.boss1Combo > 0 && b.shield && b.shieldPhase === SH_ON && d >= TUNING.boss1ShieldBonusMin ? Math.max(1, TUNING.boss1ComboShield) : 1; } // ingen offensiv bonus på nära håll
  private followCoolLeft(f: number): number { return f === 0 ? this.plasmaCool : f === 1 ? this.burstCool : this.tractorCool; }
  /** Är uppföljningen på- och redo inom så här lång tid (s)? Tractor kräver dessutom höjdutrymme ovanför dig. */
  private followAvailable(f: number, within: number, obs: Observation): boolean {
    if (f === 0) return TUNING.boss1Plasma > 0 && this.plasmaCool <= within;
    if (f === 1) return TUNING.boss1Burst > 0 && this.burstCool <= within;
    return TUNING.boss1Tractor > 0 && this.tractorCool <= within && this.bY <= tractorMaxShipY(obs.yHi, obs.ry);
  }
  /** Väljer uppföljning efter Ambush på bossens bild av dig: Beam när du flyger jämnt eller flyr, Burst när du flyr eller flyger högt, Tractor när du ligger stilla och lågt. Historiken motverkar upprepning. -1 = ingen är redo. */
  private pickFollow(obs: Observation, within: number): number {
    const high = clamp((this.bY - 9) / 5, 0, 1), moving = clamp((Math.abs(this.bVt * RADIUS) - 2) / 8, 0, 1);
    const sc = [0.45 + 0.35 * moving + 0.2 * this.flee, 0.4 + 0.3 * this.flee + 0.25 * high + 0.15 * moving, 0.3 + 0.55 * this.still + 0.15 * this.aim - 0.3 * this.flee + 0.15 * (1 - high)];
    let best = -1, bs = -1e9;
    for (let f = 0; f < 3; f++) {
      if (!this.followAvailable(f, within, obs)) continue;
      const v = sc[f] + 0.25 * this.crand() - (f === this.cHist1 ? (f === this.cHist2 ? 0.5 : 0.25) : 0);
      if (v > bs) { bs = v; best = f; }
    }
    return best;
  }
  /** Planerar en uppföljning efter ett avslutat första steg (Repulsor, Burst): bara om kombinationsvilan är slut, ingen plan finns, du syns och uppföljningen blir redo inom utgångstiden. */
  private comboPlanAfter(id: number, follow: number, chance: number, obs: Observation): void {
    if (TUNING.boss1Combo <= 0 || this.cFollow >= 0 || this.comboCool > 0 || !this.bVisible || !this.followAvailable(follow, TUNING.boss1ComboWindow, obs)) return;
    if (this.crand() >= chance) return;
    this.cFollow = follow; this.cId = id; this.cArmed = true; this.cT = 0; this.comboPlanned++;
  }
  private comboCancel(cool: boolean): void {
    if (this.cFollow >= 0) this.comboCancelled++;
    this.cFollow = -1; this.cArmed = false; this.cT = 0; if (cool) this.comboCool = this.pf.comboCool;
  }
  /** Varje tick: en plan avbryts om du blir osynlig (bossens bild), om utgångstiden efter första steget gått ut, eller om uppföljningens vila inte hinner ta slut. */
  private comboTick(b: Boss, rdt: number): void {
    if (this.cFollow < 0) { b.comboWatch = false; return; }
    if (!this.bVisible || TUNING.boss1Combo <= 0) { this.comboCancel(true); b.comboWatch = false; return; }
    b.comboWatch = this.cArmed;
    if (!this.cArmed) return;
    this.cT += rdt;
    if (this.cT > TUNING.boss1ComboWindow || this.followCoolLeft(this.cFollow) > TUNING.boss1ComboWindow - this.cT) { this.comboCancel(true); b.comboWatch = false; }
  }
  /** Försöker starta den planerade uppföljningen (sekventiellt: ingen annan attack pågår, minsta gapet har gått, inga Burst-projektiler nära dig). Uppföljningens egna villkor, vilor och förvarningar gäller oförändrade. */
  private tryComboFollow(b: Boss, obs: Observation): boolean {
    if (this.cFollow < 0 || !this.cArmed || this.cT < TUNING.boss1ComboGap) return false;
    if (b.ambush || b.tractor || b.plasma || b.burst || b.repulsor || b.burstNear > 0) return false;
    const m = this.mode;
    if (!(m === 'hover' || m === 'pursue' || m === 'reposition' || m === 'flank' || m === 'retreat')) return false;
    const d = Math.hypot(angleDiff(b.theta, this.bTheta) * RADIUS, b.y - this.bY), f = this.cFollow;
    if (f !== 2 && d < TUNING.boss1ComboMinDist) return false; // säkert avstånd: Beam och Burst följer inte upp på nära håll (planen väntar eller löper ut); Tractors avsiktliga närstrid är undantagen
    this.comboGo = true;
    const ok = f === 0 ? this.tryPlasma(b, obs, d) : f === 1 ? this.tryBurst(b, obs, d) : this.tryTractor(b, obs, d);
    this.comboGo = false;
    if (!ok) return false;
    this.comboFired[this.cId]++; this.cFollow = -1; this.cArmed = false; this.comboCool = this.pf.comboCool; b.comboWatch = false;
    return true;
  }

  // ---------- Energy Shield (boss1shield.ts) ----------
  private shrand(): number { let x = this.shseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.shseed = x || 1; return x / 4294967296; }
  private recentShieldHits(): number { let n = 0; const k = Math.min(this.shHitN, SHIELD_HIT_RING); for (let i = 0; i < k; i++) if (this.t - this.shHits[i] <= TUNING.boss1ShieldWindow) n++; return n; }
  /** Tänder skölden: bara när bossen är lugn och ser dig, ingen annan attack startar just nu, efter vilan, och intensiv beskjutning (träffar som tagit skada: absorberade skott räknas aldrig). Osynlig = ingen start. */
  private tryShield(b: Boss): void {
    const m = this.mode, forced = this.forceShield;
    if (TUNING.boss1Shield <= 0 || b.shield || (this.shCool > 0 && !forced) || !this.bVisible || this.locked || this.transT > 0 || b.enter > 0 || b.ambush || b.tractor || b.plasma || b.burst || b.repulsor) return;
    if (!(m === 'hover' || m === 'pursue' || m === 'reposition' || m === 'flank' || m === 'retreat')) return;
    if (!forced && (this.recentShieldHits() < TUNING.boss1ShieldHits || this.shrand() >= TUNING.boss1ShieldChance)) return;
    this.forceShield = false; this.shT = 0; this.shHitN = 0;
    b.shield = true; b.shieldPhase = SH_WARN; b.shieldT = 0; b.shieldLevel = 0;
  }
  private shieldEnd(b: Boss, cool: number): void { b.shield = false; b.shieldPhase = SH_OFF; b.shieldT = 0; b.shieldLevel = 0; this.shCool = cool; this.shT = 0; }
  /** En tick av Energy Shield: faserna, och släckning vid Hyperspeed Ambush och Repulsor Wave. Rör aldrig bossens rörelse eller andra attacker. */
  private shieldStep(b: Boss, dt: number): void {
    if (!b.shield) return;
    const cool = TUNING.boss1ShieldCool * this.pf.util, warn = TUNING.boss1ShieldWarn, fade = TUNING.boss1ShieldFade;
    this.shT += dt; b.shieldT = this.shT;
    if ((b.ambush || b.repulsor) && b.shieldPhase !== SH_FADE) { b.shieldPhase = SH_FADE; this.shT = 0; b.shieldT = 0; } // släcks (löses upp) när bossen går till Ambush eller släpper chockvågen
    else if (b.shieldPhase === SH_WARN) {
      if (!this.bVisible) { this.shieldEnd(b, SHIELD_COOL_ABORT); return; } // du försvann (Phantom): förvarningen avbryts
      if (this.shT >= warn) { b.shieldPhase = SH_ON; this.shT = 0; b.shieldT = 0; }
    } else if (b.shieldPhase === SH_ON) {
      if (this.shT >= TUNING.boss1ShieldTime) { b.shieldPhase = SH_FADE; this.shT = 0; b.shieldT = 0; }
    } else if (this.shT >= fade) { this.shieldEnd(b, cool); return; }
    b.shieldLevel = shieldLevel(b.shieldPhase, this.shT, warn, fade);
  }

  // ---------- Repulsor Wave (boss1repulsor.ts) ----------
  private rprand(): number { let x = this.rpseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.rpseed = x || 1; return x / 4294967296; }
  /** Bevakar träffarna på bossen (tidpunkter) och hur länge bossens bild av dig legat närmare än närhetsavståndet. Bilden är fördröjd och fryst när du är osynlig. */
  private repulsorWatch(b: Boss, rdt: number): void {
    if (b.hitsTaken < this.rpHitSeen) this.rpHitSeen = b.hitsTaken;
    for (; this.rpHitSeen < b.hitsTaken; this.rpHitSeen++) { this.rpHits[this.rpHitN % 16] = this.t; this.rpHitN++; this.shHits[this.shHitN % SHIELD_HIT_RING] = this.t; this.shHitN++; }
    // skott som Energy Shield tar emot räknas bara för Repulsor (intensiv beskjutning), aldrig för skölden själv (shHits)
    if (b.shieldHitN < this.rpAbsSeen) this.rpAbsSeen = b.shieldHitN;
    for (; this.rpAbsSeen < b.shieldHitN; this.rpAbsSeen++) if (TUNING.boss1RepulsorAbsorb > 0) { this.rpHits[this.rpHitN % 16] = this.t; this.rpHitN++; }
    const d = Math.hypot(angleDiff(b.theta, this.bTheta) * RADIUS, b.y - this.bY);
    this.rpNearT = this.bVisible && d < TUNING.boss1RepulsorNear ? this.rpNearT + rdt : 0;
  }
  private recentHits(): number { let n = 0; const k = Math.min(this.rpHitN, 16); for (let i = 0; i < k; i++) if (this.t - this.rpHits[i] <= REPULSOR_HIT_WINDOW) n++; return n; }
  /** Väljer Repulsor Wave: bara när bossen är lugn och ser dig, efter vilan, när du varit nära en stund OCH skjutit den intensivt (båda krävs: den flyger aldrig bara själv nära). */
  private tryRepulsor(b: Boss): boolean {
    const m = this.mode, forced = this.forceRepulsor;
    if (TUNING.boss1Repulsor <= 0 || (this.repCool > 0 && !forced) || !this.bVisible || this.locked || this.transT > 0 || b.enter > 0 || b.ambush || b.tractor || b.plasma || b.burst || b.repulsor) return false;
    if (!(m === 'hover' || m === 'pursue' || m === 'reposition' || m === 'flank' || m === 'retreat')) return false;
    if (!forced && (this.rpNearT < REPULSOR_NEAR_T || this.recentHits() < TUNING.boss1RepulsorHits || this.rprand() >= REPULSOR_CHANCE)) return false;
    this.forceRepulsor = false; this.mode = 'repulsor'; this.modeT = 0; this.rpT = 0; this.rpHitN = 0;
    b.repulsor = true; b.repulsorPhase = RP_CHARGE; b.repulsorT = 0; b.repulsorCharge = 0;
    return true;
  }
  private repulsorEnd(b: Boss, cool: number, away: boolean, obs: Observation): void {
    b.repulsor = false; b.repulsorPhase = RP_OFF; b.repulsorT = 0; b.repulsorCharge = 0; this.repCool = cool; this.outT = 0;
    if (away) { this.awayT = REPULSOR_AWAY_T; this.pickSlot(obs, true); this.enter('retreat'); this.comboPlanAfter(3, 0, this.pf.comboChance, obs); } // utnyttjar avståndet: ny taktisk plats på avstånd, ingen omedelbar jakt
    else this.enter('hover');
  }
  /** En tick av Repulsor Wave: bossen står still (bromsar), laddar, släpper vågen (knuffen sker i spelets logik med samma radiefunktion) och återhämtar sig kort. */
  private repulsorTargets(b: Boss, obs: Observation, dt: number): void {
    this.tvx = 0.01; this.tvy = 0.01; this.tgX = 0; this.tgY = 0;
    this.rpT += dt; b.repulsorT = this.rpT;
    const ph = b.repulsorPhase, warn = TUNING.boss1RepulsorCharge, cool = TUNING.boss1RepulsorCool * this.pf.util;
    if (ph === RP_CHARGE) {
      if (!this.bVisible) { this.repulsorEnd(b, REPULSOR_COOL_ABORT, false, obs); return; } // du försvann (Phantom): uppladdningen avbryts, vågen riktas aldrig mot din verkliga plats
      b.repulsorCharge = repulsorCharge(RP_CHARGE, this.rpT, warn);
      if (this.rpT >= warn) { b.repulsorPhase = RP_WAVE; this.rpT = 0; b.repulsorT = 0; b.repulsorCharge = 1; }
    } else if (ph === RP_WAVE) {
      b.repulsorCharge = 1;
      if (this.rpT >= REPULSOR_WAVE_T) { b.repulsorPhase = RP_RECOVER; this.rpT = 0; b.repulsorT = 0; }
    } else {
      b.repulsorCharge = repulsorCharge(RP_RECOVER, this.rpT, warn); this.tvx = TUNING.boss1Speed * 0.3; this.tvy = TUNING.boss1Speed * 0.2;
      if (this.rpT >= REPULSOR_RECOVER) this.repulsorEnd(b, cool, true, obs);
    }
  }

  // ---------- Plasma Burst (boss1burst.ts) ----------
  private brand(): number { let x = this.bseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.bseed = x || 1; return x / 4294967296; }
  private readonly uShip: ShipBelief = { theta: 0, y: 0, vt: 0, vy: 0, at: 0, ay: 0 };
  private readonly uAim: Aim = { vx: 0, vy: 0, t: 0, dx: 0, dy: 0, dist: 0 };
  /** Bossens bild av dig med observerad fart och acceleration (fördröjd, fryst när du är osynlig). Aldrig din verkliga position. */
  private burstBelief(): void {
    const j = clamp((TUNING.boss1React - this.sa) * SAMPLE_HZ, 1, BUF - 6), j0 = Math.floor(j), K = 4;
    const n = (this.head - j0 + BUF * 2) % BUF, p = (n - K + BUF * 2) % BUF, dtK = K / SAMPLE_HZ, s = this.uShip;
    s.theta = this.bTheta; s.y = this.bY; s.vt = this.bVt; s.vy = this.bVy; s.at = (this.sVt[n] - this.sVt[p]) / dtK; s.ay = (this.sVy[n] - this.sVy[p]) / dtK;
  }
  /** Skott med farten speed från energikällan under tefatet mot din förväntade plats (resultat i uAim). false = skottet hinner inte ikapp. */
  private burstIntercept(b: Boss, obs: Observation, speed: number): boolean {
    this.burstBelief();
    return interceptShot(b.theta, b.y + bossShape().eyeDy, this.uShip, TUNING.boss1React + 0.5 / SAMPLE_HZ, speed, TUNING.shipSpeedAngular / RADIUS, TUNING.shipSpeedVertical, obs.yLo - obs.ry, obs.yHi + obs.ry, this.uAim);
  }
  private burstClear(): number { return (BURST_R + TUNING.shipHit) * TUNING.modelScale; }
  /** Går mönstret att skjuta just nu (skotten når din förväntade plats, och öppningarna är verkliga)? */
  private burstAvailable(b: Boss, obs: Observation, pat: number): boolean {
    if (!this.burstIntercept(b, obs, BURST_V[pat] * TUNING.boss1BurstSpeed)) return false;
    if (pat === BP_FAN) return fanLayout(this.uAim.dist).n > 0;
    if (pat === BP_CURTAIN) return this.uAim.dist >= 12 && curtainLines(b.y + bossShape().eyeDy + this.uAim.dy, obs.yLo - obs.ry, obs.yHi + obs.ry, this.burstClear()) !== null;
    return true;
  }
  /** Väljer Plasma Burst och mönster efter hur du beter dig: stilla/nära = solfjäder, jämn fart = salva, flyr/håller avstånd/flyger högt = gardin. Plasma Beam får alltid första chansen i attackvalet. */
  private tryBurst(b: Boss, obs: Observation, d: number): boolean {
    const m = this.mode, forced = this.forceBurst;
    if (TUNING.boss1Burst <= 0 || (this.burstCool > 0 && !forced) || !this.bVisible || this.locked || this.transT > 0 || b.enter > 0 || b.ambush || b.tractor || b.plasma || b.burst || b.repulsor) return false;
    if (!(m === 'hover' || m === 'pursue' || m === 'reposition' || m === 'flank' || m === 'retreat')) return false;
    if (!forced && (d < BURST_PICK_MIN_D || d > TUNING.boss1BurstRange)) return false;
    if (!forced && this.plasmaCool > 0 && this.plasmaCool < 0.6) return false; // Plasma Beam är nästan redo: den väntar inte på en Burst
    const sp = Math.abs(this.bVt * RADIUS), high = clamp((this.bY - 9) / 5, 0, 1);
    if (!forced && !this.comboGo && this.brand() >= clamp((0.3 + 0.12 * this.flee + 0.06 * (d > 16 ? 1 : 0) + 0.06 * high) * TUNING.boss1BurstChance * this.shieldBoost(b, d) * this.pf.chance, 0, 0.9)) return false;
    let best = -1, bs = -1e9;
    for (let pat = 0; pat < 3; pat++) {
      if (this.forcePattern >= 0 && pat !== this.forcePattern) continue;
      if (!this.burstAvailable(b, obs, pat)) continue;
      const moving = clamp((sp - 2) / 8, 0, 1); // jämn fart = salva; stilla och nära = solfjäder; högt, på avstånd eller på flykt = gardin
      const base = pat === BP_SALVO ? 0.3 + 0.45 * moving + (d > 12 ? 0.1 : 0) : pat === BP_FAN ? 0.3 + 0.45 * this.still * (1 - 0.5 * high) + (d < 14 ? 0.25 : 0) : 0.3 + 0.6 * high + 0.9 * this.flee + (d > 16 ? 0.25 : 0) + 0.15 * clamp(Math.abs(this.bVy) / 6, 0, 1);
      const v = base + this.brand() * 0.35 - (pat === this.uLast1 ? (pat === this.uLast2 ? 0.45 : 0.2) : 0) + (this.comboGo && pat !== BP_SALVO ? 0.35 : 0); // som uppföljning efter Ambush föredras de mönster som begränsar flyktvägarna (solfjäder, gardin; båda med verklig lucka)
      if (v > bs) { bs = v; best = pat; }
    }
    if (best < 0) return false;
    this.forceBurst = false; this.uLast2 = this.uLast1; this.uLast1 = best;
    b.burst = true; b.burstPhase = BU_WARN; b.burstT = 0; b.burstPattern = best; b.burstCharge = 0; b.burstFlash = 0; this.uT = 0; this.uK = 0;
    return true;
  }
  private burstEnd(b: Boss, cool: number): void {
    b.burst = false; b.burstPhase = BU_OFF; b.burstT = 0; b.burstCharge = 0; b.burstFlash = 0; this.burstCool = cool;
  }
  private burstPush(b: Boss, vx: number, vy: number, y: number, tint: number): void {
    if (b.burstN >= 8) return;
    const o = b.burstN * 5; b.burstOut[o] = b.theta; b.burstOut[o + 1] = y; b.burstOut[o + 2] = vx; b.burstOut[o + 3] = vy; b.burstOut[o + 4] = tint; b.burstN++;
  }
  /** Överlägget: förvarning (bossen rör sig som vanligt), avfyrning (varje skott räknas ut när det skjuts, på bossens då bild av dig), kort återhämtning. Andra attacker tar över: de avbryter oavfyrade skott. */
  private burstStep(b: Boss, obs: Observation, dt: number): void {
    b.burstN = 0; b.burstFlash = Math.max(0, b.burstFlash - dt * 5);
    if (!b.burst) return;
    const cool = coolWithFloor(TUNING.boss1BurstCool, this.pf.cool, COOL_FLOOR_BURST);
    if (b.ambush || b.tractor || b.plasma || b.repulsor) { this.burstEnd(b, BURST_COOL_ABORT); return; }
    this.uT += dt; b.burstT = this.uT;
    const ph = b.burstPhase, pat = b.burstPattern, y0 = b.y + bossShape().eyeDy;
    if (ph === BU_WARN) {
      if (!this.bVisible) { this.burstEnd(b, BURST_COOL_ABORT); return; } // du försvann (Phantom): inga nya skott riktas
      b.burstCharge = clamp(this.uT / TUNING.boss1BurstWarn, 0, 1);
      if (this.uT >= TUNING.boss1BurstWarn) { b.burstPhase = BU_FIRE; this.uT = 0; b.burstT = 0; this.uK = 0; }
    } else if (ph === BU_FIRE) {
      b.burstCharge = 1;
      if (!this.bVisible) { b.burstPhase = BU_RECOVER; this.uT = 0; b.burstT = 0; this.burstCool = BURST_COOL_ABORT; return; } // osynlig: resten av salvan uteblir, avfyrade skott fortsätter
      if (pat === BP_SALVO) {
        while (this.uK < SALVO_N && this.uT >= this.uK * BURST_SALVO_GAP) { // varje skott med egen framförhållning på färsk bild
          if (this.burstIntercept(b, obs, BURST_V[BP_SALVO] * TUNING.boss1BurstSpeed)) { this.burstPush(b, this.uAim.vx, this.uAim.vy, y0, 0); b.burstFlash = 1; }
          this.uK++;
        }
        if (this.uK >= SALVO_N) { b.burstPhase = BU_RECOVER; this.uT = 0; b.burstT = 0; }
      } else {
        let done = false;
        if (this.burstIntercept(b, obs, BURST_V[pat] * TUNING.boss1BurstSpeed)) {
          const A = this.uAim, v = BURST_V[pat] * TUNING.boss1BurstSpeed;
          if (pat === BP_FAN) {
            const L = fanLayout(A.dist), a0 = Math.atan2(A.dy, A.dx);
            if (L.n > 0) { for (const k of fanOffsets(L.n)) this.burstPush(b, v * Math.cos(a0 + k * L.step), v * Math.sin(a0 + k * L.step), y0, 1); done = true; }
          } else {
            const cl = curtainLines(y0 + A.dy, obs.yLo - obs.ry, obs.yHi + obs.ry, this.burstClear());
            if (cl) { for (const yl of cl.ys) { const dy = yl - y0, n = Math.hypot(A.dx, dy) || 1; this.burstPush(b, (v * A.dx) / n, (v * dy) / n, y0, 1); } done = true; }
          }
          if (done) b.burstFlash = 1;
        }
        if (done) { b.burstPhase = BU_RECOVER; this.uT = 0; b.burstT = 0; }
        else { b.burstPattern = BP_SALVO; this.uT = 0; b.burstT = 0; this.uK = 0; } // bossen har rört sig så att mönstret inte längre går att lägga (för nära eller utan öppning): salvan, där varje skott räknas ut för sig, tar över
      }
    } else { // återhämtning: bossen är sårbar och rör sig som vanligt
      b.burstCharge = clamp(1 - this.uT / BURST_RECOVER, 0, 1);
      if (this.uT >= BURST_RECOVER) { this.burstEnd(b, cool); this.comboPlanAfter(4, 2, this.pf.comboChance, obs); } // Burst klar: kanske Tractor Beam
    }
  }

  // ---------- Plasma Beam (boss1plasma.ts) ----------
  private plrand(): number { let x = this.plseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.plseed = x || 1; return x / 4294967296; }
  /** Väljer Plasma Beam: bara när bossen är lugn och ser dig på lagom avstånd (inte rakt under, det är Tractor Beams), efter vilan. Oftare när du är långt bort eller flyger. */
  private tryPlasma(b: Boss, obs: Observation, d: number): boolean {
    const m = this.mode, relX = angleDiff(b.theta, this.bTheta) * RADIUS;
    const forced = this.forcePlasma;
    if (TUNING.boss1Plasma <= 0 || (this.plasmaCool > 0 && !forced) || !this.bVisible || this.locked || this.transT > 0 || b.enter > 0 || b.ambush || b.tractor || b.plasma || b.burst || b.repulsor) return false;
    if (!(m === 'hover' || m === 'pursue' || m === 'reposition' || m === 'flank' || m === 'retreat')) return false;
    if (!forced && (Math.abs(relX) < PLASMA_MIN_D || d > PLASMA_MAX_D)) return false;
    if (!forced && this.bVt * RADIUS * relX < 0 && Math.abs(this.bVt * RADIUS) >= TRACTOR_PRED_V_MIN && Math.abs(relX) < 16 && TUNING.boss1Tractor > 0 && this.oppArmed) return false; // du flyger fort mot platsen under tefatet: Tractor Beams förutsägande motanfall får den passagen (Plasma Beam tar den inte)
    const sb = this.shieldBoost(b, d);
    if (!forced && !this.comboGo && this.plrand() >= clamp(sb * this.pf.chance * (0.7 + 0.1 * clamp((Math.abs(relX) - PLASMA_MIN_D) / 12, 0, 1) + 0.1 * (1 - this.still) + 0.1 * this.aim), 0.7, sb * this.pf.chance > 1 ? 0.98 : 0.95)) return false;
    b.plasmaCharge = 0; b.plasmaBeam = 0; this.pT = 0;
    if (!this.plasmaAim(b, obs, PL_AIM)) return false; // du är rakt under, eller strålen når inte dit du är på väg: inget att sikta på
    this.pRelX0 = relX; this.pRelY0 = b.y - this.bY; this.pWait = 0;
    this.forcePlasma = false; this.mode = 'plasma'; this.modeT = 0; this.tgtInit = false;
    b.plasma = true; b.plasmaPhase = PL_AIM; b.plasmaT = 0;
    return true;
  }
  /** Din förväntade plats när strålen tänds: bossens bild av dig (fördröjd, fryst när du är osynlig), din observerade fart OCH acceleration, framräknat över bildens ålder + återstående uppladdningstid + en kort marginal för inbromsningen. */
  private plasmaPredict(obs: Observation): { theta: number; y: number } {
    const R = RADIUS, j = clamp((TUNING.boss1React - this.sa) * SAMPLE_HZ, 1, BUF - 6), j0 = Math.floor(j), K = 4;
    const n = (this.head - j0 + BUF * 2) % BUF, p = (n - K + BUF * 2) % BUF, dtK = K / SAMPLE_HZ; // accelerationen: fartändringen över de senaste fyra titt-tillfällena (ca 0,13 s)
    const at = (this.sVt[n] - this.sVt[p]) / dtK, ay = (this.sVy[n] - this.sVy[p]) / dtK;
    const lag = TUNING.boss1React + 0.5 / SAMPLE_HZ, remaining = Math.max(0, PLASMA_CHARGE - this.pT) + 0.15;
    return predictShip(this.bTheta, this.bY, this.bVt, this.bVy, at, ay, lag, remaining, TUNING.shipSpeedAngular / R, TUNING.shipSpeedVertical, obs.yLo - obs.ry, obs.yHi + obs.ry);
  }
  /** Där strålens utgångspunkt kommer att vara när strålen tänds: bossens läge plus vad den hinner flyga innan och under inbromsningen. */
  private plasmaOrigin(b: Boss, moveT: number): { theta: number; y0: number } {
    const brk = TUNING.boss1Accel * 1.45, vt = b.velT, vy = b.velY;
    return { theta: wrapAngle(b.theta + (vt * moveT + (vt * Math.abs(vt)) / (2 * brk)) / RADIUS), y0: b.y + vy * moveT + (vy * Math.abs(vy)) / (2 * brk) + bossShape().eyeDy };
  }
  /** Siktet. Före låsningen: förutsägelsen räknas om varje tick, riktning och lutning från den väntade utgångspunkten. Efter låsningen: målpunkten är fast och bara lutningen räknas om mot den (bossen bromsar). Returnerar false om strålen inte når punkten. */
  private plasmaAim(b: Boss, obs: Observation, phase: number): boolean {
    if (phase === PL_AIM) { const p = this.plasmaPredict(obs); this.pTgtTheta = p.theta; this.pTgtY = p.y; }
    const o = this.plasmaOrigin(b, phase === PL_AIM ? Math.max(0, PLASMA_LOCK_AT - this.pT) : 0);
    const g = plasmaAimAt(o.theta, o.y0, this.pTgtTheta, this.pTgtY, phase === PL_AIM ? undefined : b.plasmaDir);
    b.plasmaDir = g.dir; b.plasmaSlope = g.slope;
    return g.ok;
  }
  private plasmaEnd(b: Boss, cool: number): void {
    b.plasma = false; b.plasmaPhase = PL_OFF; b.plasmaT = 0; b.plasmaCharge = 0; b.plasmaBeam = 0; this.plasmaCool = cool;
    this.outT = 0; this.enter('hover');
  }
  private plasmaTargets(b: Boss, obs: Observation, dt: number): void {
    const ph = b.plasmaPhase, calm = TUNING.boss1Speed, R = RADIUS;
    const relX = angleDiff(b.theta, this.bTheta) * R, relY = b.y - this.bY;
    this.tvx = 0.01; this.tvy = 0.01; this.tgX = 0; this.tgY = 0; // standard: står still
    this.pT += dt; b.plasmaT = this.pT;
    b.plasmaTheta = b.theta; b.plasmaY0 = b.y + bossShape().eyeDy; // strålen sitter alltid på energikällan under tefatet
    const cool = coolWithFloor(TUNING.boss1PlasmaCool, this.pf.cool, COOL_FLOOR_BEAM);
    if (ph === PL_AIM || ph === PL_LOCK) {
      if (!this.bVisible) { this.plasmaAbort(b); return; } // du försvann (Phantom): uppladdningen avbryts
      if (ph === PL_AIM) { // målsökning: bossen följer dig (behåller sitt avstånd till din bild) och siktar om varje tick
        this.tvx = calm; this.tvy = calm * 0.67; this.tgX = this.pRelX0 - relX; this.tgY = this.pRelY0 - relY;
        if (!this.plasmaAim(b, obs, PL_AIM)) { this.plasmaAbort(b); return; } // strålen når inte dit du är på väg: den skjuter inte i luften
        if (this.pT >= PLASMA_LOCK_AT) { b.plasmaPhase = PL_LOCK; this.plasmaAim(b, obs, PL_LOCK); } // målpunkt och riktning låses här
      } else {
        this.plasmaAim(b, obs, PL_LOCK); // bromsar mot att stå still; lutningen räknas om mot den låsta målpunkten från den väntade utgångspunkten
        if (this.pT >= PLASMA_CHARGE) { // eld först när bossen står (nästan) still, men högst PLASMA_BRAKE_MAX s senare
          this.pWait += dt;
          if ((Math.abs(b.velT) < 0.6 && Math.abs(b.velY) < 0.6) || this.pWait > PLASMA_BRAKE_MAX) { b.plasmaPhase = PL_FIRE; this.pT = 0; b.plasmaT = 0; this.plasmaAim(b, obs, PL_FIRE); }
        }
      }
      b.plasmaCharge = plasmaCharge(b.plasmaPhase, b.plasmaPhase === PL_LOCK ? this.pT - PLASMA_LOCK_AT : this.pT); b.plasmaBeam = 0;
    } else if (ph === PL_FIRE) { // riktningen och lutningen är låsta; fortsätter även om du blir osynlig
      b.plasmaCharge = 1; b.plasmaBeam = plasmaBeamLevel(PL_FIRE, this.pT);
      if (this.pT >= PLASMA_FIRE) { b.plasmaPhase = PL_FADE; this.pT = 0; b.plasmaT = 0; }
    } else if (ph === PL_FADE) {
      b.plasmaCharge = 1 - Math.min(1, this.pT / PLASMA_FADE); b.plasmaBeam = plasmaBeamLevel(PL_FADE, this.pT);
      if (this.pT >= PLASMA_FADE) { b.plasmaPhase = PL_RECOVER; this.pT = 0; b.plasmaT = 0; b.plasmaCharge = 0; b.plasmaBeam = 0; }
    } else { // kort återhämtning: sårbar, stilla
      this.tvx = calm * 0.3; this.tvy = calm * 0.2;
      if (this.pT >= PLASMA_RECOVER * (TUNING.boss1Recover / 1.4)) this.plasmaEnd(b, cool);
    }
  }
  private plasmaAbort(b: Boss): void { this.plasmaEnd(b, PLASMA_COOL_ABORT); this.tgX = 0; this.tgY = 0; this.tvx = TUNING.boss1Speed; this.tvy = TUNING.boss1Speed * 0.67; }

  // ---------- Tractor Beam (boss1tractor.ts) ----------
  private resetTractor(seed: number): void {
    this.trseed = ((seed ^ 0x2545f491) >>> 0) || 1; this.tractorCool = TRACTOR_FIRST; this.oppArmed = true; this.tractors = 0; this.ambushReadyT = 0; this.tT = 0; this.tY0 = 0; this.tOut = 0; this.tLost = 0; this.tWait = 0; this.tBraking = false; this.tBrakeT = 0; this.tOpp = false; this.tPred = false; this.oppT = 0; this.forceTractor = false;
  }
  private trand(): number { let x = this.trseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.trseed = x || 1; return x / 4294967296; }

  /** Väljer Tractor Beam: bara när bossen är lugn och ser dig, det finns höjdutrymme ovanför dig (utifrån tefatets verkliga träffyta), och efter vilan. Oftare när du är stilla, sällan när du flyr. */
  private tryTractor(b: Boss, obs: Observation, d: number): boolean {
    const m = this.mode, forced = this.forceTractor;
    if (!forced && !this.comboGo && TUNING.boss1Ambush > 0 && this.ambushCool <= 0 && this.ambushReadyT < TRACTOR_YIELD) return false; // Ambush är redo: den får först chansen (men Tractor väntar aldrig längre än TRACTOR_YIELD)
    if (TUNING.boss1Tractor <= 0 || (this.tractorCool > 0 && !forced) || !this.bVisible || this.locked || this.transT > 0 || b.enter > 0 || b.ambush || b.tractor || b.repulsor) return false;
    if (!(m === 'hover' || m === 'pursue' || m === 'reposition') || (!forced && d > 30)) return false;
    if (this.bY > tractorMaxShipY(obs.yHi, obs.ry)) return false; // för högt: ingen plats för tefatet ovanför (du flyger nära taket)
    if (!forced && !this.comboGo && this.trand() >= clamp(0.12 + 0.45 * this.still + 0.1 * this.aim - 0.12 * this.flee, 0.04, 0.55)) return false;
    this.forceTractor = false; this.tractors++;
    this.mode = 'tractor'; this.modeT = 0; this.tT = 0; this.tOut = 0; this.tLost = 0; this.tWait = 0; this.tBraking = false; this.tBrakeT = 0; this.tOpp = false;
    b.tractor = true; b.tractorPhase = TR_POS; b.tractorT = 0; b.tractorPull = 0; b.tractorCharge = 0;
    return true;
  }
  /** Ligger du inom strålens område under tefatet (på bossens fördröjda bild)? Räknar hur länge i sträck (riktig tid). */
  private updateOpp(b: Boss, obs: Observation, rdt: number): void {
    const relX = angleDiff(b.theta, this.bTheta) * RADIUS, h = b.y - obs.ry - this.bY;
    const inside = this.bVisible && h >= TRACTOR_OPP_H_MIN && h <= TRACTOR_OPP_H_MAX && Math.abs(relX) < TRACTOR_OPP_X * coneHalf(h);
    this.oppT = inside ? this.oppT + rdt : 0;
    if (!inside) this.oppArmed = true; // du har lämnat området: nästa passage kan fångas
    if (b.tractor && this.tOpp) this.oppArmed = false;
  }
  private oppGate(b: Boss): boolean {
    const m = this.mode;
    if (TUNING.boss1Tractor <= 0 || !this.oppArmed || !this.bVisible || this.locked || this.transT > 0 || b.enter > 0 || b.ambush || b.tractor || b.repulsor) return false;
    return (m === 'hover' || m === 'pursue' || m === 'reposition' || m === 'retreat' || m === 'flank'); // företräde framför retreat; dash/evade/recover/Ambush avbryts aldrig
  }
  private startOpp(b: Boss, pred: boolean): void {
    this.tractors++; this.mode = 'tractor'; this.modeT = 0; this.tT = 0; this.tOut = 0; this.tLost = 0; this.tWait = 0; this.tBraking = false; this.tBrakeT = 0; this.tOpp = true; this.tPred = pred;
    this.tY0 = this.bY; this.oppT = 0;
    b.tractor = true; b.tractorPhase = TR_CHARGE; b.tractorT = 0; b.tractorPull = 0; b.tractorCharge = 0; b.tractorStrong = true;
  }
  /** Du ligger (nästan) stilla under tefatet: bossen utnyttjar det direkt (ingen positionering), med kort förvarning, starkare dragkraft och begränsad förföljelse. Egen vila. */
  private tryOpportunistic(b: Boss): boolean {
    if (this.oppT < TRACTOR_OPP_SUSTAIN || Math.abs(this.bVt * RADIUS) >= TRACTOR_PRED_V_MIN || !this.oppGate(b)) return false; // snabba passager hör till tryPredictive
    this.startOpp(b, false);
    return true;
  }
  /** Du flyger fort mot en punkt under tefatet: bossen räknar ut (på sin fördröjda bild och din observerade fart, aldrig din input) var du är när förvarning och inbromsning är klara, och startar när det är rakt under. */
  private tryPredictive(b: Boss, obs: Observation): boolean {
    if (!this.oppGate(b)) return false;
    const R = RADIUS, v = this.bVt * R;
    if (Math.abs(v) < TRACTOR_PRED_V_MIN) return false; // höjdrörelse stoppar inte längre förutsägelsen: din höjd räknas fram i stället (hp nedan)
    const brk = TUNING.boss1Accel * 1.45, vb = b.velT, stopD = (vb * Math.abs(vb)) / (2 * brk);
    const lag = TUNING.boss1React + 0.5 / SAMPLE_HZ, tl = Math.max(TRACTOR_OPP_WARN, Math.abs(vb) / brk) + TRACTOR_PRED_MARGIN;
    const s0 = -angleDiff(b.theta, this.bTheta) * R - stopD, xn = s0 + v * lag, xp = s0 + v * (lag + tl);
    const h = b.y - obs.ry - this.bY, hp = h - this.bVy * (lag + tl);
    if (xn * v >= 0 || Math.abs(xp) > TRACTOR_PRED_X) return false; // måste vara på väg mot punkten och hamna rakt under när strålen tänds
    if (h < TRACTOR_OPP_H_MIN || h > TRACTOR_OPP_H_MAX + 1 || hp < TRACTOR_OPP_H_MIN || hp > TRACTOR_OPP_H_MAX) return false;
    this.startOpp(b, true);
    return true;
  }
  private tractorEnd(b: Boss, cool: number): void {
    const opp = this.tOpp; b.tractor = false; b.tractorPhase = TR_OFF; b.tractorT = 0; b.tractorPull = 0; b.tractorCharge = 0; b.tractorStrong = false; this.tOpp = false; this.tPred = false;
    if (opp) this.oppArmed = false; else this.tractorCool = cool; // motanfallet har ingen tidsvila: det måste bara ha lämnats (nästa passage) innan det kan utlösas igen; den vanliga behåller sin vila
    this.outT = 0; this.enter('hover');
  }
  private tractorAbort(b: Boss, cool: number): void { this.tractorEnd(b, cool); this.tgX = 0; this.tgY = 0; this.tvx = TUNING.boss1Speed; this.tvy = TUNING.boss1Speed * 0.67; }

  /** En tick av Tractor Beam: sätter rörelsens mål (tgX/tgY = avstånd till målet, tvx/tvy = högsta fart) och styr faserna. Allt bygger på bossens bild av skeppet (fördröjd, fryst när du är osynlig). */
  private tractorTargets(b: Boss, obs: Observation, dt: number, relX: number, relY: number): void {
    const R = RADIUS, ry = obs.ry, cruise = TUNING.boss1Speed, ph = b.tractorPhase;
    const lMax = this.tOpp ? TRACTOR_OPP_LEAD_MAX : TRACTOR_LEAD_MAX, warn = this.tOpp ? TRACTOR_OPP_WARN : TRACTOR_WARN;
    const lead = clamp(this.bVt * R * TRACTOR_LEAD_T, -lMax, lMax); // siktar framför din fart (på den fördröjda bilden)
    const tY = clamp(this.bY + ry + TRACTOR_H0, obs.yLo, obs.yHi);
    this.tvx = cruise; this.tvy = cruise * 0.67; this.tgX = lead - relX; this.tgY = tY - b.y;
    this.tT += dt; b.tractorT = this.tT;
    if (ph === TR_POS || ph === TR_CHARGE) {
      if (!this.bVisible) { this.tractorAbort(b, 8); return; } // du försvann (Phantom): den tappar dig
      if (!this.tOpp && this.bY > tractorMaxShipY(obs.yHi, ry) + 0.3) { this.tractorAbort(b, 6); return; } // du steg så högt att tefatet inte får plats ovanför
    }
    if (ph === TR_POS) {
      const boxX = obs.rx + 2.6, boxY = ry + 2.2;
      if (relY < boxY + 0.4) { const sx = relX >= 0 ? 1 : -1; this.tgX = sx * Math.max(Math.abs(lead), boxX + 1) - relX; } // först upp över din ruta, sedan i sidled (aldrig rakt igenom dig)
      this.tvx = cruise + Math.max(0, TUNING.boss1Dash - cruise) * clamp((Math.abs(relX) - 8) / 12, 0, 1);
      b.tractorCharge = 0;
      if (Math.abs(relX - lead) < 1.2 && Math.abs(tY - b.y) < 0.6 && relY >= boxY) { b.tractorPhase = TR_CHARGE; this.tT = 0; this.tY0 = this.bY; b.tractorT = 0; }
      else if (this.tT > TRACTOR_POS_MAX) this.tractorAbort(b, 8);
    } else if (ph === TR_CHARGE && this.tPred) { // förutsägande motanfall: bromsar direkt och står still; strålen tänds när förvarningen och inbromsningen är klara
      const brk = TUNING.boss1Accel * 1.45, v = this.bVt * R, vb = b.velT;
      this.tvx = 0.01; this.tvy = 0.01; this.tgX = 0; this.tgY = 0;
      b.tractorCharge = tractorCharge(TR_CHARGE, this.tT, warn);
      const left = Math.max(0, warn - this.tT) + Math.abs(vb) / brk, xp = -relX - (vb * Math.abs(vb)) / (2 * brk) + v * (TUNING.boss1React + left);
      const hp = b.y - ry - this.bY - this.bVy * (TUNING.boss1React + left); // din förväntade höjd under tefatet när strålen tänds
      if (Math.abs(xp) > TRACTOR_PRED_ABORT || hp < 1 || hp > TRACTOR_LEN - 0.5 || Math.abs(this.bY - this.tY0) > 2.2) { this.tractorAbort(b, 5); return; } // du vände, stannade eller bytte höjd: förutsägelsen stämmer inte längre
      if (this.tT >= warn && ((Math.abs(vb) < 0.3 && Math.abs(b.velY) < 0.3) || this.tT > warn + TRACTOR_BRAKE_MAX)) { b.tractorPhase = TR_BEAM; this.tT = 0; this.tOut = 0; b.tractorT = 0; }
    } else if (ph === TR_CHARGE) { // förvarning: följer dig med vanliga fartgränser (upp till rycktoppfarten när den ligger efter); ingen dragkraft än
      const brk = TUNING.boss1Accel * 1.45, v = b.velT;
      this.tvx = cruise + Math.max(0, TUNING.boss1Dash - cruise) * clamp((Math.abs(this.tgX) - 2) / 6, 0, 1); this.tvy = 2.5;
      if (this.tOpp) { this.tvx = Math.min(cruise, TRACTOR_OPP_CHASE_V); this.tvy = 1; this.tgY = 0; } // motanfallet: begränsad förföljelse, håller sin höjd
      b.tractorCharge = tractorCharge(TR_CHARGE, this.tT, warn); // förvarningen är full och synlig även under den extra väntan
      this.tLost = Math.abs(relX) > (this.tOpp ? TRACTOR_OPP_ABORT_X : TRACTOR_ABORT_X) ? this.tLost + dt : 0;
      if (this.tLost > TRACTOR_LOST_T || Math.abs(this.bY - this.tY0) > 2.2) { this.tractorAbort(b, 5); return; } // den har tappat dig (sida, höjd): avbryter
      if (this.tT >= warn) {
        if (!this.tBraking) { // börjar bromsa när den, med sin nuvarande fart och din förväntade rörelse, stannar inom räckvidd av din mitt
          this.tWait += dt;
          const tStop = Math.abs(v) / brk, stopRel = relX + Math.sign(v) * (v * v) / (2 * brk) - this.bVt * R * tStop;
          if (Math.abs(stopRel) < TRACTOR_REACH) { this.tBraking = true; this.tBrakeT = 0; }
          else if (this.tWait > (this.tOpp ? TRACTOR_OPP_WAIT_MAX : TRACTOR_WAIT_MAX)) { this.tractorAbort(b, 5); return; } // fick aldrig läge: ger upp
        }
        if (this.tBraking) { // bromsar färdigt innan strålen tänds, och står sedan helt still
          this.tBrakeT += dt; this.tvx = 0.01; this.tvy = 0.01; this.tgX = 0; this.tgY = 0;
          if ((Math.abs(b.velT) < 0.3 && Math.abs(b.velY) < 0.3) || this.tBrakeT > TRACTOR_BRAKE_MAX) { b.tractorPhase = TR_BEAM; this.tT = 0; this.tOut = 0; b.tractorT = 0; }
        }
      }
    } else if (ph === TR_BEAM) { // positionen är låst: bossen står helt still, så du flyger ur en stillastående kon
      this.tvx = 0.01; this.tvy = 0.01; this.tgX = 0; this.tgY = 0;
      b.tractorCharge = 1; b.tractorPull = clamp(this.tT / (this.tOpp ? TRACTOR_OPP_RAMP : TRACTOR_RAMP_IN), 0, 1); b.tractorPull = b.tractorPull * b.tractorPull * (3 - 2 * b.tractorPull);
      const h = b.y - ry - this.bY, out = !this.bVisible || h > TRACTOR_LEN + 2 || Math.abs(relX) > coneHalf(clamp(h, 0, TRACTOR_LEN)) + 2;
      this.tOut = out ? this.tOut + dt : 0;
      if (!this.bVisible || this.tT >= TRACTOR_BEAM || this.tOut > (this.tOpp ? TRACTOR_OPP_OUT : 0.6)) { b.tractorPhase = TR_FADE; this.tT = 0; b.tractorT = 0; } // slut: tiden är ute, du kom loss, eller du försvann
    } else if (ph === TR_FADE) {
      this.tvx = 2; this.tvy = 1.5; this.tgX = 0; this.tgY = 0;
      const fd = this.tOpp ? TRACTOR_OPP_FADE : TRACTOR_FADE, k = clamp(this.tT / fd, 0, 1), f = 1 - k * k * (3 - 2 * k);
      b.tractorPull = Math.min(b.tractorPull, f); b.tractorCharge = f;
      if (this.tT >= fd) { if (this.tOpp) { this.tractorEnd(b, 0); return; } b.tractorPhase = TR_RECOVER; this.tT = 0; b.tractorT = 0; b.tractorPull = 0; b.tractorCharge = 0; }
    } else { // återhämtning: sårbar, stilla, inga attacker
      this.tvx = cruise * 0.3; this.tvy = cruise * 0.2; this.tgX = 0; this.tgY = 0;
      if (this.tT >= TRACTOR_RECOVER * (TUNING.boss1Recover / 1.4)) this.tractorEnd(b, TUNING.boss1TractorCool * this.pf.cool);
    }
  }

  // ---------- Hyperspeed Ambush (boss1ambush.ts) ----------
  private resetAmbush(seed: number): void {
    this.aseed = ((seed ^ 0x5bd1e995) >>> 0) || 1; this.ambushCool = TUNING.boss1AmbushFirst; this.ambushes = 0; this.fleeT = 0; this.fleeDir = 0; this.interceptCool = IC_FIRST; this.manLock = 0; this.icept = false; this.icTry = false; this.icV = 0; this.intercepts = 0; this.aT = 0; this.aDir = 1; this.aVF = 0; this.invisT = 0; this.forceAmbush = false; this.ambushHold = false; this.holdRel = 0;
  }
  private arand(): number { let x = this.aseed; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.aseed = x || 1; return x / 4294967296; }

  /** Väljer Ambush: bara när bossen är lugn och ser dig, nära nog att en ompositionering betyder något, och efter vilan. Sannolikheten per beslut stiger när du står still eller siktar på bossen och sjunker när du flyr. */
  private tryAmbush(b: Boss, obs: Observation, relX: number, d: number): boolean {
    const m = this.mode;
    const forced = this.forceAmbush;
    if (TUNING.boss1Ambush <= 0 || (this.ambushCool > 0 && !forced && !this.icTry) || (this.manLock > 0 && !forced) || !this.bVisible || this.locked || this.transT > 0 || b.enter > 0 || b.repulsor) return false;
    const ic = this.icTry;
    if (!(m === 'hover' || m === 'pursue' || m === 'reposition') || (!forced && !ic && (d < 6 || d > 30))) return false;
    if (!forced && !ic && this.arand() >= clamp((0.06 + 0.5 * this.aim + 0.35 * this.still - 0.5 * this.flee) * this.pf.chance, 0, 0.6 * this.pf.chance)) return false;
    let follow = -1;
    if (ic) { if (TUNING.boss1Combo > 0 && this.cFollow < 0 && this.comboCool <= 0) follow = this.pickFollow(obs, 5.5 + TUNING.boss1ComboWindow); } // genskjutning kan följas av en uppföljning om en är redo, annars körs den utan
    else if (forced) { follow = this.forceCombo; this.forceCombo = -1; } // test: ingen planering om inte uppföljningen tvingas
    else if (TUNING.boss1Combo > 0) {
      if (this.crand() < this.pf.comboAmbush) { // ca 85 %: Ambush med ett planerat uppföljningsanfall (kräver ledig kombinationsvila och en uppföljning som är redo i tid)
        if (this.cFollow >= 0 || this.comboCool > 0) return false;
        follow = this.pickFollow(obs, 5.5 + TUNING.boss1ComboWindow);
        if (follow < 0) return false;
      } else if (!(this.inT > 0.6 || this.aim > 0.35)) return false; // ca 15 %: taktisk ompositionering, bara när bossen står illa till (länge i din skottlinje eller du siktar på den)
    }
    if (follow >= 0 && TUNING.boss1Combo > 0) { this.cFollow = follow; this.cId = follow; this.cArmed = false; this.cT = 0; this.comboPlanned++; this.ambushFollows++; this.cHist2 = this.cHist1; this.cHist1 = follow; }
    this.forceAmbush = false; this.icept = ic; if (ic) { this.icV = this.bVt * RADIUS; this.interceptCool = IC_COOL; this.intercepts++; this.fleeT = 0; }
    this.mode = 'ambush'; this.modeT = 0; this.aT = 0; this.aDir = relX >= 0 ? 1 : -1; this.ambushes++; this.ambushHold = false;
    b.ambush = true; b.ambushPhase = PH_CHARGE; b.ambushT = 0; b.ambushDir = this.aDir; b.ghost = false; b.ambushBrake = AMBUSH_BRAKE;
    return true;
  }
  /**
   * Predictive Interception: du har flytt åt samma håll en längre stund och bossen ligger bakom. Den startar en vanlig Ambush (bort från dig, ett varv, in framifrån)
   * men siktar där bossens bild av dig beräknas vara när den kommer fram. Bara på sin egen bild (aldrig det verkliga läget, aldrig under cloak).
   */
  private tryIntercept(b: Boss, obs: Observation, relX: number, d: number): boolean {
    if (TUNING.boss1Intercept <= 0 || TUNING.boss1Ambush <= 0 || this.interceptCool > 0 || this.manLock > 0 || this.forceAmbush) return false; // egen vila: den ordinarie Ambush-vilan blockerar inte, men den gemensamma spärren gäller
    if (!this.bVisible || this.invisT > 0 || this.fleeT < IC_FLEE_T || d < IC_D_MIN || d > IC_D_MAX) return false;
    this.icTry = true; const r = this.tryAmbush(b, obs, relX, d); this.icTry = false; return r;
  }
  private ambushEnd(b: Boss): void { this.icept = false; this.ambushHold = false; this.outT = 0; b.ambush = false; b.ambushPhase = PH_OFF; b.ambushT = 0; b.ghost = false; }
  private ambushAbort(b: Boss, cool: number): void { this.comboCancel(false); this.ambushEnd(b); this.ambushCool = cool; this.enter('hover'); }

  private ambushStep(b: Boss, obs: Observation, dt: number): void {
    const R = RADIUS, a = TUNING.boss1Accel, brk = a * 1.45, V = TUNING.boss1AmbushV, ph = b.ambushPhase;
    const relX = angleDiff(b.theta, this.bTheta) * R, relY = b.y - this.bY;
    this.aT += dt; b.ambushT = this.aT;
    // skeppets filtrerade fart (som i entrén); osynligt: farten avtar, och bossen räknar med att du fortsätter en stund (Phantom: den ser aldrig det verkliga läget)
    if (this.bVisible) this.aVF += (this.bVt * R - this.aVF) * (1 - Math.exp(-dt / 0.08)); else this.aVF *= Math.exp(-dt / 0.3);
    const holdY = (): void => { this.axisStep(b.velY, this.accY, 0, 0.01, a, brk, dt); b.velY = this.rv; this.accY = this.ra; };
    const slotDist = (): number => AMBUSH_SLOT + (this.icept ? IC_EXTRA : 0) + clamp(AMBUSH_CLOSING_GAIN * -this.aVF * this.aDir, 0, AMBUSH_EXTRA_MAX); // närmar du dig landningssidan lägger bossen till avstånd
    const baseGoal = (): number => wrapAngle(this.bTheta + this.bVt * (TUNING.boss1React + Math.min(this.invisT, CLOAK_COAST)) - (this.aDir * slotDist()) / R);
    // Interception: din fart när den startade gånger återstående tid (kan bli fel om du byter håll; platsen rättar sedan till sig). Vinkelrätt på cylindern, med korrekt 0/360-hantering via angleDiff/wrapAngle.
    const goalOf = (): number => {
      const g0 = baseGoal(); if (!this.icept || ph === PH_BRAKE || ph === PH_RECOVER || !this.bVisible) return g0;
      const Dg = ph === PH_CHARGE ? LAP_LENGTH : distAlong(b.theta, g0, this.aDir), tRem = Dg / (V + Math.abs(this.icV)) + AMBUSH_BRAKE / 2 + (ph === PH_CHARGE ? AMBUSH_SURGE : 0);
      return wrapAngle(g0 + clamp(this.icV * tRem, -IC_LEAD_MAX, IC_LEAD_MAX) / R);
    };
    const setVel = (nv: number): void => { this.accT = (nv - b.velT) / dt; b.velT = nv; };
    if (ph === PH_CHARGE) { // laddning: bossen bromsar in och står (sårbar), kärnan och ringarna laddar
      if (!this.bVisible) { this.ambushAbort(b, 8); return; } // du försvann medan den laddade: den tappar dig
      this.axisStep(b.velT, this.accT, 0, 0.01, a, brk, dt); b.velT = this.rv; this.accT = this.ra; holdY();
      this.integrate(b, obs, dt);
      if (this.aT >= AMBUSH_CHARGE) {
        if (Math.abs(relX) < obs.rx + 3 && Math.abs(relY) < obs.ry + 2.5) { this.ambushAbort(b, 6); return; } // du står i bossen: den flyger inte iväg över dig
        this.aDir = Math.abs(relX) > 2 ? (relX >= 0 ? 1 : -1) : this.aDir; b.ambushDir = this.aDir;
        this.aV0 = b.velT * this.aDir; this.aT = 0; b.ambushPhase = PH_SURGE; b.ghost = true; this.aSlot.init(goalOf(), this.aVF);
      }
      return;
    }
    const dir = this.aDir;
    this.aSlot.step(dt, goalOf(), this.aVF, this.bTheta, (-dir) as 1 | -1);
    if (ph === PH_SURGE) { // språng: mjuk kubisk fartkurva upp till toppfarten (kontinuerlig fart och läge)
      const x = Math.min(1, this.aT / AMBUSH_SURGE);
      setVel((this.aV0 + (V - this.aV0) * smooth3(x)) * dir); holdY(); this.integrate(b, obs, dt);
      if (x >= 1) { b.ambushPhase = PH_CRUISE; this.aT = 0; }
    } else if (ph === PH_CRUISE) { // svep: toppfart runt cylindern tills det är dags att bromsa mot platsen bakom dig
      setVel(V * dir); holdY(); this.integrate(b, obs, dt);
      const D = distAlong(b.theta, this.aSlot.t, dir), vrel = Math.max(20, V - this.aSlot.v * dir);
      if (D <= (vrel * AMBUSH_BRAKE) / 2 || this.aT > 4) { this.aD0 = D; this.aTd = Math.max(0.35, Math.min(1.3, (2 * D) / vrel)); this.aT = 0; b.ambushPhase = PH_BRAKE; b.ambushBrake = this.aTd; }
    } else { // inbromsning: läget är en kurva mot platsen (noll fart och acceleration i slutet), så bossen når den exakt; platsen följer dig mjukt
      const u = Math.min(1, this.aT / this.aTd), nt = wrapAngle(this.aSlot.t - (dir * brakePos(this.aD0, u)) / R);
      setVel((angleDiff(nt, b.theta) * R) / dt); holdY(); this.integrate(b, obs, dt);
      if (u >= 1) { // framme: återhämtning (sårbar, inga attacker), bossen blir där den landade
        this.mode = 'recover'; this.modeT = 0; this.recoverLeft = AMBUSH_RECOVER; this.ambushHold = true; this.holdRel = angleDiff(b.theta, this.bTheta) * R; this.tgtInit = false; this.outT = 0;
        b.ambushPhase = PH_RECOVER; this.aT = 0; b.ambushT = 0; b.ghost = false;
        this.ambushCool = TUNING.boss1AmbushCool * this.pf.cool;
        return;
      }
    }
    b.ghost = true; // språng, svep och inbromsning: oträffbar och ofarlig (se boss1ambush.ts)
  }

  private integrate(b: Boss, obs: Observation, dt: number): void {
    b.theta = wrapAngle(b.theta + (b.velT * dt) / RADIUS);
    b.y += b.velY * dt;
    if (b.y < obs.yLo) { b.y = obs.yLo; if (b.velY < 0) { b.velY = 0; this.accY = 0; } } else if (b.y > obs.yHi) { b.y = obs.yHi; if (b.velY > 0) { b.velY = 0; this.accY = 0; } }
    // utseendet (bara visuellt): bank, pitch och yaw är fjädrar med tyngd och en liten efterdyning; rotationsfarten ökar mjukt vid snabba manövrar; en liten svävning
    const cr = TUNING.boss1Speed, pk = TUNING.boss1Dash;
    const bt = clamp(b.velT * 0.011 + this.accT * 0.0035, -0.26, 0.26);
    this.bankV += (BANK_W * BANK_W * (bt - b.bank) - 2 * BANK_Z * BANK_W * this.bankV) * dt; b.bank += this.bankV * dt;
    const pt = clamp(-b.velY * 0.014 - this.accY * 0.0025, -0.12, 0.12);
    this.pitchV += (PITCH_W * PITCH_W * (pt - b.pitch) - 2 * PITCH_Z * PITCH_W * this.pitchV) * dt; b.pitch += this.pitchV * dt;
    const yt = clamp(b.velT * 0.0045, -0.09, 0.09);
    this.yawV += (YAW_W * YAW_W * (yt - b.yaw) - 2 * YAW_Z * YAW_W * this.yawV) * dt; b.yaw += this.yawV * dt;
    const st = Math.min(1.2, clamp((Math.abs(b.velT) - cr) / Math.max(1, pk - cr), 0, 1) + (this.mode === 'evade' ? 0.8 : 0));
    this.spinB += (st - this.spinB) * (1 - Math.exp(-dt / (st > this.spinB ? 0.25 : 0.7)));
    b.spin = 1 + SPIN_BOOST * this.spinB;
    this.bobPhase += (dt * Math.PI * 2) / BOB_PERIOD;
    b.bob = BOB_AMP * Math.sin(this.bobPhase) * (1 - 0.5 * clamp(Math.abs(b.velT) / pk, 0, 1));
  }
}

/** Lampsignaler för rörelsen (bara bana 1:s boss). Läggs ovanpå standardmönstret, och dämpas av attackförvarningen (charge 0..1) så att den alltid syns. */
export interface SignalFx { lamps: Float32Array; core: number; setCore(level: number): void }
export function movementSignals(fx: SignalFx, lampAngles: readonly number[], mode: string, velT: number, spin: number, screenDir: number, charge: number, time: number, tell = 0, tellDir = 0): void {
  const quiet = 1 - clamp(charge, 0, 1);
  const speed = clamp(Math.abs(velT) / 12, 0, 1.5), dir = Math.sign(velT) * screenDir;
  const surge = mode === 'dash' ? 1 : mode === 'evade' ? 0.8 : mode === 'flank' ? 0.6 : mode === 'retreat' ? 0.3 : 0;
  for (let i = 0; i < lampAngles.length; i++) {
    const w = lampAngles[i] - spin, front = Math.max(0, Math.sin(w)), side = Math.cos(w) * dir; // lampor på rörelsens sida (skärmen) lyser mest
    let add = 0.55 * speed * Math.max(0, side) * front;
    if (surge > 0) add += surge * (0.35 + 0.25 * Math.sin(time * 18 + i)) * (0.4 + 0.6 * Math.max(0, side));
    if (tell > 0) add += tell * (0.25 + 0.9 * Math.max(0, Math.cos(w) * tellDir * screenDir)) * front; // förtecknet före ett ryck: en puls på den sida bossen ska åt
    fx.lamps[i] += add * quiet;
  }
  if (mode === 'recover') fx.setCore(fx.core * (0.35 + 0.65 * clamp(charge, 0, 1))); // energikällan dämpas: bossen är bar en stund
  else if (mode === 'dash') fx.setCore(fx.core * (1 + 0.25 * quiet));
}
