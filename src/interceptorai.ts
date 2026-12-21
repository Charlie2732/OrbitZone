/**
 * Alien Interceptor (typ 'spets') på bana 1: individuell jaktpilot-hjärna (steg A, befintligt skott oförändrat).
 * Stridsfilosofi: snabbt, överraskande och opportunistiskt. Aldrig position-hållande som Enforcer: korta anfallscykler
 * Stalk (anflygning) → Setup (kort tillbakadrag, tydlig förvarning) → Strike (explosivt dyk längs en låst linje) → Break
 * (kontrollerat avbrott i en båge) → Recover (sårbar) → Stalk från en ny vinkel. Search när spelaren är osynlig.
 *
 * Allt är dt-baserat (exponentiell inställning och tidsräknare), så rörelsen är densamma vid 21, 60 och 120 fps.
 * Hjärnan får bara den bild av spelaren som Game.perceive() ger (Cloak-säkert). Inga allokeringar efter skapandet.
 * Säkerhet: höjdlinjen låses 20 enheter före spelaren och läggs med marginal ≥ kontaktradien + 1 vid sidan om den förutsagda höjden;
 * ingen Interceptor siktar sin kropp in i spelaren.
 */

export const INT_STALK = 0, INT_SETUP = 1, INT_STRIKE = 2, INT_BREAK = 3, INT_RECOVER = 4, INT_SEARCH = 5;
export const INT_NAMES = ['Stalk', 'Setup', 'Strike', 'Break', 'Recover', 'Search'];
export const INT_THINK = 0.2;
/**
 * Flight Flow (godkänd): (1) efter en genomförd förbiflygning fortsätter Interceptor framåt i anfallets riktning i en båge och bromsar in, i stället för att tvärvända tillbaka mot dig;
 * bågen går åt samma håll i höjd som förbiflygningen, och nästa anflygning börjar från den sidan och den höjdnivån. (2) I Stalk följer den inte varje liten höjdändring hos dig (dödzon INT_Y_DEAD enheter).
 * Avbrutna anfall (ingen förbiflygning) bryter som förut. Fart, vapen, attackplatser, passagemarginal, säkerhetsavböjning och Cloak-regler är oförändrade.
 */
export const INT_Y_DEAD = 2.5;

