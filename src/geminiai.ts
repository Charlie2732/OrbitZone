/**
 * Alien Gemini (typ 'tvilling') på bana 1: "Analytikern" (fas A, befintligt vapen oförändrat).
 * Kall, metodisk och strategisk: den vinner genom framförhållning och position, inte genom fart.
 * Survey (observerar ditt rörelsemönster) → Position (väljer en zon som begränsar dina flyktvägar: Cutoff, Overhead eller Underside) → Hold (kontrollerar området och väntar på rätt
 * tillfälle) → Probe (ett kontrollerat anfall mot den förutsagda platsen, med planerad marginal) eller Disengage (avbryter ett dåligt läge) → Counter (sårbar) → ny Position eller Survey.
 * Search när spelaren är osynlig (Cloak).
 *
 * Allt är dt-baserat (samma rörelse vid 21, 60 och 120 fps). Hjärnan läser bara det Game.perceive() ger (aldrig tangenter eller verkligt dold position).
 * Observationen ligger i en förallokerad ringbuffert (12 samplingar vid ca 5 Hz = ca 2,4 s). Inga allokeringar efter att hjärnan skapats.
 */

export const GEM_SURVEY = 0, GEM_POSITION = 1, GEM_HOLD = 2, GEM_PROBE = 3, GEM_DISENGAGE = 4, GEM_COUNTER = 5, GEM_SEARCH = 6;
export const GEM_NAMES = ['Survey', 'Position', 'Hold', 'Probe', 'Disengage', 'Counter', 'Search'];
export const GEM_THINK = 0.2, GEM_WIN = 12;
/** Minsta planerade passagemarginal i höjd vid ett Probe-anfall (enheter). */
export const GEM_MIN_PASS = 3.5;
/**
 * Composed Flight (godkänd). Tre avgränsade ändringar av rörelsen, inga nya tillstånd:
 * (1) Gemini kopierar inte din höjdfart: framkopplingen i höjd är 30 % av originalets i Survey, Position, Hold och Counter (sidled oförändrad), så den speglar inte varje höjdrörelse.
 * (2) I Hold står den stilla på sin plats: det lilla sinusvandrandet är borta och höjdfel under 1,5 enheter korrigeras inte.
 * (3) Efter ett Cryo-skott (Counter) stannar den kvar i sin zon i stället för att först flyga tillbaka till observationsplatsen och sedan vidare: nästa förflyttning är ompositioneringen inför nästa anfall.
 * Tider, fart, Cryo Pulse, Probe, säkerhetsavböjning, observation och Cloak-regler är oförändrade.
 */

