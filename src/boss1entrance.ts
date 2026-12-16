// Bana 1:s boss, tefatet: den filmiska entrén (≈4 s). Ren logik utan three.js, så att den går att testa.
// Fyra faser: 0–1 s ankomst ovanifrån, 1–2,5 s inbromsning och positionering, 2,5–3,5 s aktivering (lamporna går två varv, kärnan laddas),
// 3,5–4 s kraftdemonstration (andetag, energivåg). Därefter tar hjärnan (boss1movement.ts) över utan hopp.
// Bossen är under hela entrén oskadlig och skadar ingenting (det sköter entities.ts via boss.enter > 0).
import { angleDiff, wrapAngle, RADIUS } from './world';
import { BANK_W, BANK_Z, PITCH_W, PITCH_Z, YAW_W, YAW_Z } from './boss1movement';

export const ENTRANCE_TOTAL = 4.0;
export const T_ARRIVE = 1.0, T_BRAKE = 2.5, T_ACTIVATE = 3.5;
/** Tid då energivågen startar, och hur länge dess efterglöd lever efter det (s, spelklocka). */
export const WAVE_START = 3.55, WAVE_LIFE = 0.95;
/** Avståndet framför dig där bossen hamnar (enheter) och hur mjukt platsen följer dig (fjäderfrekvens). */
export const SLOT_DIST = 14, SLOT_W = 3.2;
/** Platsens rörelse följer skeppet med begränsad acceleration och fart (inget hopp, ingen onaturlig acceleration; brainens egen gräns är ≈38,7). */
export const SLOT_AMAX = 38, SLOT_VMAX = 24;
/** Säkert avstånd i sidled (enheter) till skeppet: mjuk utskjutning börjar vid CLEAR_PUSH och mål är SLOT_DIST. Gäller när höjderna överlappar (CLEAR_DY). */
export const CLEAR_MIN = 10, CLEAR_PUSH = 12.5, CLEAR_DY = 4.5;
/** Krockskyddet efter överlämningen: högst så här länge (s), och det slutar även när du lämnat bossen. */
export const CONTACT_SAFE_TIME = 1.5;
/** Startavstånd: i sidled (enheter) och ovanför platsen (enheter). Starten ligger ovanför bildens överkant. */
export const START_SIDE = 16, START_UP = 21;

export interface EntranceObs { theta: number; y: number; facing: number; vel: number; visible: boolean; yLo: number; yHi: number }
/** Det minsta entrén skriver i bossen. */
export interface EntranceBoss { theta: number; y: number; velT: number; velY: number; bank: number; pitch: number; yaw: number; spin: number; bob: number; tell: number; tellDir: number }

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Femtegradens jämnsteg: noll fart och acceleration i båda ändar. */
export const quintic = (u: number): number => { const x = clamp01(u); return x * x * x * (x * (x * 6 - 15) + 10); };
const smooth = (a: number, b: number, x: number): number => quintic((x - a) / (b - a));

export class Boss1Entrance {
  t = 0;
  /** Platsen (filtrerad), dess fart, och senast sedda skeppsläge (fryst medan Phantom är osynlig). */
  slotT = 0; slotV = 0; slotY = 0; slotVY = 0;
  seenTheta = 0; seenFacing = 1; side = 1;
  /** Vilken sida om dig bossen står på (±1): väljs vid starten och byts aldrig under entrén, så att den aldrig behöver ta sig förbi dig. vF = skeppets filtrerade fart (enheter/s). */
  slotSide = 1; private vF = 0;
  private bankV = 0; private pitchV = 0; private yawV = 0;
  private lastX = 0; private lastY = 0;
  /** Skeppets senast sedda läge, för överlämningen till hjärnan. */
  get lastSeen(): { theta: number; y: number } { return { theta: this.seenTheta, y: this.seenY }; }
  seenY = 0;
  private fresh = true;

