// Spelets tillstånd och regler: skepp, fiender, skott, kollisioner.
// Ingen rendering här. Händelser (skott, död) skickas ut via Hooks så main.ts kan lägga på effekter.
import { ENEMY_SCORE, BOSS_SCORE, COMBO_MAX } from './score';
import { TUNING } from './tuning';
import { Boss1Brain, type Observation } from './boss1movement';
import { Boss1Entrance, ENTRANCE_TOTAL, CONTACT_SAFE_TIME, type EntranceObs } from './boss1entrance';
import { AMBUSH_GRACE } from './boss1ambush';
import { pullVelocity, TRACTOR_GRIP_T, TRACTOR_GRIP_D, TR_BEAM, type PullOut } from './boss1tractor';
import { gunTips, onTrack } from './guns';
import { stormAmount } from './storm';
import { RADIUS, HEIGHT, angleDiff, modelUnit, wrapAngle } from './world';
import { TERRAIN_TOP } from './voxels';
import { getShip, DEFAULT_SHIP, type ShipDef, nose, NOSE_DROP } from './ships';
import { ENEMY_KINDS, ENEMY_DEFS, ENEMY_SIZE, ENF_MUZZLE_FWD, ENF_MUZZLE_UP, TRIANGLE_KINDS, BULLET_RADIUS, hunterNose, hunterUnit, hunterUnitRef, HUN_MUZZLE_FWD, HUN_MUZZLE_UP, GEM_L1_SIZE, ENF_L1_SIZE, INT_L1_SIZE, HUN_L1_SIZE, type EnemyKind, type BulletKind } from './enemies';
import { avoidVector } from './collision';
import { WaveDirector, WD_ALERT, WD_SWARM, WD_HEAVY, WD_QUIET, WD_WARNING, WD_BOSS, WD_MAX_ALIVE } from './wavedirector';
import { Coordinator, Tactics, ANCHOR_CAP, K_ENF, K_INT, K_GEM, K_HUN, W_ENF, W_INT, W_GEM, W_HUN } from './coordinator';
import { ENF_ENGAGE, EnfBrain, enfRoll, enfThink, enfSteer, enfRecovering, enfFired, enfRand, ENF_THINK, ENF_CHARGE, ENF_APPROACH, ENF_FLANK, ENF_REPOS, ENF_RECOVER } from './enforcerai';
import { hunLanceMin, HUN_LANCE_MAX, HunBrain, hunRand, hunRoll, hunThink, hunSteer, hunRecovering, hunAttacking, HUN_THINK, HUN_HUNT, HUN_COMMIT, HUN_STALK, HUN_SHADOW, HUN_DISENGAGE } from './hunterai';
import { GemBrain, gemRoll, gemThink, gemObserve, gemSteer, gemRecovering, gemAttacking, gemRand, GEM_THINK, GEM_HOLD, GEM_PROBE, GEM_SURVEY, GEM_POSITION, GEM_DISENGAGE, GEM_COUNTER } from './geminiai';

/** Cryo Pulse (Geminis vapen): ingen skada. Farten på dina rörelsemål sänks 45 % i 1,5 s (mjuk in- och utgång), därefter 5 s immunitet. Ingen stapling eller förlängning. */
export const CRYO_TIME = 1.5, CRYO_IMM = 5, CRYO_SLOW = 0.45;
import { IntBrain, intRoll, intThink, intSteer, intRecovering, intAttacking, intRand, INT_BURST_N, INT_BURST_GAP, INT_BURST_WARN, INT_BURST_MAX_LIVE, INT_THINK, INT_STALK, INT_SETUP, INT_STRIKE, INT_BREAK } from './interceptorai';
import { PL_FIRE, inPlasma } from './boss1plasma';
import { BURST_LIFE, BURST_MAX_LIVE } from './boss1burst';
import { SH_ON, SHIELD_PAD } from './boss1shield';
import { RP_WAVE, REPULSOR_PUSH_T, REPULSOR_ROOF_MARGIN, repulsorRadius, repulsorPush, pushProgress } from './boss1repulsor';
import { Boss, bossShape, setScorpion, setUfoBoss, setBoss1Ufo, SINK_TIME, BURROW_EVERY, BOSS_BASE_Y, BEAM_LENGTH, BEAM_HALF, BEAM_WARN, BEAM_FIRE, RING_COUNT, ENTER_TIME } from './boss';

/** fireDir: -1 skjuter åt vänster, 1 åt höger, 0 (eller utelämnad) = dit skeppet tittar. */
export interface Input { moveX: number; moveY: number; fire: boolean; fireDir?: -1 | 0 | 1; bomb?: boolean; power?: boolean; dodge?: boolean; dodgeHeld?: boolean }

export const MAX_ENEMIES = 500;
const MAX_BULLETS = 128;
const MAX_ENEMY_BULLETS = 256;
const FIRE_RANGE = 26; // fiender skjuter bara när de är så här nära i sidled (ungefär synfältet)
const DROP_RANGE = 10; // fatet släpper bara skott när spelaren är så här nära rakt under
const Y_MIN = TERRAIN_TOP + 0.8; // ovanför stadens tak
const Y_MAX = HEIGHT - 1;
const Y_FLOOR = 0.5; // absolut lägsta höjd (golvet under krashgränsen, så att höjden aldrig blir negativ)
const crashY = (): number => Math.max(Y_FLOOR + 0.1, TERRAIN_TOP + TUNING.crashMargin); // flyger skeppet så lågt har det nuddat husen och exploderar
/** Fiendernas träffyta växer med deras storlek, men bara hälften så mycket (så det går att slinka förbi). */
const ENEMY_HIT_REF_SCALE = 1.15; // träffytan beräknas som förut vid fiendestorlek 1,15; en större synlig storlek ändrar alltså inte träffytorna
const enemyHit = (): number => ((1 + ENEMY_HIT_REF_SCALE) / 2) * 0.82; // träffytan är mindre än fienden ser ut: man måste sikta
const SPAWN_SHIELD = 7; // sekunder du är oskadbar efter att du dykt upp (en sköld syns runt skeppet)
export const LIVES = 3;
export const BOMBS = 2; // så många bomber har du när banan börjar
export const MAX_BOMBS = 3;
export type Reward = 'bomb' | 'shield' | 'weapon' | 'life';
export const REWARDS: Reward[] = ['bomb', 'shield', 'weapon', 'life'];
export const BOMB_TIME = 0.6; // så länge tar chockvågen att nå ut
export const BOMB_BOSS = 0.1; // andel av bossens liv som en bomb tar
// Plasma storm (?plasma, Phantoms bomb på test): blå blixtar hoppar från skeppet mellan fienderna i kedjor
export const STORM_TIME = 1.3; // så länge stormen pågår (s)
export const STORM_RANGE = 60; // första målet måste finnas så här nära skeppet
export const STORM_JUMP = 28; // en blixt hoppar högst så här långt till nästa mål
export const STORM_CHAINS = 4; // så många kedjor som startar från skeppet
export const STORM_HOPS = 6; // högst så många hopp per kedja
export const STORM_TICK = 0.06; // tid mellan hoppen (s)
export const STORM_CLEAR = 6; // fiendeskott så här nära en träff slocknar
export const STORM_SHOW = 0.6; // så länge en blixt syns (s)
export const RAIL_RANGE = 45; // skepp 2: så långt fram strålen når (lite längre än synfältet)
export const RAIL_SHOW = 0.4; // sekunder strålen syns
const RAIL_MIN_POWER = 0.25; // ett kort tryck ger en svag stråle
const RAIL_HALF = 0.6; // strålens halva höjd för träff (plus fiendens egen storlek)
export const SHOCK_TIME = 0.45; // sekunder chockvågen växer
const SHOCK_PUSH = 28; // enheter/s som vågen knuffar fienderna utåt
/** Phantom Energy fas A: påsen har tio platser (BOMB 3, SHIELD 3, WEAPON UP 3, EXTRA LIFE 1). */
export const REWARD_BAG: readonly Reward[] = ['bomb', 'bomb', 'bomb', 'shield', 'shield', 'shield', 'weapon', 'weapon', 'weapon', 'life'];
/** Kristallvärde per fiendetyp (bara med TUNING.crystalDiff = 1), skicklighetsbonus och Perfect-bonus (bara med skillBonus respektive perfectPower = 1). */
export const CRYSTAL_BY_KIND: Partial<Record<EnemyKind, number>> = { skold: 30, spets: 35, tvilling: 40, fat: 45 };
export const SKILL_BONUS: readonly [minCombo: number, mul: number][] = [[5, 1.2], [3, 1.1]];
export const PERFECT_POWER = 25;
/** Fas B: första POWER-fyllningen i en spelomgång (bana 1–2) kräver bara så här mycket och ger alltid WEAPON UP. Därefter FILL_GOAL. */
export const FIRST_FILL_GOAL = 300;
/** En dragen belöning som inte går att få (bombrad full, sköld redan på, liv på max) förbrukas ur påsen och blir en poängbonus (ingen POWER, så inga kedjor av nya snurr). Förslag: ca 10 kristallers poäng (crystalScore 50) eller ett kort combo-svep. */
export const OVERFLOW_SCORE = 500;
export const FILL_GOAL = 500; // så många kristallpoäng fyller mätaren en gång
export const FILLS_TO_BOSS = 2; // varje fyllning ger en extra bomb. 2:a fyllningen: bossen kommer
const CRYSTAL_PICKUP = 1.4;
export const MAX_CRYSTALS = 80;
const EYE_DAMAGE = 3; // ögat tar mer skada än kroppen (1)
const BULLET_R = 0.4;
const DODGE_SPEED = 8; // högsta fart (enheter/s) upp eller ner under en väjning
const DODGE_TIME = 0.8; // en väjning tar så här lång tid: fart upp, lugn ner, glid ut (en mjuk båge, inte ett ryck)
export const HIT_FLASH = 0.1; // s: träffreaktionen på skrovet (bara utseende)
export const HIT_FLASH_GAP = 0.15; // s: minsta uppehåll innan nästa, så kontinuerlig eld inte blir stroboskop
/** Elite Enforcer (bana 1, godkänd; Game.eliteOn sätts av applyProductionConfig, så det riktiga spelet och dev-arenorna har den medan en naken Game i tester inte har den): samma modell, storlek, AI, fart och vapen som Enforcer, men tre normala träffar och bärnstensfärgade energikanaler. Högst ELITE_MAX samtidigt; i den riktiga banan (manuset på) först från ELITE_FROM s och varannan Enforcer; i testarenorna (manuset av) gäller bara taket. */
export const ELITE_HP = 3, ELITE_MAX = 2, ELITE_FROM = 80;
const ARMOR_HP = 2; // Enforcer och Hunter (bana 1) tål två normala träffar; Interceptor och Gemini en
const DODGE_SEE = 0.6; // sekunder före träff som fienden ser skottet
const RESPAWN_DELAY = 2.2; // så att du hinner se skeppet explodera
export const HUNTER_CHARGE = 1; // sekunder nosen lyser innan spjutskottet går
const HUNTER_FLEE = 2.5; // så länge flyr jägaren minst innan den kan vända igen
export const MOON_MAX = 2; // två i taget: en uppe och en nere
export const L4_UFOS: EnemyKind[] = ['skold', 'tvilling', 'fat']; // bana 4: tre UFO:n
export const L4_FIGHTERS = 6; // och sex av den nya fienden
/** Bana 4:s vågor: en grupp i taget, med paus emellan, om och om igen. Högst fem fiender ute samtidigt (förutom jägaren, som kommer ensam). */
const L4_ORDER = ['ufo', 'paus', 'jakt', 'paus', 'tung', 'paus', 'jagare', 'paus', 'mix', 'paus'] as const;
const L4_PAUSE = 1.5; // sekunder mellan vågorna
const L4_MAX_OUT = 5; // högst så många fiender (utom jägaren) ute samtidigt
const L4_OVERLAP = 12; // nästa våg kommer när den förra är nästan död (högst 1 kvar), eller senast efter så här många sekunder
const L4_ENTER = 42; // så långt från dig (utom bild) en våg kommer in
export const L4_DRONES = 3; // bana 4: tunga drönare, högst så många samtidigt
const L4_DRONE_HP = 4; // och de tål så många träffar
const L4_HUNTER = L4_FIGHTERS + L4_UFOS.length; // jägarens plats i listan; drönarna ligger efter den
export const L4_WARN = 1; // bana 4:s nya fiende: sekunder som ögat lyser upp före en salva
export const L4_SHOTS = 3; // och så många cyanskott i salvan
export const TEFAT_MAX = 6; // högst så många samtidigt
const TEFAT_SPIN = 26; // rad/s runt egen axel
const TEFAT_ENTER = 42; // så långt framför dig (utom bild) en svärm kommer in
const TEFAT_GONE = 70; // så långt bakom dig försvinner de som flugit förbi
const L3_ORDER = ['tefat', 'paus', 'tefat', 'paus', 'jagare', 'halvmane', 'paus'] as const; // bana 3: en sorts fiende i taget, i den här ordningen, om och om igen
const MOON_ENTER = 40; // så långt framför respektive bakom dig (utom bild) de kommer in
const MOON_ARC = 0.7; // rad: hur långt bågen svänger åt vardera hållet
const MOON_ARC_Y = 1.2; // bågens höjd (enheter)
const MOON_SEP = 8; // så nära varandra (enheter) får två halvmånar aldrig komma
const MOON_SPIN = 0.5; // rad/s längs bågen
const MOON_TURN = 1.2; // per sekund: så fort halvmånen byter sida när du vänder dig (2 = hela vägen runt)
const MOON_DUCK = 5; // enheter: så långt den håller sig undan i höjdled medan den sveper förbi dig
const MOON_LANES = [0.86, 0.14]; // uppe och nere i cylindern (andel av höjdspannet)
const HUNTER_ENTER = 45; // så långt framför dig (utom bild) kommer jägaren in
const HUNTER_RANGE = 34; // inom så här långt kan den skjuta (ungefär synfältet)
const HUNTER_GONE = 44; // så långt bort har den stuckit, och väntar på nästa tur
const HUNTER_PAUSE = 1.5; // paus innan nästa kommer in
export const FLEET_SIZE = 5;
const FLEET_SPAWN = 55; // så långt framför dig (väl utom bild) formationen dyker upp
const FLEET_SPACING = 3.4; // avståndet mellan skeppen i ledet
const FLEET_TRAVEL = 130; // så långt flyger varje skepp innan det är borta
const FLEET_DROP = 5.5; // så mycket över eller under dig ledet kommer in
const FLEET_TURN_FROM = 20, FLEET_TURN_TO = 48; // flugen sträcka där den enda svängen börjar och slutar
/** Ledets höjd efter en viss flugen sträcka: rakt, en lång mjuk S-båge, rakt igen. */
const fleetHeight = (from: number, to: number, travel: number): number => {
  const t = Math.min(1, Math.max(0, (travel - FLEET_TURN_FROM) / (FLEET_TURN_TO - FLEET_TURN_FROM)));
  return from + (to - from) * t * t * (3 - 2 * t);
};

/** Krigsskeppens formationer på bana 2. Alla är FLEET_SIZE skepp som flyger mot dig och byter höjd en gång. */
export type FleetPattern = 'svang' | 'v' | 'dubbel' | 'kors' | 'trappa';
/**
 * Bana 2:s manus: fas efter fas, i takt med tiden (sekunder sedan banan började, bara medan du lever och bossen inte är här). Varje fas bestämmer
 * vilka formationer som kommer, hur tätt, hur fort och hur många jägare som får vara ute samtidigt. Sista fasen gäller tills bossen kommer
 * (bossen kommer när manuset är slut, l2BossAt i tuning.ts; kristallmätaren styr den inte).
 */
export interface Stage2Phase { from: number; patterns: FleetPattern[]; pauseMul: number; speedMul: number; hunters: number; lead: number; dodge: number; salvo: number; shooters: number }
export const STAGE2: Stage2Phase[] = [
  { from: 0, patterns: ['svang'], pauseMul: 1, speedMul: 1, hunters: 0, lead: 0, dodge: 0, salvo: 1, shooters: 0 }, // uppvärmning: bara krigsskepp
  { from: 50, patterns: ['svang', 'v'], pauseMul: 1, speedMul: 1, hunters: 1, lead: 0.6, dodge: 0, salvo: 1, shooters: 1 }, // jägaren kommer in: siktar lite framför dig
  { from: 60, patterns: ['v', 'dubbel', 'trappa'], pauseMul: 0.85, speedMul: 1.1, hunters: 1, lead: 1, dodge: 0.25, salvo: 1, shooters: 1 }, // en sköldskytt från bana 1 håller sig nära och skjuter, // siktar rätt och väjer ibland
  { from: 90, patterns: ['dubbel', 'kors', 'trappa', 'v'], pauseMul: 0.75, speedMul: 1.15, hunters: 2, lead: 1, dodge: 0.4, salvo: 2, shooters: 1 }, // två spjut i en salva
  { from: 120, patterns: ['kors', 'dubbel', 'trappa', 'v'], pauseMul: 0.6, speedMul: 1.25, hunters: 2, lead: 1, dodge: 0.5, salvo: 3, shooters: 2 }, // högsta trycket: tre spjut
];
/**
 * Hur många jägare, sköldskyttar och krigsskeppsformationer som får vara ute just nu. Siffrorna ligger i tuning.ts (l2...): i fas 1 kommer första jägaren och
 * första skytten vid egna tider, från fas 2 får två formationer vara ute samtidigt, fas 4–5 har fler jägare och skyttar, och en kort andningspaus
 * (inga nya fiender) kommer före sista fasen. Returnerar ett delat objekt (läs värdena direkt).
 */
const counts = { hunters: 0, shooters: 0, fleets: 1 };
export function stage2Counts(t: number): { hunters: number; shooters: number; fleets: number } {
  const p = stage2Phase(t), T = TUNING, first = p === STAGE2[0], late = t >= STAGE2[3].from;
  counts.hunters = first ? (t >= T.l2HunterAt ? 1 : 0) : late ? T.l2Hunters : p.hunters;
  counts.shooters = first ? (t >= T.l2ShooterAt ? 1 : 0) : late ? T.l2Shooters : p.shooters;
  counts.fleets = first ? 1 : T.l2Fleets;
  if (t >= T.l2BreatherAt && t < T.l2BreatherAt + T.l2BreatherLen) { counts.hunters = 0; counts.shooters = 0; counts.fleets = 0; }
  return counts;
}
export const stage2Phase = (t: number): Stage2Phase => { let p = STAGE2[0]; for (const q of STAGE2) if (t >= q.from) p = q; return p; };

/** Skeppets plats i formationen: hur långt efter ledaren (flugen sträcka) och förskjutning i höjd vid start och vid målet. */
export function fleetLayout(pattern: FleetPattern, i: number, base: { fromY: number; toY: number }): { travel: number; fromOff: number; toOff: number } {
  const S = FLEET_SPACING;
  switch (pattern) {
    case 'v': { const k = (i + 1) >> 1, side = i % 2 === 1 ? 1 : -1, off = i === 0 ? 0 : side * k * 1.5; return { travel: -k * S * 1.3, fromOff: off, toOff: off }; } // pil: ledaren först, de andra i V bakom
    case 'dubbel': { const off = i < 3 ? 2.2 : -2.2; return { travel: i < 3 ? -i * S : -(i - 3) * S - S * 1.5, fromOff: off, toOff: off }; } // två led, ett högt och ett lågt
    case 'kors': return { travel: -i * S, fromOff: i % 2 === 1 ? 2 * (base.toY - base.fromY) : 0, toOff: 0 }; // varannat kommer uppifrån, varannat nerifrån, och de korsar
    case 'trappa': { const off = (i - 2) * 1.6; return { travel: -i * S, fromOff: off, toOff: off }; } // en sned rad: alla på olika höjd
    default: return { travel: -i * S, fromOff: 0, toOff: 0 };
  }
}

export class Ship {
  theta = 0; y = HEIGHT / 2; velTheta = 0; velY = 0;
  facing: 1 | -1 = 1;
  fireCooldown = 0; alive = true; respawnTimer = 0;
  /** Sekunder kvar av skyddet efter att skeppet dykt upp. under tiden tar det ingen skada. */
  shield = 0;
  /** Roulettens SHIELD: en sköld man bär med sig tills man blir träffad (en ring runt skeppet), och sekunder av skydd efter att den tagit en träff. */
  carried = false; grace = 0;
  /** Lutning (radianer): nosen upp och vingarna vridna när skeppet flyger upp, tvärtom när det flyger ner. */
  pitch = 0; roll = 0;
  /** Väjningen: sekunder kvar (då går planet inte att träffa), hemhöjden, längsta utslaget och vilan till nästa. */
  dodgeLeft = 0; dodgeFrom = 0; dodgePeak = 0; dodgeRest = 0;
  /** dodgeFree = väjningen styr inte höjden (Phantoms Stealth: skeppet flyger fritt under hela förmågan). */
  dodgeFree = false;
  /** Mark II (dev-only A/B): Gravity Flight Dynamics, egna tröghetstal (se stepShip). Av för alla andra skepp. */
  /** Overdrive: jämnad multiplikator på den horisontella målfarten (1 = oförändrat). Sätts av spelet. */
  spdMul = 1;
  gfd = false; gfdAlien = false; // gfdAlien: den experimentella Alien-profilen (alnAcc…)
  /** Phantom: väjningen är osynlighet i CLOAK_TIME sekunder utan hopp (du styr höjden som vanligt). Sätts av spelet. */
  cloak = false;
  /** Räddningar i sista ögonblicket (ger slow motion), om den här väjningen redan bedömts, och vilan tills nästa kan räknas. */
  saves = 0; judged = false; slowRest = 0;
  /** Sant medan spelet går i slow motion. */
  hurry = false;
  /** Cryo Pulse: sekunder kvar av effekten, sekunder kvar av immuniteten efter den, och hur mycket av sänkningen som gäller nu (0–1, mjuk in/ut). */
  cryoT = 0; cryoImm = 0; cryoF = 0;
  /** Sekunder kvar av entrén när banan börjar. Under tiden varken skjuter eller skadas planet. */
  arrive = 0;
  /** Sekunder kvar tills nosen kommit runt efter en vändning. Så länge skjuter planet inte. */
  turning = 0;
}
const TURN_FIRE_HOLD = 0.32; // elden väntar medan planet svänger runt
export const ARRIVE_TIME = 1.2;
export const SWERVE_TIME = 0.7;
export const SWERVE_REST = 1.5; // sekunder från en väjning till nästa
/** Det en AI tror sig veta om spelaren: samma form som det den läser ur Ship (bara läge, fart, håll och om du lever). */
export interface Perceived { alive: boolean; theta: number; y: number; velTheta: number; velY: number; facing: 1 | -1 }
export const HYPER_TIME = 5; // Hypershift (dev-provläge): aktiv tid i sekunder
export const HYPER_COOL = 30; // återuppladdning, börjar när den aktiva fasen är slut
export const HYPER_SLOW = 0.3; // vanliga fiender och deras skott går i 30 % fart
export const CLOAK_TIME = 7; // Phantom: så här länge är skeppet osynligt (och går inte att träffa); vilan till nästa räknas från att det blir synligt igen
const SWERVE_LIFT = 2; // det lilla lyftet när du flyger rakt fram
const SWERVE_DISTANCE = 6; // så långt ur skottlinjen planet går
const ARRIVE_FROM = 40; // så långt bakifrån (enheter) planet kommer: utanför bildens vänstra kant, så det flyger in i full fart
/** Hur långt (i vinkel) planet ritas från sin riktiga plats under entrén: swishar in bakifrån och bromsar in. */
export const arriveOffset = (s: Ship): number => (-s.facing * ARRIVE_FROM * (Math.max(0, s.arrive) / ARRIVE_TIME) ** 3) / RADIUS;
/** 0–1: hur fort planet flyger (för motorlågan). 0 = står still, 1 = full fart eller entrén. */
export const shipThrust = (s: Ship): number =>
  s.arrive > 0 ? 1 : Math.min(1, Math.hypot((s.velTheta * RADIUS) / TUNING.shipSpeedAngular, s.velY / TUNING.shipSpeedVertical));

/** Enforcerns skala i världsenheter (samma som render.ts använder för modellen): vapenpiporna ligger ENF_MUZZLE_* gånger detta från mitten. */
export function enforcerScale(): number { return 13 * modelUnit() * ENEMY_SIZE * 0.55 * TUNING.enemyScale; }

export class Enemy {
  theta = 0; y = 0; velTheta = 0; velY = 0; phase = 0; speedMul = 1; alive = false;
  /** Eget beteende: vilken sida och hur långt från spelaren fienden helst håller sig, och hur fort den ändrar sig. */
  orbit = 0.5; wander = 1;
  /** Bara trianglar: flygriktning (1 = höger, -1 = vänster) och tid kvar tills den får byta, vilket bara sker utanför bild. */
  dir: 1 | -1 = 1; flipTimer = 10;
  kind: EnemyKind = 'skold';
  facing: 1 | -1 = 1;
  fireTimer = 0; burst = 0;
  /** Bana 4:s nya fiende: när ögats varning tar slut, skott kvar i salvan och när nästa skott får gå. */
  warnUntil = 0; shots = 0; nextShot = 0;
  /** Väjning: tid kvar av en väjning, vilket håll (1 = upp, -1 = ner), och vila innan den kan väja igen. */
  dodgeTime = 0; dodgeDir: 1 | -1 = 1; dodgeRest = 0;
  /** Defensive Intelligence (bara de fyra hjärnfienderna på bana 1): skottet som just nu bedöms, dess livstid (samma skott?), slumpbeslutet, reaktionsnedräkning och väjningens topphastighet (0 = standard). */
  /** Index i fiendelistan (för Coordinator). */
  cid = 0;
  dfRef: object | null = null; dfLife = 0; dfYes = false; dfT = 0; dodgeSpd = 0;
  /** Uppgift i flocken: 0 = ovanför dig, 1 = under dig, 2 = bakom dig. */
  role = 0;
  /** Kristallen fienden just nu vaktar, om någon. */
  guard: Crystal | null = null;
  /** Jägaren: sekunder kvar av laddningen (0 = laddar inte). */
  charge = 0;
  /** Jägaren: sekunder kvar av flykten efter skottet. */
  flee = 0;
  /** Jägaren: väntar utom bild på sin tur, respektive har skjutit under det här besöket. */
  waiting = false; fired = false;
  /** Wave Director: tid kvar av entrén; under den startar inga vapen (en rättvis aktivering, inget generellt förbud utanför bild). */
  entryT = 0;
  /** Jägaren: spjut kvar i salvan, och sekunder till nästa. */
  volley = 0; volleyT = 0;
  /** Krigsskeppet: flugen sträcka, höjden det kommer in på och höjden det svänger till. */
  travel = 0; fromY = 0; toY = 0;
  /** Halvmånen (bana 3): träffar kvar och blänk efter en träff (s). */
  hp = 0; hitFlash = 0; flashGap = 0;
  elite = false; // Elite Enforcer (bara typ skold på bana 1)
  /** Bana 1:s Enforcer: egen hjärna (skapas första gången den behövs, aldrig per bildruta). */
  eb: EnfBrain | null = null;
  /** Bana 1:s Interceptor: egen hjärna (interceptorai.ts). */
  ib: IntBrain | null = null;
  gb: GemBrain | null = null;
  hb: HunBrain | null = null;
}
/** Fiendeskott. Fart i enheter/s i sidled (omräknad till vinkel) och uppåt. */
export class EnemyBullet {
  theta = 0; y = 0; velTheta = 0; velY = 0; life = 0; alive = false; kind: BulletKind = 'klot'; age = 0;
  /** Färgvariant (plasma: 0 = lila, 1 = cyan). */
  tint = 0;
  /** Sökande robot: så fort den får svänga mot dig (rad/s). 0 = rakt skott. */
  turn = 0;
}
export class Crystal {
  theta = 0; y = 0; velTheta = 0; velY = 0; life = 0; alive = false;
  /** POWER den ger när den plockas upp, bestämd när fienden besegrades (0 = standardvärdet crystalValue). */
  value = 0;
}
export class Bullet {
  theta = 0; y = 0; velTheta = 0; velY = 0; life = 0; alive = false;
  /** Phantom (D3.6): skottets vapenläge vid avfyringen (0 Normal, 1 Weapon Up, 2 Overdrive; −1 = annat skepp). Bara för träffgnistornas färg. */
  mode = -1;
  /** Skadan per träff (1). */
  dmg = 1;
  /** Bara utseendet: skottet ritas från båda sidospjuten. Förskjutning i vinkel, höjd och ut mot kameran. */
  guns = [{ theta: 0, y: 0, out: 0 }, { theta: 0, y: 0, out: 0 }, { theta: 0, y: 0, out: 0 }];
  /** Hur många av kanonerna som syns. */
  gunCount = 2;
}

