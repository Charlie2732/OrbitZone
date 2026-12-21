/**
 * Alien Hunter (typ 'fat') på bana 1: "Rovdjuret" (fas A, befintligt vapen oförändrat, men bara under Hunt).
 * Beräknande, tålmodig och hänsynslös: förföljer, går till din mindre bevakade sida (bakom din nos), väntar på ett gynnsamt tillfälle och slår sedan till med ett
 * målmedvetet anfall längs en låst linje. Stalk (förföljer och observerar) → Shadow (bakom/över dig) → Commit (visar att den ska slå till, planerar en säker passage)
 * → Hunt (accelererande anfall) → Recover (sårbar), eller Disengage (avbryter ett dåligt anfall). Search när du är osynlig (Cloak).
 *
 * Allt är dt-baserat (samma rörelse vid 21, 60 och 120 fps). Hjärnan läser bara det Game.perceive() ger. Observationen ligger i en förallokerad ringbuffert (ca 3 s). Inga allokeringar efter skapandet.
 * Nosen följer färdriktningen: riktningen byts med spärr (minst ca 1,2 s mellan vändningar, aldrig mitt i Hunt).
 */

export const HUN_STALK = 0, HUN_SHADOW = 1, HUN_COMMIT = 2, HUN_HUNT = 3, HUN_DISENGAGE = 4, HUN_RECOVER = 5, HUN_SEARCH = 6;
export const HUN_NAMES = ['Stalk', 'Shadow', 'Commit', 'Hunt', 'Disengage', 'Recover', 'Search'];
/** Predator Lance: minsta avfyrningsavstånd (från mynningen) och högsta avstånd där förvarningen ännu syns i bild (halva skärmbredden är ca 28 enheter). */
export const HUN_LANCE_MIN = 22, HUN_LANCE_MAX = 24;
/** Uppmätt synfält (webbläsare, 16:9, 92 % av bågen som förvarningen kräver): stilla syns 29,25 enheter åt båda håll; kamerans framförhållning tar ca 0,345 enheter bakom dig per u/s (full fart 16 u/s: 23,75 bakom, 34,5 framför). */
export const HUN_VIEW = 29.25, HUN_VIEW_LEAD = 0.345;
/**
 * Combat Choreography (godkänd): (1) under laddningen följer Hunter din observerade rörelse i sidled med högst sin Shadow-fart i stället för att stå nästan still,
 * (2) snett anfall väljs ovanifrån när det finns plats, (3) den bryter ut åt anfallets håll, (4) i en fart där ett anfall bakifrån inte ryms i bild på tillåtet avstånd väljer den framifrån eller snett framifrån.
 */
/** Mötande anfall medan du flyger fortare än normal toppfart (Overdrive): minimiavståndet är 23 i stället för 22, så reaktionsmarginalen 0,25 s håller (mätt: 0,26 s för den snabbaste lansen vid 19,2 u/s). closing = din fart mot Huntern (u/s), top = normal toppfart. */
export const HUN_LANCE_MIN_OD = 23;
export function hunLanceMin(closing: number, top: number): number { return closing > top * 1.03 ? HUN_LANCE_MIN_OD : HUN_LANCE_MIN; }
export const HUN_THINK = 0.2, HUN_WIN = 15, HUN_MIN_PASS = 3.5, HUN_TURN_GAP = 1.2;