  start(b: EntranceBoss, o: EntranceObs, targetY: number): void {
    this.t = 0;
    this.seenTheta = o.theta; this.seenFacing = o.facing; this.seenY = o.y;
    this.slotSide = o.facing >= 0 ? 1 : -1; this.vF = 0;
    this.side = this.slotSide; // ankomsten kommer in från sidan där bossen ska stå, så att den aldrig passerar över dig
    this.slotT = wrapAngle(o.theta + this.slotSide * SLOT_DIST / RADIUS); this.slotV = 0;
    this.slotY = Math.min(o.yHi, Math.max(o.yLo, targetY)); this.slotVY = 0;
    this.bankV = this.pitchV = this.yawV = 0;
    b.bank = 0; b.pitch = 0; b.yaw = 0; b.bob = 0; b.tell = 0; b.tellDir = 0; b.velT = 0; b.velY = 0;
    b.spin = this.spinAt(0);
    this.fresh = true; // bossen flyttas först vid första steget (startläget är oförändrat tills entrén går)
  }

  /** Förskjutning från platsen vid tiden t: (sidled enheter, höjd enheter). Rör sig i en mjuk båge och bromsar till stillastående. */
  offset(t: number): { dx: number; dy: number } {
    const u = clamp01(t / T_BRAKE);
    const w = 1 - (1 - u) * (1 - u); // snabb ankomst, lång inbromsning (ändlig acceleration i slutet)
    const sy = quintic(w);
    const sx = quintic(clamp01((w - 0.12) / 0.88)); // sidorörelsen släpar något: bågen
    return { dx: this.side * START_SIDE * (1 - sx), dy: START_UP * (1 - sy) };
  }

  /** Rotationsfart: långsam vid ankomst, ökar under aktiveringen, faller mjukt tillbaka till 1 (hjärnans startvärde). */
  spinAt(t: number): number {
    if (t < T_ACTIVATE) return 0.6 + 0.4 * smooth(0, T_BRAKE, t) + 1.2 * smooth(T_BRAKE, T_ACTIVATE, t);
    return 1 + 1.2 * (1 - smooth(T_ACTIVATE, ENTRANCE_TOTAL, t));
  }

  private place(b: EntranceBoss): void {
    const off = this.offset(this.t);
    b.theta = wrapAngle(this.slotT + off.dx / RADIUS);
    b.y = this.slotY + off.dy;
  }

