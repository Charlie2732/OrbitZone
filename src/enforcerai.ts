/**
 * Alien Enforcer (typ 'skold') på bana 1: individuell hjärna, steg A (flygbeteende, taktisk positionering, personlighet).
 * Ren logik utan rendering: tillstånd tas ca 5 gånger i sekunden (förskjutet per individ), rörelsen räknas fram varje bildruta
 * ur de sparade planvärdena. Inga allokeringar efter att hjärnan skapats. Hjärnan får bara den bild av spelaren som
 * Game.perceive() ger (Cloak-säkert): den läser aldrig skeppets verkliga läge, väjningsskydd eller annan dold information.
 */

export const ENF_APPROACH = 0, ENF_FLANK = 1, ENF_ENGAGE = 2, ENF_RECOVER = 3, ENF_REPOS = 4, ENF_SEARCH = 5, ENF_CHARGE = 6;
/** Hur en Enforcer lägger upp ett anfall: 0 = skär av framför din färdriktning, 1 = trycker på framför nosen, 2 = följer vid sidan bakom. */
const MODES = 3;
export const ENF_NAMES = ['Approach', 'Flank', 'Engage', 'Recover', 'Reposition', 'Search', 'Charge'];
export const ENF_THINK = 0.2; // beslut ca 5 gånger i sekunden