function hash(n: number, k: number): number { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class HunBrain {
  seed = -1; state = HUN_STALK; stateT = 3; acc = 0; think = 0; rnd = 1; wait = 0;
  /** Personlighet och härledda värden (alla ur seed). */
  patience = 9; aggr = 0.5; caution = 0.5; prec = 0.5; react = 0.4; arc = 0.7; arcSide: 1 | -1 = 1;
  stalkSpeed = 10; shadowSpeed = 14; catchSpeed = 18; stalkD = 28; behindD = 18; aboveY = 5; stalkT = 4; shadowT = 5;
  commitT = 0.75; commitSpeed = 4; peak = 19; rampT = 0.6; huntMax = 1.4; disT = 1; recT = 1.7; dodgeP = 0.4; predErr = 1;
  side: 1 | -1 = 1; yBand = 4;
  /** Observation: ringbuffert över din uppfattade fart; medel, spridning, antal riktningsbyten och glättad fart (reaktionstid). */
  vx = new Float32Array(HUN_WIN); vy = new Float32Array(HUN_WIN); n = 0; head = 0; mx = 0; my = 0; vol = 0; flips = 0; sx = 0; sy = 0; facing: 1 | -1 = 1;
  /** Hunt: låst riktning och mål (relativt skeppet vid start), förflyttat avstånd, passage och tid. */
  hdx = 1; hdy = 0; lockX = 0; lockY = 0; dispX = 0; dispY = 0; elapsed = 0; passSide: 1 | -1 = 1; passMargin = 4; err = false; errX = 0; errY = 0;
  /** Taktiskt anfallsläge (designmål ca 60 % bakifrån, 25 % mötande framifrån, 15 % sneda ovan/under): väljs per cykel ur personlighet och observerad rörelse. obl = +1 ovanifrån, −1 underifrån. */
  mode = 0; obl: 1 | -1 = 1; lastMode = -1; sameMode = 0;
  /** Predator Lance: 0 = vilar, 1 = laddar (förvarning). Siktet låses lLock s före avfyring (lTt/lTy = låst mål). */
  lState = 0; lT = 0; lWarn = 0.8; lReady = 4; lCool = 10; lSpeed = 30; lLead = 0.8; lLocked = false; lTt = 0; lTy = 0; lSide: 1 | -1 = 1; flashT = 0; lErr = false;
  /** Utdata varje bildruta och nosens riktning (med spärr). */
  wantVx = 0; wantVy = 0; gain = 2.5; dir: 1 | -1 = 1; dirT = 0;
}

export function hunRoll(b: HunBrain, seed: number): void {
  b.seed = seed; b.state = HUN_STALK; b.acc = 0; b.think = hash(seed, 11) * HUN_THINK; b.rnd = 1 + Math.floor(hash(seed, 12) * 1000); b.wait = 0;
  b.patience = 6 + 6 * hash(seed, 13);             // tålamod mellan anfall 6–12 s
  b.aggr = hash(seed, 14); b.caution = hash(seed, 15); b.prec = hash(seed, 16);
  b.react = 0.25 + 0.35 * hash(seed, 17);          // reaktionstid 0,25–0,6 s
  b.arc = 0.4 + 0.6 * hash(seed, 18); b.arcSide = hash(seed, 19) < 0.5 ? -1 : 1;
  b.stalkSpeed = 8 + 4 * hash(seed, 20);           // Stalk 8–12 u/s
  b.shadowSpeed = 12 + 2 * hash(seed, 21); b.catchSpeed = 17 + hash(seed, 22); // Shadow normalt upp till 14, tillfälligt upp till 18
  b.stalkD = 22 + 12 * hash(seed, 23);             // Stalk-avstånd 22–34
  b.behindD = 14 + 8 * hash(seed, 24);             // Shadow 14–22 bakom
  b.aboveY = 4 + 3 * hash(seed, 25);               // normalt 4–7 ovanför
  b.stalkT = 3 + 3 * hash(seed, 26); b.shadowT = 4 + 4 * hash(seed, 27);
  b.commitT = 0.6 + 0.3 * hash(seed, 28); b.commitSpeed = 3 + 2 * hash(seed, 29); // Commit 0,6–0,9 s, 3–5 u/s
  b.peak = 17 + 4 * hash(seed, 30); b.rampT = 0.6; b.huntMax = 1.4; // Hunt toppfart 17–21 u/s, acceleration 0,6 s, högst 1,4 s
  b.disT = 0.8 + 0.4 * hash(seed, 31);             // Disengage 0,8–1,2 s
  b.recT = 1.4 + 0.6 * hash(seed, 32);             // Recover 1,4–2 s
  b.dodgeP = 0.3 + 0.3 * hash(seed, 33); b.predErr = 0.5 + 1.5 * (1 - b.prec); // prediktionsfel 0,5–2
  b.side = hash(seed, 34) < 0.5 ? -1 : 1; b.yBand = 3 + 3 * hash(seed, 35);
  b.lWarn = 0.7 + 0.2 * hash(seed, 36); b.lCool = 5 + 3 * hash(seed, 37); b.lSpeed = 28 + 4 * hash(seed, 38); b.lLead = 0.6 + 0.4 * b.prec; // förvarning 0,7–0,9 s, nedkylning 5–8 s, fart 28–32 u/s
  b.lState = 0; b.lT = 0; b.lReady = 2 + 4 * hash(seed, 39); b.lLocked = false; b.flashT = 0; b.lSide = hash(seed, 40) < 0.5 ? -1 : 1; b.lErr = false;
  hunPickMode(b);
  b.n = 0; b.head = 0; b.mx = 0; b.my = 0; b.vol = 0; b.flips = 0; b.sx = 0; b.sy = 0; b.err = false; b.dir = 1; b.dirT = 0;
  b.stateT = b.stalkT; b.wantVx = 0; b.wantVy = 0; b.gain = 2.5;
}

/** Väljer anfallsläge: bakifrån (0) föredras, framifrån (1) och snett (2) varierar med personlighet och din observerade rörelse; samma läge högst två gånger i rad. */
export function hunPickMode(b: HunBrain): void {
  const still = Math.hypot(b.mx, b.my) < 2.5, fast = Math.abs(b.mx) > 8;
  let w0 = 0.6 + 0.1 * b.caution - 0.1 * b.aggr, w1 = 0.25 + 0.1 * b.aggr + (fast ? 0.05 : 0), w2 = 0.15 + 0.05 * (1 - b.caution) + (still ? 0.05 : 0);
  if (b.sameMode >= 2) { if (b.lastMode === 0) w0 = 0; else if (b.lastMode === 1) w1 = 0; else w2 = 0; }
  let r = rand(b) * (w0 + w1 + w2); const m = r < w0 ? 0 : (r -= w0) < w1 ? 1 : 2;
  b.sameMode = m === b.lastMode ? b.sameMode + 1 : 1; b.lastMode = b.mode = m;
}

function rand(b: HunBrain): number { b.rnd = (b.rnd * 1664525 + 1013904223) >>> 0; return b.rnd / 4294967296; }
export function hunRand(b: HunBrain): number { return rand(b); }
export function hunRecovering(b: HunBrain): boolean { return b.state === HUN_RECOVER; }
/** Tar den en attackplats (Commit eller Hunt)? */
export function hunAttacking(b: HunBrain): boolean { return b.state === HUN_COMMIT || b.state === HUN_HUNT; }
/** Får det gamla vapnet avfyras nu? Bara under Hunt. */
export function hunMayFire(b: HunBrain): boolean { return b.state === HUN_HUNT; }

/** Ca 5 Hz: observerar dig (ringbuffert, reaktionsfördröjd) och hanterar Cloak. */
export function hunThink(b: HunBrain, shipVx: number, shipVy: number, facing: 1 | -1, cloaked: boolean): void {
  const dt = b.acc; b.acc = 0;
  const k = 1 - Math.exp(-dt / Math.max(0.05, b.react)); b.sx += (shipVx - b.sx) * k; b.sy += (shipVy - b.sy) * k; // reaktionstid: bilden av din fart släpar
  b.facing = facing;
  b.vx[b.head] = b.sx; b.vy[b.head] = b.sy; b.head = (b.head + 1) % HUN_WIN; if (b.n < HUN_WIN) b.n++;
  let a = 0, c = 0; for (let i = 0; i < b.n; i++) { a += b.vx[i]; c += b.vy[i]; }
  b.mx = a / b.n; b.my = c / b.n;
  let v = 0, fl = 0, prev = 0;
  for (let i = 0; i < b.n; i++) { const idx = (b.head - b.n + i + HUN_WIN * 2) % HUN_WIN, x = b.vx[idx]; v += (x - b.mx) ** 2 + (b.vy[idx] - b.my) ** 2; const s = x > 2 ? 1 : x < -2 ? -1 : 0; if (s !== 0) { if (prev !== 0 && s !== prev) fl++; prev = s; } }
  b.vol = Math.sqrt(v / b.n); b.flips = fl;
  if (cloaked) {
    if (b.state === HUN_COMMIT || b.state === HUN_HUNT) { b.state = HUN_DISENGAGE; b.stateT = b.disT; }
    else if (b.state !== HUN_DISENGAGE && b.state !== HUN_RECOVER) { b.state = HUN_SEARCH; b.stateT = 0; }
    return;
  }
  if (b.state === HUN_SEARCH) { hunPickMode(b); b.state = HUN_STALK; b.stateT = b.stalkT; b.n = 0; b.head = 0; b.wait = 0; b.side = rand(b) < 0.5 ? -1 : 1; } // börjar om med observationen
}

/** Planerar anfallet: förutsagd plats (med personligt fel och 15 % felbedömd flyktväg), passage helst ovanför dig (vapnet) med minst HUN_MIN_PASS, annars under. false = inget utrymme. */
function planHunt(b: HunBrain, px: number, py: number, shipY: number, contact: number, ymin: number, ymax: number): boolean {
  const dist = Math.hypot(px, py), tf = clamp(dist / (0.5 * (6 + b.peak)), 0.5, 2.2);
  b.err = rand(b) < 0.15; const wm = b.err ? -0.5 : 1, wy = b.err ? -1 : 1;
  b.errX = (rand(b) * 2 - 1) * b.predErr; b.errY = (rand(b) * 2 - 1) * b.predErr * 0.6;
  b.lockX = b.mx * tf * wm + b.errX; b.lockY = clamp(b.my, -9, 9) * tf * wy + b.errY;
  const up = ymax - 0.8 - (shipY + b.lockY), down = shipY + b.lockY - (ymin + 0.8);
  const side = up >= HUN_MIN_PASS ? 1 : down >= HUN_MIN_PASS ? -1 : 0; // helst ovanför (det gamla vapnet kräver att Hunter är ovanför dig)
  if (side === 0) return false;
  b.passSide = side === 1 ? 1 : -1; b.passMargin = clamp(side === 1 ? up : down, HUN_MIN_PASS, Math.max(HUN_MIN_PASS, contact + 2 + 1.5 * b.caution));
  const tx = b.lockX, ty = b.lockY + b.passSide * b.passMargin, d = Math.hypot(tx - px, ty - py) || 1;
  b.hdx = (tx - px) / d; b.hdy = (ty - py) / d; b.dispX = 0; b.dispY = 0; b.elapsed = 0;
  return true;
}

/**
 * Varje bildruta. rx/ry = från fienden till dig, shipVx/shipVy = din uppfattade fart, ex/eVy = fiendens egen fart, slotOk = en attackplats är ledig, contact = kontaktradien.
 * Sätter wantVx/wantVy (världsfart i enheter/s), gain och dir (nosens riktning med vändningsspärr).
 */
export function hunSteer(
  b: HunBrain, dt: number, time: number, rx: number, ry: number, shipVx: number, shipVy: number, ex: number, eVy: number,
  shipY: number, eY: number, contact: number, slotOk: boolean, ymin: number, ymax: number, lanceMin = 0, lanceVis = true,
): void {
  const px = -rx, py = -ry, dist = Math.hypot(px, py);
  b.stateT -= dt; b.dirT -= dt;
  const st0 = b.state, shadowFor = b.shadowT - b.stateT; // tillståndet när bildrutan började (ett Stalk→Shadow-byte ger inget anfall i samma bildruta)
  let tx = 0, ty = 0, sp = b.stalkSpeed, ff = 0.85, arcK = 0.6, abs = false, direct = false;
  const behind = px * b.facing < 0; // Hunter ligger bakom din uppfattade nos
  const nearLimit = shipY < ymin + 3 || shipY > ymax - 3;
  // Predator Lance (lanceMin > 0): anfallet startar bara från en position där lansen får avfyras (avstånd och framåtriktad vinkel ±35°), annars först när tålamodet är långt över (anfall utan skott)
  const lanceOk = lanceMin === 0 || b.wait > b.patience * 1.6 || (lanceVis && dist >= lanceMin && dist <= lanceMin + 3.5 && Math.abs(py) <= 0.7 * Math.abs(px));
  const opp = (b.state === HUN_STALK || b.state === HUN_SHADOW) && slotOk && dist > 14 && dist < 45 && lanceOk;
  switch (b.state) {
    case HUN_STALK: {
      b.wait += dt;
      tx = b.side * b.stalkD * (1 + 0.1 * Math.sin(time * 0.3 + b.seed * 3)); ty = b.yBand + 2 * Math.sin(time * 0.5 + b.seed * 2); sp = b.stalkSpeed; ff = 0.9;
      if (b.stateT <= 0 || (lanceMin > 0 && b.wait > 1.5)) { b.state = HUN_SHADOW; b.stateT = b.shadowT; const up = ymax - 0.8 - shipY, dn = shipY - ymin - 0.8; b.obl = up >= 6 && dn >= 6 ? (rand(b) < 0.5 ? 1 : -1) : up >= dn ? 1 : -1; if (up >= 6) b.obl = 1; } // snett anfall ovanifrån när det finns plats (underifrån bara när du flyger högt)
      break;
    }
    case HUN_SHADOW: {
      b.wait += dt;
      { const d = lanceMin > 0 ? Math.max(b.behindD, lanceMin + 0.2 + 1.3 * (b.behindD - 14) / 8) : b.behindD;
        if (b.mode === 1) { tx = b.facing * d; ty = b.aboveY * 0.7; } // mötande: framför din nos (den vänder mjukt och möter dig)
        else if (b.mode === 2) { ty = clamp(b.obl * d * 0.55, ymin + 0.8 - shipY, ymax - 0.8 - shipY); tx = b.side * Math.sqrt(Math.max(d * d - ty * ty, 0)); } // snett: ovanifrån eller underifrån, från sidan
        else { tx = -b.facing * d; ty = b.aboveY; } } // bakifrån
      if (lanceMin > 0 && lanceMin + 2 > HUN_VIEW - HUN_VIEW_LEAD * Math.abs(b.mx)) { // i din fart ryms inte ett anfall bakifrån i bild på tillåtet avstånd; den väljer ett anfall som går att genomföra (framifrån, eller snett framifrån ovan)
        if (b.mode === 0) { b.mode = rand(b) < 0.7 ? 1 : 2; b.lastMode = b.mode; b.sameMode = 1; }
        if (b.mode === 2) b.side = b.facing;
      }
      { const d = lanceMin > 0 ? Math.max(b.behindD, lanceMin + 0.2 + 1.3 * (b.behindD - 14) / 8) : b.behindD;
        if (b.mode === 1) { tx = b.facing * d; ty = b.aboveY * 0.7; } else if (b.mode === 2) { ty = clamp(b.obl * d * 0.55, ymin + 0.8 - shipY, ymax - 0.8 - shipY); tx = b.side * Math.sqrt(Math.max(d * d - ty * ty, 0)); } else { tx = -b.facing * d; ty = b.aboveY; } } // (samma mål som ovan, omräknat efter ett eventuellt byte)
      const far = Math.hypot(tx - px, ty - py); // med en redo lans: något längre bak (siktavstånd)
      sp = b.shadowSpeed + (b.catchSpeed - b.shadowSpeed) * smooth(18, 40, far); ff = 0.9; arcK = 0.5;
      if (b.stateT <= 0) { hunPickMode(b); b.state = HUN_STALK; b.stateT = b.stalkT; b.side = rand(b) < 0.5 ? -1 : 1; b.yBand = 3 + 3 * rand(b); }
      break;
    }
    case HUN_COMMIT: {
      tx = px; ty = py; sp = b.commitSpeed; ff = 0.2; arcK = 0.2; direct = true; // den kryper ihop: nästan stilla, lutar mot anfallsriktningen
      if (b.stateT <= 0) { b.state = HUN_HUNT; b.stateT = b.huntMax; b.elapsed = 0; }
      if (dist < 12) { b.state = HUN_DISENGAGE; b.stateT = b.disT; }
      break;
    }
    case HUN_HUNT: {
      b.dispX += shipVx * dt; b.dispY += shipVy * dt; b.elapsed += dt;
      const v = 6 + (b.peak - 6) * smooth(0, b.rampT, b.elapsed);
      const dx = b.dispX - b.mx * b.elapsed, dy = b.dispY - clamp(b.my, -9, 9) * b.elapsed;
      if (Math.hypot(dx, dy) > 6) { b.state = HUN_DISENGAGE; b.stateT = b.disT; break; } // din rörelse stämmer inte med prognosen: dåligt anfall
      const ahead = (b.lockX - b.dispX - px) * b.hdx; // hur långt kvar längs linjen till din förutsagda plats
      if (b.stateT <= 0 || ahead < -9) { b.state = HUN_RECOVER; b.stateT = b.recT; b.side = b.hdx >= 0 ? 1 : -1; break; } // bryter ut åt anfallets håll
      b.wantVx = b.hdx * v; b.wantVy = b.hdy * v; b.gain = 4; abs = true; direct = true; tx = 0; ty = 0; sp = v;
      break;
    }
    case HUN_DISENGAGE: {
      const d = dist || 1; tx = px + (px / d) * 30; ty = py + (py / d) * 30; sp = b.shadowSpeed; ff = 0.4; arcK = 0.8;
      if (b.stateT <= 0) { b.state = HUN_RECOVER; b.stateT = b.recT; }
      break;
    }
    case HUN_RECOVER: {
      tx = b.side * b.stalkD; ty = b.yBand; sp = b.stalkSpeed * 0.5; ff = 0.2; arcK = 0.5;
      if (b.stateT <= 0) { hunPickMode(b); b.state = HUN_STALK; b.stateT = b.stalkT; b.wait = 0; }
      break;
    }
    default: { // Search: långsamma slingor kring senast uppfattade läge
      tx = Math.cos(time * 0.45 + b.seed) * 16; ty = Math.sin(time * 0.7 + b.seed) * 4; sp = b.stalkSpeed * 0.7; ff = 0.4;
    }
  }
  // Gynnsamt tillfälle: du stannar, upprepar dig, vänder nosen bort, eller ligger nära golv/tak; plus otålighet. Anfallet kräver att nosen redan pekar åt anfallsriktningen eller att vändningen är tillåten.
  if (opp && b.wait > 2 && ((st0 === HUN_SHADOW && shadowFor > 1) || b.wait > b.patience)) { // anfaller helst efter att ha tagit sig bakom dig (Shadow), annars först när tålamodet tar slut
    const idle = Math.hypot(b.mx, b.my) < 2.5 ? 1 : 0, pattern = b.flips >= 2 && b.vol < 6 ? 1 : 0;
    const score = 1.2 * idle + 0.8 * ((b.mode === 0 ? behind : b.mode === 1 ? !behind : Math.abs(py) > 5) ? 1 : 0) + 0.6 * pattern + 0.6 * (nearLimit ? 1 : 0) + 0.9 * clamp(b.wait / b.patience, 0, 1.3) + 0.4 * b.aggr - 0.5 * b.caution + (lanceMin > 0 ? 0.55 : 0); // en gynnsam skottposition (synlig, rätt avstånd och vinkel) väger tungt
    if (score > 1.35 && b.n >= 6) {
      const dirWant: 1 | -1 = px > 0 ? -1 : 1; // anfallet går mot dig
      if (b.dirT <= 0 || dirWant === b.dir) {
        if (planHunt(b, px, py, shipY, contact, ymin, ymax)) { b.state = HUN_COMMIT; b.stateT = b.commitT; b.wait = 0; if (dirWant !== b.dir) { b.dir = dirWant; b.dirT = HUN_TURN_GAP; } }
        else { b.state = HUN_DISENGAGE; b.stateT = b.disT; }
      }
    }
  }
  let vx: number, vy: number;
  if (b.state === HUN_HUNT) { vx = b.wantVx; vy = b.wantVy; }
  else {
    if (!direct) ty = clamp(ty, ymin + 0.8 - shipY, ymax - 0.8 - shipY); // mål inom banans höjdgränser
    const exx = tx - px, eyy = ty - py, d = Math.hypot(exx, eyy) || 1;
    const ang = b.arcSide * b.arc * arcK * smooth(2, 22, d), ca = Math.cos(ang), sa = Math.sin(ang);
    const dx = exx / d, dy = eyy / d, vdx = ca * dx - sa * dy, vdy = sa * dx + ca * dy, speed = direct ? sp : Math.min(sp, 1.6 * d + 1.5);
    vx = (abs ? 0 : shipVx * ff) + (direct ? 0 : vdx * speed); vy = (abs ? 0 : shipVy * ff) + (direct ? 0 : vdy * speed);
    if (b.state === HUN_COMMIT) { const cs = b.lState === 1 ? 0.1 : 1; // under lansens laddning kryper den bara ca 0,3–0,5 u/s: avståndet ska hålla till avfyringen
      vx = b.hdx * b.commitSpeed * cs; vy = b.hdy * b.commitSpeed * 0.6 * cs;
      if (b.lState === 1) vx += clamp(b.mx, -b.shadowSpeed, b.shadowSpeed); } // under laddningen följer den din observerade rörelse i sidled (högst Shadow-farten), så avståndet och bilden håller
  }
  // Säkerhetsavstånd: förutsäger närmaste passage (0,8 s) och böjer av mjukt; i ett planerat anfall går avböjningen åt planerad sida (en enda styrsignal).
  {
    const rvx = ex - shipVx, rvy = eVy - shipVy, vv = rvx * rvx + rvy * rvy;
    const tca = vv > 1e-4 ? clamp(-(px * rvx + py * rvy) / vv, 0, 0.8) : 0, cx = px + rvx * tca, cy = py + rvy * tca, dm = Math.hypot(cx, cy);
    const R = contact * 2 + 1.6;
    if (dm < R && dist < 60) {
      const f = 1 - dm / R, planned = b.state === HUN_HUNT || b.state === HUN_COMMIT; let ny = planned ? b.passSide : dm > 0.05 ? cy / dm : (eY >= shipY ? 1 : -1);
      if (Math.abs(ny) < 0.35) ny = ny >= 0 ? 0.35 : -0.35;
      if (!planned) { if (eY > ymax - 2 && ny > 0) ny = -Math.abs(ny); else if (eY < ymin + 2 && ny < 0) ny = Math.abs(ny); }
      const nx = dm > 0.05 ? cx / dm : 0, len = Math.hypot(nx * 0.6, ny) || 1, push = Math.min(12, (5 + 8 * f) * f * 1.3 + (dist < contact * 1.6 ? 6 : 0));
      vx += (nx * 0.6 / len) * push; vy += (ny / len) * push;
    }
  }
  b.wantVx = clamp(vx, -26, 26); b.wantVy = clamp(vy, -14, 14); if (b.state !== HUN_HUNT) b.gain = 2 + 1.2 * b.aggr;
  // Nosen följer färdriktningen, med vändningsspärr (minst ca 1,2 s, aldrig mitt i Hunt)
  if (b.state !== HUN_HUNT && b.state !== HUN_COMMIT && b.dirT <= 0 && Math.abs(b.wantVx) > 3) { const w: 1 | -1 = b.wantVx > 0 ? 1 : -1; if (w !== b.dir) { b.dir = w; b.dirT = HUN_TURN_GAP; } }
}