  /** Ett steg i spelklockan. o = vad bossen får veta om skeppet (osynlig Phantom ger inget nytt läge). */
  step(dt: number, b: EntranceBoss, o: EntranceObs): void {
    if (dt <= 0) return;
    this.t += dt;
    if (o.visible) { this.seenTheta = o.theta; this.seenFacing = o.facing; this.seenY = o.y; this.vF += (o.vel - this.vF) * (1 - Math.exp(-dt / 0.12)); }
    else this.vF *= Math.exp(-dt / 0.3); // osynlig: bara det senast sedda; farten klingar ut (ingen ny information om var du är)
    // platsen följer skeppet (på samma sida hela entrén) som en kritiskt dämpad fjäder som också matchar skeppets fart, så att den inte hamnar efter vid full fart.
    // Accelerationen och farten är begränsade (inget hopp). Närmare än CLEAR_PUSH i sidled (vid överlappande höjd) skjuts bossen mjukt utåt: säkert avstånd går före allt annat.
    const goalT = wrapAngle(this.seenTheta + this.slotSide * SLOT_DIST / RADIUS);
    const e = angleDiff(goalT, this.slotT) * RADIUS;
    let a = SLOT_W * SLOT_W * e + 2 * SLOT_W * (this.vF - this.slotV);
    const dxs = angleDiff(this.slotT, this.seenTheta) * RADIUS;
    if (Math.abs(this.slotY - this.seenY) < CLEAR_DY && Math.abs(dxs) < CLEAR_PUSH) a += (dxs === 0 ? this.slotSide : Math.sign(dxs)) * (CLEAR_PUSH - Math.abs(dxs)) * SLOT_W * SLOT_W * 1.5;
    a = Math.max(-SLOT_AMAX, Math.min(SLOT_AMAX, a));
    this.slotV = Math.max(-SLOT_VMAX, Math.min(SLOT_VMAX, this.slotV + a * dt));
    this.slotT = wrapAngle(this.slotT + (this.slotV * dt) / RADIUS);
    const gy = Math.min(o.yHi, Math.max(o.yLo, this.slotY)); // höjden på platsen är fast; hålls bara innanför banan
    this.slotY = gy;
    this.place(b);
    // fart (enheter/s) ur faktisk förflyttning, så att hjärnan får samma värden som den själv skulle ha skapat
    const x = angleDiff(b.theta, 0) * RADIUS;
    let dx = x - this.lastX; if (dx > Math.PI * RADIUS) dx -= 2 * Math.PI * RADIUS; else if (dx < -Math.PI * RADIUS) dx += 2 * Math.PI * RADIUS;
    if (this.fresh) { dx = 0; this.lastY = b.y; this.fresh = false; } // första steget: ingen fart ur själva flytten till startläget
    b.velT = dx / dt; b.velY = (b.y - this.lastY) / dt; this.lastX = x; this.lastY = b.y;
    // utseende: lutning med sidofart (mot färdriktningen på skärmen avgörs i render), nos ned med fallfart, stabiliseras mot noll
    const f = 1 - smooth(3.2, 3.9, this.t); // tonas mot noll före överlämningen: hjärnans egna fjädrar startar i vila
    const bankT = f * Math.max(-0.4, Math.min(0.4, -b.velT * 0.03));
    const pitchT = f * Math.max(-0.25, Math.min(0.25, b.velY * 0.022));
    const yawT = f * Math.max(-0.3, Math.min(0.3, -b.velT * 0.018));
    b.bank = this.spring(b.bank, 'bankV', bankT, BANK_W, BANK_Z, dt);
    b.pitch = this.spring(b.pitch, 'pitchV', pitchT, PITCH_W, PITCH_Z, dt);
    b.yaw = this.spring(b.yaw, 'yawV', yawT, YAW_W, YAW_Z, dt);
    b.spin = this.spinAt(this.t);
    b.bob = 0; b.tell = 0; b.tellDir = 0;
  }

  private spring(x: number, vk: 'bankV' | 'pitchV' | 'yawV', target: number, w: number, z: number, dt: number): number {
    const v = this[vk] + (w * w * (target - x) - 2 * z * w * this[vk]) * dt;
    this[vk] = v;
    return x + v * dt;
  }
  /** Tvingar tillbaka fjädrarnas fart (används vid överlämning så att hjärnan startar utan rörelse i utseendet). */
  get appearanceVel(): { bank: number; pitch: number; yaw: number } { return { bank: this.bankV, pitch: this.pitchV, yaw: this.yawV }; }
}

// ───────────────────────── utseendeprogram som funktioner av entrétiden ─────────────────────────

/** Hur mycket programmet styr lamporna och kärnan (1), och hur mjukt det lämnar över till vanliga mönstret (0) mot slutet. */
export function programWeight(t: number): number { return 1 - smooth(ENTRANCE_TOTAL - 0.3, ENTRANCE_TOTAL, t); }

/** Andetaget före vågen: alla lampor och kärnan dras ned en kort stund, sedan kommer pulsen. 0 = ingen dämpning, 1 = full. */
export function inhale(t: number): number { return smooth(T_ACTIVATE - 0.18, T_ACTIVATE + 0.02, t) * (1 - smooth(T_ACTIVATE + 0.02, WAVE_START + 0.04, t)); }
/** En enda puls när vågen släpps. */
export function pulse(t: number): number { return smooth(WAVE_START - 0.02, WAVE_START + 0.08, t) * (1 - smooth(WAVE_START + 0.08, WAVE_START + 0.55, t)); }

/** Aktiveringens laddning E (0..1): den enda kurvan som styr hälsomätaren, lamporna och kärnan. Linjär under de två lamp-varven (2,5 → 3,35 s, 88 %) och sista biten under andetaget (3,35 → 3,55 s). 1,0 exakt när vågen släpps. */
export const LAP_END = 3.35, LAP_LEN = (LAP_END - T_BRAKE) / 2;
export function energy(t: number): number { return 0.88 * clamp01((t - T_BRAKE) / (LAP_END - T_BRAKE)) + 0.12 * smooth(LAP_END, WAVE_START, t); }