function hash(n: number, k: number): number { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class IntBrain {
  seed = -1; state = INT_STALK; stateT = 0; acc = 0; think = 0; rnd = 1;
  /** Personlighet 0–1 och härledda värden. */
  aggr = 0.5; risk = 0.5; agility = 0.5; prec = 0.5; react = 0.5; patience = 0.5;
  strikeSpeed = 22; stalkSpeed = 16; k = 4.5; kBreak = 3; vyBreak = 10; margin = 1; lateBreak = 0; standoff = 34; dodgeP = 0.45;
  /** Plan: sida (±1) att stå på, vilken väg anfallet går (sx = ±1), höjdsida för förbiflygningen, bryt upp/ner, senaste sida. */
  side = 1; lastSide = 0; sx = 1; passSide = 1; breakDir = 1; yBand = 5; fwd = false; frozen = false; frozenY = 0; passMargin = 4; predY = 0; planned = false; dirT = 0; passT = 0; hard = 0;
  /** Sedd bild av spelarens rörelse. */
  emaV = 0; emaVy = 0; emaDir: 1 | -1 = 1;
  /** Utdata varje bildruta (önskad fart i enheter/s) och inställningstakt. */
  wantVx = 0; wantVy = 0; gain = 4; dir: 1 | -1 = 1;
  /** Rapid Plasma Burst: 0 = vilar, 1 = förvarning, 2 = salva. En salva per anfall (bDone), personlig nedkylning (bCool) mellan anfall. */
  bState = 0; bT = 0; bN = 0; bDone = false; bReady = 0; bCool = 8; bSpeed = 24; bLead = 0.8; bErr = 0.8; bVx = 0; bVy = 0; flashT = 0;
}

/** Rapid Plasma Burst: tre smala projektiler, 0,12 s emellan, 0,5 s förvarning. */
export const INT_BURST_N = 3, INT_BURST_GAP = 0.12, INT_BURST_WARN = 0.5, INT_BURST_MAX_LIVE = 6;

export function intRoll(b: IntBrain, seed: number): void {
  b.seed = seed; b.state = INT_STALK; b.stateT = 0.5 + hash(seed, 5); b.acc = 0; b.think = hash(seed, 11) * INT_THINK;
  b.rnd = 1 + Math.floor(hash(seed, 12) * 1000);
  b.aggr = hash(seed, 13); b.risk = hash(seed, 14); b.agility = hash(seed, 15); b.prec = hash(seed, 16); b.react = hash(seed, 17); b.patience = hash(seed, 18);
  b.strikeSpeed = 20 + 5 * hash(seed, 19);        // 20–25 enheter/s
  b.stalkSpeed = 13 + 7 * b.aggr;                  // 13–20
  b.k = 3.6 + 3 * hash(seed, 20);                  // explosiv inställning, personlig
  b.kBreak = 2.2 + 2.4 * b.agility;                // svängförmåga i avbrottet
  b.vyBreak = 8 + 7 * b.agility;
  b.margin = 1.8 + 1.8 * (1 - b.risk);             // extra marginal ovanpå kontaktradien (risktagande minskar den, men aldrig under 1,8)
  b.lateBreak = 0.35 * hash(seed, 21);             // överskjuter: bryter sent
  b.standoff = 30 + 12 * hash(seed, 22);
  b.dodgeP = 0.3 + 0.3 * b.react;
  b.side = hash(seed, 23) < 0.5 ? -1 : 1; b.lastSide = 0; b.passSide = hash(seed, 24) < 0.5 ? -1 : 1; b.breakDir = hash(seed, 25) < 0.5 ? -1 : 1;
  b.emaV = 0; b.emaVy = 0; b.emaDir = 1; b.frozen = false; b.fwd = false; b.hard = 0; b.dir = 1; b.wantVx = 0; b.wantVy = 0; b.gain = 4;
  b.bState = 0; b.bT = 0; b.bN = 0; b.bDone = false; b.bReady = 0; b.flashT = 0;
  b.bSpeed = 22 + 4 * hash(seed, 26);              // projektilfart 22–26 u/s
  b.bCool = 6 + 4 * hash(seed, 27);                // nedkylning 6–10 s
  b.bLead = 0.6 + 0.4 * hash(seed, 28);            // ledfaktor (träffsäkerhet)
  b.bErr = 0.3 + 1.2 * (1 - b.prec);               // felsikte i enheter
}

function rand(b: IntBrain): number { b.rnd = (b.rnd * 1664525 + 1013904223) >>> 0; return b.rnd / 4294967296; }
export function intRand(b: IntBrain): number { return rand(b); }
export function intRecovering(b: IntBrain): boolean { return b.state === INT_RECOVER; }
/** Får befintligt skott avfyras nu? Bara under Strike (anfallslinjen ger tillfällena; skottrytmen är oförändrad). */
export function intMayFire(b: IntBrain): boolean { return b.state === INT_STRIKE; }
/** Tar den en attackplats (Setup eller Strike)? */
export function intAttacking(b: IntBrain): boolean { return b.state === INT_SETUP || b.state === INT_STRIKE; }

/** Ca 5 Hz: observerar spelaren, väljer vinklar, avbryter vid Cloak. rx = sidled till spelaren (enheter, tecken). */
export function intThink(b: IntBrain, shipVelT: number, shipVelY: number, cloaked: boolean): void {
  const dt = b.acc; b.acc = 0;
  const k = 1 - Math.exp(-dt / 1.0); b.emaV += (shipVelT - b.emaV) * k; b.emaVy += (shipVelY - b.emaVy) * k;
  if (b.emaV > 3) b.emaDir = 1; else if (b.emaV < -3) b.emaDir = -1;
  if (cloaked) { // spåret är borta: pågående anfall avbryts i ett avbrott, annars söker den
    if (b.state === INT_SETUP || b.state === INT_STRIKE) { b.state = INT_BREAK; b.stateT = 0.8; b.frozen = false; }
    else if (b.state !== INT_BREAK && b.state !== INT_RECOVER && b.state !== INT_SEARCH) { b.state = INT_SEARCH; b.stateT = 0; }
    else if (b.state === INT_RECOVER && b.stateT <= 0) { b.state = INT_SEARCH; }
    return;
  }
  if (b.state === INT_SEARCH) { b.state = INT_STALK; b.stateT = 0.4 + 0.6 * rand(b); }
}

/** Minsta passagemarginal i höjd vid ett planerat anfall mot ett förutsägbart mål (enheter). */
export const INT_MIN_PASS = 3.5;

/**
 * Planerar förbiflygningen: förutsäger din höjd när den passerar (din uppfattade vertikala fart, begränsad) och väljer sidan med rum för
 * minst INT_MIN_PASS. Helst den sida den redan befinner sig på. Returnerar 0 om ingen sida har rum (anfallet ska då avbrytas).
 * Sätter passSide och passMargin (margin = min(rummet, tillfällig önskad marginal)).
 */
function planPass(b: IntBrain, adx: number, shipY: number, shipVelY: number, eY: number, contact: number, ymin: number, ymax: number): number {
  const pred = shipY + clamp(shipVelY, -9, 9) * (adx / b.strikeSpeed) * (0.5 + 0.5 * b.prec);
  const up = ymax - 0.8 - pred, down = pred - (ymin + 0.8), want = b.planned ? b.passSide : Math.abs(eY - pred) > 0.4 ? (eY >= pred ? 1 : -1) : b.passSide; // en gång planerad sida behålls (ingen växling mellan sidor)
  const side = (want === 1 ? up : down) >= INT_MIN_PASS ? want : (((want === 1 ? down : up) >= INT_MIN_PASS) ? -want : 0);
  if (side === 0) return 0;
  b.passSide = side === 1 ? 1 : -1; b.predY = pred; b.planned = true;
  b.passMargin = clamp(side === 1 ? up : down, INT_MIN_PASS, Math.max(INT_MIN_PASS, contact + b.margin)); // helst kontaktradie + personlig marginal, aldrig under 3,5
  return side;
}

/** Väljer en ny vinkel in mot spelaren (sida), utan att upprepa föregående. Aggressiva möter dig framifrån, försiktiga kommer bakifrån. */
function pickSide(b: IntBrain): void {
  let s: 1 | -1 = rand(b) < 0.35 + 0.45 * b.aggr ? b.emaDir : (b.emaDir === 1 ? -1 : 1); // framför din färdriktning (möte) eller bakom (överflygning)
  if (s === b.lastSide && rand(b) < 0.75) s = s === 1 ? -1 : 1; // sällan samma vinkel två gånger i rad
  b.lastSide = b.side; b.side = s;
}

/**
 * Varje bildruta. rx = sidled från fienden till spelaren (enheter), ry = spelarens höjd − fiendens, ex/ey = fiendens fart (enheter/s),
 * shipY/shipVelY = uppfattat, contact = kontaktradien (enheter), slotOk = en attackplats är ledig, ymin/ymax = höjdgränser.
 * Returnerar true när ett anfall startar (Strike) så att Game kan räkna platsen.
 */
export function intSteer(
  b: IntBrain, dt: number, time: number, rx: number, ry: number, shipY: number, shipVelY: number, ex: number,
  contact: number, slotOk: boolean, ymin: number, ymax: number, eY: number, shipVx = 0, eVy = 0,
): void {
  b.stateT -= dt;
  const adx = Math.abs(rx), sgn = rx >= 0 ? 1 : -1;
  let vx = 0, vy = 0, gain = b.k;
  switch (b.state) {
    case INT_SEARCH: { // vida bågar kring senast sedda läge, snabbt men utan att anfalla
      const w = time * (0.55 + 0.25 * b.agility) + b.seed * 3, tx = Math.sin(w) * 26, ty = Math.sin(w * 1.7) * 3.5; // en punkt som rör sig runt senast sedda läget
      vx = clamp((rx + tx) * 0.9, -b.stalkSpeed, b.stalkSpeed); vy = clamp((ry + ty) * 0.9, -8, 8);
      gain = 2.6; break;
    }
    case INT_STALK: { // flyger till en utgångspunkt på ena sidan om dig, utom skjutavstånd, och väljer läge
      const want = b.side * b.standoff, dxs = rx + want; // utgångspunktens sidled relativt fienden (spelaren ligger rx bort)
      const band0 = shipY + b.yBand * (b.passSide) - eY, bandY = band0 > INT_Y_DEAD ? band0 - INT_Y_DEAD : band0 < -INT_Y_DEAD ? band0 + INT_Y_DEAD : 0; // Flight Flow: följer inte varje liten höjdändring
      vx = clamp(dxs * 0.8, -b.stalkSpeed, b.stalkSpeed); vy = clamp(bandY * 0.9, -9, 9);
      gain = 3.2 + 0.4 * b.k;
      if (b.stateT <= 0 && Math.abs(dxs) < 7 && slotOk && adx > 18 && adx < 52) { // öppning: på plats och en attackplats är ledig
        b.planned = false;
        if (planPass(b, adx, shipY, shipVelY, eY, contact, ymin, ymax) === 0) { pickSide(b); b.stateT = 0.9; b.yBand = 4 + 3 * rand(b); b.passSide = shipY > (ymin + ymax) / 2 ? -1 : 1; break; } // inget utrymme för en säker förbiflygning: ny vinkel i stället för ett anfall
        b.fwd = false; b.state = INT_SETUP; b.stateT = (0.5 + 0.4 * b.patience) * (1.15 - 0.4 * b.aggr); b.sx = sgn; b.frozen = false; b.yBand = 4 + 3 * rand(b);
      }
      break;
    }
    case INT_SETUP: { // kort tillbakadrag och sväng: tydlig förvarning, långsam, vänd mot dig
      const half = b.stateT > 0.25 ? -b.sx * 5 : 0; // backar ut första delen, och står sedan nästan still precis före utbrottet
      b.sx = sgn;
      vx = half; vy = clamp((b.predY + b.passSide * (b.passMargin + 1.5) - eY) * 0.8, -6, 6);
      gain = 5;
      if (b.stateT <= 0) { if (adx < 14 || adx > 56) { b.state = INT_BREAK; b.stateT = 0.7; } else if (planPass(b, adx, shipY, shipVelY, eY, contact, ymin, ymax) === 0) { pickSide(b); b.state = INT_STALK; b.stateT = 0.8; b.passSide = shipY > (ymin + ymax) / 2 ? -1 : 1; } else { b.state = INT_STRIKE; b.stateT = 2.6; b.frozen = false; b.hard = 0; b.passT = 0; } }
      break;
    }
    case INT_STRIKE: { // explosivt dyk längs en låst linje och förbi
      const ahead = rx * b.sx; // sant och positivt medan spelaren ligger framför nosen
      if (!b.frozen && ahead < 28) { // linjen låses med den planerade marginalen; är utrymmet borta nu avbryts anfallet
        if (planPass(b, adx, shipY, shipVelY, eY, contact, ymin, ymax) === 0) { b.state = INT_BREAK; b.stateT = 0.7; b.hard = 0.4; b.breakDir = eY > (ymin + ymax) / 2 ? -1 : 1; break; }
        b.frozen = true; b.frozenY = b.predY + b.passSide * b.passMargin;
      }
      const yT = b.frozen ? b.frozenY : shipY + b.passSide * b.passMargin * smooth(46, 30, ahead) + clamp(shipVelY, -9, 9) * (ahead / b.strikeSpeed) * 0.4 * (0.5 + 0.5 * b.prec);
      vx = b.sx * b.strikeSpeed; vy = clamp((yT - eY) * 2.4, -14, 14);
      gain = b.k * 1.4;
      if (ahead < -(6 + 9 * b.aggr + 4 * b.lateBreak)) { b.state = INT_BREAK; b.stateT = 0.9 + 0.7 * rand(b) + b.lateBreak; b.hard = Math.abs(ex) / 22; b.breakDir = (eY > (ymin + ymax) / 2 ? -1 : 1) * (rand(b) < 0.8 ? 1 : -1); b.fwd = true; b.side = b.sx === 1 ? 1 : -1; b.breakDir = b.passSide; } // Flight Flow: genomförd förbiflygning, den bryter ut framåt
      else if (b.stateT <= 0 || ahead < -40) { b.state = INT_BREAK; b.stateT = 0.8; b.hard = 1; }
      break;
    }
    case INT_BREAK: { // kontrollerat avbrott: en båge upp eller ner och tillbaka, aldrig en tvär vändning
      const room = b.breakDir > 0 ? ymax - eY : eY - ymin;
      const dir = room < 4 ? -b.breakDir : b.breakDir;
      vx = (b.fwd ? b.sx : -b.sx) * (8 + 6 * b.agility); vy = dir * b.vyBreak; // Flight Flow (fwd): fortsätter i anfallets riktning och bromsar in, ingen tvärvändning
      gain = b.kBreak;
      if (b.stateT <= 0) { b.state = INT_RECOVER; b.stateT = (0.8 + 0.5 * rand(b)) + 0.35 * b.hard + 0.8 * b.lateBreak; }
      break;
    }
    case INT_RECOVER: { // sårbar: långsam, ingen väjning, drar sig mot en ny vinkel
      vx = clamp((rx + b.side * b.standoff) * 0.3, -6, 6); vy = clamp((shipY + b.yBand * b.passSide - eY) * 0.4, -3, 3);
      gain = 2;
      if (b.stateT <= 0) { const keep = b.fwd; if (b.fwd) { b.fwd = false; b.lastSide = b.side; } else pickSide(b); b.state = INT_STALK; b.stateT = 0.5 + 0.8 * rand(b); b.passSide = keep ? (eY >= shipY ? 1 : -1) : b.passSide === 1 ? -1 : 1; } // Flight Flow: nästa anflygning börjar från sidan där utbrytningen slutade
      break;
    }
  }
  // Säkerhetsavstånd i ALLA tillstånd: förutsäger närmaste passage (0,8 s framåt, relativt dig) och böjer av i god tid, mest i höjd. Använder bara det uppfattade läget (Cloak-säkert).
  {
    const px = -rx, py = -ry, rvx = ex - shipVx, rvy = eVy - shipVelY, vv = rvx * rvx + rvy * rvy;
    const tca = vv > 1e-4 ? clamp(-(px * rvx + py * rvy) / vv, 0, 0.8) : 0, cx = px + rvx * tca, cy = py + rvy * tca, dm = Math.hypot(cx, cy);
    const R = contact * 2 + 0.8, planned = b.state === INT_SETUP || b.state === INT_STRIKE; // ca 5 enheter
    if (dm < R && Math.hypot(px, py) < 60) {
      const f = 1 - dm / R; let ny = planned && b.frozen ? b.passSide : dm > 0.05 ? cy / dm : (eY >= shipY ? 1 : -1); // i ett planerat anfall är planen den enda styrsignalen: avböjningen går åt samma håll som den
      if (Math.abs(ny) < 0.35) ny = ny >= 0 ? 0.35 : -0.35; // böjer helst av i höjd, där banan har rum
      if (!(planned && b.frozen)) { if (eY > ymax - 2 && ny > 0) ny = -Math.abs(ny); else if (eY < ymin + 2 && ny < 0) ny = Math.abs(ny); } // i ett låst anfall gäller planen (den har redan kontrollerat rummet)
      const nx = dm > 0.05 ? cx / dm : 0, len = Math.hypot(nx * 0.6, ny) || 1;
      const push = Math.min(14, (6 + 8 * f) * f * 1.3 + (Math.hypot(px, py) < contact * 1.6 ? 6 : 0)); // måttlig avböjning, nödavböjning bara om den ändå hamnar nära
      vx += (nx * 0.6 / len) * push; vy += (ny / len) * push; gain = Math.max(gain, 4.5 + 2 * f);
    }
  }
  b.wantVx = vx; b.wantVy = vy; b.gain = gain;
  b.dirT -= dt;
  const wd: 1 | -1 = b.state === INT_SETUP || b.state === INT_STRIKE ? (b.sx === 1 ? 1 : -1) : Math.abs(vx) > 3 ? (vx > 0 ? 1 : -1) : b.dir; // vänd mot dig under förvarning och dyk, annars åt färdriktningen
  if (wd !== b.dir && b.dirT <= 0) { b.dir = wd; b.dirT = 0.6; } // en vändning åt gången (ingen fladder); under dyket är riktningen redan satt i Setup // nosen följer färdriktningen (inga plötsliga vändningar: renderingen mjukar upp girningen)
}