function hash(n: number, k: number): number { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class GemBrain {
  seed = -1; state = GEM_SURVEY; stateT = 1.5; acc = 0; think = 0; rnd = 1;
  /** Composed Flight: Counter följer på ett Cryo-skott (den stannar då kvar i sin zon). */
  stay = false;
  /** Personlighet och härledda värden (alla ur seed). */
  patience = 0.5; prec = 0.5; caution = 0.5; react = 0.5; aggr = 0.5; arc = 0.7; arcSide: 1 | -1 = 1;
  cruise = 11; repo = 16; probeSpeed = 14; probeT = 1; surveyT = 1.5; posT = 2; holdT = 1.8; counterT = 1.5; predT = 2; predErr = 1; standoff = 32; reach = 22; cutY = 0; dodgeP = 0.4;
  /** Plan: sida att observera från, zon (0 Cutoff, 1 Overhead, 2 Underside), zonens förskjutning mot den förutsagda platsen, fel och felbedömning per beslut. */
  side: 1 | -1 = 1; zone = 0; lastZone = -1; zx = 0; zy = 0; yBand = 0; errX = 0; errY = 0; wrong = false;
  /** Observation: ringbuffert över din uppfattade fart; medel, spridning (volatilitet) och förutsagd förskjutning (enheter) efter predT. */
  vx = new Float32Array(GEM_WIN); vy = new Float32Array(GEM_WIN); n = 0; head = 0; mx = 0; my = 0; vol = 0; px = 0; py = 0;
  /** Probe: låst mål relativt skeppets läge vid start, ditt faktiska förflyttade avstånd sedan dess, tid, sida och marginal. */
  lockX = 0; lockY = 0; dispX = 0; dispY = 0; elapsed = 0; passSide: 1 | -1 = 1; passMargin = 4; disT = 0.7;
  /** Utdata varje bildruta (önskad fart i enheter/s) och inställningstakt. */
  wantVx = 0; wantVy = 0; gain = 3; dir: 1 | -1 = 1;
  /** Cryo Pulse: 0 = vilar, 1 = förvarning (laddar i Hold). cFire sätts när skottet ska avfyras (Game avfyrar det). Ersätter Probe i cykeln. */
  cState = 0; cT = 0; cReady = 0; cSpeed = 15; cWarn = 0.9; cCoolLen = 12; cFire = false;
}

export function gemRand(b: GemBrain): number { b.rnd = (b.rnd * 1664525 + 1013904223) >>> 0; return b.rnd / 4294967296; }

export function gemRoll(b: GemBrain, seed: number): void {
  b.seed = seed; b.state = GEM_SURVEY; b.acc = 0; b.think = hash(seed, 11) * GEM_THINK;
  b.rnd = 1 + Math.floor(hash(seed, 12) * 1000);
  b.patience = hash(seed, 13); b.prec = hash(seed, 14); b.caution = hash(seed, 15); b.react = hash(seed, 16); b.aggr = hash(seed, 17);
  b.arc = 0.4 + 0.6 * hash(seed, 18); b.arcSide = hash(seed, 19) < 0.5 ? -1 : 1;
  b.cruise = 8 + 6 * hash(seed, 20);               // normal flygfart 8–14 u/s
  b.repo = Math.min(18, b.cruise + 4 + 2 * hash(seed, 21)); // taktisk ompositionering: tillfälligt upp till 18 u/s
  b.probeSpeed = 12 + 4 * hash(seed, 22);          // Probe 12–16 u/s
  b.probeT = 0.8 + 0.4 * hash(seed, 23);           // Probe 0,8–1,2 s
  b.surveyT = 1 + hash(seed, 24);                  // Survey 1–2 s
  b.posT = 1.5 + hash(seed, 25);                   // Position 1,5–2,5 s
  b.holdT = 1 + 1.5 * hash(seed, 26);              // Hold 1–2,5 s
  b.counterT = 1.2 + 0.6 * hash(seed, 27);         // sårbar period 1,2–1,8 s
  b.predT = 1.5 + hash(seed, 28);                  // prediktion 1,5–2,5 s framåt
  b.predErr = 0.5 + 1.5 * (1 - b.prec);            // individuellt prediktionsfel 0,5–2 enheter
  b.standoff = 28 + 10 * hash(seed, 29); b.reach = 18 + 8 * hash(seed, 30); b.cutY = hash(seed, 31) * 2 - 1;
  b.dodgeP = 0.3 + 0.3 * b.react; b.disT = 0.6 + 0.3 * hash(seed, 32);
  b.side = hash(seed, 33) < 0.5 ? -1 : 1; b.zone = 0; b.lastZone = -1; b.yBand = 4 * (hash(seed, 34) * 2 - 1);
  b.stay = false; b.n = 0; b.head = 0; b.mx = 0; b.my = 0; b.vol = 0; b.px = 0; b.py = 0; b.errX = 0; b.errY = 0; b.wrong = false;
  b.cState = 0; b.cT = 0; b.cFire = false; b.cReady = 4 * hash(seed, 35); b.cSpeed = 14 + 3 * hash(seed, 36); b.cWarn = 0.8 + 0.2 * hash(seed, 37); b.cCoolLen = 10 + 4 * hash(seed, 38); // Cryo: fart 14–17, förvarning 0,8–1 s, nedkylning 10–14 s
  b.stateT = b.surveyT; b.wantVx = 0; b.wantVy = 0; b.gain = 3; b.dir = 1;
}

function rand(b: GemBrain): number { b.rnd = (b.rnd * 1664525 + 1013904223) >>> 0; return b.rnd / 4294967296; }
export function gemRecovering(b: GemBrain): boolean { return b.state === GEM_COUNTER; }
/** Tar den en Probe-plats? */
export function gemAttacking(b: GemBrain): boolean { return b.state === GEM_PROBE; }

/** Förutsagd förskjutning av dig efter predT (med personligt fel och ev. felbedömd flyktväg). */
function predict(b: GemBrain): void {
  const wm = b.wrong ? -0.5 : 1, wy = b.wrong ? -1 : 1;
  b.px = b.mx * b.predT * wm + b.errX; b.py = clamp(b.my, -9, 9) * b.predT * wy + b.errY;
}

/** Observationen för sig (samma som i gemThink): en sampling av din uppfattade fart i ringbufferten, medel och spridning. Inga beslut. Används också av kristallvakten, vars rörelse inte styrs av hjärnan. */
export function gemObserve(b: GemBrain, shipVx: number, shipVy: number): void {
  b.vx[b.head] = shipVx; b.vy[b.head] = shipVy; b.head = (b.head + 1) % GEM_WIN; if (b.n < GEM_WIN) b.n++;
  let sx = 0, sy = 0; for (let i = 0; i < b.n; i++) { sx += b.vx[i]; sy += b.vy[i]; }
  b.mx = sx / b.n; b.my = sy / b.n;
  let v = 0; for (let i = 0; i < b.n; i++) { const dx = b.vx[i] - b.mx, dy = b.vy[i] - b.my; v += dx * dx + dy * dy; }
  b.vol = Math.sqrt(v / b.n);
}

/** Ca 5 Hz: observerar dig (ringbuffert) och hanterar Cloak. */
export function gemThink(b: GemBrain, shipVx: number, shipVy: number, cloaked: boolean): void {
  b.acc = 0;
  gemObserve(b, shipVx, shipVy);
  if (b.state === GEM_POSITION || b.state === GEM_HOLD) predict(b);
  if (cloaked) { // spåret är borta: ett pågående anfall (och en laddning) avbryts mjukt, annars söker den
    b.cState = 0; b.cFire = false;
    if (b.state === GEM_PROBE) { b.state = GEM_DISENGAGE; b.stateT = b.disT; }
    else if (b.state === GEM_SURVEY || b.state === GEM_POSITION || b.state === GEM_HOLD) { b.state = GEM_SEARCH; b.stateT = 0; }
    return;
  }
  if (b.state === GEM_SEARCH) { b.state = GEM_SURVEY; b.stateT = b.surveyT; b.side = rand(b) < 0.5 ? -1 : 1; b.n = 0; b.head = 0; } // börjar om med observationen
}

/** Väljer zon som begränsar dina flyktvägar (efter din observerade tendens) och ryms inom höjdgränserna. */
function enterPosition(b: GemBrain, shipY: number, ymin: number, ymax: number): void {
  const r = rand(b);
  let z = b.my > 1.5 ? (r < 0.55 ? 1 : r < 0.8 ? 0 : 2) : b.my < -1.5 ? (r < 0.55 ? 2 : r < 0.8 ? 0 : 1) : (r < 0.5 ? 0 : r < 0.75 ? 1 : 2);
  if (z === b.lastZone && rand(b) < 0.7) z = (z + (rand(b) < 0.5 ? 1 : 2)) % 3; // sällan samma zon två gånger i rad
  b.wrong = rand(b) < 0.15; b.errX = (rand(b) * 2 - 1) * b.predErr; b.errY = (rand(b) * 2 - 1) * b.predErr * 0.6; // 15 %: felbedömd flyktväg
  predict(b);
  const absY = shipY + b.py, dyz = 5 + 2 * rand(b);
  if (z === 1 && absY + dyz > ymax - 0.8) z = absY - dyz < ymin + 0.8 ? 0 : 2; // ryms inte uppåt
  else if (z === 2 && absY - dyz < ymin + 0.8) z = absY + dyz > ymax - 0.8 ? 0 : 1; // ryms inte nedåt
  const dirS = Math.abs(b.mx) > 2 ? (b.mx > 0 ? 1 : -1) : b.side;
  b.zone = z; b.lastZone = z;
  b.zx = dirS * (z === 0 ? b.reach : 8 + 6 * rand(b));
  b.zy = z === 0 ? b.cutY * 3 : z === 1 ? dyz : -dyz;
  b.state = GEM_POSITION; b.stateT = b.posT * (0.9 + 0.2 * rand(b));
}

/** Planerar Probe: låst mål vid din förutsagda plats och en passage med minst GEM_MIN_PASS marginal i höjd. false = inget utrymme. */
function planProbe(b: GemBrain, py0: number, shipY: number, contact: number, ymin: number, ymax: number): boolean {
  const lockY = b.py, up = ymax - 0.8 - (shipY + lockY), down = shipY + lockY - (ymin + 0.8);
  const want = py0 >= lockY ? 1 : -1;
  const side = (want === 1 ? up : down) >= GEM_MIN_PASS ? want : ((want === 1 ? down : up) >= GEM_MIN_PASS ? -want : 0);
  if (side === 0) return false;
  b.passSide = side === 1 ? 1 : -1;
  b.passMargin = clamp(side === 1 ? up : down, GEM_MIN_PASS, Math.max(GEM_MIN_PASS, contact + 1.8 + 1.5 * (1 - b.caution)));
  b.lockX = b.px; b.lockY = lockY; b.dispX = 0; b.dispY = 0; b.elapsed = 0;
  return true;
}

/**
 * Varje bildruta. rx/ry = från fienden till dig (enheter), shipVx/shipVy = din uppfattade fart, ex/eVy = fiendens egen fart, slotOk = en Probe-plats är ledig,
 * contact = kontaktradien. Sätter wantVx/wantVy (världsfart i enheter/s) och gain.
 */
export function gemSteer(
  b: GemBrain, dt: number, time: number, rx: number, ry: number, shipVx: number, shipVy: number, ex: number, eVy: number,
  shipY: number, eY: number, contact: number, slotOk: boolean, ymin: number, ymax: number, cryoOk = false,
): void {
  const px = -rx, py = -ry, dist = Math.hypot(px, py); // fiendens läge relativt dig
  b.stateT -= dt;
  let tx = 0, ty = 0, sp = b.cruise, ff = 0.85, arcK = 0.6, abs = false;
  switch (b.state) {
    case GEM_SURVEY: {
      tx = b.side * b.standoff; ty = b.yBand + 2.5 * Math.sin(time * 0.6 + b.seed * 3); sp = b.cruise * 0.75; ff = 0.9;
      if (b.stateT <= 0) enterPosition(b, shipY, ymin, ymax);
      break;
    }
    case GEM_POSITION: {
      tx = b.px + b.zx; ty = b.py + b.zy; const far = Math.hypot(tx - px, ty - py); sp = b.cruise + (b.repo - b.cruise) * smooth(12, 30, far);
      if (b.stateT <= 0 || (far < 2.5 && b.stateT < b.posT * 0.55)) { b.state = GEM_HOLD; b.stateT = b.holdT; }
      break;
    }
    case GEM_HOLD: {
      tx = b.px + b.zx; ty = b.py + b.zy; sp = b.cruise * 0.8; ff = 0.9; arcK = 0.3;
      if (b.cState === 1) { // Cryo Pulse laddar (förvarning): den håller sin position tills skottet går, eller avbryter om du rusar mot den
        b.cT -= dt;
        if (dist < 10) { b.cState = 0; b.state = GEM_DISENGAGE; b.stateT = b.disT; }
        else if (b.cT <= 0) { b.cState = 0; b.cFire = true; b.stay = true; b.state = GEM_COUNTER; b.stateT = b.counterT; } // ett skott per anfall, sedan sårbar
      }
      else if (dist < 12) { b.state = GEM_DISENGAGE; b.stateT = b.disT; } // du rusar mot den: bryter i god tid
      else if (b.stateT <= 0 && cryoOk && dist > 14 && dist < 40 && rand(b) < 0.7) { b.cState = 1; b.cT = b.cWarn; } // Cryo Pulse i stället för Probe
      else if (b.stateT <= 0) {
        const quality = 1 - clamp(b.vol / 6, 0, 1) * 0.6 - 0.25 * b.caution + 0.35 * b.aggr + (rand(b) - 0.5) * 0.3;
        if (slotOk && quality > 0.75) {
          if (planProbe(b, py, shipY, contact, ymin, ymax)) { b.state = GEM_PROBE; b.stateT = b.probeT; } else { b.state = GEM_DISENGAGE; b.stateT = b.disT; } // inget utrymme: avbryt
        } else if (rand(b) < 0.5) { b.state = GEM_DISENGAGE; b.stateT = b.disT; } else enterPosition(b, shipY, ymin, ymax); // dåligt läge: ny position
      }
      break;
    }
    case GEM_PROBE: {
      b.dispX += shipVx * dt; b.dispY += shipVy * dt; b.elapsed += dt;
      if (Math.hypot(b.dispX - b.mx * b.elapsed, b.dispY - clamp(b.my, -9, 9) * b.elapsed) > 6) { b.state = GEM_DISENGAGE; b.stateT = b.disT; break; } // din rörelse stämmer inte med prognosen: dåligt anfall
      tx = b.lockX - b.dispX; ty = b.lockY - b.dispY + b.passSide * b.passMargin; // låst mål (ingen målföljning efter beslutet)
      sp = b.probeSpeed; ff = 0; arcK = 0.35; abs = true;
      if (b.stateT <= 0) { b.state = GEM_COUNTER; b.stateT = b.counterT; }
      break;
    }
    case GEM_DISENGAGE: {
      const d = dist || 1; tx = px + (px / d) * 30; ty = py + (py / d) * 30; sp = b.repo; ff = 0.4; arcK = 0.8;
      if (b.stateT <= 0) { b.state = GEM_COUNTER; b.stateT = b.counterT; }
      break;
    }
    case GEM_COUNTER: {
      if (b.stay) { tx = b.px + b.zx; ty = b.py + b.zy; } else { tx = b.side * b.standoff; ty = b.yBand; } // Composed Flight: stannar kvar i sin zon efter ett Cryo-skott (efter Probe och Disengage som förut)
      sp = b.cruise * 0.45; ff = 0.2; arcK = 0.5;
      if (b.stateT <= 0) {
        b.stay = false;
        if (rand(b) < 0.6) enterPosition(b, shipY, ymin, ymax);
        else { b.state = GEM_SURVEY; b.stateT = b.surveyT; b.side = rand(b) < 0.5 ? -1 : 1; }
      }
      break;
    }
    default: { // Search: långsamma slingor kring senast uppfattade läge
      tx = Math.cos(time * 0.5 + b.seed) * 14; ty = Math.sin(time * 0.8 + b.seed) * 4; sp = b.cruise * 0.7; ff = 0.4;
    }
  }
  if (b.state !== GEM_PROBE) ty = clamp(ty, ymin + 0.8 - shipY, ymax - 0.8 - shipY); // mål inom banans höjdgränser
  const calm = (b.state === GEM_SURVEY || b.state === GEM_POSITION || b.state === GEM_HOLD || b.state === GEM_COUNTER);
  const exx = tx - px, eyy = calm && b.state === GEM_HOLD && Math.abs(ty - py) < 1.5 ? 0 : ty - py, d = Math.hypot(exx, eyy) || 1;
  const ang = b.arcSide * b.arc * arcK * smooth(2, 22, d), ca = Math.cos(ang), sa = Math.sin(ang);
  const dx = exx / d, dy = eyy / d, vdx = ca * dx - sa * dy, vdy = sa * dx + ca * dy, speed = Math.min(sp, 1.6 * d + 1.5);
  let vx = (abs ? 0 : shipVx * ff) + vdx * speed, vy = (abs ? 0 : shipVy * ff * (calm ? 0.3 : 1)) + vdy * speed;
  // Säkerhetsavstånd: förutsäger närmaste passage (0,8 s) och böjer av mjukt, en enda signal. I ett planerat Probe går avböjningen åt planerad sida.
  {
    const rvx = ex - shipVx, rvy = eVy - shipVy, vv = rvx * rvx + rvy * rvy;
    const tca = vv > 1e-4 ? clamp(-(px * rvx + py * rvy) / vv, 0, 0.8) : 0, cx = px + rvx * tca, cy = py + rvy * tca, dm = Math.hypot(cx, cy);
    const R = contact * 2 + 1.6;
    if (dm < R && dist < 60) {
      const f = 1 - dm / R; let ny = b.state === GEM_PROBE ? b.passSide : dm > 0.05 ? cy / dm : (eY >= shipY ? 1 : -1);
      if (Math.abs(ny) < 0.35) ny = ny >= 0 ? 0.35 : -0.35;
      if (b.state !== GEM_PROBE) { if (eY > ymax - 2 && ny > 0) ny = -Math.abs(ny); else if (eY < ymin + 2 && ny < 0) ny = Math.abs(ny); }
      const nx = dm > 0.05 ? cx / dm : 0, len = Math.hypot(nx * 0.6, ny) || 1, push = Math.min(12, (5 + 8 * f) * f * 1.3 + (dist < contact * 1.6 ? 6 : 0));
      vx += (nx * 0.6 / len) * push; vy += (ny / len) * push;
    }
  }
  b.wantVx = clamp(vx, -24, 24); b.wantVy = clamp(vy, -14, 14); b.gain = 2.4 + 1.2 * b.react;
  if (Math.abs(b.wantVx) > 3) b.dir = b.wantVx > 0 ? 1 : -1;
}