/** Lampa i (0..23) vid entrétiden t: nästan släckta vid ankomsten; under aktiveringen går ett huvud två varv och varje lampa den passerat förblir tänd (varv 1 svagt, varv 2 starkare), så att laddningen syns växa. Sedan andetag och puls. */
export function lampLevel(t: number, i: number, count = 24): number {
  const lap = clamp01((t - T_BRAKE) / (LAP_END - T_BRAKE)) * 2; // 0..2: hur många varv huvudet gått
  const pos = (lap % 1) * count + (lap >= 2 ? count : 0); // huvudets läge (lampor); efter varv 2 ligger det utanför
  const passed = (k: number): number => (lap >= k + 1 ? 1 : lap > k ? clamp01(pos - i + 0.5) : 0); // 1 = huvudet har passerat lampan i varv k (0 eller 1)
  const base = 0.02 + 0.02 * smooth(0, T_BRAKE, t) + 0.4 * passed(0) + 0.55 * passed(1); // släckta före huvudet (≈0,04), tända efter varv 1 (≈0,44), fulla efter varv 2 (≈1,0 = vanliga mönstrets nivå)
  let head = 0;
  if (t >= T_BRAKE && t < LAP_END) {
    let d = (lap % 1) * count - i; d -= count * Math.round(d / count); // d>0: lampan ligger bakom huvudet
    const env = smooth(T_BRAKE, T_BRAKE + 0.1, t) * (1 - smooth(LAP_END - 0.1, LAP_END, t));
    if (d >= -0.6) head = env * (d < 0 ? 1 + d / 0.6 : Math.exp(-d / 4.5)) * 1.6;
  }
  const lvl = base + head;
  const dip = 1 - 0.8 * inhale(t);
  return lvl * dip + 1.4 * pulse(t) + 0.1 * smooth(WAVE_START, ENTRANCE_TOTAL, t);
}

/** Energikällan: svagt skimmer, laddas, andetag, utbrott, lugn. Taket 3,2 håller bloomen i schack. */
export function coreLevel(t: number): number {
  const charge = 0.08 + 0.35 * smooth(0, T_BRAKE, t) + 1.7 * energy(t) * energy(t);
  return Math.min(3.2, charge * (1 - 0.75 * inhale(t)) + 1.3 * pulse(t));
}

/** Skrovets reflexer: kort förstärkning som toppar när vågen släpps och är tillbaka vid 1 strax efter. */
export function envBoost(t: number): number { return smooth(T_ACTIVATE - 0.2, WAVE_START + 0.05, t) * (1 - smooth(WAVE_START + 0.05, ENTRANCE_TOTAL + 0.5, t)); }

/** Hälsomätaren fylls gradvis från noll vid 2,5 s i takt med lamporna och kärnan (energy) och är full precis när vågen släpps. Bara utseende. */
export function hpFill(t: number): number { return energy(t); }

/** Röda varningsramen: full först, tonar ut före vågen (borta vid 3,3 s). */
export function alarmFade(t: number): number { return 1 - smooth(T_BRAKE, 3.3, t); }

/** Ljusstrimman efter tefatet vid ankomsten: starkast tidigt, borta när det bromsat klart. */
export function streak(t: number): number { return (1 - smooth(0.9, 2.2, t)) * smooth(0, 0.25, t); }

/** Vågens kurva (s sedan vågen släpptes): ringens radie 0..1, ljusstyrka och efterglöd. */
export function waveRadius(s: number): number { const u = clamp01(s / WAVE_LIFE); return 1 - (1 - u) * (1 - u) * (1 - u); }
export function waveAlpha(s: number): number { const u = clamp01(s / WAVE_LIFE); return smooth(0, 0.06, s) * (1 - u) * (1 - u); }