export interface Hooks {
  /** Hypershift (dev-provläge): aktiverad, avaktiverad, redo igen. */
  hypershift?(what: 'on' | 'off' | 'ready'): void;
  shot(): void;
  enemyShot(kind: BulletKind): void;
  /** Enforcer laddar sin Heavy Plasma Bolt (laddljud). */
  enforcerCharge?(): void;
  hunterCharge?(): void; // Hunters förvarning före Predator Lance
  armorHit?(theta: number, y: number): void; // Enforcer/Hunter tar skada utan att förstöras: pansarträff (blixt, gnistor, ljud)
  geminiCharge?(): void; // Geminis förvarning före Cryo Pulse
  cryoHit?(ship: Ship): void; cryoResist?(): void; // Cryo Pulse träffade dig / träffade under immunitet
  interceptorWarn?(): void; // Interceptors förvarning före Rapid Plasma Burst
  enemyKilled(e: Enemy, byBomb?: boolean): void;
  bomb?(s: Ship): void;
  /** Phantoms överdrift startade. */
  burst?(s: Ship): void;
  /** Phantoms Cloak aktiverades (lyckad aktivering). */
  cloakOn?(perfect?: boolean): void;
  /** Phantoms Cloak tog slut av sig själv. */
  cloakOff?(): void;
  /** Phantoms Cloak är laddad igen (bara efter en använd Cloak). */
  cloakReady?(): void;
  /** Phantoms Overdrive är laddad igen (nedkylningen tog slut). */
  burstReady?(): void;
  /** Skeppet blir synligt under entrén efter banintrot (röstmeddelandet). Inte vid vanlig respawn. */
  entrance?(): void;
  /** Ett skott träffade något (en fiende eller bossens kropp): här kommer gnistorna. */
  hit?(theta: number, y: number, kind?: string, mode?: number): void;
  /** En jägare börjar ladda sitt spjutskott. */
  enemyCharge?(e: Enemy): void;
  shipKilled(s: Ship): void;
  /** Valfria: kristall upplockad, bossen dyker upp/träffas/dör, spelet slut. */
  crystal?(c: Crystal): void;
  bossSpawned?(b: Boss): void;
  bossArrived?(b: Boss): void;
  bossHit?(eye: boolean, b: Boss): void;
  bossBeam?(phase: 'warn' | 'fire'): void;
  bossDied?(b: Boss): void;
  gameOver?(): void;
  /** Skeppet dyker upp igen efter ett dödsfall (bara bild och ljud). */
  respawn?(s: Ship): void;
  /** Mätaren blev full: fills = hur många gånger den fyllts (2 = bossen). */
  weapon?(fills: number): void;
  /** Bana 1–2: mätaren blev full och rouletten har stannat på en belöning. */
  roulette?(reward: Reward): void;
  /** Perfect Cloak / Perfect Break Turn gav extra POWER (för ljud). */
  perfect?(amount: number): void;
  /** Den burna skölden tog en träff. */
  shieldBroke?(s: Ship): void;
  /** Bana 1:s manus: en stor våg varnas i förväg. */
  /** En poängsiffra: points = redan med multiplikatorn. 'sum' = en summa för alla kills från en bomb (visas vid skeppet). */
  scored?(points: number, combo: number, theta: number, y: number, kind: 'enemy' | 'boss' | 'sum'): void;
  l1Event?(name: 'alert' | 'heavy' | 'quiet' | 'warning'): void;
}

/** Närmar sig målvärdet mjukt. k = tröghet; oberoende av bildhastighet. */
function approach(v: number, target: number, k: number, dt: number): number {
  return v + (target - v) * (1 - Math.exp(-k * dt));
}

/** Skeppets rörelse med tröghet. Rent räknande, lätt att testa. */
export function stepShip(ship: Ship, input: Input, dt: number): void {
  let kx = input.moveX === 0 ? TUNING.brakeInertia : TUNING.accelInertia;
  let ky = input.moveY === 0 ? TUNING.brakeInertia : TUNING.accelInertia;
  if (ship.gfd) { // Gravity Flight Dynamics: samma maxfart, egna tröghetstal; omkastning (tryck mot färdriktningen) får ett eget, snabbare tal. Ingen fördröjning: bara k ändras.
    if (ship.gfdAlien) { kx = input.moveX === 0 ? TUNING.alnBrakeX : input.moveX * ship.velTheta < 0 ? TUNING.alnRevX : TUNING.alnAccX; ky = input.moveY === 0 ? TUNING.alnBrakeY : TUNING.alnAccY; }
    else { kx = input.moveX === 0 ? TUNING.gfdBrakeX : input.moveX * ship.velTheta < 0 ? TUNING.gfdRevX : TUNING.gfdAccX; ky = input.moveY === 0 ? TUNING.gfdBrakeY : TUNING.gfdAccY; }
  }
  const cf = 1 - CRYO_SLOW * ship.cryoF; // Cryo Pulse: bara målfarten skalas; trögheten (kx, ky) och styrresponsen är oförändrade
  ship.velTheta = approach(ship.velTheta, (input.moveX * TUNING.shipSpeedAngular * cf * ship.spdMul) / RADIUS, kx, dt);
  ship.velY = approach(ship.velY, input.moveY * TUNING.shipSpeedVertical * cf, ky, dt);
  // Lutningen styrs av vad spelaren trycker (W/S), inte av farten, så skeppet slutar luta direkt när man släpper.
  const k = TUNING.shipTiltSpeed;
  ship.pitch = approach(ship.pitch, input.moveY * (TUNING.shipPitch * Math.PI) / 180, k, dt);
  ship.roll = approach(ship.roll, input.moveY * (TUNING.shipBank * Math.PI) / 180, k, dt);
  ship.theta = wrapAngle(ship.theta + ship.velTheta * dt);
  if (ship.dodgeRest > 0) ship.dodgeRest -= dt;
  if (ship.slowRest > 0) ship.slowRest -= dt;
  if (input.dodge && ship.dodgeRest <= 0 && ship.dodgeLeft <= 0) {
    // full båge upp eller ner om du styr dit; flyger du rakt fram blir det ett litet lyft ur skottlinjen. Aldrig ovanför taket eller ner i husen.
    const dir = Math.sign(input.moveY);
    if (ship.cryoT > 0) { ship.cryoT = 0; ship.cryoImm = CRYO_IMM; ship.cryoF = 0; } // en faktiskt aktiverad Cloak eller Break Turn bryter en aktiv Cryo-effekt (immuniteten startar)
    ship.dodgeLeft = ship.cloak ? CLOAK_TIME : SWERVE_TIME; ship.dodgeRest = ship.cloak ? CLOAK_TIME + SWERVE_REST : SWERVE_REST;
    ship.dodgeFrom = ship.y;
    ship.judged = false;
    ship.dodgeFree = ship.cloak;
    ship.dodgePeak = ship.cloak ? ship.y : dir === 0 ? Math.min(Y_MAX, ship.y + SWERVE_LIFT) : dir > 0 ? Math.min(Y_MAX, ship.y + SWERVE_DISTANCE) : Math.max(Math.min(ship.y, Y_MIN), ship.y - SWERVE_DISTANCE);
  }
  input.dodge = false;
  if (ship.dodgeLeft > 0) { // en båge ur skottlinjen och tillbaka till samma höjd
    // i slow motion går väjningen fort i början och lugnt i slutet: planet är ur vägen innan skottet är framme
    const pace = ship.hurry && !ship.cloak ? 1.3 + 0.9 * Math.cos(Math.PI * (1 - ship.dodgeLeft / SWERVE_TIME)) : 1;
    ship.dodgeLeft = Math.max(0, ship.dodgeLeft - dt * pace);
    if (ship.dodgeFree) ship.y += ship.velY * dt;
    else ship.y = ship.dodgeFrom + (ship.dodgePeak - ship.dodgeFrom) * Math.sin(Math.PI * (1 - ship.dodgeLeft / SWERVE_TIME)) ** 2; // i takt med snurren: båda börjar och slutar mjukt
  } else ship.y += ship.velY * dt;
  if (ship.y < Y_FLOOR) { ship.y = Y_FLOOR; ship.velY = 0; }
  if (ship.y > Y_MAX) { ship.y = Y_MAX; ship.velY = 0; }
  // Skeppet vänder sig dit det skjuter (som i Resogun), annars dit det flyger.
  if (input.fire && input.fireDir) ship.facing = input.fireDir;
  else if (input.moveX !== 0) ship.facing = input.moveX > 0 ? 1 : -1;
}

export class Game {
  ship = new Ship();
  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  enemyBullets: EnemyBullet[] = [];
  time = 0;
  boss = new Boss();
  crystals: Crystal[] = [];
  lives = LIVES;
  /** play = spelet pågår, over = alla liv slut, won = bossen besegrad (bana 2 finns inte än). */
  state: 'play' | 'over' | 'won' = 'play';
  crystalPoints = 0;
  /** Poäng och kombo (score.ts). combo = multiplikatorn (x1–x8), comboT = tid kvar innan den nollställs. */
  /** Bana 1:s manus (runLevel1): vilka händelser som redan skett, om fienderna flyr (tyst före bossen) och stadens röda blink (0/1). */
  l1 = { alert: false, swarm: false, heavy: false, peak: false, quiet: false, warning: false, side: 1 as 1 | -1, timer: 0, n: 0 };
  l1Flee = false; cityAlert = 0;
  /** Bana 1 följer manuset (runLevel1). Sätts av main.ts i riktigt spel; testerna kör bana 1 utan manus som förut. */
  script1 = false;
  /** Wave Director (bana 1, riktigt spel): när den finns styr den vågorna i stället för det gamla antalsmålet (applyProductionConfig). Null i tester och arenor. */
  eliteOn = false; private eliteAlt = false;
  wd: WaveDirector | null = null; wdSeed: number | null = null;
  /** Sätts av renderaren: halva synliga bågen i radianer (entréer läggs utanför den). */
  viewArc: (() => number) | null = null;
  /** Testläge (?fiendetyp=): bara den här fiendetypen spawnar på bana 1, utan manus och boss; förstörda fiender återkommer. */
  isoKind: EnemyKind | null = null;
  setIsolated(kind: EnemyKind): void { this.isoKind = kind; this.isoList = null; this.script1 = false; this.reset(); }
  /** Mixed Enemy Test Arena (?enforcer=N&interceptor=N&gemini=N&hunter=N): exakt den här listan av typer på bana 1, utan manus och boss; förstörda fiender återkommer som samma typ. Bara ett utvecklingsverktyg. */
  isoList: EnemyKind[] | null = null;
  setMix(list: EnemyKind[]): void { if (list.length === 0) return; this.isoList = list; this.isoKind = list[0]; this.script1 = false; this.targetEnemies = list.length; this.reset(); }
  /** Bana 1:s boss rör sig med hjärnan (boss1movement.ts). Sätts av applyProductionConfig, som både main.ts och testerna använder. Av = den gamla fjäderrörelsen (moveBoss). */
  bossBrain = false;
  /** Bana 1:s filmiska entré (boss1entrance.ts): tillståndet, om den pågår, och att hjärnans första bild av skeppet ska komma ur entréns senast sedda läge (Phantom). contactSafe: ingen krockskada förrän du varit utanför bossen efter entrén. */
  readonly entr = new Boss1Entrance(); entranceOn = false; private handoverPending = false; contactSafeT = 0;
  /** Hyperspeed Ambush: bossen är oträffbar och ofarlig under hög fart (boss.ghost) och, om den landar medan du står i dess träffyta, tills du lämnat den (högst AMBUSH_GRACE s). */
  private ambushGraceT = 0; private ambushWasGhost = false;
  private readonly pullOut: PullOut = { vx: 0, vy: 0 };
  get bossGhost(): boolean { return this.boss.ghost || this.ambushGraceT > 0; }
  /** Krockskyddet efter entrén (högst CONTACT_SAFE_TIME s, och det slutar när du lämnat bossen). */
  get contactSafe(): boolean { return this.contactSafeT > 0; }
  private readonly entrObs: EntranceObs = { theta: 0, y: 0, facing: 1, vel: 0, visible: true, yLo: 0, yHi: 0 };
  readonly brain = new Boss1Brain();
  /** Fast frö för hjärnan (test). null = slumpas vid varje boss. */
  bossSeed: number | null = null;
  private readonly brainObs: Observation = { theta: 0, y: 0, velTheta: 0, velY: 0, facing: 1, alive: true, visible: true, yLo: 0, yHi: 0, rx: 0, ry: 0 };
  bombSum = 0; bombSumT = 0; // poäng från en bomb samlas ihop till en summa
  score = 0; combo = 1; comboT = 0; bestCombo = 1; kills = 0; runTime = 0;
  /** Antal fulla mätare. */
  fills = 0;
  bossDone = false;
  bombs = BOMBS;
  /** Rouletten (bana 1–2, full POWER-mätare): t = sekunder sedan den började snurra (-1 = ingen), reward = vad den stannar på. Belöningen gäller direkt; snurran är bara för ögat. */
  roulette = { t: -1, reward: 'bomb' as Reward, stopped: false, bonus: 0 };
  /** WEAPON UP: sekunder kvar. */
  weaponT = 0;
  endlessBombs = false; // ?bomber: bomberna tar aldrig slut, bara för test
  /** Bombens chockvåg: var den startade och hur länge den vuxit. */
  wave = { active: false, t: 0, theta: 0, y: 0, hitBoss: false };
  /** ?plasma: Phantoms bomb är en plasma storm i stället för chockvågen (test). strikes = blixtarna som syns, chains = kedjornas nuvarande ände. */
  plasma = false;
  plasmaStorm = {
    active: false, t: 0, tick: 0, hitBoss: false,
    strikes: [] as { a: { theta: number; y: number }; b: { theta: number; y: number }; age: number }[],
    chains: [] as { theta: number; y: number; hops: number }[],
    struck: new Set<object>(),
  };
  /** Skepp 2 (?skepp=2): bomben som Klinga, och railgun på väja-knappen (Shift/LT) i stället för roll och slow motion. */
  skepp2 = false;
  /** Mark II dev-only: Gravity Flight Dynamics tillåten (sätts av main.ts). */
  gravityFlight = false;
  /** Nosspetsens höjd under skeppets mitt (andel av längden): skott och mynningsflamma startar där. Sätts av skeppsvalet. */
  noseDrop = NOSE_DROP;
  /** Phantom: överdrift på V/X (kort tid med mycket högre eldhastighet, laddar om sig själv). */
  burst = false;
  burstT = 0; // kvarvarande tid av överdriften
  /** Phantoms horisontella maxfart under Overdrive, gånger (1,2 = 19,2 u/s; 1 = ingen ökning, för jämförelse i test). Vertikal fart, eldhastighet, skada, varaktighet och vila påverkas inte. */
  odSpeed = 1.2;
  burstCool = 0; // kvarvarande laddtid
  cloakPending = false; // en använd Cloak väntar på att laddas (för röstmeddelandet)
  /** Railgun: laddning (s), om knappen hålls in, och strålen som syns (fireT = sekunder sedan skottet, -1 = ingen). */
  rail = { charge: 0, charging: false, fireT: -1, theta: 0, y: 0, dir: 1 as 1 | -1, power: 1, left: 0 };
  /** Chockvågen: om den växer, hur länge, var den är och vilan (cooldown) tills nästa. Har ingen knapp just nu (väntar på beslut). */
  pulse = { active: false, t: 0, theta: 0, y: 0, rest: 0 };

  constructor(public targetEnemies: number, public invincible: boolean, public shipDef: ShipDef = getShip(DEFAULT_SHIP)) {
    for (let i = 0; i < MAX_ENEMIES; i++) {
      const e = new Enemy();
      e.kind = ENEMY_KINDS[i % ENEMY_KINDS.length]; // blandar typerna jämnt
      e.role = Math.floor(i / ENEMY_KINDS.length) % 3; // och uppgifterna
      e.cid = i;
      this.enemies.push(e);
    }
    for (let i = 0; i < MAX_ENEMY_BULLETS; i++) this.enemyBullets.push(new EnemyBullet());
    for (let i = 0; i < MAX_BULLETS; i++) this.bullets.push(new Bullet());
    for (let i = 0; i < MAX_CRYSTALS; i++) this.crystals.push(new Crystal());
    this.reset();
  }

  level = 1;
  /** 1 = vanlig fart. Mindre i slow motion: då går allt segt utom din eld, som håller full fart. */
  timeScale = 1;
  /** Hypershift (dev-provläge, slås på av main.ts; av = spelet är exakt som förut). Ett enda tillstånd för förmåga, HUD, grafik och röster: hyperT = aktiv tid kvar, hyperCool = uppladdning kvar, hyperK = fiendernas tidsfaktor (1 = normal). */
  hyperOn = false; hyperAsk = false; hyperT = 0; hyperCool = 0; hyperK = 1;
  private eLag = 0; // hur långt fiendernas klocka ligger efter spelets (växer bara medan Hypershift bromsar)

  /**
   * Banintrot: i så här många sekunder finns inga fiender (inte heller turordningar eller jägare). När tiden är slut placeras de
   * som vid banstart. Skeppet och banan kör som vanligt under tiden.
   */
  introHold = 0;
  entryGo = false; // uppdragsintrot: skeppets entré får köra (och skeppet syns) trots att banintrot (introHold) fortfarande håller fiender och styrning låsta
  /** Sekunder tills skeppet är synligt i entrén och rösten spelas; 0 = inget väntar. */
  voiceEntryT = 0;
  private heldTarget = 0;
  holdIntro(seconds: number): void {
    if (this.introHold <= 0) this.heldTarget = this.targetEnemies;
    this.introHold = seconds; this.targetEnemies = 0;
    for (const e of this.enemies) e.alive = false;
  }

  /** Börjar om på en bana: tre liv, tom mätare, vanliga skott. */
  startLevel(level: number): void {
    this.level = level; this.voiceEntryT = 0;
    this.hyperAsk = false; this.hyperT = 0; this.hyperCool = 0; this.hyperK = 1; // Hypershift börjar om vid ny bana och omstart
    if (level === 1 || this.state === 'over') this.firstFillDone = false; // ny spelomgång (bana 1 eller efter game over): den snabba första belöningen gäller igen, annars bara en gång
    this.state = 'play'; this.lives = LIVES; this.fills = 0; this.bombs = BOMBS; this.rail.left = Math.max(0, Math.round(TUNING.railCount)); this.crystalPoints = 0; this.bossDone = false;
    this.boss.active = false; this.boss.beam = 'off';
    this.stageTime = 0; this.fleetCount = 0; // bana 2:s manus börjar om
    this.score = 0; this.combo = 1; this.comboT = 0; this.bestCombo = 1; this.kills = 0; this.runTime = 0; this.bombSum = 0; this.bombSumT = 0; this.perfectCount = 0;
    this.roulette.t = -1; this.roulette.stopped = false; this.roulette.bonus = 0; this.weaponT = 0; this.bag.length = 0; this.lastReward = null;
    this.wd?.reset(this.wdSeed ?? ((Math.random() * 4294967296) >>> 0));
    this.l1 = { alert: false, swarm: false, heavy: false, peak: false, quiet: false, warning: false, side: 1, timer: 0, n: 0 }; this.l1Flee = false; this.cityAlert = 0;
    for (const c of this.crystals) c.alive = false;
    this.reset();
  }

  /** Startläge: skeppet i mitten, fiender utspridda över resten av cylindern. */
  reset(shield = 0): void { // skölden får man bara när man dykt upp igen efter att ha dött
    this.coord.reset(); this.tac.reset();
    const s = this.ship;
    s.theta = this.boss.active ? wrapAngle(this.boss.theta - 0.7) : 0; // under bosskampen dyker du upp en bit från bossen
    s.y = (Y_MIN + Y_MAX) / 2; s.velTheta = 0; s.velY = 0; s.facing = 1;
    s.fireCooldown = 0; s.alive = true; s.respawnTimer = 0; s.pitch = 0; s.roll = 0; s.shield = shield; s.carried = false; s.grace = 0; s.arrive = 0; s.turning = 0; s.dodgeLeft = 0; s.dodgeRest = 0; s.slowRest = 0; s.cryoT = 0; s.cryoImm = 0; s.cryoF = 0;
    for (const b of this.bullets) b.alive = false;
    for (const b of this.enemyBullets) b.alive = false;
    this.wave.active = false;
    this.burstT = 0; this.burstCool = 0; this.cloakPending = false; this.ship.spdMul = 1;
    this.rail.charging = false; this.rail.charge = 0; this.rail.fireT = -1; this.pulse.active = false; this.pulse.rest = 0;
    this.hunterPause = 2;
    this.fleetPause = 8;
    this.brain.forgetShip(); // skeppet har flyttats: bossens bild av det är inte längre giltig
    this.placeLevelEnemies();
  }

  /**
   * Placerar banans fiender (och startar turordningar och jägare enligt banan). Anropas av reset() och när banintrot är slut.
   */
  private placeLevelEnemies(): void {
    // inga vanliga fiender under bosskampen; bana 2 har bara jägare
    this.l3Step = L3_ORDER.length - 1; this.l3Timer = TUNING.level3Pause; this.l3Busy = false; // bana 3:s turordning börjar om (med en paus)
    if (this.level === 3) this.enemies.forEach((e, i) => { if (i < MOON_MAX) e.kind = 'halvmane'; else if (i < MOON_MAX + TEFAT_MAX) e.kind = 'tefat'; });
    this.l4Step = L4_ORDER.length - 1; this.l4Timer = 2; this.l4Busy = false; this.l4Round = -1; // bana 4:s vågor börjar om (varv 0 räknas när första vågen kommer) (med en kort paus)
    const n = this.boss.active || (this.level === 1 && this.script1) || this.level === 3 || this.level === 4 ? 0 : Math.min(this.targetEnemies, this.level === 2 ? Math.round(TUNING.hunterCount) : this.level === 4 ? L4_FIGHTERS + L4_UFOS.length : MAX_ENEMIES); // bana 4: 6 nya fiender och 3 UFO:n
    // bana 4: först tre UFO:n (skold, tvilling, fat), sedan de nya fienderna (typen spets: snabba skyttar, ritas som fiende4)
    this.enemies.forEach((e, i) => { e.kind = this.isoList && this.level === 1 ? (this.isoList[i] ?? this.isoList[0]) : this.isoKind && this.level === 1 ? this.isoKind : this.homingMissiles && this.level === 1 ? 'skold' : this.level === 2 ? 'jagare' : this.level === 4 ? (i < L4_UFOS.length ? L4_UFOS[i] : i > L4_HUNTER && i <= L4_HUNTER + L4_DRONES ? 'dronare' : 'spets') : ENEMY_KINDS[i % ENEMY_KINDS.length]; });
    // Var och en får en egen plats någonstans runt cylindern (utom närmast skeppet), inte i grupper.
    this.enemies.forEach((e) => { e.alive = false; });
    for (let i = 0; i < n; i++) this.placeEnemy(this.enemies[i], 0.9 + Math.random() * (Math.PI * 2 - 1.8));
    // bana 4: en jägare (efter de andra), som väntar utom bild och släpps in då och då, som på bana 2
    if (this.level === 4 && this.targetEnemies > 0) {
      const h = this.enemies[L4_FIGHTERS + L4_UFOS.length];
      h.kind = 'jagare';
      this.placeEnemy(h, 0.9 + Math.random() * (Math.PI * 2 - 1.8));
    }
    // bana 3: en enda jägare (efter halvmånarnas och tefatens platser). Den väntar utom bild, anfaller och kommer tillbaka när den skjutits ner.
    if (this.level === 3 && !this.boss.active && this.targetEnemies > 0) {
      const h = this.enemies[MOON_MAX + TEFAT_MAX];
      h.kind = 'jagare';
      this.placeEnemy(h, 0.9 + Math.random() * (Math.PI * 2 - 1.8));
    }
  }

  private placeEnemy(e: Enemy, theta: number): void {
    e.theta = wrapAngle(theta);
    e.y = Y_MIN + Math.random() * (Y_MAX - Y_MIN);
    e.velTheta = 0; e.velY = 0;
    e.phase = Math.random() * 6.28;
    e.speedMul = 0.5 + Math.random() * 0.8;
    e.orbit = (Math.random() < 0.5 ? -1 : 1) * (0.15 + Math.random() * 0.8);
    e.wander = 0.5 + Math.random() * 1.2;
    e.dir = angleDiff(this.ship.theta, e.theta) >= 0 ? 1 : -1; // trianglar startar i riktning mot spelaren
    e.flipTimer = 4 + Math.random() * 6;
    e.fireTimer = Math.random() * TUNING.enemyFireInterval;
    e.burst = 0; e.warnUntil = 0; e.shots = 0; e.nextShot = 0;
    e.elite = false;
    if (this.eliteOn && this.level === 1 && e.kind === 'skold' && !this.homingMissiles) { // Elite ersätter en vanlig Enforcer (antalet fiender ändras inte)
      let n = 0; for (const o of this.enemies) if (o !== e && o.alive && o.elite) n++;
      if (n < ELITE_MAX && (!this.script1 || (this.stageTime >= ELITE_FROM && (this.eliteAlt = !this.eliteAlt)))) e.elite = true;
    }
    e.hp = this.level === 1 && (e.kind === 'skold' || e.kind === 'fat') ? (e.elite ? ELITE_HP : ARMOR_HP) : 0; // full tålighet vid ny placering och respawn
    e.guard = null;
    e.charge = 0; e.flee = 0; e.fired = false;
    e.entryT = 0;
    e.waiting = e.kind === 'jagare';
    if (e.waiting) this.hunterPause = Math.max(this.hunterPause, HUNTER_PAUSE);
    e.alive = true;
  }

  private killEnemy(e: Enemy, hooks: Hooks, byBomb = false): void {
    e.alive = false;
    this.kills++;
    if (this.comboT > 0) this.combo = Math.min(COMBO_MAX, this.combo + 1); // en kill till inom luckan: multiplikatorn höjs
    this.comboT = TUNING.comboWindow; this.bestCombo = Math.max(this.bestCombo, this.combo);
    const pts = ENEMY_SCORE[e.kind] * this.combo;
    this.score += pts;
    if (byBomb) { this.bombSum += pts; this.bombSumT = 0.45; } else hooks.scored?.(pts, this.combo, e.theta, e.y, 'enemy');
    hooks.enemyKilled(e, byBomb);
    if (e.kind === 'halvmane' || e.kind === 'tefat') { if (!byBomb) this.dropCrystal(e); return; } // nya kommer med nästa tur
    if (e.kind === 'krigsskepp') { if (!byBomb) this.dropCrystal(e); return; } // nya kommer med nästa formation
    if (this.boss.active) return; // under bosskampen kommer inga nya fiender
    if (!byBomb) this.dropCrystal(e); // bomben är en räddning, inte ett sätt att fylla mätaren
    if (this.level === 1 && this.script1) return; // bana 1: manuset (runLevel1) bestämmer när nya fiender kommer
    if (this.level === 2 && e.kind === 'skold') return; // bana 2: skytten kommer tillbaka enligt manuset, inte direkt
    if (this.level === 4 && e.kind !== 'jagare') return; // bana 4: nya kommer med nästa våg (jägaren väntar på sin tur)
    // Håll antalet uppe: en ny fiende dyker upp någonstans en bit från spelaren, på slumpmässig sida.
    this.placeEnemy(e, this.ship.theta + (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 2.2));
  }

  /** Kristallvärdet bestäms när fienden besegras (combo efter den här killen). Standard: crystalValue för alla. */
  crystalValueFor(kind: EnemyKind): number {
    let v = TUNING.crystalDiff > 0 ? CRYSTAL_BY_KIND[kind] ?? TUNING.crystalValue : TUNING.crystalValue;
    if (TUNING.skillBonus > 0) for (const [min, mul] of SKILL_BONUS) if (this.combo >= min) { v = Math.round(v * mul); break; }
    return v;
  }

  /** Varje fiende du skjuter ner släpper en lysande kristall. */
  private dropCrystal(e: Enemy): void {
    const c = this.crystals.find((x) => !x.alive);
    if (!c) return;
    c.alive = true; c.theta = e.theta; c.y = e.y; c.life = TUNING.crystalLife; c.value = this.crystalValueFor(e.kind);
    c.velTheta = ((Math.random() - 0.5) * 3) / RADIUS; c.velY = 1 + Math.random() * 2;
  }