function hash(n: number, k: number): number { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class EnfBrain {
  seed = -1; state = ENF_APPROACH; stateT = 0; acc = 0; think = 0; rnd = 1;
  /** Personlighet 0–1: aggressivitet, tålamod, vikt (tröghet) och försiktighet. Slumpas en gång per individ. */
  aggr = 0.5; patience = 0.5; weight = 0.5; caution = 0.5;
  /** Härlett från personligheten. */
  baseSpeed = 1; accT = 2; accY = 1.8; dodgeP = 0.5; sideBias = 1; swayF = 1; swayP = 0;
  /** Planen: sida (1/−1 i färdriktning), avstånd (enheter), höjdförskjutning, läge, föregående läge. */
  mode = 0; lastMode = -1; side = 1; offDist = 16; offY = 3;
  /** Sedd bild av spelarens rörelse (glidande medel av det som uppfattas). */
  emaV = 0; emaVy = 0; emaDir: 1 | -1 = 1;
  /** Undanglid ur skottlinjen (−1/1/0). */
  evade = 0;
  /** Heavy Plasma Bolt: nedkylning, laddning kvar (s), låst mål, signaler, mynningsblixt, vilken pipa (0/1), träffsäkerhet, ledfaktor och boltens fart. */
  cool = 3; chargeT = 0; lockSet = false; lockTh = 0; lockY = 0; lockVT = 0; lockVY = 0; justCharged = false; flashT = 0; flashSide = 1; muzzle = 0;
  prec = 0.5; lead = 0.8; boltSpeed = 12;
  /** Utdata varje bildruta. */
  wantTheta = 0; wantY = 0;
}

/** Slumpar personligheten. Samma seed ger samma individ. */
export function enfRoll(b: EnfBrain, seed: number): void {
  b.seed = seed; b.state = ENF_APPROACH; b.stateT = 0; b.acc = 0;
  b.think = hash(seed, 11) * ENF_THINK; // förskjutning mellan individer
  b.rnd = 1 + Math.floor(hash(seed, 12) * 1000);
  b.aggr = hash(seed, 13); b.patience = hash(seed, 14); b.weight = hash(seed, 15); b.caution = hash(seed, 16);
  b.baseSpeed = 0.85 + 0.45 * b.aggr;
  b.accT = 1.35 + 0.9 * (1 - b.weight); b.accY = 1.2 + 0.8 * (1 - b.weight);
  b.dodgeP = 0.3 + 0.5 * b.caution; // lugn och självsäker: väjer inte för allt
  b.sideBias = hash(seed, 17) < 0.5 ? -1 : 1;
  b.swayF = 0.35 + 0.5 * hash(seed, 18); b.swayP = hash(seed, 19) * 6.283;
  b.mode = Math.floor(hash(seed, 20) * MODES); b.lastMode = -1; b.side = b.sideBias; b.offDist = 16; b.offY = 3;
  b.emaV = 0; b.emaVy = 0; b.emaDir = 1; b.evade = 0; b.wantTheta = 0; b.wantY = 0;
  b.prec = hash(seed, 21); b.lead = 0.6 + 0.4 * b.prec; b.boltSpeed = 11 + 2 * hash(seed, 22); // 11–13 enheter/s
  b.cool = 1 + 4 * hash(seed, 23); b.muzzle = hash(seed, 24) < 0.5 ? 0 : 1; b.chargeT = 0; b.lockSet = false; b.justCharged = false; b.flashT = 0;
}

/** Egen billig slumpström per individ (ingen Math.random i hjärnan, så den blir reproducerbar). */
export function enfRand(b: EnfBrain): number { return rand(b); }
function rand(b: EnfBrain): number { b.rnd = (b.rnd * 1664525 + 1013904223) >>> 0; return b.rnd / 4294967296; }

/** Får anfall ske nu? (Inte under sårbar vila, ompositionering eller sökning.) (Steg A använder det befintliga skottet; nya vapen kommer i steg B.) */
export function enfMayFire(b: EnfBrain): boolean { return b.state === ENF_ENGAGE; }
/** Är den i sin sårbara vila? (Ingen väjning, långsam.) */
export function enfRecovering(b: EnfBrain): boolean { return b.state === ENF_RECOVER; }
/** Salvan är avfyrad: sårbar vila 1,2–1,8 s. */
export function enfFired(b: EnfBrain): void { b.state = ENF_RECOVER; b.stateT = 1.2 + 0.6 * rand(b); }

function plan(b: EnfBrain, mode: number): void {
  let m = mode; if (m === b.lastMode) m = (m + 1 + (rand(b) < 0.5 ? 0 : 1)) % MODES; // aldrig samma anfallssätt två gånger i rad
  b.lastMode = b.mode = m;
  if (m === 0) { b.side = b.emaDir; b.offDist = 14 + 8 * rand(b); }                 // skär av färdriktningen
  else if (m === 1) { b.side = 1; b.offDist = 9 + 7 * rand(b); }                    // trycker på framför nosen (side = ×facing i steer)
  else { b.side = -1; b.offDist = 12 + 9 * rand(b); }                                // vid sidan bakom
  b.offY = (rand(b) < 0.5 ? -1 : 1) * (2.5 + 3 * rand(b));
}

/**
 * Ca 5 Hz. dx = sidled från fienden till spelaren (enheter, med tecken), dist = |dx|, shipVelT/Y = uppfattad fart (enheter/s),
 * ahead = hur långt framför din nos fienden ligger (enheter), facing = uppfattat håll, cloaked = Phantom syns inte (fienden förlorar spåret), ymin/ymax = banans höjdgränser.
 */
export function enfThink(b: EnfBrain, dist: number, shipVelT: number, shipVelY: number, eY: number, shipY: number, ahead: number, cloaked: boolean, ymin: number, ymax: number, canAttack = false): void {
  const dt = b.acc; b.acc = 0;
  b.stateT -= dt; b.cool -= dt;
  const k = 1 - Math.exp(-dt / 1.2); b.emaV += (shipVelT - b.emaV) * k; b.emaVy += (shipVelY - b.emaVy) * k;
  if (b.emaV > 3) b.emaDir = 1; else if (b.emaV < -3) b.emaDir = -1; // riktningen byts bara vid tydlig fart (ingen fladder)
  if (cloaked) { // spåret är borta: den söker i lugn takt kring senast sedda läge
    if (b.state !== ENF_SEARCH) { b.state = ENF_SEARCH; b.stateT = 0; }
    return;
  }
  const quick = 1.15 - 0.5 * b.aggr, calm = 0.8 + 0.8 * b.patience; // aggressiva skiftar snabbare, tålmodiga ligger kvar längre
  switch (b.state) {
    case ENF_SEARCH: b.state = ENF_APPROACH; break;
    case ENF_APPROACH:
      if (dist < 24) { plan(b, b.mode); b.state = ENF_FLANK; b.stateT = (2.2 + 2.6 * rand(b)) * calm; }
      break;
    case ENF_FLANK:
      if (b.stateT <= 0) { b.state = ENF_ENGAGE; b.stateT = (4 + 4 * rand(b)) * calm; }
      break;
    case ENF_ENGAGE:
      if (canAttack && b.cool <= 0 && dist >= 10 && dist <= 26 && Math.abs(eY - shipY) <= 9) { b.state = ENF_CHARGE; b.chargeT = 0.7 + 0.2 * rand(b); b.lockSet = false; b.justCharged = true; return; } // anfall: ladda (se Game: Heavy Plasma Bolt)
      if (b.stateT <= 0) { b.state = ENF_REPOS; b.stateT = (1.8 + 2 * rand(b)) * quick; plan(b, (b.mode + 1 + Math.floor(rand(b) * 2)) % MODES); b.side = -b.side; }
      break;
    case ENF_RECOVER:
      if (b.stateT <= 0) { b.state = ENF_REPOS; b.stateT = (1.8 + 2.2 * rand(b)) * quick; plan(b, (b.mode + 1 + Math.floor(rand(b) * 2)) % MODES); }
      break;
    case ENF_REPOS:
      if (b.stateT <= 0) { b.state = ENF_FLANK; b.stateT = (2 + 2.4 * rand(b)) * calm; }
      break;
  }
  if (b.state === ENF_CHARGE) { b.evade = 0; return; } // laddningen avgörs per bildruta (avfyring) eller av Cloak/avstånd ovan
  if (dist > 40 && b.state !== ENF_APPROACH && b.state !== ENF_RECOVER) { b.state = ENF_APPROACH; } // tappat avståndet: sätter efter igen
  // försiktig: ligger den i din skottlinje glider den mjukt åt ena hållet (val en gång per tillfälle, inget fladder)
  if (b.state !== ENF_RECOVER && b.caution > 0.3 && ahead > 3 && ahead < 24 && Math.abs(eY - shipY) < 2.4) {
    if (b.evade === 0) b.evade = eY >= shipY ? 1 : -1;
    if (eY > ymax - 2) b.evade = -1; else if (eY < ymin + 2) b.evade = 1;
  } else b.evade = 0;
}

/** Säker passage (PÅ som standard; flaggan finns kvar för före/efter-jämförelse i test): i Flank och Reposition, när målet ligger på andra sidan om dig, går Enforcern över eller under dig i stället för rakt igenom. */
export const ENF_PASS = { on: true, clear: 4.6, near: 15 };

/**
 * Varje bildruta: önskad fart (rad/s i sidled, enheter/s upp). Allt mjukt och proportionellt (inbromsning in mot målet),
 * så rörelsen blir tung och sammanhängande. e = fiendens läge, ship = uppfattat läge.
 */
export function enfSteer(
  b: EnfBrain, time: number, radius: number, eTheta: number, eY: number,
  shipTheta: number, shipY: number, facing: number, dTheta: (a: number, c: number) => number,
  baseSpeed: number, behind: number, ymin: number, ymax: number,
): void {
  const st = b.state;
  let spotT: number, spotY: number, spd = baseSpeed * b.baseSpeed * behind;
  if (st === ENF_SEARCH) { // letar: loiter kring senast sedda läge, långsamt
    spotT = shipTheta + Math.sin(time * 0.31 * b.swayF + b.swayP) * 9 / radius; spotY = shipY + Math.sin(time * 0.43 + b.swayP) * 2.5; spd *= 0.55;
  } else {
    const sgn = b.mode === 0 ? b.side : b.mode === 1 ? facing : -facing; // läge 1 och 2 följer ditt håll, läge 0 din färdriktning
    const ahead = st === ENF_REPOS ? -sgn : sgn;
    const wob = Math.sin(time * 0.5 * b.swayF + b.swayP) * 2.2; // en egen, långsam sväng i avståndet
    spotT = shipTheta + (ahead * (b.offDist + wob)) / radius;
    spotY = shipY + b.offY + (b.mode === 0 ? clamp(b.emaVy * 0.6, -3, 3) : 0); // läge 0 tar också ditt höjdhåll
  }
  let slow = 1;
  if (ENF_PASS.on && (st === ENF_FLANK || st === ENF_REPOS)) { // målet ligger bortom dig: först höjd (över eller under, den sida den redan är på), sedan förbi. Bara uppfattat läge.
    const dS = dTheta(shipTheta, eTheta) * radius, dT = dTheta(spotT, eTheta) * radius, aS = Math.abs(dS);
    if (dS * dT > 0 && Math.abs(dT) > aS && aS < ENF_PASS.near) {
      let sd = eY >= shipY ? 1 : -1; if (shipY + sd * ENF_PASS.clear > ymax - 0.6) sd = -1; else if (shipY + sd * ENF_PASS.clear < ymin + 0.6) sd = 1;
      spotY = shipY + sd * ENF_PASS.clear;
      const gap = (eY - shipY) * sd; // höjd som redan finns på passagesidan
      if (gap < ENF_PASS.clear - 1) slow = clamp((aS - 4) / 6, 0, 1) + (1 - clamp((aS - 4) / 6, 0, 1)) * clamp(gap / (ENF_PASS.clear - 1), 0, 1); // saknas höjd bromsar den mjukt in framför dig tills den har den
    }
  }
  spotY = clamp(spotY, ymin + 0.6, ymax - 0.6);
  const dx = dTheta(spotT, eTheta) * radius, dy = spotY - eY;
  if (st === ENF_RECOVER) spd *= 0.3; else if (st === ENF_CHARGE) spd *= 0.25; else if (st === ENF_ENGAGE) spd *= 0.75;
  const sprint = 1 + Math.min(1.1, Math.abs(dx) / 18); // långt kvar: kraft; nära: mjuk inbromsning
  const vmax = spd * sprint;
  b.wantTheta = clamp(dx * 1.1, -vmax, vmax) * slow / radius;
  const sway = Math.sin(time * 0.9 * b.swayF + b.swayP * 2) * 0.55;
  b.wantY = clamp(dy * 0.9, -vmax * 0.9, vmax * 0.9) + sway + b.evade * (2.2 + 2.2 * b.caution);
}