  /**
   * Bossen flyger som en smart motståndare: den jagar dig och håller ett lagom avstånd (så du inte kan stå långt bort och
   * skjuta), slingrar lugnt upp och ner och styr mot din höjd. Allt sker med fart och tröghet (fjäder och dämpning), så
   * rörelsen blir mjuk. Ser den ett skott komma kastar den sig ur vägen med en knuff i farten och glider sedan vidare.
   */
  /** Bana 1:s boss: hjärnan (boss1movement.ts). Den får bara se det en människa ser, inte dina knapptryckningar. */
  // --- Cloak och fienders mållåsning: medan Phantom är osynlig får ingen AI läsa det verkliga läget. Varje AI (seed = e.phase) söker individuellt kring det SENAST SEDDA läget (frysta håll, ingen fart efter ca 0,35 s) och återupptäcker dig efter en egen reaktionstid.
  /** Heavy Plasma Bolt: hur många Enforcers som laddar just nu / lever (föregående bildruta), samt senaste avfyrningen. */
  enfAtt = 0; enfAttNext = 0; enfAlive = 0; enfAliveNext = 0; private enfLastRelease = -9;
  /** Interceptor: antal anfall (Setup eller Strike) förra bildrutan, och när det senaste anfallet började (max 2, minst 1,2 s emellan). */
  /** Alien Tactical Coordinator fas A: gemensamma attackreservationer och projektillast (se coordinator.ts). */
  coord = new Coordinator(MAX_ENEMIES);
  /** Fas B: gemensam bild av spelarens uppfattade rörelse och låsta positioner (se coordinator.ts, Tactics). */
  tac = new Tactics(MAX_ENEMIES);
  hunAtt = 0; hunAttNext = 0; private hunLastStart = -9; /** Sätts av renderaren: syns en punkt på banan i bild (för Hunters synliga förvarning)? Null i tester och utan renderare. */ onScreen: ((theta: number) => boolean) | null = null; hunChg = 0; hunChgNext = 0; hunLive = 0; private hunLastFire = -9; cryoChg = 0; cryoChgNext = 0; cryoLive = 0; private cryoLastFire = -9; gemAtt = 0; gemAttNext = 0; private gemLastStart = -9; intAtt = 0; intAttNext = 0; private intLastStart = -9; private intBurstLast = -9;
  private aiSeen = { theta: 0, y: 0, velTheta: 0, velY: 0, facing: 1 as 1 | -1 };
  private aiCloaked = false; private aiCloakT = 0; private aiReveal = Infinity; private aiHad = false;
  private aiOut: Perceived = { alive: true, theta: 0, y: 0, velTheta: 0, velY: 0, facing: 1 };
  /** Körs en gång per tick, före all AI. Phantom osynlig = ship.cloak && dodgeLeft > 0. */
  /** Hypershift: tillståndet stegas i verklig tid (annan slow motion förlänger det inte). Bossar är opåverkade: under bosskamp är fiendernas tidsfaktor 1. */
  private hyperTick(rt: number, hooks: Hooks): void {
    const ship = this.ship;
    if (this.hyperAsk) { this.hyperAsk = false; if (this.state === 'play' && ship.alive && ship.arrive <= 0 && this.introHold <= 0 && this.hyperT <= 0 && this.hyperCool <= 0 && !this.boss.active /* under bosskamp har Hypershift ingen effekt ännu: aktiveringen nekas och ingenting förbrukas */) { this.hyperT = HYPER_TIME; hooks.hypershift?.('on'); } } // ingen återaktivering under aktiv fas eller uppladdning
    else if (this.hyperT > 0) { this.hyperT -= rt; if (this.hyperT <= 0 || !ship.alive) { this.hyperT = 0; this.hyperCool = HYPER_COOL; hooks.hypershift?.('off'); } } // slut (eller död): uppladdningen börjar
    else if (this.hyperCool > 0) { this.hyperCool -= rt; if (this.hyperCool <= 0) { this.hyperCool = 0; hooks.hypershift?.('ready'); } }
    const want = this.hyperT > 0 && !this.boss.active ? HYPER_SLOW : 1;
    this.hyperK += (want - this.hyperK) * (1 - Math.exp(-rt * (want < this.hyperK ? 12 : 4))); // snabbt in, mjuk återgång (inga ryck)
    if (Math.abs(want - this.hyperK) < 0.003) this.hyperK = want;
  }
  private aiTick(dt: number): void {
    const s = this.ship, on = s.alive && s.cloak && s.dodgeLeft > 0;
    if (on) {
      if (!this.aiCloaked) { this.aiCloakT = 0; this.aiReveal = Infinity; } // osynligheten börjar: det senast sedda läget ligger kvar i aiSeen
      this.aiCloakT += dt; this.aiHad = true;
    } else {
      if (this.aiCloaked) this.aiReveal = 0; else if (this.aiReveal < 99) this.aiReveal += dt;
      if (this.aiReveal > 90) { const q = this.aiSeen; q.theta = s.theta; q.y = s.y; q.velTheta = s.velTheta; q.velY = s.velY; q.facing = s.facing; } // synlig och återupptäckt: den vanliga bilden uppdateras (under väntan på reaktionen ligger den kvar)
    }
    this.aiCloaked = on;
  }
  private static hash(n: number, k: number): number { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }
  /** Individens egen reaktionstid, 0,4–1,2 s efter att du syns igen. */
  private static aiReact(seed: number): number { return 0.4 + 0.8 * Game.hash(seed, 1); }
  /** Har individen ännu inte återupptäckt dig? Sant under Stealth och under dess egen reaktionstid efteråt (samma gräns som perceive()); beror inte på din fart. */
  private aiUnseen(seed: number): boolean { return this.aiCloaked || (this.aiHad && this.aiReveal < Game.aiReact(seed)); }
  /** Målet så som AI:n med seed 'seed' uppfattar det. Synlig: exakt det verkliga skeppet. */
  perceive(seed: number): Perceived {
    const s = this.ship, o = this.aiOut;
    o.alive = s.alive;
    if (!this.aiHad || (!this.aiCloaked && this.aiReveal > 90)) { o.theta = s.theta; o.y = s.y; o.velTheta = s.velTheta; o.velY = s.velY; o.facing = s.facing; return o; }
    const h = Game.hash;
    const react = Game.aiReact(seed); // egen reaktionstid, 0,4–1,2 s efter att du syns igen
    const aw = this.aiCloaked ? 0 : Math.min(1, Math.max(0, (this.aiReveal - react) / 0.6));
    if (aw >= 1) { o.theta = s.theta; o.y = s.y; o.velTheta = s.velTheta; o.velY = s.velY; o.facing = s.facing; return o; }
    const q = this.aiSeen, t = this.aiCloakT + (this.aiCloaked ? 0 : Math.min(this.aiReveal, 99));
    const ramp = Math.min(1, t / 0.8), w = 0.5 + 0.6 * h(seed, 2), ph = h(seed, 3) * 6.283, ph2 = h(seed, 4) * 6.283;
    const ax = (5 + 5 * h(seed, 5)) / RADIUS, ay = 1 + 1.5 * h(seed, 6);
    const tc = Math.min(t, 6), ext = 0.35 * (1 - Math.exp(-tc / 0.35)); // senast sedda farten klingar av
    const st = q.theta + q.velTheta * ext + ax * ramp * Math.sin(t * w + ph);
    const sy = Math.min(Y_MAX, Math.max(Y_MIN, q.y + q.velY * ext + ay * ramp * Math.sin(t * w * 1.3 + ph2)));
    if (aw <= 0) { o.theta = wrapAngle(st); o.y = sy; o.velTheta = 0; o.velY = 0; o.facing = q.facing; return o; }
    const k = aw * aw * (3 - 2 * aw); // mjuk övergång till verkligheten, först efter att osynligheten tagit slut
    o.theta = wrapAngle(st + angleDiff(s.theta, st) * k); o.y = sy + (s.y - sy) * k; o.velTheta = s.velTheta * k; o.velY = s.velY * k; o.facing = aw > 0.5 ? s.facing : q.facing;
    return o;
  }

  private fillEntrObs(ry: number): EntranceObs {
    const s = this.ship, o = this.entrObs;
    o.theta = s.theta; o.y = s.y; o.facing = s.facing; o.vel = s.velTheta * RADIUS; o.visible = s.alive && !(s.cloak && s.dodgeLeft > 0); o.yLo = Y_MIN + ry; o.yHi = Y_MAX - ry;
    return o;
  }

  /** Tractor Beam (boss1tractor.ts): dragkraften läggs som extra läge ovanpå din egen styrning (skeppets fart och tröghet är orörda), så du kan alltid flyga loss. Ingen dragning medan du väjer/är osynlig. */
  /** Repulsor Wave: knuffen. En enda mjuk förflyttning (ingen fart att styra bort, ingen teleportering) i det ögonblick den synliga fronten (samma radiefunktion) når skeppet. */
  private push = { active: false, t: 0, s: 0, nx: 1, ny: 0, done: 0, hit: false };
  private readonly pushTmp = { s: 0, nx: 1, ny: 0 };
  private repulsorPush(dt: number): void {
    const b = this.boss, ship = this.ship, p = this.push;
    const waving = b.active && b.repulsor && b.repulsorPhase === RP_WAVE;
    if (!waving) p.hit = false; // nästa våg får träffa igen
    const immune = ship.dodgeLeft > 0 || ship.arrive > 0 || !ship.alive; // väjningen (och Phantoms osynlighet under den) påverkas aldrig
    if (waving && !p.hit) {
      const dx = angleDiff(ship.theta, b.theta) * RADIUS, dy = ship.y - b.y, D = Math.hypot(dx, dy), range = TUNING.boss1RepulsorRange;
      if (D < range && repulsorRadius(b.repulsorT, range) >= D) {
        p.hit = true; // en våg träffar högst en gång
        if (!immune) { const q = repulsorPush(dx, dy, range, TUNING.boss1RepulsorForce, this.pushTmp, dx >= 0 ? 1 : -1); p.active = q.s > 0; p.t = 0; p.done = 0; p.s = q.s; p.nx = q.nx; p.ny = q.ny; }
      }
    }
    if (!p.active) return;
    if (immune) { p.active = false; return; }
    p.t += dt; const prog = pushProgress(p.t / REPULSOR_PUSH_T), step = p.s * (prog - p.done); p.done = prog;
    if (p.t >= REPULSOR_PUSH_T) p.active = false;
    ship.theta = wrapAngle(ship.theta + (p.nx * step) / RADIUS);
    const dyp = p.ny * step, floor = Math.max(Y_MIN, crashY() + REPULSOR_ROOF_MARGIN); // knuffen trycker aldrig ned under den vanliga flyghöjden över taken (en redan lägre höjd lämnas orörd), och stannar under taket
    ship.y = dyp < 0 ? Math.max(ship.y + dyp, Math.min(ship.y, floor)) : Math.min(Y_MAX, ship.y + dyp);
  }

  private tractorPull(dt: number): void {
    const b = this.boss, ship = this.ship;
    if (!b.active || b.tractorPull <= 0 || ship.dodgeLeft > 0 || ship.arrive > 0) return;
    const h = b.y - bossShape().ry - ship.y, dx = angleDiff(ship.theta, b.theta) * RADIUS;
    const p = pullVelocity(dx, h, b.tractorPull * TUNING.boss1TractorPull, TUNING.shipSpeedAngular, TUNING.shipSpeedVertical, this.pullOut, b.tractorStrong);
    if (p.vx === 0 && p.vy === 0) return;
    ship.theta = wrapAngle(ship.theta + (p.vx * dt) / RADIUS);
    ship.y = Math.min(Y_MAX, ship.y + p.vy * dt);
    if (b.tractorStrong && b.tractorPhase === TR_BEAM && b.tractorT < TRACTOR_GRIP_T) { const f = Math.exp(-TRACTOR_GRIP_D * dt); ship.velTheta *= f; ship.velY *= f; } // greppet: strålen tar skeppets rörelsemängd (motanfallet)
  }

  private moveBoss1(dt: number): void {
    const b = this.boss, ship = this.ship, sh = bossShape(), o = this.brainObs;
    b.swayT += dt;
    o.theta = ship.theta; o.y = ship.y; o.velTheta = ship.velTheta; o.velY = ship.velY; o.facing = ship.facing;
    o.alive = ship.alive; o.visible = !(ship.cloak && ship.dodgeLeft > 0); // Phantom är osynlig medan väjningen pågår
    if (this.handoverPending) { // första steget efter entrén: är du osynlig får hjärnan bara det läge entrén senast såg, aldrig det verkliga
      this.handoverPending = false;
      if (!o.visible) { const seen = this.entr.lastSeen; o.theta = seen.theta; o.y = seen.y; o.velTheta = 0; o.velY = 0; o.facing = this.entr.seenFacing as 1 | -1; o.visible = true; }
    }
    o.yLo = Y_MIN + sh.ry; o.yHi = Y_MAX - sh.ry; o.rx = sh.rx; o.ry = sh.ry;
    this.brain.step(dt, dt / this.timeScale, b, o, this.bullets);
    if (b.comboWatch) { let n = 0; for (const x of this.enemyBullets) if (x.alive && x.kind === 'burst' && Math.abs(angleDiff(x.theta, ship.theta)) * RADIUS < 24) n++; b.burstNear = n; } else b.burstNear = 0; // en uppföljning väntar: räkna Burst-projektilerna nära dig
    if (b.burstN > 0) { // Plasma Burst: skotten som brain avfyrade den här tick:en går in i den vanliga skottpoolen (högst BURST_MAX_LIVE levande)
      let live = 0; for (const x of this.enemyBullets) if (x.alive && x.kind === 'burst') live++;
      for (let i = 0; i < b.burstN && live < BURST_MAX_LIVE; i++, live++) { const k = i * 5, nb = this.spawnEnemyBullet('burst', b.burstOut[k], b.burstOut[k + 1], b.burstOut[k + 2], b.burstOut[k + 3], BURST_LIFE); if (nb) nb.tint = b.burstOut[k + 4]; }
      b.burstN = 0;
    }
  }

  private moveBoss(dt: number): void {
    const b = this.boss, ship = this.perceive(7), sh = bossShape();
    const rage = b.rage;
    b.swayT += dt * (rage ? 1.6 : 1);
    // Önskat läge: en bit framför skeppet (det håll det tittar åt, så du kan skjuta på bossen), och en höjd mellan mitten och din.
    const wantDx = angleDiff(ship.theta + ship.facing * 0.32, b.theta) * RADIUS; // mot önskad plats, i enheter
    const lo = Y_MIN + sh.ry, hi = Y_MAX - sh.ry;
    const wantY = Math.min(hi, Math.max(lo, BOSS_BASE_Y + (ship.y - BOSS_BASE_Y) * 0.4 + Math.sin(b.swayT * 0.55) * 2));
    const k = rage ? 2.2 : 1.4, c = rage ? 2.8 : 2.2; // fjäder och dämpning
    const maxV = rage ? 15 : 11;
    b.velT += (k * wantDx - c * b.velT) * dt;
    b.velY += (k * 1.6 * (wantY - b.y) - c * b.velY) * dt;
    b.velT = Math.max(-maxV, Math.min(maxV, b.velT));
    b.velY = Math.max(-maxV * 0.7, Math.min(maxV * 0.7, b.velY));
    this.dodgeBoss(dt);
    b.theta = wrapAngle(b.theta + (b.velT * dt) / RADIUS);
    b.y = Math.min(hi, Math.max(lo, b.y + b.velY * dt));
  }

  /**
   * Bossen bryter upp ur sanden på en plats du inte kan räkna ut: framför dig eller bakom dig, nära eller långt bort, högt eller lågt.
   * Sällan samma håll två gånger i rad, och varje gång olika lång tid till nästa nedgrävning.
   */
  private surface(): void {
    const bs = this.boss, sh = bossShape(), ship = this.perceive(7);
    let side: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
    if (side === bs.lastSide && Math.random() < 0.7) side = side === 1 ? -1 : 1;
    bs.lastSide = side;
    bs.theta = wrapAngle(ship.theta + side * ship.facing * (0.28 + Math.random() * 0.4));
    bs.y = Math.min(Y_MAX - sh.ry, Math.max(Y_MIN + sh.ry, BOSS_BASE_Y + (Math.random() - 0.5) * 7));
    bs.burrow = false; bs.burrowT = 0; bs.enter = ENTER_TIME;
    bs.nextBurrow = BURROW_EVERY * (0.6 + Math.random() * 0.8);
  }

  /** Ser bossen ett av dina skott komma kastar den sig upp eller ner, men inte alltid och med vila efteråt. */
  private dodgeBoss(dt: number): void {
    const b = this.boss, sh = bossShape();
    if (b.dodgeRest > 0) b.dodgeRest -= dt;
    if (TUNING.bossDodge <= 0 || b.dodgeRest > 0) return;
    for (const bu of this.bullets) {
      if (!bu.alive) continue;
      const ahead = angleDiff(b.theta, bu.theta) * RADIUS * Math.sign(bu.velTheta); // positivt = bossen ligger framför skottet
      const speed = Math.abs(bu.velTheta) * RADIUS;
      if (ahead < 2 || ahead > speed * DODGE_SEE) continue;
      const dy = b.y - bu.y;
      if (Math.abs(dy) > sh.ry + 0.8) continue; // skottet skulle ändå missa
      b.dodgeRest = b.rage ? 1.0 : 1.6;
      if (Math.random() >= TUNING.bossDodge) return;
      let dir = dy >= 0 ? 1 : -1; // bort från skottet
      if (b.y + dir * sh.ry * 1.5 > Y_MAX - sh.ry) dir = -1; else if (b.y + dir * sh.ry * 1.5 < Y_MIN + sh.ry) dir = 1;
      b.velY = dir * (b.rage ? 9 : 7); // en knuff: fjädern drar den tillbaka mjukt
      return;
    }
  }

  /**
   * Bossens attacker. Var 5:e sekund kommer en ring av små skott från bossen som växer medan de flyger ut.
   * Ögats laser är avstängd (bossLaserEvery = 0), men går att slå på i ?debug.
   */
  private updateBossAttacks(dt: number, hooks: Hooks): void {
    if (this.level === 2) { this.stingBoss(dt, hooks); return; } // bana 2:s boss har sitt eget skott
    if (this.level === 3) this.plasmaSpiral(dt, hooks); // bana 3:s boss: plasmaspiral i stället för skottring (och stråle om den är på i panelen)
    const b = this.boss, sh = bossShape(), ship = this.perceive(7);
    const dir = angleDiff(ship.theta, b.theta) >= 0 ? 1 : -1;
    if (this.level !== 1 && !b.ambush && !b.tractor) b.ringTimer -= dt; // Hyperspeed Ambush: inga samtidiga attacker, ringen väntar tills manövern och återhämtningen är över. Bana 1:s tefat har ingen skottring längre.
    if (this.level !== 1 && b.ringTimer <= 0) {
      b.ringTimer += TUNING.bossRingEvery * (b.rage ? 0.6 : 1); // arg boss skjuter oftare
      // En rund ring som förut (skotten vidgas lika åt alla håll), men ringens mitt skjuts mot dit du är just nu.
      const sp = TUNING.enemyBulletSpeed;
      const dx = angleDiff(ship.theta, b.theta) * RADIUS, dy = ship.y - b.y, len = Math.hypot(dx, dy) || 1;
      // Ringens mitt färdas mot dig, fortare än ringen vidgas (så ingen kula går bakåt), och får med sig bossens egen fart
      // framåt, annars flyger bossen förbi sina skott när den jagar dig.
      const chase = Math.max(0, (b.velT * dx + b.velY * dy) / len);
      const forward = sp * 0.9 + chase;
      const bx = (dx / len) * forward, by = (dy / len) * forward;
      const a0 = Math.random() * Math.PI * 2, spread = sp * 0.8; // ringens vidgning, som innan
      const eyeTheta = wrapAngle(b.theta + (dir * sh.eyeDx) / RADIUS), eyeY = b.y + sh.eyeDy;
      // de första platserna lämnas tomma: en lucka att slinka igenom, på en ny plats varje gång
      for (let i = Math.round(TUNING.bossRingGap); i < RING_COUNT; i++) {
        const a = a0 + (i / RING_COUNT) * Math.PI * 2;
        this.spawnEnemyBullet('boll', eyeTheta, eyeY, bx + Math.cos(a) * spread, by + Math.sin(a) * spread, 6);
      }
      hooks.enemyShot('boll');
    }
    if (!b.ambush && !b.tractor && !b.plasma) b.laserTimer -= dt; // tickar hela tiden (utom under Hyperspeed Ambush), så lasern kommer exakt var 10:e sekund
    if (b.beam === 'off') {
      const laserEvery = this.level === 3 ? TUNING.ufoLaserEvery : this.level === 1 ? 0 : TUNING.bossLaserEvery; // bana 1:s laser är ersatt av Plasma Beam (boss1plasma.ts); // tefatet har egen tid, bana 1:s är av som förut
      if (laserEvery > 0 && b.laserTimer <= 0) { // varningen börjar: strålen går från ögat åt ditt håll, och siktar på din höjd
        b.laserTimer += laserEvery * (b.rage ? 0.6 : 1);
        b.beam = 'warn'; b.beamT = 0; b.beamDir = dir;
        b.beamTheta = wrapAngle(b.theta + (b.beamDir * sh.eyeDx) / RADIUS);
        b.beamSlope = this.aimSlope();
        hooks.bossBeam?.('warn');
      }
    } else {
      b.beamT += dt;
      b.beamTheta = wrapAngle(b.theta + (b.beamDir * sh.eyeDx) / RADIUS);
      if (b.beam === 'warn') {
        if (b.beamT < BEAM_WARN * 0.6 && ship.alive) b.beamSlope += (this.aimSlope() - b.beamSlope) * Math.min(1, dt * 4); // siktar på dig först, låses sedan
        if (b.beamT >= BEAM_WARN) { b.beam = 'fire'; hooks.bossBeam?.('fire'); }
      } else if (b.beamT >= BEAM_WARN + BEAM_FIRE) b.beam = 'off';
    }
  }

  /**
   * Tefatets hjärna. Den läser av dig och väljer attack:
   * - Förutseende: siktar inte där du är utan där du kommer att vara när klotet når dig (din fart × flygtiden, ufoLead i panelen).
   * - Nära (under 14 enheter): en plasmaring runt hela kärnan med en lucka åt ditt håll, så det inte lönar sig att trycka mot tefatet.
   * - Långt borta: plasmaspiralen, en solfjäder av 3 (4 när den är arg) armar som gungar, riktad mot din förutsagda plats.
   * - Står du still mer än en och en halv sekund laddar den tätare salvor.
   * - Den anpassar sig (ufoAdapt): klarar du salvor utan att dö blir den snabbare, dör du blir den lugnare. Aldrig tätare än att man kan glida mellan klotten.
   * Kärnan lyser upp en stund innan varje attack (se renderingen).
   */
  private plasmaSpiral(dt: number, hooks: Hooks): void {
    const b = this.boss, sh = bossShape(), ship = this.perceive(7);
    const sp = TUNING.enemyBulletSpeed * 0.9, coreY = b.y + sh.eyeDy;
    const dx0 = angleDiff(ship.theta, b.theta) * RADIUS, dy0 = ship.y - coreY, dist = Math.hypot(dx0, dy0);
    // håller reda på om du står still
    const speed = Math.hypot(ship.velTheta * RADIUS, ship.velY);
    b.stillT = speed < 2 && ship.alive ? b.stillT + dt : 0;
    const adapt = Math.max(0, TUNING.ufoAdapt) * b.pressure; // -0,5 (lugnare) till 1 (hårdare), gånger reglaget
    // siktpunkt: dit du hinner flyga medan klotet är på väg (högst 8 enheter framåt)
    const aimAt = (): number => {
      const lead = Math.max(0, Math.min(1.5, TUNING.ufoLead + 0.3 * Math.max(0, adapt)));
      const t = (dist / sp) * lead;
      const px = dx0 + Math.max(-8, Math.min(8, ship.velTheta * RADIUS * t)), py = dy0 + Math.max(-8, Math.min(8, ship.velY * t));
      return Math.atan2(py, px);
    };
    b.spiralTimer -= dt;
    if (b.spiralLeft <= 0 && b.spiralTimer <= 0) {
      if (ship.alive) b.pressure = Math.min(1, b.pressure + 0.2); // överlevde förra salvan: den blir lite hårdare
      b.spiralTimer += TUNING.ufoSpiralEvery * (b.rage ? 0.7 : 1) * (1 - 0.3 * adapt);
      hooks.enemyShot('plasma');
      if (dist < 14) { // nära: en ring runt kärnan med en lucka (3 av 14 platser) åt ditt håll, plus lite slump så den inte alltid ligger rätt
        b.spiralLeft = 0.4; // bara så att kärnan lyser en stund
        const N = 14, gapAt = Math.atan2(dy0, dx0) + (Math.random() - 0.5) * 1.0;
        for (let i = 0; i < N; i++) {
          const a = (i / N) * Math.PI * 2, d = Math.abs(((a - gapAt + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
          if (d < (Math.PI * 2 * 1.5) / N) continue; // luckan
          const nb = this.spawnEnemyBullet('plasma', b.theta, coreY, Math.cos(a) * sp, Math.sin(a) * sp, 4.5);
          if (nb) nb.tint = i % 2;
        }
        return;
      }
      b.spiralLeft = 3; b.spiralDir = b.spiralDir === 1 ? -1 : 1; b.spiralAngle = Math.random() * Math.PI * 2; b.volleyT = 0;
    }
    if (b.spiralLeft <= 0) return;
    b.spiralLeft -= dt; b.volleyT -= dt;
    b.spiralAngle += TUNING.ufoSpiralSpin * 3 * (b.rage ? 1.4 : 1) * b.spiralDir * dt; // gungningens fart
    if (b.volleyT > 0 || dist < 14) return;
    // tiden mellan salvor: klotens avstånd längs en arm = fart × tiden, aldrig under 0,3 s (ca 2,2 enheter) så att man alltid kan glida mellan dem
    b.volleyT += Math.max(0.3, TUNING.ufoSpiralGap * (b.rage ? 0.85 : 1) * (b.stillT > 1.5 ? 0.7 : 1) * (1 - 0.2 * adapt));
    const arms = b.rage ? 4 : 3, aim = aimAt();
    for (let k = 0; k < arms; k++) {
      const a = aim + 0.5 * Math.sin(b.spiralAngle) + (k - (arms - 1) / 2) * 0.5;
      const nb = this.spawnEnemyBullet('plasma', b.theta, coreY, Math.cos(a) * sp, Math.sin(a) * sp, 4.5);
      if (nb) nb.tint = k % 2;
    }
  }

  stingLeft = 0; private stingT = 0;

  /** Bana 2:s boss: ett giftskott rakt mot dig varje gång den kommit upp ur sanden, två när den är arg. */
  private stingBoss(dt: number, hooks: Hooks): void {
    if (this.stingLeft <= 0) return;
    this.stingT -= dt;
    if (this.stingT > 0) return;
    const b = this.boss, ship = this.perceive(7);
    const dx = angleDiff(ship.theta, b.theta) * RADIUS, dy = ship.y - b.y, len = Math.hypot(dx, dy) || 1;
    const speed = TUNING.enemyBulletSpeed * 4;
    this.spawnEnemyBullet('gift', b.theta, b.y, (dx / len) * speed, (dy / len) * speed, 3.5);
    hooks.enemyShot('gift');
    this.stingLeft--; this.stingT = 0.7;
  }

  /** Lutningen (höjd per enhet längs strålen) som gör att en rak stråle från ögat går genom skeppet. */
  private aimSlope(): number {
    const b = this.boss, ship = this.perceive(7);
    const eyeY = b.y + bossShape().eyeDy;
    const ahead = angleDiff(ship.theta, b.beamTheta) * RADIUS * b.beamDir;
    if (ahead < 0) return 0; // skeppet är bakom ögat: strålen går rakt ut
    return Math.max(-0.6, Math.min(0.6, (ship.y - eyeY) / Math.max(8, ahead)));
  }

  private updateCrystals(dt: number, hooks: Hooks): void {
    const ship = this.perceive(7);
    for (const c of this.crystals) {
      if (!c.alive) continue;
      c.life -= dt;
      if (c.life <= 0) { c.alive = false; continue; }
      c.velY *= Math.exp(-1.5 * dt); c.velTheta *= Math.exp(-1.5 * dt); // driver ut och stannar
      c.theta = wrapAngle(c.theta + c.velTheta * dt);
      c.y = Math.min(Y_MAX, Math.max(Y_MIN, c.y + c.velY * dt));
      if (!ship.alive) continue;
      const dx = angleDiff(ship.theta, c.theta) * RADIUS, dy = ship.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d < CRYSTAL_PICKUP) {
        c.alive = false;
        const value = c.value > 0 ? c.value : TUNING.crystalValue; c.value = 0;
        const endless = this.level === 1 || this.level === 2; // bana 1–2: POWER fylls hela banan och bossen kommer av manuset, aldrig av mätaren
        if (endless) { this.score += TUNING.crystalScore; if (this.comboT > 0) this.comboT = Math.min(TUNING.comboWindow, this.comboT + TUNING.crystalComboTime); }
        hooks.crystal?.(c);
        if (this.gainPower(value, hooks)) return;
      } else if (d < TUNING.crystalMagnet) { // skeppet drar kristallen till sig
        const pull = (1 - d / TUNING.crystalMagnet) * 20 * dt;
        c.theta = wrapAngle(c.theta + ((dx / d) * pull) / RADIUS);
        c.y += (dy / d) * pull;
      }
    }
  }

  /** POWER in i mätaren och fyllningarna (roulett på bana 1–2, extra bomb och boss på de andra). Returnerar true om bossen startade. Delas av kristallerna och Perfect-bonusen. */
  private gainPower(amount: number, hooks: Hooks): boolean {
    this.crystalPoints += amount;
    const endless = this.level === 1 || this.level === 2;
    const goal = this.fillGoal();
    if (endless && this.crystalPoints >= goal) {
      this.fills++;
      this.crystalPoints -= goal; // överskottet sparas till nästa mätare
      this.spinRoulette();
    } else if (!endless && this.crystalPoints >= FILL_GOAL && this.fills < FILLS_TO_BOSS) {
      this.fills++;
      this.bombs = Math.min(MAX_BOMBS, this.bombs + 1);
      this.rail.left = Math.min(MAX_BOMBS, this.rail.left + 1); // skepp 2: railgunen fylls på som bomberna
      this.crystalPoints = this.fills < FILLS_TO_BOSS ? 0 : FILL_GOAL;
      hooks.weapon?.(this.fills);
      if (this.fills >= FILLS_TO_BOSS && !this.boss.active && !this.bossDone && this.level !== 3 && !this.isoKind) { this.startBoss(hooks); return true; }
    }
    return false;
  }

  /** Första fyllningen i en spelomgång (bana 1–2) kräver FIRST_FILL_GOAL och ger alltid WEAPON UP; sedan FILL_GOAL. Sätts först av den första fyllningen, och en död återaktiverar den inte. */
  firstFillDone = false;
  /** Stridseffekter på bana 1 (träffreaktion och egna explosioner). Bara utseende; dev-länken &fxgammal stänger av dem för före/efter-jämförelse. */
  visualFx = true;
  fillGoal(): number { return (this.level === 1 || this.level === 2) && !this.firstFillDone ? FIRST_FILL_GOAL : FILL_GOAL; }
  /** Antal Perfect-bonusar (HUD visar +25 POWER när den ökar). */
  perfectCount = 0;

  /** Perfect Cloak / Perfect Break Turn: +PERFECT_POWER (bara med perfectPower = 1). Anropas bara där slow motion-räddningen redan godkänts (vilotiden slowEvery gäller), en gång per räddning. */
  private perfectPower(hooks: Hooks): void { if (TUNING.perfectPower > 0 && this.state === 'play') { this.perfectCount++; hooks.perfect?.(PERFECT_POWER); this.gainPower(PERFECT_POWER, hooks); } }

  /** Tefatets fasta plats i banan (theta). Det står stilla: följer varken skeppet eller kameran. */
  private ufoAnchor = 0;
  /** Glider bara upp och ner (±1,2 enheter, ca 9 s per varv). I sidled står det helt stilla. */
  private moveUfoBoss(dt: number): void {
    const b = this.boss;
    b.swayT += dt;
    b.theta = this.ufoAnchor;
    // Följer försiktigt din höjd (högst ±2 enheter, mjukt) så att kärnan inte hamnar långt ifrån dig, ovanpå den lugna gungningen.
    const track = Math.max(-2, Math.min(2, (this.perceive(7).y - TUNING.ufoHeight) * 0.25));
    b.trackY += (track - b.trackY) * (1 - Math.exp(-1.2 * dt));
    b.y = TUNING.ufoHeight + b.trackY + 1.2 * Math.sin((b.swayT * Math.PI * 2) / 9);
  }

  /** Hoppar till en tidpunkt i bana 1:s manus (test, ?manus=sekunder): händelser före den räknas som redan skedda. */
  skipStage1(t: number): void {
    const T = TUNING, alertEnd = T.l1AlertAt + T.l1AlertLen, peakEnd = T.l1PeakAt + T.l1PeakLen;
    this.stageTime = t; if (this.wd) { this.wd.skipTo(t); Object.assign(this.l1, { alert: t > WD_ALERT, swarm: t > WD_SWARM, heavy: t > WD_HEAVY, peak: t > 100, quiet: t > WD_QUIET, warning: t > WD_WARNING }); return; }
    Object.assign(this.l1, { alert: t > T.l1AlertAt, swarm: t > alertEnd, heavy: t > T.l1PeakAt - 3, peak: t > T.l1PeakAt, quiet: t > peakEnd, warning: t > peakEnd + T.l1QuietLen * 0.4 });
  }

  /** Bana 1:s manus. Tiderna ligger i tuning.ts (l1...). Lugn start, uppbyggnad i grupper, överraskning (röda fönster, sedan en svärm som kommer upp bakom husen),
   * andningspaus, uppbyggnad, topp med en tung drönare, tyst varning och bossen. Varje stor våg varnas först (hooks.l1Event). Räknas bara med fiender på (?fiender=0 stänger av manuset). */
  private runLevel1(dt: number, hooks: Hooks): void {
    const T = TUNING, f = this.l1, ship = this.ship;
    this.cityAlert = 0;
    if (this.boss.active || this.bossDone || this.targetEnemies <= 0 || !ship.alive || this.introHold > 0) return;
    this.stageTime += dt;
    const t = this.stageTime, alertEnd = T.l1AlertAt + T.l1AlertLen, swarmEnd = alertEnd + T.l1SwarmLen, breatherEnd = swarmEnd + T.l1BreatherLen;
    const peakEnd = T.l1PeakAt + T.l1PeakLen, bossAt = peakEnd + T.l1QuietLen;
    const spawn = (kind: EnemyKind, theta: number, y?: number): Enemy | null => {
      const e = this.enemies.find((x) => !x.alive);
      if (!e) return null;
      e.kind = this.homingMissiles ? 'skold' : kind;
      this.placeEnemy(e, theta);
      if (y !== undefined) e.y = Math.min(Y_MAX, Math.max(Y_MIN, y));
      return e;
    };
    if (this.wd) { this.runDirector(dt, hooks, spawn); return; }
    // händelser (varningar först, sedan själva vågen)
    if (!f.alert && t >= T.l1AlertAt) { f.alert = true; hooks.l1Event?.('alert'); }
    if (t >= T.l1AlertAt && t < alertEnd) this.cityAlert = Math.floor((t - T.l1AlertAt) * 8) % 2 === 0 ? 1 : 0; // fönstren blinkar rött
    if (!f.swarm && t >= alertEnd) { // svärmen kommer upp bakom husen: startar vid taken och stiger mot dig
      f.swarm = true;
      const kinds: EnemyKind[] = ['skold', 'tvilling', 'spets'];
      for (let i = 0; i < Math.min(T.l1Swarm, this.targetEnemies); i++) {
        const e = spawn(kinds[i % kinds.length], ship.theta + ship.facing * (0.35 + ((i + 0.5) / Math.max(1, T.l1Swarm)) * 1.5) , Y_MIN);
        if (e) e.velY = 9;
      }
    }
    if (!f.heavy && t >= T.l1PeakAt - 3) { f.heavy = true; hooks.l1Event?.('heavy'); }
    if (!f.peak && t >= T.l1PeakAt) f.peak = true; // toppen: bara de ordinarie fienderna (ingen tung drönare)
    if (!f.quiet && t >= peakEnd) { f.quiet = true; this.l1Flee = true; hooks.l1Event?.('quiet'); } // tyst: fienderna lämnar bild
    if (!f.warning && t >= peakEnd + T.l1QuietLen * 0.4) { f.warning = true; hooks.l1Event?.('warning'); }
    if (t >= bossAt) { this.l1Flee = false; this.startBoss(hooks); return; }
    // hur många som ska finnas just nu, vilka typer, och hur stora grupperna är
    let want = 0, kinds: EnemyKind[] = ['skold'], group = 1;
    if (t < T.l1CalmEnd) { want = T.l1Calm; kinds = ['skold', 'fat']; }
    else if (t < T.l1AlertAt) { want = T.l1Build; kinds = ['skold', 'tvilling', 'fat', 'spets']; group = 3; }
    else if (t < swarmEnd) want = 0; // överraskningen: bara svärmen
    else if (t < breatherEnd) want = 1; // andningspaus: nästan inga
    else if (t < T.l1PeakAt) { want = T.l1Build + 1; kinds = ['skold', 'tvilling', 'fat', 'spets']; group = 3; }
    else if (t < peakEnd) { want = T.l1Peak; kinds = ['spets', 'tvilling', 'skold', 'fat', 'spets']; group = 3; }
    want = Math.min(want, this.targetEnemies);
    f.timer -= dt;
    if (f.timer > 0) return;
    const alive = this.enemies.filter((x) => x.alive && x.kind !== 'dronare').length;
    if (alive > want - group && !(group === 1 && alive < want)) return;
    f.timer = 0.6;
    // en grupp (eller en ensam) kommer in från ena hållet, och nästa gång från andra hållet
    f.side = f.side === 1 ? -1 : 1;
    const base = ship.theta + f.side * (1.7 + Math.random() * 0.9), y0 = Y_MIN + Math.random() * (Y_MAX - Y_MIN);
    for (let i = 0; i < Math.min(group, want - alive); i++) spawn(kinds[f.n++ % kinds.length], base + f.side * i * 0.12, y0 + (Math.random() - 0.5) * 3);
  }

  /** Bana 1 med Wave Director: händelserna (röd varning, svärm, tystnad, boss) har fasta tider; vanliga vågor kommer ur direktörens tabell, utanför synfältet. */
  private runDirector(dt: number, hooks: Hooks, spawn: (kind: EnemyKind, theta: number, y?: number) => Enemy | null): void {
    const wd = this.wd!, f = this.l1, ship = this.ship, t = this.stageTime;
    const KINDS: EnemyKind[] = ['skold', 'spets', 'tvilling', 'fat'];
    for (const e of this.enemies) if (e.entryT > 0) e.entryT -= dt;
    if (!f.alert && t >= WD_ALERT) { f.alert = true; hooks.l1Event?.('alert'); }
    if (t >= WD_ALERT && t < WD_SWARM) this.cityAlert = Math.floor((t - WD_ALERT) * 8) % 2 === 0 ? 1 : 0;
    let alive = 0; for (const x of this.enemies) if (x.alive && x.kind !== 'dronare') alive++;
    const cap = Math.min(WD_MAX_ALIVE, this.targetEnemies);
    const arc = this.viewArc ? this.viewArc() : 0.8;
    const place = (kind: EnemyKind, dirSign: number, extra: number, y: number): Enemy | null => { // utanför synfältet, verifierat mot kameran
      let off = arc + 0.3 + extra; const base = ship.theta + dirSign * ship.facing * off;
      let th = base, g = 0;
      while (this.onScreen && this.onScreen(th) && g++ < 16) { off += 0.1; th = ship.theta + dirSign * ship.facing * off; }
      const e = spawn(kind, th, y); if (e) e.entryT = 2.5; return e;
    };
    if (!f.swarm && t >= WD_SWARM) { // svärmen kommer upp bakom husen (befintligt), men aldrig över 11 samtidiga
      f.swarm = true; const kinds: EnemyKind[] = ['skold', 'tvilling', 'spets'], nS = Math.min(wd.swarmN, cap - alive);
      for (let i = 0; i < nS; i++) { const e = spawn(kinds[i % kinds.length], ship.theta + ship.facing * (0.35 + ((i + 0.5) / Math.max(1, nS)) * 1.5), Y_MIN); if (e) { e.velY = 9; e.entryT = 2.5; } }
    }
    if (!f.heavy && t >= WD_HEAVY) { f.heavy = true; hooks.l1Event?.('heavy'); }
    if (!f.peak && t >= 100) f.peak = true;
    if (!f.quiet && t >= WD_QUIET) { f.quiet = true; this.l1Flee = true; hooks.l1Event?.('quiet'); }
    if (!f.warning && t >= WD_WARNING) { f.warning = true; hooks.l1Event?.('warning'); }
    if (t >= WD_BOSS) { this.l1Flee = false; this.startBoss(hooks); return; }
    if (t >= WD_QUIET || cap <= 0) return;
    const n = wd.update(t, alive, cap);
    for (let i = 0; i < n; i++) {
      const dirS = wd.outEntry[i], yy = ship.y + wd.outY + (i - (n - 1) / 2) * 3.5 * wd.outSide;
      place(KINDS[wd.outKind[i]], dirS, 0.14 * i, Math.min(Y_MAX - 1, Math.max(Y_MIN + 1, yy)));
    }
  }

  /** Bossen är på väg: skott och kristaller försvinner, fienderna flyr, och sedan möter du bara bossen. */
  startBoss(hooks?: Hooks): void {
    for (const b of this.enemyBullets) b.alive = false;
    for (const c of this.crystals) c.alive = false;
    setScorpion(this.level === 2); setUfoBoss(this.level === 3); setBoss1Ufo(this.level === 1);
    const b = this.boss;
    this.entranceOn = this.level === 1 && this.bossBrain && TUNING.boss1Brain > 0 && TUNING.boss1Entrance > 0; this.handoverPending = false; this.contactSafeT = 0;
    b.active = true; b.maxHp = b.hp = Math.max(1, Math.round(TUNING.bossHealth)); b.flash = 0; b.enterTotal = this.entranceOn ? ENTRANCE_TOTAL : ENTER_TIME; b.enter = b.enterTotal;
    b.ringTimer = 3; b.laserTimer = 6; b.beam = 'off'; // första ringen efter 3 s, första lasern efter 6 s
    b.ambush = false; b.ambushPhase = 0; b.ambushT = 0; b.ghost = false; this.ambushGraceT = 0; this.ambushWasGhost = false;
    b.tractor = false; b.tractorPhase = 0; b.tractorT = 0; b.tractorPull = 0; b.tractorCharge = 0; b.tractorStrong = false;
    b.plasma = false; b.plasmaPhase = 0; b.plasmaT = 0; b.plasmaCharge = 0; b.plasmaBeam = 0;
    b.burst = false; b.burstPhase = 0; b.burstT = 0; b.burstCharge = 0; b.burstFlash = 0; b.burstN = 0;
    b.repulsor = false; b.repulsorPhase = 0; b.repulsorT = 0; b.repulsorCharge = 0; b.hitsTaken = 0; this.push.active = false;
    b.shield = false; b.shieldPhase = 0; b.shieldT = 0; b.shieldLevel = 0; b.shieldHitN = 0; b.comboWatch = false; b.burstNear = 0; b.phase = 0; b.phaseT = 99;
    b.swayT = 0; b.dodgeRest = 0; b.velT = 0; b.velY = 0; b.bank = 0; b.pitch = 0; b.mode = 'hover'; b.burrow = false; b.burrowT = 0; b.nextBurrow = BURROW_EVERY; this.stingLeft = 0;
    b.theta = wrapAngle(this.ship.theta + 0.35 * this.ship.facing); b.y = BOSS_BASE_Y; // dyker upp en bit framför dig
    if (this.level === 1) b.ringTimer = 1e9; // bana 1:s tefat har ingen skottring (varken skott, förvarning eller timerberoenden)
    if (this.level === 3) { b.enter = 0; b.theta = wrapAngle(this.ship.theta + TUNING.ufoDistance / RADIUS); this.ufoAnchor = b.theta; b.ringTimer = 1e9; b.spiralTimer = 3; b.spiralLeft = 0; b.pressure = 0; b.stillT = 0; } // tefatet är framme direkt och står stilla ufoDistance enheter åt höger om skeppet
    const seed = this.bossSeed ?? (Math.random() * 4294967296) >>> 0;
    if (this.entranceOn) { const sh = bossShape(), o = this.fillEntrObs(sh.ry); this.entr.start(b, o, BOSS_BASE_Y); }
    this.brain.reset(seed); // hjärnan börjar om vid varje boss (ny bana, omstart, död)
    hooks?.bossSpawned?.(b);
  }

  /** Phantoms överdrift: V/X ger en kort tid med mycket högre eldhastighet. Laddar om sig själv, kostar ingen bomb. */
  get powerTime(): number { return TUNING.burstTime; }
  get powerCooldown(): number { return TUNING.burstCooldown; }

  private updateBurst(dt: number, input: Input, hooks: Hooks): void {
    const press = !!input.power;
    input.power = false;
    const coolWas = this.burstCool;
    this.burstT = Math.max(0, this.burstT - dt / this.timeScale);
    this.burstCool = Math.max(0, this.burstCool - dt / this.timeScale);
    if (coolWas > 0 && this.burstCool <= 0 && this.burst && this.ship.alive && this.state === 'play') hooks.burstReady?.(); // färdigladdad på riktigt (inte vid återställning)
    if (!press || !this.burst || !this.ship.alive || this.state !== 'play' || this.burstCool > 0) return;
    this.burstT = this.powerTime;
    this.burstCool = this.powerCooldown + this.powerTime;
    hooks.burst?.(this.ship);
  }

  /** Bomben: en chockvåg från skeppet. En i taget. */
  private useBomb(hooks: Hooks): void {
    const s = this.ship, w = this.wave;
    if (!s.alive || this.state !== 'play' || this.bombs <= 0 || w.active) return;
    if (!this.endlessBombs) this.bombs--;
    w.active = true; w.t = 0; w.theta = s.theta; w.y = s.y; w.hitBoss = false;
    hooks.bomb?.(s);
  }

  /** Plasma storm: STORM_CHAINS kedjor av blixtar startar från skeppet och hoppar från fiende till fiende. En i taget. */
  private useStorm(hooks: Hooks): void {
    const s = this.ship, st = this.plasmaStorm;
    if (!s.alive || this.state !== 'play' || this.bombs <= 0 || st.active) return;
    if (!this.endlessBombs) this.bombs--;
    st.active = true; st.t = 0; st.tick = 0; st.hitBoss = false; st.struck.clear();
    st.chains = Array.from({ length: STORM_CHAINS }, () => ({ theta: s.theta, y: s.y, hops: 0 }));
    hooks.bomb?.(s);
  }

  /** Varje tick hoppar varje kedja till närmaste mål (högst STORM_JUMP bort, första hoppet högst STORM_RANGE från skeppet). Fienden sprängs, skott i närheten slocknar, bossen tar en gång lika mycket som en bomb. */
  private updateStorm(dt: number, hooks: Hooks): void {
    const st = this.plasmaStorm;
    for (const k of st.strikes) k.age += dt;
    while (st.strikes.length && st.strikes[0].age > STORM_SHOW) st.strikes.shift();
    if (!st.active) return;
    st.t += dt; st.tick -= dt;
    const dist = (a: { theta: number; y: number }, b: { theta: number; y: number }) => Math.hypot(angleDiff(a.theta, b.theta) * RADIUS, a.y - b.y);
    while (st.tick <= 0 && st.t < STORM_TIME) {
      st.tick += STORM_TICK;
      for (const c of st.chains) {
        if (c.hops >= STORM_HOPS) continue;
        const reach = c.hops === 0 ? STORM_RANGE : STORM_JUMP;
        let best: { theta: number; y: number } | null = null, bestEnemy: Enemy | null = null, bestD = reach;
        for (const e of this.enemies) {
          if (!e.alive || e.waiting || st.struck.has(e)) continue;
          const d = dist(c, e);
          if (d < bestD) { bestD = d; best = e; bestEnemy = e; }
        }
        let bossTarget = false;
        if (this.boss.active && !st.hitBoss) { const d = dist(c, this.boss); if (d < bestD) { bestD = d; best = this.boss; bestEnemy = null; bossTarget = true; } }
        if (!best) { c.hops = STORM_HOPS; continue; } // kedjan är slut
        st.strikes.push({ a: { theta: c.theta, y: c.y }, b: { theta: best.theta, y: best.y }, age: 0 });
        c.theta = best.theta; c.y = best.y; c.hops++;
        for (const b of this.enemyBullets) if (b.alive && dist(b, best) < STORM_CLEAR) b.alive = false;
        if (bossTarget) { st.hitBoss = true; this.damageBoss(TUNING.bossHealth * BOMB_BOSS, false, hooks); }
        else if (bestEnemy) { st.struck.add(bestEnemy); this.killEnemy(bestEnemy, hooks, true); }
      }
    }
    if (st.t >= STORM_TIME) st.active = false;
  }

  /** Railgun (skepp 2): håll in Shift/LT för att ladda, släpp för att skjuta. Ju längre laddning (upp till laddtiden), desto kraftigare stråle. */
  private runRail(dt: number, input: Input, hooks: Hooks): void {
    const r = this.rail, s = this.ship;
    if (r.fireT >= 0) { r.fireT += dt; if (r.fireT > RAIL_SHOW) r.fireT = -1; }
    const press = !!input.dodge;
    input.dodge = false; // ingen roll på skepp 2
    if (!s.alive || this.state !== 'play') { r.charging = false; r.charge = 0; return; }
    if (press && !r.charging && r.left > 0) { r.charging = true; r.charge = 0; }
    if (!r.charging) return;
    if (input.dodgeHeld) { r.charge = Math.min(TUNING.railCharge, r.charge + dt); return; }
    r.charging = false; // släppt: skjuter alltid, med kraft efter hur länge den laddat (minst en fjärdedel)
    this.fireRail(hooks, Math.max(RAIL_MIN_POWER, Math.min(1, r.charge / Math.max(0.01, TUNING.railCharge))));
    r.charge = 0;
  }

  /** Strålen går rakt fram från nosen och träffar allt i raden på en gång, genom alla fiender. */
  private fireRail(hooks: Hooks, power: number): void {
    const s = this.ship, r = this.rail;
    if (!this.endlessBombs) r.left--;
    const m = nose(this.shipDef, TUNING.shipScale, this.noseDrop);
    r.theta = wrapAngle(s.theta + (s.facing * m.dx * modelUnit()) / RADIUS);
    r.y = s.y + m.dy * modelUnit();
    r.dir = s.facing; r.fireT = 0; r.power = power;
    const sc = TUNING.modelScale, dmg = Math.max(1, Math.round(TUNING.railDamage * power));
    const inLine = (theta: number, y: number, reach: number) => {
      const ahead = angleDiff(theta, r.theta) * r.dir * RADIUS;
      return ahead > -1 && ahead < RAIL_RANGE && Math.abs(y - r.y) < reach;
    };
    for (const e of this.enemies) {
      if (!e.alive || e.waiting || !inLine(e.theta, e.y, (this.rad(e.kind, e.elite) * enemyHit() + RAIL_HALF) * sc)) continue;
      if ((e.kind === 'halvmane' || e.kind === 'dronare') && (e.hp -= dmg) > 0) { e.hitFlash = 0.25; continue; }
      this.killEnemy(e, hooks, true); // som bomben: en räddning, inga kristaller
    }
    if (this.boss.active && inLine(this.boss.theta, this.boss.y, bossShape().ry + RAIL_HALF)) this.damageBoss(dmg, true, hooks);
  }

  /** Chockvågen (skepp 2): en grön puls runt skeppet. Vilan räknas från att den skickas. */
  usePulse(): void { // ingen knapp just nu: väntar på beslut om var chockvågen ska sitta
    const p = this.pulse, s = this.ship;
    if (!s.alive || this.state !== 'play' || p.rest > 0) return;
    p.active = true; p.t = 0; p.theta = s.theta; p.y = s.y; p.rest = TUNING.shockCooldown;
  }

  /** Vågen följer skeppet och växer: fiendeskott innanför slocknar, fiender innanför knuffas utåt. */
  private updatePulse(dt: number): void {
    const p = this.pulse, s = this.ship;
    if (p.rest > 0) p.rest = Math.max(0, p.rest - dt);
    if (!p.active) return;
    p.t += dt; p.theta = s.theta; p.y = s.y;
    const radius = TUNING.shockRadius * Math.min(1, p.t / SHOCK_TIME);
    const off = (theta: number, y: number) => ({ dx: angleDiff(theta, p.theta) * RADIUS, dy: y - p.y });
    for (const b of this.enemyBullets) { if (!b.alive) continue; const o = off(b.theta, b.y); if (Math.hypot(o.dx, o.dy) < radius) b.alive = false; }
    for (const e of this.enemies) {
      if (!e.alive || e.waiting) continue;
      const o = off(e.theta, e.y), d = Math.hypot(o.dx, o.dy);
      if (d >= radius) continue;
      const nx = d > 0.01 ? o.dx / d : s.facing, ny = d > 0.01 ? o.dy / d : 0;
      e.theta = wrapAngle(e.theta + (nx * SHOCK_PUSH * dt) / RADIUS);
      e.y = Math.min(Y_MAX, Math.max(Y_MIN, e.y + ny * SHOCK_PUSH * dt));
      e.velTheta = (nx * SHOCK_PUSH * 0.5) / RADIUS; e.velY = ny * SHOCK_PUSH * 0.5; // farten utåt ebbar ut av sig själv
    }
    if (p.t >= SHOCK_TIME) p.active = false;
  }

  /** Allt vågen sveper över försvinner: fiender sprängs, deras skott slocknar, bossen tar lite skada. */
  private updateWave(dt: number, hooks: Hooks): void {
    const w = this.wave;
    if (!w.active) return;
    w.t += dt;
    const r = TUNING.bombRange * Math.min(1, w.t / BOMB_TIME);
    const inside = (theta: number, y: number) => Math.hypot(angleDiff(theta, w.theta) * RADIUS, y - w.y) < r;
    for (const b of this.enemyBullets) if (b.alive && inside(b.theta, b.y)) b.alive = false;
    for (const e of this.enemies) if (e.alive && inside(e.theta, e.y)) this.killEnemy(e, hooks, true);
    if (this.boss.active && !w.hitBoss && inside(this.boss.theta, this.boss.y)) {
      w.hitBoss = true;
      this.damageBoss(TUNING.bossHealth * BOMB_BOSS, false, hooks);
    }
    if (w.t >= BOMB_TIME) w.active = false;
  }

  update(dt: number, input: Input, hooks: Hooks): void {
    if (this.introHold > 0 || this.ship.arrive > 0) input = { moveX: 0, moveY: 0, fire: false, fireDir: 0 }; // banintrot och entrén: ingenting du trycker styr skeppet, och du kan varken skjuta eller ta skada
    if (this.skepp2) this.runRail(dt, input, hooks); // skepp 2: Shift/LT laddar railgun (ingen roll, ingen slow motion)
    if (input.bomb) { input.bomb = false; if (this.plasma && this.burst) this.useStorm(hooks); else this.useBomb(hooks); } // bomben: chockvåg på Phantom
    this.time += dt;
    if (this.hyperOn) this.hyperTick(dt / this.timeScale, hooks);
    if (this.bombSumT > 0 && (this.bombSumT -= dt) <= 0) { hooks.scored?.(this.bombSum, 1, this.ship.theta, this.ship.y + 2, 'sum'); this.bombSum = 0; } // bomben är slut: en summa vid skeppet
    if (this.state === 'play' && this.introHold <= 0) { this.runTime += dt; if (this.comboT > 0 && (this.comboT -= dt) <= 0) { this.comboT = 0; this.combo = 1; } }
    this.stormT = this.level === 2 ? this.stormT + dt : 0; // samma klocka som sandstormens utseende (render.ts): 0 utanför bana 2
    if (this.introHold > 0 && (this.introHold -= dt) <= 0) { this.introHold = 0; this.targetEnemies = this.heldTarget; this.placeLevelEnemies(); if (this.ship.alive && this.ship.arrive > 0) this.voiceEntryT = 0.35; } // banintrot är slut: nu kommer fienderna
    const ship = this.ship;
    if (ship.alive && ship.shield > 0) ship.shield -= dt;
    if (ship.grace > 0) ship.grace -= dt;
    if (this.state === 'play') this.tickRoulette(dt / this.timeScale, hooks);

    if (ship.alive) {
      const faced = ship.facing;
      ship.hurry = this.timeScale < 1;
      // bana 4 (test): skeppet kan bara flyga och vända sig framåt, aldrig åt andra hållet, så att alla fiender kommer framifrån
      // (indata ändras tillfälligt på själva objektet och återställs, så att stepShip kan nollställa input.dodge som vanligt)
      const keepX = input.moveX, keepDir = input.fireDir;
      if (this.level === 4) { input.moveX = Math.max(0, keepX); input.fireDir = 1; }
      ship.gfd = this.gravityFlight && TUNING.gfdProfile >= 1; ship.gfdAlien = this.gravityFlight && TUNING.gfdProfile >= 2;
      ship.cloak = this.burst; // Phantom
      this.cryoTick(dt / this.timeScale, hooks); // verklig tid: slow motion förlänger inte effekten
      const cloakWas = ship.dodgeLeft, restWas = ship.dodgeRest;
      if (this.odSpeed !== 1 || ship.spdMul !== 1) { const to = this.burst && this.burstT > 0 ? this.odSpeed : 1; ship.spdMul += (to - ship.spdMul) * (1 - Math.exp(-dt * 5)); if (Math.abs(to - ship.spdMul) < 0.001) ship.spdMul = to; } // Overdrive: bara målfarten i sidled höjs, mjukt in och ut (ca 0,2 s); ingen knuff
      stepShip(ship, input, dt);
      let perfectCloak = false;
      if (ship.cloak && cloakWas > 0 && ship.dodgeLeft <= 0) hooks.cloakOff?.(); // Cloak tog slut av sig själv
      if (ship.cloak && this.cloakPending && restWas > 0 && ship.dodgeRest <= 0) { this.cloakPending = false; hooks.cloakReady?.(); } // laddad igen efter en använd Cloak
      if (ship.cloak && cloakWas <= 0 && ship.dodgeLeft > 0 && !(ship.shield > 0 || ship.grace > 0 || ship.arrive > 0 || this.boss.enter > 0)) { // Perfect Cloak (D3.5): bedöms bara i ögonblicket du aktiverar Cloak, aldrig senare under osynligheten
        ship.judged = true;
        if (this.alwaysSlow || (ship.slowRest <= 0 && this.lastMoment())) { ship.saves++; ship.slowRest = TUNING.slowEvery; this.perfectPower(hooks); perfectCloak = true; }
      }
      if (ship.cloak && cloakWas <= 0 && ship.dodgeLeft > 0) { this.cloakPending = true; hooks.cloakOn?.(perfectCloak); }
      this.tractorPull(dt);
      this.repulsorPush(dt);
      if (this.level === 4) { input.moveX = keepX; input.fireDir = keepDir; ship.facing = 1; }
      if (ship.turning > 0) ship.turning -= dt;
      if (ship.facing !== faced) ship.turning = TURN_FIRE_HOLD;
      if (ship.y <= crashY()) {
        if (this.invincible) { ship.y = Y_MIN; ship.velY = 0; } // ?ododlig: studsar upp i stället för att explodera
        else this.killShip(hooks, false); // krock med husen: skyddet hjälper inte
      }
    }
    if (this.voiceEntryT > 0 && this.introHold <= 0 && (this.voiceEntryT -= dt) <= 0) { this.voiceEntryT = 0; if (ship.alive && ship.arrive > 0) hooks.entrance?.(); } // röstmeddelandet när skeppet blir synligt i entrén
    if (ship.arrive > 0 && (this.introHold <= 0 || this.entryGo)) ship.arrive -= dt; // under banintrot står skeppet still: entrén börjar först när texten är borta
    if (ship.alive && ship.arrive <= 0) {
      ship.fireCooldown -= dt / this.timeScale;
      if (input.fire && ship.fireCooldown <= 0 && ship.turning <= 0) {
        this.spawnBullet();
        hooks.shot();
        ship.fireCooldown += 1 / (TUNING.fireRate * (this.burst && this.burstT > 0 ? TUNING.burstMul : 1));
        if (ship.fireCooldown < 0) ship.fireCooldown = 0;
      } else if (!input.fire && ship.fireCooldown < 0) {
        ship.fireCooldown = 0;
      }
    } else if (!ship.alive && this.state === 'play') {
      ship.respawnTimer -= dt;
      if (ship.respawnTimer <= 0) { this.reset(SPAWN_SHIELD); hooks.respawn?.(ship); }
    }

    const gun = dt / this.timeScale; // dina skott går i full fart även i slow motion
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.theta = wrapAngle(b.theta + b.velTheta * gun);
      b.y += b.velY * gun;
      b.life -= gun;
      if (b.life <= 0 || b.y < Y_FLOOR || b.y > HEIGHT) b.alive = false;
    }

    this.assignGuards();
    if (this.level === 2 && ship.alive) {
      if (this.introHold <= 0 && !this.boss.active) this.stageTime += dt;
      if (!this.boss.active && !this.bossDone && this.targetEnemies > 0 && this.stageTime >= TUNING.l2BossAt) { this.startBoss(hooks); } // manuset är slut: bossen kommer (som bana 1)
      this.sendHunter(dt); this.sendFleet(dt); this.sendShooter(dt); this.applyWind(dt);
    }
    this.aiTick(dt);
    if (this.level === 1 && this.script1) this.runLevel1(dt, hooks); // bana 1: fas för fas, se runLevel1
    if (this.level === 4 && ship.alive) this.runLevel4(dt); // bana 4: vågor, en grupp i taget
    if (this.level === 3 && ship.alive) this.runLevel3(dt); // turordningen: tefat, paus, tefat, paus, jägare, halvmånar, paus
    if (this.level === 3) this.runMoons(dt, hooks);
    // Hypershift: härifrån till och med fiendeskotten går fiendernas egen klocka (koordinator, taktik, hjärnor, laddningar, nedkylningar, rörelse och skottens fart och livslängd).
    // Både dt och this.time byts, så relativa och absoluta fiendetimers följer samma klocka; spelets globala timeScale rörs inte. Under annan slow motion gäller den långsammaste av de två (ingen dubbel skalning).
    const realDt = dt, realTime = this.time;
    if (this.hyperOn) { if (this.hyperK < 1) { dt = (realDt / this.timeScale) * Math.min(this.timeScale, this.hyperK); this.eLag += realDt - dt; } this.time = realTime - this.eLag; }
    { let n = 0, air = 0; if (this.level === 1) { for (const x of this.enemies) if (x.alive && !x.guard && (x.kind === 'skold' || x.kind === 'spets' || x.kind === 'tvilling' || x.kind === 'fat')) n++; for (const x of this.enemyBullets) if (x.alive) air += Coordinator.airWeight(x.kind); } this.coord.frame(n, air); if (this.level === 1 && this.tac.due(this.time)) this.tacticsThink(); }
    this.hunAtt = this.hunAttNext; this.hunAttNext = 0;
    this.hunChg = this.hunChgNext; this.hunChgNext = 0; { let l = 0; for (const x of this.enemyBullets) if (x.alive && x.kind === 'lans') l++; this.hunLive = l; } // Predator Lance: aktiva projektiler och reserverade laddningar
    this.cryoChg = this.cryoChgNext; this.cryoChgNext = 0; { let l = 0; for (const x of this.enemyBullets) if (x.alive && x.kind === 'cryo') l++; this.cryoLive = l; } // Cryo Pulse: aktiva projektiler och laddningar (reserverad kapacitet)
    this.gemAtt = this.gemAttNext; this.gemAttNext = 0; this.intAtt = this.intAttNext; this.intAttNext = 0; this.enfAtt = this.enfAttNext; this.enfAlive = this.enfAliveNext; this.enfAttNext = 0; this.enfAliveNext = 0; // Enforcers attackplatser (en bildruta i släp)
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.flashGap > 0 && (e.kind === 'skold' || e.kind === 'spets' || e.kind === 'tvilling' || e.kind === 'fat')) { e.flashGap -= dt; e.hitFlash = Math.max(0, e.hitFlash - dt); } // nedräkning av träffreaktionen och uppehållet
      if (e.kind === 'jagare') { this.updateHunter(e, dt, hooks); continue; }
      if (e.kind === 'halvmane') { this.updateMoon(e, dt); continue; }
      if (e.kind === 'tefat') { this.updateTefat(e, dt); continue; }
      if (e.kind === 'krigsskepp') { this.updateWarship(e, dt); continue; }
      const ship = this.perceive(e.phase); // Cloak: den här fienden ser bara det den själv uppfattar (se aiTick/perceive)
      let wantTheta: number;
      let wantY: number;
      let accT = 3, accY = 3;
      const isInt = e.kind === 'spets' && this.level === 1 && this.boss.enter <= 0 && !this.l1Flee;
      const isHun = e.kind === 'fat' && this.level === 1 && this.boss.enter <= 0 && !this.l1Flee && !e.guard; // vaktar den en kristall gäller den gamla flockregeln
      const isGem = e.kind === 'tvilling' && this.level === 1 && this.boss.enter <= 0 && !this.l1Flee && !e.guard; // vaktar den en kristall gäller den gamla flockregeln
      const isEnf = e.kind === 'skold' && this.level === 1 && !this.homingMissiles && !this.l1Flee && this.boss.enter <= 0 && !e.guard; // vaktar den en kristall gäller den gamla flockregeln
      // Fiender som kommer bakifrån (bakom skeppet, sett från dit det tittar) rör sig snabbare än de som kommer framifrån.
      const behind = ship.alive && angleDiff(e.theta, ship.theta) * ship.facing < 0 ? TUNING.enemyBehindMul : 1;
      const fleeing = this.boss.enter > 0 || this.l1Flee;
      if (fleeing) { // bossen är på väg: bort härifrån, åt det håll de redan är
        wantTheta = ((angleDiff(e.theta, ship.theta) >= 0 ? 1 : -1) * 26) / RADIUS;
        wantY = (Y_MAX - e.y) * 0.5;
      } else if (isEnf && ship.alive) {
        // Alien Enforcer: egen hjärna (enforcerai.ts). Beslut ca 5 Hz, rörelsen varje bildruta; ser bara det Cloak-säkra perceive() ger.
        const b = e.eb ?? (e.eb = new EnfBrain());
        if (b.seed !== e.phase) enfRoll(b, e.phase);
        b.acc += dt; b.think -= dt;
        if (b.state === ENF_CHARGE) this.coord.hold(); // pågående laddning håller sin gemensamma attackplats
        if (b.think <= 0) {
          b.think = ENF_THINK * (0.85 + 0.3 * b.aggr);
          const dxu = angleDiff(ship.theta, e.theta) * RADIUS;
          const canAttack = this.enfAtt < (this.enfAlive >= 8 ? 2 : 1) && this.time - this.enfLastRelease > 0.9 && !this.aiCloaked && this.coord.canStart(e.cid, this.time, W_ENF, this.ship.cryoT > 0 || e.entryT > 0, b.cool <= 0); // attackplatser: en åt gången (två när många Enforcers är ute), minst 0,9 s mellan avfyringar
          enfThink(b, Math.abs(dxu), ship.velTheta * RADIUS, ship.velY, e.y, ship.y, angleDiff(e.theta, ship.theta) * RADIUS * ship.facing, this.aiCloaked, Y_MIN, Y_MAX, canAttack);
          if (b.justCharged) { b.justCharged = false; this.coord.reserve(); this.enfAtt++; if (this.enfAtt <= 2) hooks.enforcerCharge?.(); } // tar en plats och ger laddljudet (högst två åt gången)
        }
        this.enfAliveNext++; if (b.state === ENF_CHARGE) this.enfAttNext++;
        if (b.flashT > 0) b.flashT -= dt;
        if (b.state === ENF_CHARGE && this.ship.cryoT > 0) { b.state = ENF_REPOS; b.stateT = 1; b.chargeT = 0; b.lockSet = false; b.cool = Math.max(b.cool, 2); } // Cryo träffade spelaren: laddningen avbryts (ingen laddningsspam), redan avfyrade bolter fortsätter
        if (b.state === ENF_CHARGE) {
          b.chargeT -= dt;
          if (!b.lockSet && b.chargeT <= 0.25) { b.lockSet = true; b.lockTh = ship.theta; b.lockY = ship.y; b.lockVT = ship.velTheta * RADIUS; b.lockVY = ship.velY; } // målet låses ca 0,25 s före avfyring (uppfattad bild, aldrig det verkliga läget under Cloak)
          if (b.chargeT <= 0) this.releaseBolt(e, b, hooks);
        }
        enfSteer(b, this.time, RADIUS, e.theta, e.y, ship.theta, ship.y, ship.facing, angleDiff, TUNING.enemySpeed * 1.4 * e.speedMul, behind, Y_MIN, Y_MAX);
        wantTheta = b.wantTheta; wantY = b.wantY; accT = b.accT; accY = b.accY;
      } else if (this.level === 4 && e.kind === 'spets' && ship.alive) {
        // Bana 4:s nya fiende: håller sig vid sidan om dig på 15–25 enheters håll och svävar i en slingrande båge (avstånd och höjd varierar). Den skjuter salvor, se fireStriker.
        const side = e.orbit >= 0 ? 1 : -1;
        const dist = 16 + (e.role % 3) * 3.5 + 2 * Math.sin(this.time * 0.4 * e.wander + e.phase); // olika avstånd per skytt, 16–25 enheter
        const d = angleDiff(ship.theta + (side * dist) / RADIUS, e.theta);
        wantTheta = Math.sign(d) * Math.min((TUNING.enemySpeed * 1.6 * e.speedMul * behind) / RADIUS, Math.abs(d) * 3);
        const height = Math.min(Y_MAX - 0.5, Math.max(Y_MIN + 0.5, ship.y + (e.role % 2 === 0 ? 3 : -3) + 2.5 * Math.sin(this.time * 0.7 * e.wander + e.phase * 2))); // varannan ovanför, varannan under din nos
        wantY = (height - e.y) * 0.9;
      } else if (isInt && ship.alive) {
        // Alien Interceptor: egen hjärna (interceptorai.ts), dt-baserad och Cloak-säker (ser bara perceive()).
        const b = e.ib ?? (e.ib = new IntBrain());
        if (b.seed !== e.phase) { intRoll(b, e.phase); b.dir = e.dir; } // ny individ (eller respawn): behåll nosens riktning, ingen vändning
        b.acc += dt; b.think -= dt;
        if (b.think <= 0) { b.think = INT_THINK * (0.85 + 0.3 * b.aggr); intThink(b, ship.velTheta * RADIUS, ship.velY, this.aiCloaked); }
        const contact = (ENEMY_DEFS.spets.radius * enemyHit() + TUNING.shipHit) * TUNING.modelScale;
        const prev = b.state;
        intSteer(b, dt, this.time, angleDiff(ship.theta, e.theta) * RADIUS, ship.y - e.y, ship.y, ship.velY, e.velTheta * RADIUS, contact, this.intAtt < 2 && this.time - this.intLastStart > 1.2 && !this.aiCloaked, Y_MIN, Y_MAX, e.y, ship.velTheta * RADIUS, e.velY);
        if (prev === INT_STALK && b.state === INT_SETUP) { this.intAtt++; this.intLastStart = this.time; } // en attackplats tas
        if (intAttacking(b)) this.intAttNext++;
        wantTheta = b.wantVx / RADIUS; wantY = b.wantVy; accT = accY = b.gain; e.dir = b.dir;
        this.intWeapon(e, b, angleDiff(ship.theta, e.theta) * RADIUS, ship.velTheta * RADIUS, dt, hooks);
      } else if (isGem && ship.alive) {
        // Alien Gemini (Analytikern): egen hjärna (geminiai.ts), dt-baserad och Cloak-säker (ser bara perceive()).
        const b = e.gb ?? (e.gb = new GemBrain());
        if (b.seed !== e.phase) gemRoll(b, e.phase); // ny individ (eller respawn)
        b.acc += dt; b.think -= dt;
        if (b.think <= 0) { b.think = GEM_THINK * (0.9 + 0.2 * b.patience); gemThink(b, ship.velTheta * RADIUS, ship.velY, this.aiCloaked); }
        const contact = (this.rad('tvilling') * enemyHit() + TUNING.shipHit) * TUNING.modelScale;
        const prev = b.state, wasChg = b.cState === 1;
        if (wasChg) this.coord.hold();
        gemSteer(b, dt, this.time, angleDiff(ship.theta, e.theta) * RADIUS, ship.y - e.y, ship.velTheta * RADIUS, ship.velY, e.velTheta * RADIUS, e.velY, ship.y, e.y, contact, this.gemAtt < 2 && this.time - this.gemLastStart > 1.5 && !this.aiCloaked, Y_MIN, Y_MAX,
          this.time >= b.cReady && this.cryoLive + this.cryoChg < 2 && this.time + b.cWarn - this.cryoLastFire >= 2.5 && !this.aiCloaked && this.coord.canStart(e.cid, this.time, W_GEM, e.entryT > 0, this.time >= b.cReady));
        if (b.cState === 1) { this.cryoChgNext++; if (!wasChg) { this.coord.reserve(); this.cryoChg++; this.cryoLastFire = this.time + b.cWarn; hooks.geminiCharge?.(); } } // laddningen reserverar plats och tid
        if (b.cFire) { b.cFire = false; this.fireCryo(e, b, hooks); }
        if (prev === GEM_HOLD && b.state === GEM_PROBE) { this.gemAtt++; this.gemLastStart = this.time; } // en Probe-plats tas (högst två, aldrig samtidig start)
        if (gemAttacking(b)) this.gemAttNext++;
        wantTheta = b.wantVx / RADIUS; wantY = b.wantVy; accT = accY = b.gain; e.dir = b.dir;
      } else if (isHun && ship.alive) {
        // Alien Hunter (Rovdjuret): egen hjärna (hunterai.ts), dt-baserad och Cloak-säker (ser bara perceive()).
        const b = e.hb ?? (e.hb = new HunBrain());
        if (b.seed !== e.phase) hunRoll(b, e.phase); // ny individ (eller respawn)
        b.acc += dt; b.think -= dt;
        if (b.think <= 0) { b.think = HUN_THINK * (0.9 + 0.2 * b.react); hunThink(b, ship.velTheta * RADIUS, ship.velY, ship.facing, this.aiCloaked); }
        const contact = (ENEMY_DEFS.fat.radius * enemyHit() + TUNING.shipHit) * TUNING.modelScale;
        const prev = b.state;
        const lanceOk = b.lState === 0 && this.time >= b.lReady && this.hunLive + this.hunChg < 2 && this.time + b.lWarn - this.hunLastFire >= 2 && !this.aiCloaked && this.ship.cryoT <= 0; // Predator Lance: redo, kapacitet, 2 s globalt, inte under Cryo (rättvisespärr, ingen AI-information)
        hunSteer(b, dt, this.time, angleDiff(ship.theta, e.theta) * RADIUS, ship.y - e.y, ship.velTheta * RADIUS, ship.velY, e.velTheta * RADIUS, e.velY, ship.y, e.y, contact, this.hunAtt < 2 && this.time - this.hunLastStart > 2 && !this.aiCloaked, Y_MIN, Y_MAX, lanceOk ? hunLanceMin(angleDiff(e.theta, ship.theta) * ship.velTheta > 0 ? Math.abs(ship.velTheta) * RADIUS : 0, TUNING.shipSpeedAngular) + HUN_MUZZLE_FWD * hunterUnitRef() + 0.5 : 0, !this.onScreen || this.onScreen(e.theta));
        if (prev !== HUN_COMMIT && b.state === HUN_COMMIT) { this.hunAtt++; this.hunLastStart = this.time; } // en attackplats tas (högst två, minst 2 s mellan starter)
        this.hunLance(e, b, ship, prev, lanceOk, dt, hooks);
        if (hunAttacking(b)) this.hunAttNext++;
        wantTheta = b.wantVx / RADIUS; wantY = b.wantVy; accT = accY = b.gain; e.dir = b.dir;
      } else if (TRIANGLE_KINDS.includes(e.kind)) {
        // Trianglar gör anfall: de flyger rakt mot spelaren, siktar in sig på spelarens höjd, skjuter rakt fram,
        // flyger förbi och vänder utom bild för nästa anfall. De vänder aldrig synligt.
        e.flipTimer -= dt;
        const toShip = angleDiff(ship.theta, e.theta);
        if (ship.alive && e.flipTimer <= 0 && Math.abs(toShip) > 1.1 && e.dir !== (toShip >= 0 ? 1 : -1)) {
          e.dir = toShip >= 0 ? 1 : -1; e.flipTimer = 7 + Math.random() * 6; // lång paus mellan anfallen
        }
        wantTheta = (e.dir * TUNING.enemySpeed * 1.5 * e.speedMul * behind) / RADIUS;
        const wiggle = Math.sin(this.time * 0.5 * e.wander + e.phase * 2) * 2;
        wantY = ship.alive && toShip * e.dir > 0 && Math.abs(toShip) < 2.2 ? (ship.y - e.y) * 1.4 + wiggle * 0.3 : wiggle;
      } else if (ship.alive) {
        // Flocken omringar dig: några går ovanför, några under och några bakom. Vaktar fienden en kristall ligger den vid den.
        const drift = Math.sin(this.time * 0.35 * e.wander + e.phase) * 0.25;
        let spot: number, height: number;
        if (e.guard) { spot = e.guard.theta; height = e.guard.y + (e.role === 1 ? -1.2 : 1.2); }
        else if (this.level === 4) { // bana 4: alla håller sig framför dig, varannan ovanför och varannan under din nos
          spot = ship.theta + ship.facing * (0.25 + Math.abs(e.orbit) * 0.45) + drift * 0.4;
          height = ship.y + (e.role % 2 === 0 ? 4.5 : -4.5);
        }
        else if (e.role === 2) {
          spot = ship.theta - ship.facing * (0.2 + Math.abs(e.orbit) * 0.3) + drift * 0.4;
          // Först förbi dig över eller under, sedan in bakom dig på din höjd. Aldrig rakt igenom dig.
          const stillAhead = angleDiff(e.theta, ship.theta) * RADIUS * ship.facing > -5;
          height = stillAhead ? ship.y + (e.y >= ship.y && ship.y < Y_MAX - 5 || ship.y < Y_MIN + 5 ? 5.5 : -5.5) : ship.y;
        }
        else { spot = ship.theta + e.orbit * 0.6 + drift; height = ship.y + (e.role === 0 ? 4.5 : -4.5); }
        const d = angleDiff(spot, e.theta);
        wantTheta = Math.sign(d) * Math.min((TUNING.enemySpeed * 1.5 * e.speedMul * behind) / RADIUS, Math.abs(d) * 3);
        height = Math.min(Y_MAX - 0.5, Math.max(Y_MIN + 0.5, height));
        wantY = (height - e.y) * (e.guard ? 1.2 : 0.8) + Math.sin(this.time * 0.5 * e.wander + e.phase * 2) * 1.2;
        // Ur skottlinjen: ligger den framför din nos på din höjd glider den undan uppåt eller nedåt i en båge.
        const ahead = angleDiff(e.theta, ship.theta) * RADIUS * ship.facing;
        const off = e.y - ship.y;
        if (ahead > 4 && ahead < 30 && Math.abs(off) < 2.5) {
          let away = off >= 0 ? 1 : -1;
          if (e.y > Y_MAX - 2) away = -1; else if (e.y < Y_MIN + 2) away = 1;
          wantY = away * 5;
        }
      } else {
        wantTheta = e.speedMul * 0.1;
        wantY = 0;
      }
      if (ship.alive && !fleeing && (isEnf || isInt || isGem || isHun) && !this.aiCloaked && this.tac.lockW[e.cid] > 0 && this.tac.lockTok[e.cid] === e.phase && this.tac.lockUntil[e.cid] > this.time && this.anchorOk(e)) { // Coordinator: låst position som råd, högst hjärnans egen fart
        const kc = e.kind === 'skold' ? K_ENF : e.kind === 'spets' ? K_INT : e.kind === 'tvilling' ? K_GEM : K_HUN, cap = ANCHOR_CAP[kc], w = this.tac.lockW[e.cid];
        const vx = Math.max(-cap, Math.min(cap, angleDiff(this.tac.lockTh[e.cid], e.theta) * RADIUS * 0.6)) / RADIUS, vy = Math.max(-6, Math.min(6, (this.tac.lockY[e.cid] - e.y) * 0.8));
        wantTheta += (vx - wantTheta) * w; wantY += (vy - wantY) * w;
        if (kc === K_ENF && e.eb && this.tac.cls === 1 && this.tac.enfIntercept) { // avskärningens syfte är att stänga vägen: när du närmar dig (14–40 enheter framför dig, uppfattat läge) går Enforcern direkt till Engage, där dess vanliga villkor för laddning gäller (avstånd, höjd, attackbudget, nedkylning, förvarning)
          const ahead = angleDiff(e.theta, ship.theta) * RADIUS * ship.facing;
          if (ahead > 14 && ahead < 40) { e.eb.state = ENF_ENGAGE; e.eb.stateT = 4; }
        }
        if (kc === K_INT && e.ib && this.tac.cls === 1) { // avskärningens syfte är ett anfall: framme 18–46 enheter framför spelaren går Interceptorn direkt in i Setup (brainens egna villkor och marginaler gäller)
          const ahead = angleDiff(e.theta, this.ship.theta) * RADIUS * this.ship.facing;
          if (ahead > 18 && ahead < 46) e.ib.stateT = Math.min(e.ib.stateT, 0.1);
        }
      }
      if (ship.alive && !fleeing && (isEnf || isInt || isGem || isHun)) wantY += this.lineAvoid(e);
      if (this.avoidOn && ship.alive && !fleeing && !this.aiCloaked && (isEnf || isInt || isGem || isHun)) { // prediktivt kollisionsundvikande: företräde framför positionsråd, god tid och mjukt, med fiendens egen fart
        const p = this.perceive(e.phase), contact = (this.rad(e.kind, e.elite) * enemyHit() + TUNING.shipHit) * TUNING.modelScale;
        const sg = e.y >= p.y ? 1 : -1, capA = isEnf ? 8 : isInt ? 11 : 9;
        avoidVector(this.avoidTmp, angleDiff(e.theta, p.theta) * RADIUS, e.y - p.y, (e.velTheta - p.velTheta) * RADIUS, e.velY - p.velY, contact + 1.6, 1.6, e.y > Y_MAX - 3 ? -1 : e.y < Y_MIN + 3 ? 1 : sg);
        wantTheta += (this.avoidTmp.x * capA) / RADIUS; wantY += this.avoidTmp.y * capA;
      } // Defensive Intelligence: ut ur din nos-linje när den inte attackerar
      wantY += Math.sin(this.time * 1.7 + e.phase) * (isEnf || (isInt && ship.alive) || (isGem && ship.alive) || (isHun && ship.alive) ? 0 : 2);
      if (!fleeing) { if (isEnf && e.eb) this.dodgeSmart(e, dt, enfRecovering(e.eb) ? 0 : TUNING.enemyDodge * (e.eb.dodgeP / 0.7), 0.8, 0.18, 0.3, 8.5, 1.4); else if (isHun && e.hb && ship.alive) this.dodgeSmart(e, dt, hunRecovering(e.hb) || e.hb.state === HUN_HUNT ? 0 : TUNING.enemyDodge * (e.hb.dodgeP / 0.7), 0.8, 0.18, 0.3, 8.5, 1.2); else if (isGem && e.gb && ship.alive) this.dodgeSmart(e, dt, gemRecovering(e.gb) || e.gb.state === GEM_PROBE ? 0 : TUNING.enemyDodge * (e.gb.dodgeP / 0.7), 0.8, 0.17, 0.3, 8.5, 1.1); else if (isInt && e.ib && ship.alive) this.dodgeSmart(e, dt, intRecovering(e.ib) || e.ib.state === INT_STRIKE ? 0 : TUNING.enemyDodge * (e.ib.dodgeP / 0.7), 0.7, 0.15, 0.25, 11, 0.9); else this.dodge(e, dt); } // Interceptor: ingen väjning under Strike eller Recover
      e.velTheta = approach(e.velTheta, wantTheta, accT, dt);
      // Under väjningen följer farten en mjuk klockkurva (noll i början och slutet), så rörelsen ser ut som ett styrt undanglid.
      e.velY = e.dodgeTime > 0
        ? approach(e.velY, e.dodgeDir * (e.dodgeSpd || DODGE_SPEED) * Math.sin(Math.PI * (1 - e.dodgeTime / DODGE_TIME)), 8, dt)
        : approach(e.velY, wantY, accY, dt);
      e.theta = wrapAngle(e.theta + e.velTheta * dt);
      e.y = Math.min(Y_MAX, Math.max(Y_MIN, e.y + e.velY * dt));
      if (ship.alive && !fleeing) {
        if (isHun && e.hb) e.facing = e.hb.dir; // Hunter: nosen följer färdriktningen (brainens vändningsspärr)
        else if (isEnf || isGem) { const fd = angleDiff(ship.theta, e.theta) * RADIUS; if (fd > 3) e.facing = 1; else if (fd < -3) e.facing = -1; } // Enforcer: vänder sig först när du är tydligt åt andra hållet (ingen fladder)
        else e.facing = angleDiff(ship.theta, e.theta) >= 0 ? 1 : -1; // vänder sig mot spelaren
        if (this.level === 4 && e.kind === 'spets') e.dir = e.facing; // nosen mot dig
        if (this.level === 1 && e.kind === 'fat' && e.guard && this.boss.enter <= 0 && !this.l1Flee) this.guardLance(e, dt, hooks); // kristallvaktande Hunter: vaktar som förut men skjuter Predator Lance (samma regler som en vanlig Hunter)
        if (this.level === 1 && e.kind === 'skold' && e.guard && !this.homingMissiles && this.boss.enter <= 0 && !this.l1Flee) this.guardBolt(e, dt, hooks); // kristallvaktande Enforcer: vaktar som förut men skjuter Heavy Plasma Bolt (samma regler som en vanlig Enforcer)
        if (this.level === 1 && e.kind === 'tvilling' && e.guard && this.boss.enter <= 0 && !this.l1Flee) this.guardCryo(e, dt, hooks); // kristallvaktande Gemini: vaktar som förut men behåller sitt vapen
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          if (isEnf || (this.level === 1 && e.kind === 'skold' && !this.homingMissiles)) e.fireTimer = 0.5; // Enforcer på bana 1 skjuter bara Heavy Plasma Bolt (releaseBolt), även som kristallvakt (guardBolt); det gamla laser-skottet finns inte för Enforcer på bana 1
          else if (this.level === 1 && e.kind === 'fat') e.fireTimer = 0.5; // Hunter på bana 1 skjuter bara Predator Lance (hunLance), även som kristallvakt (guardLance); det gamla droppskottet finns inte på bana 1
          else if (this.level === 1 && (e.kind === 'spets' || e.kind === 'tvilling')) e.fireTimer = 0.5; // Gemini på bana 1 skjuter bara Cryo Pulse via hjärnan (fireCryo)
          else this.fireEnemy(e, hooks);
        }
      }
    }

    // i slow motion går fiendens skott halvt så fort till, så att planet hinner vrida undan innan de är framme.
    // Inte mindre än hälften: skottet ska ha passerat innan väjningens skydd tar slut.
    const shotBrake = 1 - 0.5 * Math.min(1, (1 - this.timeScale) / 0.8); // fiendeskottens extra broms under slow motion (Perfect Stealth)
    const shot = this.timeScale >= 1 ? dt : this.hyperOn && this.hyperK < 1 ? (realDt / this.timeScale) * Math.min(this.timeScale * shotBrake, this.hyperK) : dt * shotBrake; // Hypershift samtidigt: den långsammaste av de två faktorerna gäller, de multipliceras inte
    for (const b of this.enemyBullets) {
      if (!b.alive) continue;
      if (b.turn > 0 && this.ship.alive) this.steerMissile(b, shot);
      b.theta = wrapAngle(b.theta + b.velTheta * shot);
      b.y += b.velY * shot;
      b.life -= shot; b.age += shot;
      if (b.life <= 0 || b.y < Y_MIN - 0.5 || b.y > HEIGHT + 1) b.alive = false;
    }
    if (this.hyperOn) { dt = realDt; this.time = realTime; } // tillbaka till spelets klocka

    if (this.contactSafeT > 0) this.contactSafeT = Math.max(0, this.contactSafeT - dt);
    if (this.ambushWasGhost && !this.boss.ghost && this.boss.active && this.inBossBox()) this.ambushGraceT = AMBUSH_GRACE; // landade medan du stod i träffytan
    this.ambushWasGhost = this.boss.ghost;
    if (this.ambushGraceT > 0) { this.ambushGraceT = Math.max(0, this.ambushGraceT - dt); if (!this.inBossBox()) this.ambushGraceT = 0; }
    if (this.boss.active && this.boss.enter > 0) {
      if (this.entranceOn) this.entr.step(dt, this.boss, this.fillEntrObs(bossShape().ry)); // bana 1: entrén flyttar och poserar bossen (i spelets tid, så slow motion sträcker den)
      this.boss.enter -= dt;
      if (this.boss.enter <= 0) {
        this.boss.enter = 0;
        if (this.entranceOn) { this.entranceOn = false; this.handoverPending = true; this.contactSafeT = this.inBossBox() ? CONTACT_SAFE_TIME : 0; } // hjärnan tar över från bossens nuvarande läge och fart
        for (const e of this.enemies) e.alive = false;
        hooks.bossArrived?.(this.boss);
        if (this.level === 2) { this.stingLeft = this.boss.rage ? 2 : 1; this.stingT = 0; }
      }
    } else if (this.boss.active) {
      const bs = this.boss;
      bs.flash = Math.max(0, bs.flash - dt);
      if (bs.burrow) { // nedgrävd: står still och är borta, och bryter sedan upp en bit framför dig
        bs.burrowT += dt; bs.velT = 0; bs.velY = 0;
        if (bs.burrowT >= SINK_TIME + bs.goneFor) this.surface();
      } else {
        if (this.level === 3) this.moveUfoBoss(dt); else if (this.level === 1 && this.bossBrain && TUNING.boss1Brain > 0) this.moveBoss1(dt); else this.moveBoss(dt); // bana 3:s boss står stilla i sidled; bana 1:s boss har hjärnan (när den är på)
        this.updateBossAttacks(dt, hooks); // tefatet använder samma skottring och stråle som bana 1:s boss, men från kärnan under
        if (this.level === 2) { bs.nextBurrow -= dt; if (bs.nextBurrow <= 0) { bs.burrow = true; bs.burrowT = 0; this.stingLeft = 0; bs.goneFor = 2 + Math.random() * 2.5; } }
      }
    }
    this.updateWave(dt, hooks);
    this.updateStorm(dt, hooks);
    this.updateBurst(dt, input, hooks);
    this.updatePulse(dt);
    this.updateCrystals(dt, hooks);
    this.collide(hooks);
  }

  private hunterPause = 0;
  /** Sandstormens klocka (sekunder på bana 2) och ?storm (ligger på hela tiden, för test). */
  private stormT = 0;
  forceStorm = false;
  /** 0–1: stormens styrka just nu. Samma kurva som den som ritas. */
  get storm(): number { return this.level !== 2 ? 0 : this.forceStorm ? 1 : stormAmount(this.stormT, TUNING.stormEvery); }

  /** Vindbyar i stormen: skiftande knuffar upp och ner på planet, aldrig ner i marken eller upp i taket. Styrka och riktning växlar. */
  private applyWind(dt: number): void {
    const s = this.storm, ship = this.ship;
    if (s <= 0 || TUNING.stormPush <= 0 || ship.arrive > 0) return;
    const gust = Math.sin(this.stormT * 1.1) * Math.sin(this.stormT * 0.43 + 1.7); // -1..1, växlar håll
    let dy = s * TUNING.stormPush * gust * dt;
    if (dy < 0 && ship.y + dy < Y_MIN + 1.5) dy = 0;
    if (dy > 0 && ship.y + dy > Y_MAX - 1) dy = 0;
    ship.y += dy;
  }

  /** Bana 2:s manus: sköldskytten från bana 1 kommer in i fasen och håller sig nära dig och skjuter. Skjuts den ner kommer nästa efter en paus. */
  private shooterPause = 0;
  private sendShooter(dt: number): void {
    const want = stage2Counts(this.stageTime).shooters;
    if (this.boss.active || this.targetEnemies <= 0 || this.enemies.filter((e) => e.alive && e.kind === 'skold').length >= want) return;
    this.shooterPause -= dt;
    if (this.shooterPause > 0) return;
    const e = this.enemies.find((x) => !x.alive);
    if (!e) return;
    this.shooterPause = 5 + Math.random() * 4;
    e.kind = 'skold'; e.hitFlash = 0; e.flashGap = 0; e.dodgeTime = 0;
    this.placeEnemy(e, this.ship.theta + (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 0.5)); // en bit bort, ur bild
    e.role = Math.random() < 0.5 ? 0 : 1; // ovanför eller under dig, aldrig bakom
  }

  /** Bana 2: sekunder sedan banan började (styr manuset STAGE2). Kan sättas för test (?fas=). */
  stageTime = 0;
  private fleetCount = 0;

  /** En jägare i taget anfaller; efter första kristallrundan får en andra ibland vara med. De andra väntar utom bild. */
  private sendHunter(dt: number): void {
    this.hunterPause -= dt;
    if (this.hunterPause > 0) return;
    const busy = this.enemies.filter((e) => e.alive && e.kind === 'jagare' && !e.waiting).length;
    const slots = stage2Counts(this.stageTime).hunters; // manuset: jägaren kommer först i fas 2, och fler senare
    const waiting = this.enemies.filter((e) => e.alive && e.waiting);
    if (busy >= slots || !waiting.length) return;
    this.launchHunter(waiting[Math.floor(Math.random() * waiting.length)]);
    this.hunterPause = slots > 1 ? 3 + Math.random() * 4 : HUNTER_PAUSE; // en eventuell andra dröjer
  }

  /** Jägaren lämnar väntläget och kommer in framifrån. */
  private launchHunter(e: Enemy): void {
    const ship = this.ship;
    e.waiting = false; e.fired = false; e.charge = 0; e.flee = 0; e.fireTimer = 0; e.flipTimer = 0; e.volley = 0; e.dodgeTime = 0;
    e.theta = wrapAngle(ship.theta + (ship.facing * HUNTER_ENTER) / RADIUS);
    e.y = Math.min(Y_MAX, Math.max(Y_MIN, ship.y + (e.orbit > 0 ? 3 : -3)));
    e.dir = ship.facing === 1 ? -1 : 1;
    e.velTheta = (e.dir * TUNING.hunterSpeed) / RADIUS; e.velY = 0;
  }

  /**
   * Bana 3:s turordning: en sorts fiende kommer in i taget. Tefat, paus, tefat, paus, jägaren (tills den skjutits ner eller
   * stuckit), halvmånarna, paus, och om igen. Halvmånarna stannar tills du eller de är döda, så turordningen fortsätter medan de finns kvar.
   */
  private l3Step = L3_ORDER.length - 1; // börjar med pausen, så att första svärmen kommer en stund efter start
  private l3Timer = 0;
  private l3Busy = false; // tefat eller jägare är ute, och steget väntar på att de ska bli klara
  private runLevel3(dt: number): void {
    if (this.targetEnemies <= 0) return;
    const step = L3_ORDER[this.l3Step];
    if (step === 'paus') { this.l3Timer -= dt; if (this.l3Timer <= 0) this.nextL3(); return; }
    if (step === 'halvmane') { this.spawnMoons(); this.nextL3(); return; }
    if (step === 'tefat') {
      const out = this.enemies.slice(MOON_MAX, MOON_MAX + TEFAT_MAX).some((e) => e.alive);
      if (!this.l3Busy) { if (!out) { this.spawnTefat(); this.l3Busy = true; } return; } // en kvarbliven svärm får flyga klart först
      if (!out) this.nextL3(); // svärmen är borta: nedskjuten eller har flugit förbi
      return;
    }
    const h = this.enemies[MOON_MAX + TEFAT_MAX]; // jägaren
    if (!this.l3Busy) { if (h.alive && h.waiting) { this.launchHunter(h); this.l3Busy = true; } return; }
    if (!h.alive || h.waiting) this.nextL3(); // nedskjuten (väntar då på nästa tur) eller har stuckit
  }

  /**
   * Bana 4:s vågor, en grupp i taget och aldrig alla samtidigt: UFO:n, paus, de nya skyttarna från båda sidor, paus, jägaren ensam,
   * paus, en blandad våg (ett UFO och två skyttar), paus, och om igen. Varje varv blir lite större (tredje UFO:t, tredje skytten).
   * Nästa våg kommer först när den förra är nedskjuten.
   */
  private l4Step = L4_ORDER.length - 1;
  private l4Timer = 0;
  private l4Age = 0; // sekunder sedan senaste vågen kom in
  private l4Busy = false;
  private l4Round = -1;
  private l4Out(): number { return this.enemies.filter((e, i) => e.alive && i !== L4_HUNTER && i <= L4_HUNTER + L4_DRONES).length; }
  private runLevel4(dt: number): void {
    if (this.targetEnemies <= 0) return;
    const step = L4_ORDER[this.l4Step];
    if (step === 'paus') { this.l4Timer -= dt; if (this.l4Timer <= 0) this.nextL4(); return; }
    if (step === 'jagare') { // jägaren kommer ensam: först när de andra är nedskjutna
      const h = this.enemies[L4_FIGHTERS + L4_UFOS.length];
      if (!this.l4Busy) { if (h.alive && h.waiting && this.l4Out() === 0) { this.launchHunter(h); this.l4Busy = true; } return; }
      if (!h.alive || h.waiting) this.nextL4(); // nedskjuten (väntar då på nästa tur) eller har stuckit
      return;
    }
    const out = this.l4Out();
    if (!this.l4Busy) {
      const big = this.l4Round > 0;
      const [ufos, fighters, drones] = step === 'ufo' ? [3, 0, 0] : step === 'jakt' ? [0, big ? 4 : 3, 0] : step === 'tung' ? [0, 0, Math.min(L4_DRONES, 1 + Math.max(0, this.l4Round))] : [2, big ? 4 : 3, 0];
      if (L4_MAX_OUT - out < Math.min(2, ufos + fighters + drones)) return; // ingen plats: vänta tills några fallit
      this.spawnL4(ufos, fighters, drones);
      this.l4Busy = true; this.l4Age = 0;
      return;
    }
    this.l4Age += dt;
    if (out <= 1 || this.l4Age > L4_OVERLAP) this.nextL4(); // nästan död: nästa våg kommer, och banan blir aldrig tom
  }

  private nextL4(): void {
    this.l4Step = (this.l4Step + 1) % L4_ORDER.length;
    if (this.l4Step === 0) this.l4Round++;
    this.l4Busy = false;
    this.l4Timer = L4_PAUSE;
  }

  /** Släpper in UFO:n, skyttar och drönare framifrån utom bild, bara på lediga platser och så att högst L4_MAX_OUT är ute. Ingen skjuter de första sekunderna. */
  private spawnL4(ufos: number, fighters: number, drones = 0): void {
    const ship = this.ship;
    let room = L4_MAX_OUT - this.l4Out();
    const put = (e: Enemy, side: 1 | -1, extra: number): void => {
      this.placeEnemy(e, ship.theta + (side * (L4_ENTER + extra)) / RADIUS);
      e.y = Math.min(Y_MAX - 0.5, Math.max(Y_MIN + 0.5, ship.y + (Math.random() - 0.5) * 8));
      e.hitFlash = 0; e.flashGap = 0; e.dodgeTime = 0; e.guard = null;
      e.fireTimer = 2.5 + Math.random() * 1.5; // ingen skjuter första stunden efter att de kommit in
    };
    const firstSide: 1 | -1 = ship.facing; // alla kommer in framifrån, åt det håll du flyger
    const freeUfos = this.enemies.slice(0, L4_UFOS.length).filter((e) => !e.alive);
    for (let i = 0; i < ufos && i < freeUfos.length && room > 0; i++, room--) { put(freeUfos[i], firstSide, i * 4); freeUfos[i].role = i % 3; }
    const freeFighters = this.enemies.slice(L4_UFOS.length, L4_UFOS.length + L4_FIGHTERS).filter((e) => !e.alive);
    for (let i = 0; i < fighters && i < freeFighters.length && room > 0; i++, room--) {
      const e = freeFighters[i];
      put(e, firstSide, i * 4);
      e.orbit = firstSide * 0.5; // de håller sig framför dig
      e.role = i; // olika avstånd, och varannan ovanför och varannan under din nos, så att de inte flyger i hop
    }
    // tunga drönare: långsamma (som flocken, men med låg fart), tål fler träffar
    const freeDrones = this.enemies.slice(L4_HUNTER + 1, L4_HUNTER + 1 + L4_DRONES).filter((e) => !e.alive);
    for (let i = 0; i < drones && i < freeDrones.length && room > 0; i++, room--) {
      const e = freeDrones[i];
      put(e, firstSide, i * 6);
      e.hp = L4_DRONE_HP; e.speedMul = 0.45; e.role = i % 3;
    }
  }

  private nextL3(): void {
    this.l3Step = (this.l3Step + 1) % L3_ORDER.length;
    this.l3Busy = false;
    this.l3Timer = TUNING.level3Pause;
  }

  /**
   * Jägaren (bana 2): kommer in framifrån, laddar i en sekund (varningen), skjuter ett spjutskott rakt fram och sticker.
   * Jagar du den vänder den efter en stund och gör om det.
   */
  private updateHunter(e: Enemy, dt: number, hooks: Hooks): void {
    const ship = this.perceive(e.phase);
    if (e.waiting) { // väntar på andra sidan banan, där den varken syns eller träffas
      e.theta = wrapAngle(ship.theta + Math.PI + e.orbit * 0.5);
      e.velTheta = 0; e.velY = 0; e.charge = 0;
      return;
    }
    const toShip: 1 | -1 = angleDiff(ship.theta, e.theta) >= 0 ? 1 : -1;
    const gap = Math.abs(angleDiff(ship.theta, e.theta)) * RADIUS;
    const chase = Math.max(0, -toShip * ship.velTheta * RADIUS); // så fort flyger du mot den
    const side = (e.orbit > 0 && ship.y < Y_MAX - 5) || ship.y < Y_MIN + 5 ? 1 : -1;
    const aligned = Math.abs(ship.y - e.y) < 1.5;
    const free = !this.enemies.some((x) => x.alive && x.charge > 0); // aldrig två laddningar samtidigt
    let wantTheta = e.dir * 5, wantY = 0; // enheter/s
    let attack = false;
    e.flipTimer -= dt; e.fireTimer -= dt;
    // Bana 2:s manus gör jägaren smartare fas för fas: siktar framför dig, väjer för dina skott och skjuter salvor. Andra banor: som förut.
    const sm = this.level === 2 ? stage2Phase(this.stageTime) : null;
    const lead = sm ? sm.lead * TUNING.hunterLead : 0;
    const dodgeChance = sm ? Math.min(1, sm.dodge * TUNING.hunterDodge) : 0;
    const salvo = sm ? Math.max(1, Math.min(sm.salvo, Math.round(TUNING.hunterSalvo))) : 1;
    /** Höjden den siktar på: din höjd nu, eller (med sikte framför) där du är när spjutet kommer fram. */
    const aimY = (wait: number): number => Math.min(Y_MAX, Math.max(Y_MIN, ship.y + ship.velY * lead * (wait + gap / TUNING.hunterBeamSpeed)));
    const shoot = (): void => {
      this.spawnEnemyBullet('spjut', wrapAngle(e.theta + (e.dir * hunterNose()) / RADIUS), e.y, e.dir * TUNING.hunterBeamSpeed, 0, 70 / TUNING.hunterBeamSpeed);
      hooks.enemyShot('spjut');
    };
    const finish = (): void => {
      e.fired = true;
      e.flee = HUNTER_FLEE;
      e.dir = toShip === 1 ? -1 : 1; // vänder en gång och sticker rakt iväg
      e.fireTimer = TUNING.hunterEvery;
    };
    if (!ship.alive) { e.charge = 0; e.volley = 0; }
    else if (e.charge > 0) {
      e.charge -= dt;
      wantTheta = chase < 5 && gap > 12 ? e.dir * TUNING.hunterAttack : 0; // jagar du den stannar den, så att ni inte krockar
      wantY = e.charge > HUNTER_CHARGE * 0.5 ? (aimY(e.charge) - e.y) * 3 : 0; // höjden låses halvvägs, så att det går att väja
      if (e.charge <= 0) {
        e.charge = 0;
        shoot();
        if (salvo > 1) { e.volley = salvo - 1; e.volleyT = TUNING.hunterSalvoGap; } else finish();
      }
    } else if (e.volley > 0) { // resten av salvan: den står kvar och följer din höjd mellan spjuten
      e.volleyT -= dt;
      wantTheta = chase < 5 && gap > 12 ? e.dir * TUNING.hunterAttack : 0;
      wantY = (aimY(e.volleyT) - e.y) * 3;
      if (e.volleyT <= 0) {
        shoot();
        e.volleyT = TUNING.hunterSalvoGap;
        if (--e.volley <= 0) finish();
      }
    } else if (!e.fired) { // kommer in
      if (e.dir !== toShip && e.flipTimer <= 0) { e.dir = toShip; e.flipTimer = 1.5; }
      wantTheta = e.dir * (gap > HUNTER_RANGE ? TUNING.hunterSpeed : TUNING.hunterAttack);
      // bana 3: inom skotthåll men en halvmåne laddar (den får inte ladda samtidigt) → håll avståndet och följ din fart i stället för att flyga in i dig
      if (this.level === 3 && !free && e.dir === toShip && gap <= HUNTER_RANGE) wantTheta = ship.velTheta * RADIUS;
      wantY = (ship.y - e.y) * 2;
      attack = e.dir === toShip && gap <= HUNTER_RANGE && aligned;
    } else { // sticker
      e.flee -= dt;
      wantTheta = e.dir * Math.max(TUNING.hunterFlee, chase + 8); // jagad drar den alltid ifrån
      const again = chase > 5 && e.fireTimer < 0.8; // jagar du den söker den din höjd igen
      wantY = ((again ? ship.y : ship.y + side * 4.5) - e.y) * (again ? 3 : 2);
      const room = 14 + chase * 0.9;
      attack = again && e.flee <= 0 && e.fireTimer <= 0 && gap >= room && gap <= HUNTER_RANGE && aligned;
      if (gap > HUNTER_GONE) { e.waiting = true; this.hunterPause = Math.max(this.hunterPause, HUNTER_PAUSE); }
    }
    if (attack && free) {
      e.charge = HUNTER_CHARGE;
      e.dir = toShip;
      hooks.enemyCharge?.(e);
    }
    if (e.charge > 0 || e.volley > 0) e.dodgeTime = 0; // siktar den, gäller siktet och inte väjningen
    else if (dodgeChance > 0) this.dodge(e, dt, dodgeChance); // väjer inte medan den siktar, och inte mitt i en salva
    e.velTheta = approach(e.velTheta, wantTheta / RADIUS, 4, dt);
    e.velY = e.dodgeTime > 0
      ? approach(e.velY, e.dodgeDir * DODGE_SPEED * Math.sin(Math.PI * (1 - e.dodgeTime / DODGE_TIME)), 8, dt) // samma mjuka väjning som de andra fienderna
      : approach(e.velY, wantY, 4, dt);
    e.theta = wrapAngle(e.theta + e.velTheta * dt);
    e.y = Math.min(Y_MAX, Math.max(Y_MIN, e.y + e.velY * dt));
    e.facing = e.dir;
  }

  /** Tefaten (bana 3) kommer i en svärm om 4–6 framifrån. Turordningen skickar nästa först när den förra är borta, så högst sex finns samtidigt. */
  private spawnTefat(): void {
    const pool = this.enemies.slice(MOON_MAX, MOON_MAX + TEFAT_MAX);
    if (pool.some((e) => e.alive)) return;
    const ship = this.perceive(0), n = 4 + Math.floor(Math.random() * 3);
    pool.slice(0, n).forEach((e, i) => {
      e.kind = 'tefat'; e.alive = true; e.waiting = false; e.guard = null; e.dodgeTime = 0; e.charge = 0; e.hitFlash = 0;
      e.dir = ship.facing === 1 ? -1 : 1; // mot dig
      e.theta = wrapAngle(ship.theta + (ship.facing * (TEFAT_ENTER + i * 3.2 + Math.random() * 2)) / RADIUS);
      e.y = Math.min(Y_MAX - 0.5, Math.max(Y_MIN + 0.5, ship.y + (Math.random() - 0.5) * 9));
      e.phase = Math.random() * 6.28; e.travel = Math.random() * 6.28; // sicksackens läge och snurrans vinkel
      e.speedMul = 0.9 + Math.random() * 0.2;
      e.velTheta = (e.dir * TUNING.tefatSpeed * e.speedMul) / RADIUS; e.velY = 0; e.facing = e.dir;
    });
  }

  /** Flyger i sicksack mot spelaren för att ramma (skjuter inte), och snurrar. De som flugit förbi försvinner långt bakom. */
  private updateTefat(e: Enemy, dt: number): void {
    const ship = this.perceive(e.phase);
    e.travel += TEFAT_SPIN * dt;
    e.phase += 3 * dt;
    const ahead = angleDiff(ship.theta, e.theta) * e.dir * RADIUS; // hur långt kvar till dig (negativt = förbi)
    const closing = Math.min(1, Math.max(0.15, ahead / 22)); // sicksacken smalnar av och siktar in sig på din höjd när de närmar sig
    const wantY = ahead > 0 ? ship.y + Math.sin(e.phase) * 5 * closing : e.y; // förbi dig: håller höjden
    e.velTheta = approach(e.velTheta, (e.dir * TUNING.tefatSpeed * e.speedMul) / RADIUS, 4, dt);
    e.velY = approach(e.velY, 3 * (wantY - e.y), 5, dt);
    e.theta = wrapAngle(e.theta + e.velTheta * dt);
    e.y = Math.min(Y_MAX, Math.max(Y_MIN, e.y + e.velY * dt));
    if (ahead < -TEFAT_GONE) e.alive = false;
  }

  private moonSpin: 1 | -1 = 1;

  /** Halvmånerna kommer i par framifrån, högst två samtidigt. Finns de kvar sedan förra varvet kommer inga nya. */
  private spawnMoons(): void {
    const pool = this.enemies.slice(0, MOON_MAX);
    const dead = pool.filter((e) => !e.alive);
    if (dead.length < MOON_MAX) return; // de stannar tills du eller de är döda: nya kommer först när båda är borta
    const ship = this.perceive(0), spin = this.moonSpin = this.moonSpin === 1 ? -1 : 1;
    dead.slice(0, MOON_MAX).forEach((e, i) => {
      e.kind = 'halvmane'; e.alive = true; e.waiting = false; e.guard = null; e.dodgeTime = 0;
      e.hp = TUNING.moonHp; e.hitFlash = 0; e.charge = 0; e.flee = 0; e.fired = false;
      e.dir = spin;
      e.phase = i * 2.1 + Math.random(); // olika läge längs bågen
      e.orbit = ship.facing; // alla kommer framifrån och följer med till din nya framsida när du vänder dig
      e.theta = wrapAngle(ship.theta + (ship.facing * (MOON_ENTER + i * 9)) / RADIUS); // inte på samma ställe
      e.y = this.moonLane(i); e.velTheta = 0; e.velY = 0; e.facing = e.dir;
    });
  }

  /**
   * Halvmånen (bana 3): flyger i en båge runt dig i stället för rakt. Den röda kulan laddar i en sekund (och den hänger
   * då nästan stilla) och den skjuter sedan en solfjäder med 3–5 röda skott mot dig.
   */
  private updateMoon(e: Enemy, dt: number): void {
    const ship = this.perceive(e.phase);
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    if (!ship.alive) e.charge = 0;
    e.phase += MOON_SPIN * (e.charge > 0 ? 0.15 : 1) * dt;
    // vänder du dig sveper den mjukt runt till din nya framsida, så att den aldrig blir kvar bakom dig
    e.orbit += Math.max(-MOON_TURN * dt, Math.min(MOON_TURN * dt, ship.facing - e.orbit));
    // en båge framför dig: aldrig närmare i sidled än avståndet i panelen
    const arc = MOON_ARC * Math.sin(e.phase), tx = e.orbit * (TUNING.moonDistance / Math.cos(MOON_ARC)) * Math.cos(arc), ty = MOON_ARC_Y * Math.sin(e.phase * 1.3);
    const targetTheta = wrapAngle(ship.theta + tx / RADIUS);
    const lane = this.moonLane(this.enemies.indexOf(e)) + ty;
    const duck = (1 - Math.abs(e.orbit)) * MOON_DUCK * (lane >= ship.y ? 1 : -1); // under svepet: håll undan i höjdled så den inte flyger in i dig
    const targetY = Math.min(Y_MAX - 0.5, Math.max(Y_MIN + 0.5, lane + duck));
    let wantTheta = 2.5 * angleDiff(targetTheta, e.theta) + ship.velTheta, wantY = 2.5 * (targetY - e.y);
    for (const o of this.enemies) { // de går aldrig in i varandra: de som kommer för nära knuffas isär
      if (o === e || !o.alive || o.kind !== 'halvmane') continue;
      const dx = angleDiff(e.theta, o.theta) * RADIUS, dy = e.y - o.y, d = Math.hypot(dx, dy);
      if (d >= MOON_SEP) continue;
      const push = (MOON_SEP - d) * 4, nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0;
      wantTheta += (nx * push) / RADIUS; wantY += ny * push;
    }
    e.velTheta = approach(e.velTheta, wantTheta, 4, dt);
    e.velY = approach(e.velY, wantY, 4, dt);
    e.theta = wrapAngle(e.theta + e.velTheta * dt);
    e.y = Math.min(Y_MAX, Math.max(Y_MIN, e.y + e.velY * dt));
    e.facing = e.velTheta >= 0 ? 1 : -1;
  }

  private moonLane(i: number): number { return Y_MIN + (Y_MAX - Y_MIN) * MOON_LANES[i % MOON_LANES.length]; }

  /**
   * Salvorna: en åt gången, uppifrån och ned (de som dött hoppas över). Bara den som skjuter härnäst laddar upp (kulan lyser starkt
   * och pulserar), de andra lyser svagt. Pausen räknas från skott till skott, och laddningen är pausens sista del.
   */
  private moonClock = 0;
  private moonTurn = 0;
  private moonShooter: Enemy | null = null;
  private runMoons(dt: number, hooks: Hooks): void {
    const pool = this.enemies.slice(0, MOON_MAX);
    const alive = pool.filter((e) => e.alive && e.kind === 'halvmane');
    if (!alive.length) { this.moonClock = TUNING.moonFirstShot; this.moonTurn = 0; this.moonShooter = null; return; }
    for (const e of alive) e.charge = 0;
    if (!this.ship.alive) return;
    let next: Enemy | null = null;
    for (let k = 0; k < MOON_MAX && !next; k++) { const c = pool[(this.moonTurn + k) % MOON_MAX]; if (c.alive && c.kind === 'halvmane') { next = c; this.moonTurn = (this.moonTurn + k) % MOON_MAX; } }
    if (!next) return;
    if (this.moonShooter && this.moonShooter !== next) this.moonClock = Math.max(this.moonClock, TUNING.moonCharge); // den som skulle skjuta dog: nästa får full laddning
    this.moonShooter = next;
    const before = this.moonClock;
    this.moonClock -= dt;
    if (this.moonClock <= TUNING.moonCharge) {
      next.charge = Math.max(0.01, this.moonClock);
      if (before > TUNING.moonCharge) hooks.enemyCharge?.(next);
    }
    if (this.moonClock <= 0) {
      next.charge = 0;
      this.fireFan(next, hooks);
      this.moonTurn = (this.moonTurn + 1) % MOON_MAX;
      this.moonClock = Math.max(TUNING.moonPause, 0.1);
      this.moonShooter = null;
    }
  }

  /** Solfjädern: 3 röda skott i en vinkel mot spelaren. */
  private fireFan(e: Enemy, hooks: Hooks): void {
    const ship = this.perceive(e.phase);
    const dx = angleDiff(ship.theta, e.theta) * RADIUS, dy = ship.y - e.y;
    const aim = Math.atan2(dy, dx), n = Math.max(1, Math.round(TUNING.moonShots)), spread = 0.55;
    const sp = TUNING.moonBulletSpeed;
    for (let i = 0; i < n; i++) {
      const a = aim + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread);
      this.spawnEnemyBullet('boll', e.theta, e.y, Math.cos(a) * sp, Math.sin(a) * sp, 3.5);
    }
    hooks.enemyShot('boll');
  }

  /** Inga krigsskepp (för test). */
  noFleet = false;
  /** Varje väjning ger slow motion (för test). */
  alwaysSlow = false;
  /** Sköldfienderna skjuter sökande robotar i stället för lasrar (?robot, för test). */
  homingMissiles = false;
  private fleetPause = 0;

  /** Krigsskeppen: fem i tätt led som dyker upp långt framför dig, svänger en gång mot din höjd och flyger rakt förbi. Skjuter inte. */
  private sendFleet(dt: number): void {
    const out = this.enemies.filter((e) => e.alive && e.kind === 'krigsskepp');
    if (this.noFleet || this.targetEnemies <= 0 || out.length > FLEET_SIZE * (stage2Counts(this.stageTime).fleets - 1)) return; // fas 1: en formation; från fas 2 högst l2Fleets
    this.fleetPause -= dt;
    if (this.fleetPause > 0) return;
    const phase = stage2Phase(this.stageTime);
    // finns det plats för en formation till kommer den snart (l2FleetGap), annars väntar vi som förut
    this.fleetPause = out.length + FLEET_SIZE < FLEET_SIZE * stage2Counts(this.stageTime).fleets ? TUNING.l2FleetGap : TUNING.fleetEvery * phase.pauseMul;
    const pattern = phase.patterns[this.fleetCount++ % phase.patterns.length];
    const ship = this.perceive(0);
    const dir: 1 | -1 = out.length ? (out[0].dir === 1 ? -1 : 1) : ship.facing === 1 ? -1 : 1; // mot dig; en andra formation kommer från andra hållet än den som redan är ute
    const toY = Math.min(Y_MAX - 0.5, Math.max(Y_MIN + 0.5, ship.y)); // din höjd när de dyker upp: byt höjd och de går förbi
    const fromY = toY + FLEET_DROP < Y_MAX - 0.5 ? toY + FLEET_DROP : toY - FLEET_DROP;
    const lo = Y_MIN + 0.5, hi = Y_MAX - 0.5;
    let i = 0;
    for (const e of this.enemies) {
      if (e.alive) continue;
      const lay = fleetLayout(pattern, i, { fromY, toY });
      e.kind = 'krigsskepp';
      e.alive = true; e.waiting = false; e.charge = 0; e.guard = null; e.dodgeTime = 0;
      e.dir = e.facing = dir;
      e.fromY = Math.min(hi, Math.max(lo, fromY + lay.fromOff)); e.toY = Math.min(hi, Math.max(lo, toY + lay.toOff));
      e.travel = lay.travel; // i grundformationen följer de efter varandra längs exakt samma bana
      e.theta = wrapAngle(ship.theta - (dir * (FLEET_SPAWN - lay.travel)) / RADIUS);
      e.y = fromY;
      e.velTheta = (dir * TUNING.fleetSpeed * phase.speedMul) / RADIUS; e.velY = 0;
      if (++i >= FLEET_SIZE) break;
    }
  }

  private updateWarship(e: Enemy, dt: number): void {
    const speed = TUNING.fleetSpeed * stage2Phase(this.stageTime).speedMul;
    const step = speed * dt;
    e.travel += step;
    e.velTheta = (e.dir * speed) / RADIUS;
    e.theta = wrapAngle(e.theta + (e.dir * step) / RADIUS);
    const y = fleetHeight(e.fromY, e.toY, e.travel);
    e.velY = (y - e.y) / dt;
    e.y = y;
    if (e.travel > FLEET_TRAVEL) e.alive = false;
  }

  /** Varje kristall får en vakt: den närmaste lediga fienden inom synhåll (högst tre vakter samtidigt). */
  private assignGuards(): void {
    for (const e of this.enemies) e.guard = null;
    let guards = 0;
    for (const c of this.crystals) {
      if (!c.alive || guards >= 3) continue;
      let best: Enemy | null = null, bestD = 25;
      for (const e of this.enemies) {
        if (!e.alive || e.guard || e.kind === 'jagare' || e.kind === 'krigsskepp' || e.kind === 'halvmane' || e.kind === 'tefat' || TRIANGLE_KINDS.includes(e.kind)) continue;
        const d = Math.hypot(angleDiff(c.theta, e.theta) * RADIUS, c.y - e.y);
        if (d < bestD) { best = e; bestD = d; }
      }
      if (best) { best.guard = c; guards++; }
    }
  }

  /**
   * Fienden ser ett av dina skott komma mot sig och kan väja upp eller ner, bort från skottets höjd.
   * Den väjer bara med en viss chans och måste vila efteråt, så det går att träffa den med bra sikte och flera skott.
   */
  private dodge(e: Enemy, dt: number, chance = TUNING.enemyDodge): void {
    if (e.dodgeTime > 0) e.dodgeTime -= dt;
    if (e.dodgeRest > 0) { e.dodgeRest -= dt; return; }
    if (chance <= 0 || e.dodgeTime > 0) return;
    const hit = (this.rad(e.kind, e.elite) * enemyHit() + BULLET_R) * TUNING.modelScale;
    for (const b of this.bullets) {
      if (!b.alive) continue;
      const ahead = angleDiff(e.theta, b.theta) * RADIUS * Math.sign(b.velTheta); // åt skottets håll: positivt = fienden ligger framför det
      const speed = Math.abs(b.velTheta) * RADIUS;
      if (ahead < 2 || ahead > speed * DODGE_SEE) continue; // skottet är på väg mot fienden och inom synhåll
      const dy = e.y - b.y;
      if (Math.abs(dy) > hit + 0.6) continue; // skottet skulle ändå missa
      e.dodgeRest = 1.2;
      if (Math.random() >= chance) return;
      e.dodgeDir = dy > 0 || (dy === 0 && e.y < (Y_MIN + Y_MAX) / 2) ? 1 : -1;
      if (e.y > Y_MAX - 2) e.dodgeDir = -1; else if (e.y < Y_MIN + 2) e.dodgeDir = 1; // väjer aldrig ut i taket eller ner i husen
      e.dodgeTime = DODGE_TIME; e.dodgeSpd = 0;
      return;
    }
  }

  /**
   * Defensive Intelligence fas A (bara Enforcer, Interceptor, Gemini och Hunter på bana 1). Skillnader mot dodge():
   * ett slumpkast per inkommande skott (inte per tidsfönster), individuell reaktionstid, väjningen startas bara om den hinner
   * flytta fienden ur träffytan före träff, och ett misslyckat kast spärrar bara 0,25 s (en genomförd väjning ger full återhämtning).
   * Personlighet: see = hur tidigt skottet upptäcks (s), react = reaktionstid (s), spd = väjningens topphastighet, rest = återhämtning efter en genomförd väjning (s).
   */
  private dodgeSmart(e: Enemy, dt: number, chance: number, see: number, reactMin: number, reactMax: number, spd: number, rest: number): void {
    if (e.dodgeTime > 0) e.dodgeTime -= dt;
    if (e.dodgeRest > 0) { e.dodgeRest -= dt; return; }
    if (chance <= 0 || e.dodgeTime > 0) { e.dfRef = null; return; }
    const hit = (this.rad(e.kind, e.elite) * enemyHit() + BULLET_R) * TUNING.modelScale;
    let tb: Bullet | null = null, tAhead = 1e9;
    for (const b of this.bullets) {
      if (!b.alive) continue;
      const ahead = angleDiff(e.theta, b.theta) * RADIUS * Math.sign(b.velTheta);
      const speed = Math.abs(b.velTheta) * RADIUS;
      if (ahead < 2 || ahead > speed * see) continue;
      if (Math.abs(e.y - b.y) > hit + 0.6) continue;
      if (ahead < tAhead) { tAhead = ahead; tb = b; }
    }
    if (!tb) { e.dfRef = null; return; }
    if (e.dfRef !== tb || tb.life > e.dfLife + 1e-6) { // ett nytt skott: ett enda slumpkast och en individuell reaktionstid
      e.dfRef = tb; e.dfYes = Math.random() < chance; e.dfT = reactMin + (reactMax - reactMin) * Math.random();
      if (!e.dfYes) e.dodgeRest = 0.25;
    }
    e.dfLife = tb.life;
    if (!e.dfYes) return;
    e.dfT -= dt;
    if (e.dfT > 0) return;
    const speed = Math.abs(tb.velTheta) * RADIUS, left = tAhead / speed; // tid kvar till träff
    const dy = e.y - tb.y;
    const need = hit + 0.15 - Math.abs(dy); // så långt måste den flytta sig i höjd
    const reach = 0.85 * spd * (DODGE_TIME / Math.PI) * (1 - Math.cos((Math.PI * Math.min(left, DODGE_TIME)) / DODGE_TIME));
    if (reach < need) return; // fysiskt omöjligt nu: ingen halvhjärtad väjning
    e.dodgeDir = dy > 0 || (dy === 0 && e.y < (Y_MIN + Y_MAX) / 2) ? 1 : -1;
    if (e.y > Y_MAX - 2) e.dodgeDir = -1; else if (e.y < Y_MIN + 2) e.dodgeDir = 1;
    e.dodgeTime = DODGE_TIME; e.dodgeSpd = spd; e.dodgeRest = rest; e.dfRef = null;
  }

  /** Prediktivt kollisionsundvikande för de fyra hjärnfienderna (av = bara för jämförelse i test). */
  avoidOn = true; private avoidTmp = { x: 0, y: 0 };

  /** Fas B: fyller enhetsdata och låter gruppen fatta ett gemensamt beslut (ca 4 Hz, O(n)). Bara uppfattad (Cloak-säker) information om spelaren. */
  private tacticsThink(): void {
    const t = this.tac; t.begin();
    for (const e of this.enemies) {
      if (!e.alive || e.guard) continue;
      const k = e.kind === 'skold' ? K_ENF : e.kind === 'spets' ? K_INT : e.kind === 'tvilling' ? K_GEM : e.kind === 'fat' ? K_HUN : 0;
      if (k) t.add(e.cid, e.theta, e.y, k, e.phase, e.dodgeTime > 0 || (e.hp > 0 && e.hp < 1.5 && (k === K_ENF || k === K_HUN)));
    }
    const p = this.perceive(0);
    t.think(this.time, p.theta, p.y, p.velTheta * RADIUS, p.velY, this.aiCloaked || !p.alive, Y_MIN, Y_MAX);
  }

  /** Hjärnfiendens tillstånd där ett gemensamt råd (låst position) får blandas in: bara lugna, icke-attackerande tillstånd. */
  private anchorOk(e: Enemy): boolean {
    if (e.kind === 'skold' && e.eb) return e.eb.state === ENF_APPROACH || e.eb.state === ENF_FLANK || e.eb.state === ENF_REPOS;
    if (e.kind === 'spets' && e.ib) return e.ib.state === INT_STALK;
    if (e.kind === 'tvilling' && e.gb) return (e.gb.state === GEM_SURVEY || e.gb.state === GEM_POSITION || e.gb.state === GEM_HOLD) && e.gb.cState !== 1;
    if (e.kind === 'fat' && e.hb) return e.hb.state === HUN_STALK;
    return false;
  }

  /** Combat Entry fas A: din uppfattade nos på din höjd (och inte i ett anfall) glider den mjukt åt sidan i höjd. Ger en fartkomposant i höjd (u/s). */
  /** Träffradie för en fiendetyp (före modelScale och enemyHit). Gemini på bana 1 följer sin mindre modell; allt annat är ENEMY_DEFS. */
  private rad(kind: EnemyKind, elite = false): number { return ENEMY_DEFS[kind].radius * (this.level !== 1 ? 1 : kind === 'tvilling' ? GEM_L1_SIZE : kind === 'skold' ? (elite ? 1 : ENF_L1_SIZE) : kind === 'spets' ? INT_L1_SIZE : kind === 'fat' ? HUN_L1_SIZE : 1); }

  private lineAvoid(e: Enemy): number {
    let k = 0, ok = false, band = 2.8;
    if (e.kind === 'skold' && e.eb) { ok = e.eb.state === ENF_APPROACH || e.eb.state === ENF_FLANK || e.eb.state === ENF_REPOS; k = 0.5; }
    else if (e.kind === 'spets' && e.ib) { ok = e.ib.state === INT_STALK || e.ib.state === INT_BREAK; k = 0.8; }
    else if (e.kind === 'tvilling' && e.gb) { ok = (e.gb.state === GEM_SURVEY || e.gb.state === GEM_POSITION || e.gb.state === GEM_HOLD || e.gb.state === GEM_DISENGAGE) && e.gb.cState !== 1; k = 1; band = 3.4; }
    else if (e.kind === 'fat' && e.hb) { ok = (e.hb.state === HUN_STALK || e.hb.state === HUN_SHADOW || e.hb.state === HUN_DISENGAGE) && e.hb.mode !== 1; k = 0.8; }
    if (!ok) return 0;
    const p = this.perceive(e.phase);
    if (!p.alive) return 0;
    const ahead = angleDiff(e.theta, p.theta) * RADIUS * p.facing, off = e.y - p.y;
    if (ahead < 4 || ahead > 32 || Math.abs(off) >= band) return 0;
    let away = off >= 0 ? 1 : -1;
    if (e.y > Y_MAX - 2) away = -1; else if (e.y < Y_MIN + 2) away = 1;
    return away * k * 4 * (1 - Math.abs(off) / band);
  }

  private nextInterval(kind: EnemyKind): number {
    return TUNING.enemyFireInterval * ENEMY_DEFS[kind].fireMul * (0.7 + Math.random() * 0.6);
  }

  /**
   * Roboten svänger mot dig, men bara så fort dess svängförmåga tillåter, och bara så länge den är på väg emot dig.
   * Väjer du för tidigt hinner den svänga efter; väjer du sent flyger den förbi, och då tappar den målet.
   */
  private steerMissile(b: EnemyBullet, dt: number): void {
    if (this.aiCloaked || this.aiReveal < 0.8) return; // Cloak: roboten tappar låsningen och flyger rakt, och söker först igen en stund efter att du syns
    const dx = angleDiff(this.ship.theta, b.theta) * RADIUS, dy = this.ship.y - b.y;
    const vx = b.velTheta * RADIUS, vy = b.velY;
    if (dx * vx + dy * vy <= 0) { b.turn = 0; return; } // förbi: ser dig inte mer
    const speed = Math.hypot(vx, vy);
    const heading = Math.atan2(vy, vx);
    let d = Math.atan2(dy, dx) - heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const a = heading + Math.max(-b.turn * dt, Math.min(b.turn * dt, d));
    b.velTheta = (Math.cos(a) * speed) / RADIUS;
    b.velY = Math.sin(a) * speed;
  }

  /**
   * Rapid Plasma Burst: förvarning 0,5 s vid nosen, sedan tre smala projektiler med 0,12 s emellan längs en riktning som låses före den första
   * (ingen styrning efteråt). Bara under Strike, en salva per anfall, personlig nedkylning, högst 6 projektiler totalt (påbörjade salvor reserveras).
   * Avbryts om Strike avbryts eller målet försvinner med Cloak. Läser bara perceive().
   */
  private intWeapon(e: Enemy, b: IntBrain, rx: number, shipVx: number, dt: number, hooks: Hooks): void {
    if (b.flashT > 0) b.flashT -= dt;
    if (b.bState > 0) this.coord.hold(); // förvarning och salva håller sin gemensamma attackplats tills sista projektilen är avfyrad
    if (b.state === INT_SETUP) b.bDone = false; // nytt anfall: en ny salva är tillåten (nedkylningen gäller ändå)
    if (b.bState === 0) {
      const inSetup = b.state === INT_SETUP; // Offensive Interception: vid mötande flygning börjar förvarningen redan i Setup (den tydliga förberedelsen), annars hinner Strike aldrig få ett skottfönster
      if ((b.state !== INT_STRIKE && !inSetup) || b.bDone || this.aiCloaked || this.time < b.bReady || this.time - this.intBurstLast < 0.8) return;
      const ahead = rx * b.sx, pcl = -shipVx * b.sx; // pcl: din närmandefart mot Interceptorn (negativ när du flyr)
      // sträckan som hinner stängas under förvarningen: din fart, plus Interceptorns Strike-fart (i Setup först när Setup är slut)
      const closed = inSetup ? Math.max(0, pcl * INT_BURST_WARN + b.strikeSpeed * Math.max(0, INT_BURST_WARN - b.stateT)) : Math.max(8, b.strikeSpeed + pcl) * (INT_BURST_WARN + 0.1);
      const need = Math.max(22, 0.55 * (b.bSpeed + Math.max(0, pcl))); // första projektilen lämnar nosen minst 22 enheter från dig och minst 0,55 s från träff (reaktionstid även vid full fart mot varandra)
      if (ahead > 58 || ahead - closed < need) return;
      let load = 0;
      for (const x of this.enemyBullets) if (x.alive && x.kind === 'plasmasalva') load++;
      for (const x of this.enemies) if (x.alive && x.ib && x.ib.bState > 0) load += INT_BURST_N - x.ib.bN;
      if (load + INT_BURST_N > INT_BURST_MAX_LIVE) return;
      if (!this.coord.canStart(e.cid, this.time, W_INT, this.ship.cryoT > 0 || e.entryT > 0)) return;
      this.coord.reserve();
      b.bState = 1; b.bT = INT_BURST_WARN; b.bN = 0; this.intBurstLast = this.time;
      hooks.interceptorWarn?.();
      return;
    }
    if (this.ship.cryoT > 0) { b.bState = 0; b.bDone = true; return; } // Cryo träffade spelaren: återstående salva avfyras inte; redan avfyrade skott fortsätter
    if ((b.state !== INT_STRIKE && b.state !== INT_SETUP) || this.aiCloaked) { b.bState = 0; b.bDone = true; b.bReady = this.time + b.bCool; return; } // avbruten: återstående projektiler avfyras inte
    b.bT -= dt;
    if (b.bState === 1) {
      if (b.bT > 0) return;
      const s = this.perceive(e.phase), K = enforcerScale() * INT_L1_SIZE;
      const mth = wrapAngle(e.theta + (e.dir * 0.46 * K) / RADIUS);
      const dx = angleDiff(s.theta, mth) * RADIUS, dy = s.y - e.y, v = b.bSpeed;
      const fl = Math.min(0.8, Math.hypot(dx, dy) / v), lead = intRand(b) < 0.15 ? 0 : b.bLead; // 15 %: felbedömning, siktar utan ledning
      const ax = dx + s.velTheta * RADIUS * fl * lead + (intRand(b) - 0.5) * 2 * b.bErr, ay = dy + s.velY * fl * lead + (intRand(b) - 0.5) * 2 * b.bErr, len = Math.hypot(ax, ay) || 1;
      b.bVx = (ax / len) * v; b.bVy = (ay / len) * v; // låst riktning: ingen styrning efteråt
      b.bState = 2; b.bN = 0; b.bT = 0;
    }
    while (b.bState === 2 && b.bT <= 0 && b.bN < INT_BURST_N) {
      const K = enforcerScale() * INT_L1_SIZE, mth = wrapAngle(e.theta + (e.dir * 0.46 * K) / RADIUS);
      this.spawnEnemyBullet('plasmasalva', mth, e.y, b.bVx, b.bVy, 3);
      hooks.enemyShot('plasmasalva');
      b.flashT = 0.1; b.bN++; b.bT += INT_BURST_GAP;
    }
    if (b.bState === 2 && b.bN >= INT_BURST_N) { b.bState = 0; b.bDone = true; b.bReady = this.time + b.bCool; }
  }

  /** Cryo Pulse träffar dig: ingen skada. Under effekt eller immunitet händer inget (ingen stapling eller förlängning). */
  private cryoHit(hooks: Hooks): void {
    const s = this.ship;
    if (s.cryoT > 0 || s.cryoImm > 0) { hooks.cryoResist?.(); return; }
    s.cryoT = CRYO_TIME; hooks.cryoHit?.(s);
  }
  private cryoTick(dt: number, hooks: Hooks): void {
    const s = this.ship;
    if (s.cryoT > 0) { s.cryoT -= dt; if (s.cryoT <= 0) { s.cryoT = 0; s.cryoImm = CRYO_IMM; } }
    else if (s.cryoImm > 0) s.cryoImm = Math.max(0, s.cryoImm - dt);
    s.cryoF = s.cryoT > 0 ? Math.min(1, s.cryoF + dt / 0.12) : Math.max(0, s.cryoF - dt / 0.25); // mjuk in- och utgång
    void hooks;
  }
  /**
   * Kristallvaktande Gemini (bana 1): rörelsen är vaktens (flockregeln), men vapnet är samma Cryo Pulse med samma hjärnfält, förvarning, nedkylning, globala gränser (högst två inklusive laddningar,
   * 2,5 s mellan avfyringar) och attackbudget (Coordinator) som en vanlig Gemini. Laddningen läggs i Hold och skottet följs av Counter, så hjärnan fortsätter rätt när vakten släpper kristallen.
   * Avbryts vid Cloak och om du kommer närmare än 10 enheter; läser bara perceive() via fireCryo.
   */
  /**
   * Kristallvaktande Hunter (bana 1): den gamla flockregeln sköter rörelsen (den står kvar vid kristallen), men vapnet är Predator Lance genom samma hunLance som en vanlig Hunter:
   * samma förvarning, nedkylning, minimiavstånd, vinkel, bild-krav, globala gränser, attackbudget, Cryo- och Stealth-regler. Observationen (hunThink, ca 5 Hz, bara perceive) fortsätter under vaktpasset.
   * Hjärnans tillstånd används bara som "vilar" (Stalk) eller "laddar" (Commit); nosen pekar mot dig (flockregelns facing).
   */
  private guardLance(e: Enemy, dt: number, hooks: Hooks): void {
    const b = e.hb ?? (e.hb = new HunBrain()), ship = this.perceive(e.phase);
    if (b.seed !== e.phase) hunRoll(b, e.phase);
    b.acc += dt; b.think -= dt;
    if (b.think <= 0) { b.think = HUN_THINK * (0.9 + 0.2 * b.react); hunThink(b, ship.velTheta * RADIUS, ship.velY, ship.facing, this.aiCloaked); } // Stealth: pågående laddning bryts (Disengage), observationen börjar om när du syns igen
    if (b.lState === 0 && b.state !== HUN_STALK) b.state = HUN_STALK; // vakten har inga egna anfallstillstånd
    b.dir = e.facing >= 0 ? 1 : -1;
    const prev = b.state;
    const lanceOk = b.lState === 0 && this.time >= b.lReady && this.hunLive + this.hunChg < 2 && this.time + b.lWarn - this.hunLastFire >= 2 && !this.aiCloaked && this.ship.cryoT <= 0; // samma villkor som den vanliga Huntern
    if (lanceOk && b.n >= 6) { b.state = HUN_COMMIT; b.stateT = b.commitT; }
    this.hunLance(e, b, ship, prev, lanceOk, dt, hooks);
    if (b.lState === 0) b.state = HUN_STALK; // ingen laddning startade, eller den är avfyrad eller avbruten
    else if (!this.aiCloaked) b.state = HUN_COMMIT;
  }

/**
   * Kristallvaktande Enforcer (bana 1): den gamla flockregeln sköter rörelsen (den står kvar vid kristallen), men vapnet är Heavy Plasma Bolt genom samma releaseBolt som en vanlig Enforcer:
   * samma laddtid (0,7–0,9 s), mållåsning 0,25 s före avfyring, personlig nedkylning, avstånd (10–26 enheter, höjdskillnad högst 9), attackplatser, 0,9 s mellan avfyringar, högst tre bolter,
   * attackbudget (Coordinator), vapenspärren efter entré och Cryo-regeln. Stealth: en laddning utan låst mål avbryts; läser bara perceive().
   * Hjärnans tillstånd används bara som "vilar" (Engage), "laddar" (Charge) och "sårbar" (Recover efter skottet), så den vanliga hjärnan fortsätter rätt när vakten släpper kristallen.
   */
  private guardBolt(e: Enemy, dt: number, hooks: Hooks): void {
    const b = e.eb ?? (e.eb = new EnfBrain()), ship = this.perceive(e.phase);
    if (b.seed !== e.phase) enfRoll(b, e.phase);
    b.cool -= dt; b.stateT -= dt; if (b.flashT > 0) b.flashT -= dt;
    this.enfAliveNext++;
    if (b.state === ENF_CHARGE) {
      this.coord.hold(); this.enfAttNext++;
      if (this.ship.cryoT > 0) { b.state = ENF_ENGAGE; b.chargeT = 0; b.lockSet = false; b.cool = Math.max(b.cool, 2); return; } // Cryo träffade spelaren: laddningen avbryts (som den vanliga Enforcern)
      if (this.aiCloaked && !b.lockSet) { b.state = ENF_ENGAGE; b.chargeT = 0; b.cool = Math.max(b.cool, 1); return; } // Stealth före mållåsningen: laddningen avbryts
      b.chargeT -= dt;
      if (!b.lockSet && b.chargeT <= 0.25) { b.lockSet = true; b.lockTh = ship.theta; b.lockY = ship.y; b.lockVT = ship.velTheta * RADIUS; b.lockVY = ship.velY; }
      if (b.chargeT <= 0) this.releaseBolt(e, b, hooks); // sätter Recover och nedkylning
      return;
    }
    if (b.state === ENF_RECOVER) { if (b.stateT > 0) return; b.state = ENF_ENGAGE; }
    else if (b.state !== ENF_ENGAGE) b.state = ENF_ENGAGE; // vakten har inga egna rörelsetillstånd
    b.think -= dt; if (b.think > 0) return; // beslut ca 5 Hz som den vanliga hjärnan
    b.think = ENF_THINK * (0.85 + 0.3 * b.aggr);
    const dist = Math.abs(angleDiff(ship.theta, e.theta) * RADIUS);
    const canAttack = this.enfAtt < (this.enfAlive >= 8 ? 2 : 1) && this.time - this.enfLastRelease > 0.9 && !this.aiCloaked && this.coord.canStart(e.cid, this.time, W_ENF, this.ship.cryoT > 0 || e.entryT > 0, b.cool <= 0);
    if (canAttack && b.cool <= 0 && dist >= 10 && dist <= 26 && Math.abs(e.y - ship.y) <= 9) {
      b.state = ENF_CHARGE; b.chargeT = 0.7 + 0.2 * enfRand(b); b.lockSet = false;
      this.coord.reserve(); this.enfAtt++; this.enfAttNext++; if (this.enfAtt <= 2) hooks.enforcerCharge?.();
    }
  }

  private guardCryo(e: Enemy, dt: number, hooks: Hooks): void {
    const b = e.gb ?? (e.gb = new GemBrain()), ship = this.perceive(e.phase); // bara det den här individen uppfattar: senast sedda läge under Stealth och under den egna återupptäcktstiden efteråt (som den vanliga hjärnan)
    if (b.seed !== e.phase) gemRoll(b, e.phase);
    const unseen = this.aiUnseen(e.phase); // dold, eller synlig men ännu inte återupptäckt av just den här vakten: ingen observation och ingen ny laddning
    // observationen fortsätter under vaktpasset (samma takt, ca 5 Hz, och samma källa som den vanliga hjärnan), så siktet bygger på aktuell rörelse; osynlig: ingen sampling, och observationen börjar om när du syns igen
    b.think -= dt;
    if (b.think <= 0) { b.think = GEM_THINK * (0.9 + 0.2 * b.patience); if (unseen) { b.n = 0; b.head = 0; b.mx = 0; b.my = 0; b.vol = 0; } else gemObserve(b, ship.velTheta * RADIUS, ship.velY); }
    const dist = Math.hypot(angleDiff(ship.theta, e.theta) * RADIUS, ship.y - e.y), wasChg = b.cState === 1;
    if (wasChg) {
      this.coord.hold();
      b.cT -= dt;
      if (this.aiCloaked || dist < 10) b.cState = 0;
      else if (b.cT <= 0) { b.cState = 0; b.cFire = true; b.state = GEM_COUNTER; b.stateT = b.counterT; }
    } else if (b.n > 0 && dist > 14 && dist < 40 && this.time >= b.cReady && this.cryoLive + this.cryoChg < 2 && this.time + b.cWarn - this.cryoLastFire >= 2.5 && !unseen && this.coord.canStart(e.cid, this.time, W_GEM, e.entryT > 0, true)) {
      b.cState = 1; b.cT = b.cWarn; b.state = GEM_HOLD; b.stateT = 0;
    }
    if (b.cState === 1) { this.cryoChgNext++; if (!wasChg) { this.coord.reserve(); this.cryoChg++; this.cryoLastFire = this.time + b.cWarn; hooks.geminiCharge?.(); } }
    if (b.cFire) { b.cFire = false; this.fireCryo(e, b, hooks); }
  }
  /** Gemini avfyrar Cryo Pulse från mitten mellan skroven. Riktningen låses här (prediktivt, individuellt fel, 15 % felbedömning) och styrs inte efteråt. */
  private fireCryo(e: Enemy, b: GemBrain, hooks: Hooks): void {
    const s = this.perceive(e.phase), v = b.cSpeed;
    const dx = angleDiff(s.theta, e.theta) * RADIUS, dy = s.y - e.y, fl = Math.min(2.5, Math.hypot(dx, dy) / v), lead = gemRand(b) < 0.15 ? 0 : 0.7 + 0.3 * b.prec;
    const ax = dx + b.mx * fl * lead + (gemRand(b) - 0.5) * 2 * b.predErr, ay = dy + Math.max(-9, Math.min(9, b.my)) * fl * lead + (gemRand(b) - 0.5) * 2 * b.predErr, len = Math.hypot(ax, ay) || 1;
    this.spawnEnemyBullet('cryo', e.theta, e.y, (ax / len) * v, (ay / len) * v, 3.4);
    hooks.enemyShot('cryo');
    this.cryoLastFire = this.time; b.cReady = this.time + b.cCoolLen;
  }

  /**
   * Predator Lance: laddning i Commit (förvarning 0,7–0,9 s, Commit förlängs vid behov), siktet låses 0,25 s före avfyring (prediktivt med individuellt fel, 15 % felbedömning), ett skott från den ena pipan (de alternerar),
   * ingen styrning efteråt. Avfyras bara från minst 22 enheter (och inom synligt avstånd) (mätt från mynningen) och inom ±35° från nosens riktning. Avbryts vid Cloak, Cryo-effekt, avbrutet anfall eller dålig position. Läser bara perceive().
   */
  private hunLance(e: Enemy, b: HunBrain, s: { theta: number; y: number; velTheta: number }, prev: number, canStart: boolean, dt: number, hooks: Hooks): void {
    if (b.flashT > 0) b.flashT -= dt;
    const U = hunterUnit(), nextSide = (-b.lSide) as 1 | -1;
    const mz = (side: number): { th: number; y: number } => ({ th: wrapAngle(e.theta + (b.dir * HUN_MUZZLE_FWD * U) / RADIUS), y: e.y + side * HUN_MUZZLE_UP * U });
    const vis = (): boolean => !this.onScreen || this.onScreen(e.theta); // förvarningen ska faktiskt synas i bild
    const minD = hunLanceMin(angleDiff(e.theta, s.theta) * s.velTheta > 0 ? Math.abs(s.velTheta) * RADIUS : 0, TUNING.shipSpeedAngular); // 23 i stället för 22 när du flyger mot den fortare än normal toppfart (Overdrive)
    const ok = (tt: number, ty: number, side: number, cap = true, min = true): boolean => { const m = mz(side), dx = angleDiff(tt, m.th) * RADIUS * b.dir, dy = ty - m.y; return dx > 0 && Math.abs(dy) <= 0.7 * dx && (!min || Math.hypot(dx, dy) >= minD) && (!cap || Math.hypot(dx, dy) <= HUN_LANCE_MAX + 2); }; // minst 20 enheter från mynningen, och inom synlig förvarning (högst ca 26)
    if (b.lState === 1) this.coord.hold();
    if (b.lState === 0) {
      if (prev !== HUN_COMMIT && b.state === HUN_COMMIT && canStart && ok(s.theta, s.y, nextSide) && vis() && this.coord.canStart(e.cid, this.time, W_HUN, this.ship.cryoT > 0 || e.entryT > 0)) {
        this.coord.reserve();
        b.lState = 1; b.lT = b.lWarn; b.lLocked = false; b.lSide = nextSide; b.stateT = Math.max(b.stateT, b.lWarn); // Commit förlängs högst 0,3 s för förvarningen
        this.hunChg++; this.hunChgNext++; this.hunLastFire = this.time + b.lWarn; hooks.hunterCharge?.();
      }
      return;
    }
    const inAttack = b.state === HUN_COMMIT || (b.state === HUN_HUNT && b.elapsed < 0.1);
    if (!inAttack || this.aiCloaked) { b.lState = 0; b.lReady = this.time + b.lCool * 0.5; return; } // avbruten (Disengage, Cloak): ingen avfyring, halv nedkylning
    if (this.ship.cryoT > 0) { b.lState = 0; return; } // Cryo aktiverades före avfyring: laddningen avbryts och kapaciteten frigörs, ingen straffnedkylning
    b.lT -= dt; this.hunChgNext++;
    if (!b.lLocked && b.lT <= 0.25) { // sikte: låst mål (förutsagd plats när skottet når fram), personligt fel, 15 % utan ledning
      const m = mz(b.lSide), dx = angleDiff(s.theta, m.th) * RADIUS, dy = s.y - m.y, v = b.lSpeed, fl = Math.min(1.6, Math.hypot(dx, dy) / v) + Math.max(0, b.lT);
      b.lErr = hunRand(b) < 0.15; const lead = b.lErr ? 0 : b.lLead;
      b.lTt = wrapAngle(s.theta + (b.mx * fl * lead + (hunRand(b) - 0.5) * 2 * b.predErr) / RADIUS);
      b.lTy = s.y + Math.max(-9, Math.min(9, b.my)) * fl * lead + (hunRand(b) - 0.5) * 2 * b.predErr;
      b.lLocked = true;
    }
    if (b.lT > 0) return;
    if (!ok(b.lTt, b.lTy, b.lSide, false, false) || !ok(s.theta, s.y, b.lSide, false) || !vis()) { // siktpunkten (ledningen) behöver bara ligga framför nosen inom ±35°; minimiavståndet gäller ditt verkliga läge
         b.lState = 0; b.lReady = this.time + b.lCool * 0.5; return; } // dålig position vid avfyring (för nära eller fel vinkel)
    const m = mz(b.lSide), dx = angleDiff(b.lTt, m.th) * RADIUS, dy = b.lTy - m.y, len = Math.hypot(dx, dy) || 1;
    this.spawnEnemyBullet('lans', m.th, m.y, (dx / len) * b.lSpeed, (dy / len) * b.lSpeed, 2.8);
    hooks.enemyShot('lans');
    b.lState = 0; b.lReady = this.time + b.lCool; b.flashT = 0.1; this.hunLastFire = this.time;
  }

  private spawnEnemyBullet(kind: BulletKind, theta: number, y: number, vx: number, vy: number, life: number): EnemyBullet | null {
    const b = this.enemyBullets.find((x) => !x.alive);
    if (!b) return null;
    b.alive = true; b.kind = kind; b.theta = theta; b.y = y; b.tint = 0; b.turn = 0;
    b.velTheta = vx / RADIUS; b.velY = vy; b.life = life; b.age = 0;
    return b;
  }

  /** Varje typ har sitt eget vapen. Står fienden utom räckhåll väntar den med timern på noll. */
  /**
   * Heavy Plasma Bolt: ett tungt skott från den ena vapenpipan (de alternerar). Siktet är prediktivt med individuell träffsäkerhet,
   * låst ca 0,25 s före avfyring, med ett litet felsikte och ibland en felbedömning. Högst tre bolter samtidigt (annars väntar laddningen).
   */
  private releaseBolt(e: Enemy, b: EnfBrain, hooks: Hooks): void {
    let live = 0;
    for (const x of this.enemyBullets) if (x.alive && x.kind === 'tung') live++;
    if (live >= 3) { b.chargeT = 0.2; return; }
    if (!b.lockSet) { const s = this.perceive(e.phase); b.lockSet = true; b.lockTh = s.theta; b.lockY = s.y; b.lockVT = s.velTheta * RADIUS; b.lockVY = s.velY; }
    const K = enforcerScale() * (e.elite ? 1 : ENF_L1_SIZE), side = b.muzzle ? 1 : -1;
    const mth = wrapAngle(e.theta + (e.facing * ENF_MUZZLE_FWD * K) / RADIUS), my = e.y + side * ENF_MUZZLE_UP * K;
    const dx = angleDiff(b.lockTh, mth) * RADIUS, dy = b.lockY - my, v = b.boltSpeed;
    const fl = Math.min(1.2, Math.hypot(dx, dy) / v), lead = enfRand(b) < 0.12 ? 0 : b.lead; // 12 %: felbedömning, siktar på låst läge utan ledning
    const err = 0.35 + 1.2 * (1 - b.prec);
    const ax = dx + b.lockVT * fl * lead + (enfRand(b) - 0.5) * 2 * err, ay = dy + b.lockVY * fl * lead + (enfRand(b) - 0.5) * 2 * err, len = Math.hypot(ax, ay) || 1;
    this.spawnEnemyBullet('tung', mth, my, (ax / len) * v, (ay / len) * v, 3.4);
    hooks.enemyShot('tung');
    this.enfLastRelease = this.time;
    b.flashT = 0.16; b.flashSide = side; b.muzzle ^= 1;
    b.cool = 3 + 5 * (1 - b.aggr) + 2 * enfRand(b); // personlig paus mellan anfall
    enfFired(b);
  }

  private fireEnemy(e: Enemy, hooks: Hooks): void {
    const ship = this.perceive(e.phase);
    const dx = angleDiff(ship.theta, e.theta) * RADIUS; // sidled till spelaren, i världsenheter
    const dy = ship.y - e.y;
    if (this.level === 4 && e.kind === 'spets') { this.fireStriker(e, dx, dy, hooks); return; }
    if (TRIANGLE_KINDS.includes(e.kind)) { this.fireTriangle(e, dx, dy, hooks); return; }
    if (Math.abs(dx) > FIRE_RANGE) { e.fireTimer = 0; return; }
    const sp = TUNING.enemyBulletSpeed;
    switch (e.kind) {
      case 'skold': { // laser: två snabba, röda strålar mot spelaren
        if (this.homingMissiles) { // sökande robot: ett skott i taget, siktar rakt på dig och svänger efter
          const speed = sp * 1.5, len = Math.hypot(dx, dy) || 1;
          const m = this.spawnEnemyBullet('laser', e.theta, e.y, (dx / len) * speed, (dy / len) * speed, 4);
          if (m) m.turn = TUNING.enemyMissileTurn;
          hooks.enemyShot('laser');
          e.burst = 0;
          e.fireTimer = this.nextInterval(e.kind) * 1.4;
          return;
        }
        const speed = sp * 1.9;
        // siktar dit du är på väg: din fart under tiden skottet flyger (högst en sekund framåt)
        const t = Math.min(1, Math.hypot(dx, dy) / speed);
        const ax = dx + ship.velTheta * RADIUS * t, ay = dy + ship.velY * t;
        const len = Math.hypot(ax, ay) || 1;
        this.spawnEnemyBullet('laser', e.theta, e.y, (ax / len) * speed, (ay / len) * speed, 1.6);
        hooks.enemyShot('laser');
        if (e.burst <= 0) e.burst = 2;
        e.burst--;
        e.fireTimer = e.burst > 0 ? 0.22 : this.nextInterval(e.kind);
        return;
      }
      case 'dronare': // bana 4:s tunga drönare skjuter som spetsen på bana 1: en ring av minor
      case 'spets': { // ring av sex minor åt alla håll
        const a0 = Math.random() * Math.PI;
        for (let i = 0; i < 6; i++) {
          const a = a0 + (i * Math.PI) / 3;
          this.spawnEnemyBullet('mina', e.theta, e.y, Math.cos(a) * sp * 0.6, Math.sin(a) * sp * 0.6, 3.5);
        }
        hooks.enemyShot('mina');
        break;
      }
      case 'tvilling': { // två snabba långa skott i sidled, ett från varje skrov
        const dir = dx >= 0 ? 1 : -1;
        this.spawnEnemyBullet('lang', e.theta, e.y + 0.35, dir * sp * 1.9, 0, 2);
        this.spawnEnemyBullet('lang', e.theta, e.y - 0.35, dir * sp * 1.9, 0, 2);
        hooks.enemyShot('lang');
        break;
      }
      case 'fat': { // släpper skott rakt ned, bara när spelaren är under
        if (Math.abs(dx) > DROP_RANGE || dy > 0) { e.fireTimer = 0; return; }
        this.spawnEnemyBullet('drop', e.theta, e.y, 0, -sp * 1.1, 3);
        hooks.enemyShot('drop');
        break;
      }
    }
    e.fireTimer = this.nextInterval(e.kind);
  }

  /** Trianglar skjuter bara rakt fram: spelaren måste ligga framför nosen, på ungefär samma höjd och inom räckhåll. Ett riktat skott åt gången. */
  /**
   * Bana 4:s nya fiende: ögat lyser upp i L4_WARN sekunder (varningen), sedan kommer L4_SHOTS riktade cyanskott i rad, sedan en paus på 2,5–4,5 s.
   * Skotten är snabbare än de andra fiendernas och siktar på höjden du är på väg till.
   */
  private fireStriker(e: Enemy, dx: number, dy: number, hooks: Hooks): void {
    const dist = Math.abs(dx);
    if (e.shots <= 0 && this.time >= e.warnUntil) { // vilar: en ny salva när den ligger i läge
      if (dist < 8 || dist > 34 || Math.abs(dy) > 9) { e.fireTimer = 0.2; return; }
      // taktik: bara en skytt i taget varnar eller skjuter, och ingen börjar medan jägaren laddar
      if (this.enemies.some((x) => x !== e && x.alive && ((x.kind === 'spets' && (x.shots > 0 || this.time < x.warnUntil)) || x.charge > 0))) { e.fireTimer = 0.3 + Math.random() * 0.4; return; }
      e.warnUntil = this.time + L4_WARN; e.shots = L4_SHOTS; e.nextShot = e.warnUntil; e.fireTimer = 0;
      return;
    }
    if (this.time < e.nextShot) { e.fireTimer = 0; return; } // ögat laddar, eller väntar på nästa skott i salvan
    const speed = TUNING.enemyBulletSpeed * 1.5;
    const flight = Math.max(dist, 3) / speed;
    const lead = dy + this.perceive(e.phase).velY * Math.min(1, flight);
    const vy = Math.max(-speed * 0.6, Math.min(speed * 0.6, lead / flight));
    const b = this.spawnEnemyBullet('plasma', e.theta, e.y, (dx >= 0 ? 1 : -1) * speed, vy, 2.6);
    if (b) b.tint = 1; // cyan, som ögat
    hooks.enemyShot('plasma');
    e.shots--; e.nextShot = this.time + 0.22;
    e.fireTimer = e.shots > 0 ? 0 : 2.5 + Math.random() * 2;
  }

  private fireTriangle(e: Enemy, dx: number, dy: number, hooks: Hooks): void {
    const ahead = dx * e.dir; // avstånd framför nosen (negativt = spelaren är bakom)
    if (ahead < 5 || ahead > FIRE_RANGE * 1.5 || Math.abs(dy) > 3) { e.fireTimer = 0.12; e.burst = 0; return; } // väntar på ett läge
    const speed = TUNING.enemyBulletSpeed * 1.15;
    const flight = ahead / speed;
    const lead = dy + this.perceive(e.phase).velY * Math.min(1, flight); // siktar på höjden du är på väg till
    const vy = Math.max(-speed * 0.5, Math.min(speed * 0.5, lead / flight));
    this.spawnEnemyBullet('lang', e.theta, e.y, e.dir * speed, vy, 2.2);
    hooks.enemyShot('lang');
    e.fireTimer = this.nextInterval(e.kind); // ett skott i taget, så det går att hinna undan
  }

  /** Är skeppet inne i bossens träffyta? */
  private inBossBox(): boolean {
    const sh = bossShape(), bx = angleDiff(this.ship.theta, this.boss.theta) * RADIUS, by = this.ship.y - this.boss.y;
    return (bx / (sh.rx + TUNING.shipHit)) ** 2 + (by / (sh.ry + TUNING.shipHit)) ** 2 < 1;
  }

  private killShip(hooks: Hooks, absorbable = true): void {
    const ship = this.ship;
    if (absorbable && ship.carried) { ship.carried = false; ship.grace = TUNING.shieldGrace; hooks.shieldBroke?.(ship); return; } // den burna skölden tar träffen: inget liv förloras
    this.voiceEntryT = 0;
    ship.alive = false; this.push.active = false; ship.cryoT = 0; ship.cryoImm = 0; ship.cryoF = 0;
    this.combo = 1; this.comboT = 0; // blir du träffad nollställs kombot
    if (this.level === 3) this.boss.pressure = -0.5; // tefatet blir lugnare när du dött
    ship.respawnTimer = RESPAWN_DELAY;
    hooks.shipKilled(ship);
    if (--this.lives <= 0) { this.lives = 0; this.state = 'over'; hooks.gameOver?.(); }
  }

  private damageBoss(amount: number, strong: boolean, hooks: Hooks): void {
    const boss = this.boss;
    if (!boss.active || boss.enter > 0 || boss.burrow || this.bossGhost) return; // Hyperspeed Ambush: oträffbar under hög fart (boss1ambush.ts)
    boss.hp -= amount; boss.hitsTaken++;
    boss.flash = 0.12;
    hooks.bossHit?.(strong, boss);
    if (boss.hp <= 0) {
      this.score += BOSS_SCORE;
      hooks.scored?.(BOSS_SCORE, 1, boss.theta, boss.y, 'boss');
      boss.active = false; this.bossDone = true; this.state = 'won'; boss.beam = 'off';
      for (const x of this.bullets) x.alive = false;
        for (const x of this.enemyBullets) x.alive = false;
      hooks.bossDied?.(boss);
    }
  }

  /** Slumpkällan för påsen (0–1). Testerna sätter en seedad. */
  rewardRng: () => number = Math.random;
  private bag: Reward[] = []; private lastReward: Reward | null = null;
  private refillBag(noWeaponSlots = 0): void { // noWeaponSlots: antal WEAPON UP-platser som redan är förbrukade (första belöningen) // slumpar fram en ordning utan två lika intill varandra och utan att börja med förra belöningen (försöker om när det kör fast)
    const b = this.bag, left = { bomb: 3, shield: 3, weapon: 3, life: 1 } as Record<Reward, number>;
    for (let tries = 0; tries < 200; tries++) {
      b.length = 0; left.bomb = 3; left.shield = 3; left.weapon = 3 - noWeaponSlots; left.life = 1;
      let prev: Reward | null = this.lastReward, stuck = false;
      for (let n = 0; n < REWARD_BAG.length - noWeaponSlots && !stuck; n++) {
        let total = 0;
        for (const k of REWARDS) if (k !== prev) total += left[k];
        if (total <= 0) { stuck = true; break; }
        let x = this.rewardRng() * total, pick: Reward = 'weapon';
        for (const k of REWARDS) { if (k === prev || left[k] <= 0) continue; if ((x -= left[k]) < 0) { pick = k; break; } pick = k; }
        left[pick]--; b.push(pick); prev = pick;
      }
      if (!stuck) return;
    }
    b.length = 0; b.push(...REWARD_BAG); // omöjligt att nå i praktiken
  }
  /** Blandningspåsen: tio platser, hela påsen delas ut innan en ny blandas. Samma belöning aldrig två gånger i följd (inte heller mellan påsar). Ordningen är fast när påsen blandats: en belöning som inte går att få just nu hoppas INTE över utan förbrukas ur påsen och blir en poängbonus (spinRoulette). */
  private pickFromBag(): Reward {
    if (this.bag.length === 0) this.refillBag();
    const k = this.bag.shift()!; this.lastReward = k;
    return k;
  }

  /** Slumpar en belöning: blandningspåsen (standard) eller, med rewardBag = 0, efter vikterna i tuning.ts. Det som inte går att få just nu (full bombrad, sköld redan på, fulla liv) tas bort, och de andra delar på chansen. r = 0–1 (för test). */
  pickReward(r = Math.random()): Reward {
    if (TUNING.rewardBag > 0) return this.pickFromBag();
    const w: Record<Reward, number> = { bomb: TUNING.rouletteBomb, shield: TUNING.rouletteShield, weapon: TUNING.rouletteWeapon, life: TUNING.rouletteLife };
    if (this.bombs >= MAX_BOMBS) w.bomb = 0;
    if (this.ship.carried) w.shield = 0;
    if (this.lives >= TUNING.maxLives) w.life = 0;
    const total = REWARDS.reduce((a, k) => a + w[k], 0);
    if (total <= 0) return 'weapon'; // WEAPON UP går alltid att få (förlänger tiden)
    let x = r * total;
    for (const k of REWARDS) { if ((x -= w[k]) < 0) return k; }
    return 'weapon';
  }

  /** Mätaren är full: belöningen gäller direkt, rouletten snurrar TUNING.rouletteSpin sekunder bara för visningen. */
  private spinRoulette(): void {
    let reward: Reward;
    if (!this.firstFillDone) { // första belöningen: alltid WEAPON UP, och den tar en WEAPON UP-plats ur den första påsen (övriga ordnas utan att börja med WEAPON UP)
      this.firstFillDone = true; reward = 'weapon'; this.lastReward = 'weapon'; this.refillBag(1);
    } else reward = this.pickReward();
    this.roulette.t = 0; this.roulette.reward = reward; this.roulette.stopped = false; this.roulette.bonus = 0;
    const full = (reward === 'bomb' && this.bombs >= MAX_BOMBS) || (reward === 'shield' && this.ship.carried) || (reward === 'life' && this.lives >= TUNING.maxLives);
    if (full) { this.roulette.bonus = OVERFLOW_SCORE; this.score += OVERFLOW_SCORE; } // ingen POWER: det kunde ge kedjor av nya snurr
    else if (reward === 'bomb') { this.bombs = Math.min(MAX_BOMBS, this.bombs + 1); this.rail.left = Math.min(MAX_BOMBS, this.rail.left + 1); } // skepp 2: railgunen fylls på som bomberna
    else if (reward === 'shield') this.ship.carried = true;
    else if (reward === 'weapon') this.weaponT = TUNING.weaponUpTime;
    else this.lives = Math.min(TUNING.maxLives, this.lives + 1);
  }

  private tickRoulette(dt: number, hooks: Hooks): void {
    const r = this.roulette;
    if (this.weaponT > 0) this.weaponT = Math.max(0, this.weaponT - dt);
    if (r.t < 0) return;
    r.t += dt;
    if (!r.stopped && r.t >= TUNING.rouletteSpin) { r.stopped = true; hooks.roulette?.(r.reward); }
    if (r.t > TUNING.rouletteSpin + 2) r.t = -1; // visningen försvinner
  }

  private spawnBullet(): void {
    if (this.weaponT > 0) { // WEAPON UP på Phantom (och skepp 2): tre skott i solfjäder
      const vy = TUNING.bulletSpeed * Math.tan((TUNING.weaponUpFan * Math.PI) / 180);
      this.spawnOneBullet(-vy); this.spawnOneBullet(0); this.spawnOneBullet(vy);
      return;
    }
    this.spawnOneBullet(0);
  }

  private spawnOneBullet(vy: number): void {
    const b = this.bullets.find((x) => !x.alive);
    if (!b) return;
    const s = this.ship;
    b.alive = true;
    // Skottet startar vid skeppets nosspets.
    const m = nose(this.shipDef, TUNING.shipScale, this.noseDrop);
    b.theta = wrapAngle(s.theta + (s.facing * m.dx * modelUnit()) / RADIUS);
    // Nosen lutar med skeppet, så mynningen gör det också; skottet själv flyger rakt.
    b.y = s.y + (m.dx * Math.sin(s.pitch) + m.dy * Math.cos(s.pitch)) * modelUnit();
    b.velTheta = (s.facing * TUNING.bulletSpeed) / RADIUS;
    b.velY = vy + (s.dodgeLeft > 0 || this.burst ? 0 : s.velY) * TUNING.bulletInherit; // Phantom (D3.0): skottet ärver inte skeppets höjdfart, så det flyger vågrätt på avfyrningshöjden (orsaken till den lutande, böjda banan var bulletInherit 0,4 på velY). Raptor: som förut. // skotten följer en del av skeppets rörelse upp eller ner, så raden ser ut att komma från planet
    b.life = TUNING.bulletLife;
    b.mode = this.burst ? (this.burstT > 0 ? 2 : this.weaponT > 0 ? 1 : 0) : -1;
    b.gunCount = 2;
    b.dmg = 1;
    // träffen räknas som förut i mitten (samma skada), men det syns ett skott ur vardera spjutspetsen
    b.guns[2].theta = 0; b.guns[2].y = 0; b.guns[2].out = 0; // den tredje kanonen: i nosen, mitt emellan
    gunTips(this.shipDef, s.facing, s.pitch, s.roll).forEach((tip, i) => {
      const at = onTrack(tip);
      b.guns[i].theta = angleDiff(wrapAngle(s.theta + at.angle), b.theta);
      b.guns[i].y = s.y + tip.up - b.y;
      b.guns[i].out = at.out;
    });
  }

  /** Dina skott mot bossen: träff i ögat tar tre gånger så mycket som träff i kroppen. */
  private hitBoss(hooks: Hooks): void {
    const boss = this.boss, sh = bossShape();
    const dir = angleDiff(this.ship.theta, boss.theta) >= 0 ? 1 : -1; // ögat sitter på sidan mot skeppet
    if (boss.enter > 0 || boss.burrow || this.bossGhost) return; // skotten går rakt igenom tills den är framme, när den är nedgrävd och när den är i hög fart (Ambush)
    for (const b of this.bullets) {
      if (!b.alive || !boss.active) continue;
      const dx = angleDiff(b.theta, boss.theta) * RADIUS, dy = b.y - boss.y;
      if (boss.shield && boss.shieldPhase === SH_ON && (dx / (sh.rx + SHIELD_PAD + BULLET_R)) ** 2 + (dy / (sh.ry + SHIELD_PAD + BULLET_R)) ** 2 < 1) { // Energy Shield: skalet (hela tefatet, även ögat) tar emot skottet; ingen skada
        b.alive = false; const k = (boss.shieldHitN & 7) * 2; boss.shieldHit[k] = dx; boss.shieldHit[k + 1] = dy; boss.shieldHitN++; continue;
      }
      const ex = dx - dir * sh.eyeDx, ey = dy - sh.eyeDy;
      const eye = ex * ex + ey * ey < (sh.eyeR + BULLET_R) ** 2;
      if (!eye && (dx / (sh.rx + BULLET_R)) ** 2 + (dy / (sh.ry + BULLET_R)) ** 2 >= 1) continue;
      b.alive = false;
      if (!eye) hooks.hit?.(b.theta, b.y, 'boss', b.mode); // ögat har egna gnistor
      this.damageBoss((eye ? EYE_DAMAGE : 1) * b.dmg, eye, hooks);
    }
  }

  /** Var något nästan framme: på väg in mot platsen du väjde från, och bara en kort stund kvar? */
  private lastMoment(): boolean {
    const s = this.ship;
    const soon = (o: { theta: number; y: number; velTheta: number }) => {
      if (Math.abs(o.y - s.dodgeFrom) > 2) return false;
      const gap = Math.abs(angleDiff(o.theta, s.theta)) * RADIUS;
      const next = Math.abs(angleDiff(o.theta + (o.velTheta - s.velTheta) * 0.01, s.theta)) * RADIUS;
      const closing = (gap - next) / 0.01; // enheter/s som avståndet krymper
      return closing > 1 && gap / closing <= TUNING.slowLast;
    };
    return this.enemyBullets.some((x) => x.alive && soon(x)) || this.enemies.some((e) => e.alive && !e.waiting && soon(e));
  }

  private collide(hooks: Hooks): void {
    const ship = this.ship;
    const sc = TUNING.modelScale; // träffytorna följer modellernas storlek
    if (this.boss.active) this.hitBoss(hooks);
    for (const b of this.bullets) {
      if (!b.alive) continue;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dx = angleDiff(b.theta, e.theta) * RADIUS;
        const dy = b.y - e.y;
        if (dx * dx + dy * dy < ((this.rad(e.kind, e.elite) * enemyHit() + BULLET_R) * sc) ** 2) {
          b.alive = false;
          hooks.hit?.(b.theta, b.y, e.kind, b.mode);
          if (this.level === 1 && this.visualFx && e.flashGap <= 0 && (e.kind === 'skold' || e.kind === 'spets' || e.kind === 'tvilling' || e.kind === 'fat')) { e.hitFlash = HIT_FLASH; e.flashGap = HIT_FLASH + HIT_FLASH_GAP; } // bara utseende: kort skrovreaktion, högst en per HIT_FLASH + HIT_FLASH_GAP s
          if (this.level === 1 && (e.kind === 'skold' || e.kind === 'fat') && !this.homingMissiles) { // Alien Enforcer och Hunter: pansar, två normala träffar (skadan räknas i skadepoäng; bomber, chockvåg, stråle och robotar dödar som förut)
            if (e.hp <= 0) e.hp = e.elite ? ELITE_HP : ARMOR_HP;
            if ((e.hp -= b.dmg) > 1e-6) { hooks.armorHit?.(e.theta, e.y); break; }
          }
          if ((e.kind === 'halvmane' || e.kind === 'dronare') && (e.hp -= b.dmg) > 1e-6) { e.hitFlash = 0.25; break; } // halvmånen tål två träffar, drönaren fyra
          this.killEnemy(e, hooks);
          break;
        }
      }
    }
    if (!ship.alive || ship.shield > 0 || ship.grace > 0) return; // under skyddet kan varken fiender eller skott skada skeppet
    if (ship.arrive > 0) return; // inte heller under entrén
    if (this.boss.enter > 0) return; // under entrén skadar ingenting
    if (ship.dodgeLeft > 0 && ship.cloak) { // Phantom: osynlig, allt går förbi. Perfect Cloak bedöms inte här utan bara vid aktiveringen (se update, D3.5)
      ship.dodgeFrom = ship.y;
      return;
    }
    if (ship.dodgeLeft > 0) { // väjningen: allt går förbi
      if (!ship.judged) { // bedöms bara i ögonblicket du väjer
        ship.judged = true;
        if (this.alwaysSlow || (ship.slowRest <= 0 && this.lastMoment())) { ship.saves++; ship.slowRest = TUNING.slowEvery; this.perfectPower(hooks); }
      }
      return;
    }
    if (this.boss.active && !this.boss.burrow && !this.bossGhost && !this.invincible) { // flyger du in i bossen exploderar du (inte medan den är i hög fart under Ambush: då är den ofarlig)
      const inside = this.inBossBox();
      if (this.contactSafeT > 0) { if (!inside) this.contactSafeT = 0; } // efter entrén: ingen krockskada förrän du varit utanför
      else if (inside) { this.killShip(hooks, false); return; } // in i bossen: skölden räddar inte
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = angleDiff(ship.theta, e.theta) * RADIUS;
      const dy = ship.y - e.y;
      if (dx * dx + dy * dy >= ((this.rad(e.kind, e.elite) * enemyHit() + TUNING.shipHit) * sc) ** 2) continue;
      if (this.invincible) {
        this.killEnemy(e, hooks);
      } else {
        this.killShip(hooks);
        return;
      }
    }
    const bs = this.boss;
    if (bs.active && bs.beam === 'fire' && !this.invincible) { // lasern från ögat
      const ahead = angleDiff(ship.theta, bs.beamTheta) * RADIUS * bs.beamDir; // hur långt ut i strålens riktning du är
      const beamY = bs.y + bossShape().eyeDy + bs.beamSlope * Math.max(0, ahead); // strålen är rak från ögat
      if (ahead > -1 && ahead < BEAM_LENGTH && Math.abs(ship.y - beamY) < BEAM_HALF + TUNING.shipHit * 0.7) { this.killShip(hooks); return; }
    }
    if (bs.active && bs.plasma && bs.plasmaPhase === PL_FIRE && !this.invincible) { // Plasma Beam (bana 1): samma båge och höjd som den ritade strålen
      const ahead = angleDiff(ship.theta, bs.plasmaTheta) * RADIUS * bs.plasmaDir;
      if (inPlasma(ahead, ship.y, bs.plasmaY0, bs.plasmaSlope, TUNING.shipHit * 0.7)) { this.killShip(hooks); return; }
    }
    for (const b of this.enemyBullets) {
      if (!b.alive) continue;
      const dx = angleDiff(ship.theta, b.theta) * RADIUS;
      const dy = ship.y - b.y;
      const r = b.kind === 'boll' ? BULLET_RADIUS.boll + Math.min(0.9, b.age * 0.2) : BULLET_RADIUS[b.kind]; // bossens kulor växer medan de flyger
      if (dx * dx + dy * dy >= ((r + TUNING.shipHit) * sc) ** 2) continue;
      if (b.kind === 'cryo') { b.alive = false; this.cryoHit(hooks); continue; } // Cryo Pulse: ingen skada, bara den tillfälliga farteffekten
      b.alive = false; // oförstörbar spelare tar inte skada, skottet försvinner ändå
      if (!this.invincible) { this.killShip(hooks); return; }
    }
  }
}

/** Spelets riktiga inställningar (main.ts och integrationstesterna använder samma): bana 1 följer manuset och bana 1:s boss har hjärnan. */
export function applyProductionConfig(g: Game): void {
  g.wd = new WaveDirector(); g.wd.reset(g.wdSeed ?? ((Math.random() * 4294967296) >>> 0)); // Wave Director styr bana 1:s vågor (wavedirector.ts)
  g.script1 = true; // bana 1 följer manuset (se runLevel1)
  g.eliteOn = true; // Elite Enforcer i de senare vågorna
  g.bossBrain = true; // bana 1:s boss rör sig med hjärnan (boss1movement.ts)
}
