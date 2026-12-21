/**
 * Alien Tactical Coordinator, fas A (bana 1: Enforcer, Interceptor, Gemini, Hunter).
 * Äger gemensamma attackreservationer (laddning/förvarning till avfyring) och en gemensam last för projektiler i luften.
 * Hjärnorna äger allt annat (flygning, sikte, förvarning, väjning, nedkylning); deras egna gränser gäller kvar som säkerhetslager.
 *
 * Reservationer räknas om varje bildruta ur de fyra hjärnornas faktiska tillstånd (hold), plus en omedelbar reserve() vid start.
 * Därför kan inget överleva död, respawn, återanvänt fiendeobjekt, Cloak, avbrott eller banbyte: en fiende som inte längre laddar håller ingen plats.
 * Allt är förallokerat; ingen jämförelse mellan alla fiender per bildruta (bara en O(n)-räkning av levande och en genomgång av fiendeskotten).
 */
export const W_ENF = 0.7, W_INT = 1.05, W_GEM = 1, W_HUN = 1; // belastning i luften per attack (Interceptors tre smala skott räknas som ett)
const AIR_PER: Record<string, number> = { tung: 0.7, plasmasalva: 0.35, cryo: 1, lans: 1 };

export class Coordinator {
  /** Samtidiga attackreservationer just nu (i denna bildruta) och räknade till nästa bildruta. */
  used = 0; private usedNext = 0;
  cap = 1; airCap = 3; air = 0; alive = 0;
  /** Äldsta väntande redo fiende (för rättvis tilldelning av sista lediga platsen). */
  private oldId = -1; private oldSince = 0; private oldAsk = 0;
  private ban: Float32Array;
  denied = 0; granted = 0; // dev-statistik
  /** Av = alla begäranden godkänns (bara för jämförelse i test). */
  enabled = true;
  constructor(n: number) { this.ban = new Float32Array(n); }

  reset(): void { this.used = 0; this.usedNext = 0; this.oldId = -1; this.ban.fill(0); this.denied = 0; this.granted = 0; }

  /** Början av varje bildruta: levande hjärnfiender bestämmer kapaciteten (1–3: 1, 4–6: 2, 7+: 3), skotten i luften bestämmer lasten. */
  frame(alive: number, air: number): void {
    this.used = this.usedNext; this.usedNext = 0;
    this.alive = alive; this.air = air;
    this.cap = alive <= 3 ? 1 : alive <= 6 ? 2 : 3;
    this.airCap = alive <= 3 ? 3 : alive <= 6 ? 4 : 5;
  }
  static airWeight(kind: string): number { return AIR_PER[kind] ?? 0; }

  /** Får en fiende starta en laddning/förvarning nu? `ready` = vapnet är redo (då räknas ett nej som väntetid). `blocked` = gemensam Cryo-regel. */
  canStart(id: number, time: number, w: number, blocked: boolean, ready = true): boolean {
    if (!this.enabled) return true;
    if (blocked) return false;
    if (this.used >= this.cap || this.air + w > this.airCap) { this.wait(id, time, ready); return false; }
    // sista lediga platsen går först till den som väntat längst (högst 2,5 s; samma fiende kan inte blockera andra i en loop)
    if (this.used === this.cap - 1 && this.oldId >= 0 && this.oldId !== id && time - this.oldAsk <= 0.6 && time - this.oldSince <= 2.5 && time - this.oldSince > 0.4) { this.wait(id, time, ready); return false; }
    if (id === this.oldId) this.oldId = -1;
    return true;
  }
  private wait(id: number, time: number, ready: boolean): void {
    this.denied++;
    if (!ready || time < this.ban[id]) return;
    if (this.oldId === id) { if (time - this.oldSince > 2.5) { this.ban[id] = time + 3; this.oldId = -1; } else this.oldAsk = time; return; }
    if (this.oldId < 0 || time - this.oldAsk > 0.6 || time - this.oldSince > 2.5) { this.oldId = id; this.oldSince = time; this.oldAsk = time; }
  }
  /** Atomär reservation i samma ögonblick som en laddning startar (nästa fiende i samma bildruta ser den). */
  reserve(): void { this.used++; this.usedNext++; this.granted++; }
  /** En fiende som redan laddar (från föregående bildruta) håller sin plats till nästa bildruta. */
  hold(): void { this.usedNext++; }
}

// ---- Fas B: Predictive Group Interception -------------------------------------------------------------------------------------
// Gemensam bild av spelarens UPPFATTADE rörelse (perceive(), Cloak-säker) ca 4 Hz, och tillfälligt LÅSTA positioner (absoluta, inte rörliga mål)
// som varje fiende får som råd i sina icke-attackerande tillstånd. Hjärnorna blandar rådet med sitt eget mål (vikt 0–1) och använder bara sin egen fart.
export const CL_FREE = 0, CL_FLEE = 1, CL_CHASE = 2, CL_WEAVE = 3;
export const CL_NAMES = ['Free', 'Flee', 'Chase', 'Weave'];
export const K_ENF = 1, K_INT = 2, K_GEM = 3, K_HUN = 4;
export const ANCHOR_CAP = [0, 7, 15, 12, 11]; // egen marschfart per typ (u/s): hur fort rådet högst kan följas
const R = 48, C = Math.PI * 2 * R, RING = 12, THINK = 0.25;
const wrap = (a: number): number => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

export class Tactics {
  cls = CL_FREE; dir = 1; speed = 0;
  /** AV som standard: första mätningen visade att råden gav färre fiender framför spelaren och ingen mindre förföljelse (se tests/unit/tactics.test.ts). */
  anchors = true;
  /** Enforcer Tactical Interception (PÅ som standard; fältet finns kvar för före/efter-jämförelse i test): vid ihållande flykt får EN Enforcer åt gången ett avskärningsråd framför spelarens färdväg (samma råd som Interceptor och Gemini redan får). enfPlans räknar utdelade råd. */
  enfIntercept = true; enfPlans = 0;
  private candCls = CL_FREE; private candN = 0; private nextThink = 0;
  private rvx = new Float32Array(RING); private rvy = new Float32Array(RING); private rth = new Float32Array(RING); private ry = new Float32Array(RING); private rn = 0; private rh = 0;
  // enhetsdata (fylls av Game var 0,25 s)
  m = 0; private ids: Int16Array; private ex: Float32Array; private ey: Float32Array; private ek: Uint8Array; private etok: Float64Array; private epr: Uint8Array;
  lockTh: Float32Array; lockY: Float32Array; lockW: Float32Array; lockUntil: Float32Array; lockTok: Float64Array; private lockCls: Uint8Array;
  private hold = 0; private fleeSince = -1; private lockSince: Float32Array;
  nearDx = 0;
  constructor(n: number) {
    this.ids = new Int16Array(n); this.ex = new Float32Array(n); this.ey = new Float32Array(n); this.ek = new Uint8Array(n); this.etok = new Float64Array(n); this.epr = new Uint8Array(n);
    this.lockTh = new Float32Array(n); this.lockY = new Float32Array(n); this.lockW = new Float32Array(n); this.lockUntil = new Float32Array(n); this.lockTok = new Float64Array(n); this.lockCls = new Uint8Array(n); this.lockSince = new Float32Array(n);
  }
  reset(): void { this.rn = 0; this.rh = 0; this.cls = CL_FREE; this.candCls = CL_FREE; this.candN = 0; this.nextThink = 0; this.lockW.fill(0); this.lockUntil.fill(0); this.lockTok.fill(-1); this.m = 0; this.hold = 0; this.lockSince.fill(0); }
  due(time: number): boolean { return time >= this.nextThink; }
  begin(): void { this.m = 0; }
  add(id: number, theta: number, y: number, kind: number, tok: number, pressed: boolean): void { const k = this.m++; this.ids[k] = id; this.ex[k] = theta; this.ey[k] = y; this.ek[k] = kind; this.etok[k] = tok; this.epr[k] = pressed ? 1 : 0; }

  /** Gemensamt beslut (anropas ca 4 Hz). p = uppfattad spelare: vinkel, höjd, fart längs vinkeln (u/s), höjdfart. */
  think(time: number, th: number, y: number, vx: number, vy: number, cloaked: boolean, ymin: number, ymax: number): void {
    this.nextThink = time + THINK;
    if (cloaked || !this.anchors) { this.lockW.fill(0); this.cls = CL_FREE; this.rn = 0; this.candN = 0; return; } // Cloak: råden förfaller, ringen börjar om när spelaren syns igen
    const h = this.rh; this.rvx[h] = vx; this.rvy[h] = vy; this.rth[h] = th; this.ry[h] = y; this.rh = (h + 1) % RING; if (this.rn < RING) this.rn++;
    // ---- klassificering
    const n = this.rn; let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += this.rvx[i]; my += this.rvy[i]; } mx /= n; my /= n;
    let same = 0, rev = 0, sy = 0, prev = 0;
    for (let i = 0; i < n; i++) { const v = this.rvx[i]; if (Math.sign(v) === Math.sign(mx)) same++; sy += (this.rvy[i] - my) ** 2; if (Math.abs(v) > 3) { const s = Math.sign(v); if (prev !== 0 && s !== prev) rev++; prev = s; } }
    const cons = same / n; sy = Math.sqrt(sy / n);
    let nearAbs = 1e9, nearDx = 0;
    for (let k = 0; k < this.m; k++) { const dx = wrap(this.ex[k] - th) * R; if (Math.abs(dx) < nearAbs) { nearAbs = Math.abs(dx); nearDx = dx; } }
    this.nearDx = nearDx;
    // riktningsbyte just nu: gamla planer är inaktuella, gruppen återgår till lokal taktik i 1,5 s
    let pm = 0; for (let i = 1; i <= 4 && i < n; i++) pm += this.rvx[(this.rh - 1 - i + RING * 2) % RING]; pm /= Math.min(4, Math.max(1, n - 1));
    const vNow = this.rvx[(this.rh - 1 + RING) % RING];
    if (n >= 3 && Math.abs(vNow) > 6 && Math.abs(pm) > 6 && Math.sign(vNow) !== Math.sign(pm)) { this.hold = time + 1.5; this.lockW.fill(0); this.lockUntil.fill(0); this.cls = CL_FREE; this.candCls = CL_FREE; this.candN = 0; this.fleeSince = -1; }
    if (time < this.hold) return;
    let m6 = 0, c6 = 0; for (let i = 0; i < 6 && i < n; i++) { const v = this.rvx[(this.rh - 1 - i + RING * 2) % RING]; m6 += v; if (Math.sign(v) === Math.sign(mx)) c6++; } m6 /= Math.min(6, n);
    let c = CL_FREE;
    if (n >= 6) {
      if (rev >= 3) c = CL_WEAVE;
      else if (Math.abs(mx) > 12 && cons >= 0.75 && c6 >= Math.min(6, n) && Math.abs(m6) > 10) c = CL_FLEE; // full fart åt ett håll: flykt (även om någon ligger framför)
      else if (nearAbs < 45 && Math.abs(mx) > 6 && mx * nearDx > 0) c = CL_CHASE;
      else if (Math.abs(mx) > 8 && cons >= 0.75) c = CL_FLEE;
    }
    if (c === this.candCls) this.candN++; else { this.candCls = c; this.candN = 1; }
    if (this.candN >= 2 && c !== this.cls) { this.cls = c; this.lockUntil.fill(0); this.fleeSince = c === CL_FLEE ? time : -1; } // hysteres: 0,5 s för att byta bild
    this.dir = Math.abs(mx) > 2 ? Math.sign(mx) : this.dir; this.speed = Math.max(4, Math.abs(mx));
    if (this.cls === CL_FREE || this.cls === CL_WEAVE) { this.lockW.fill(0); return; } // frekventa byten: ingen gemensam positionering, hjärnorna sköter sig lokalt och anfaller opportunistiskt
    const longOk = n >= 10 && cons >= 0.9 && this.fleeSince >= 0 && time - this.fleeSince >= 4.5; // långa planer (andra vägen runt cylindern) bara efter lång, jämn flykt
    // ---- fördela låsta positioner
    const cnt = [0, 0, 0, 0, 0], seen = [0, 0, 0, 0, 0]; for (let k = 0; k < this.m; k++) cnt[this.ek[k]]++;
    const mid = (ymin + ymax) / 2, up = y < mid ? 1 : -1; // bandet på sidan med mest rum
    const yF = Math.min(ymax - 1, Math.max(ymin + 1, y + my * 2));
    let cth = 0; for (let i = 0; i < n; i++) cth += wrap(this.rth[i] - th); cth = th + cth / n; // mitten av svängarna
    // Enforcer-avskärning: högst en åt gången. Den som snabbast kan stå framför färdvägen väljs (rakt emot om den redan ligger framför, annars andra vägen runt cylindern efter lång, jämn flykt). O(n), inga allokeringar.
    let enfPick = -1;
    if (this.enfIntercept && this.cls === CL_FLEE) {
      let busy = false, bestT = 1e9; const cap = ANCHOR_CAP[K_ENF];
      for (let k = 0; k < this.m; k++) { if (this.ek[k] !== K_ENF) continue; const id = this.ids[k];
        if (this.lockW[id] > 0 && this.lockUntil[id] > time && this.lockTok[id] === this.etok[k]) { busy = true; break; }
        if (this.epr[k]) continue;
        const ahead = wrap(this.ex[k] - th) * R * this.dir; let T = 1e9;
        if (ahead > 26 && ahead < 140) T = ahead / (this.speed + cap); else if (longOk && ahead <= 26) { T = (C - Math.max(0, -ahead)) / (cap + this.speed); if (T > 16) T = 1e9; }
        if (T < bestT) { bestT = T; enfPick = k; } }
      if (busy) enfPick = -1;
    }
    let gslot = 0; // gemensam räknare: tre höjdband, sedan förskjutning i sidled, så att inga två råd hamnar i samma skottlinje (O(n), ingen parvis jämförelse)
    for (let k = 0; k < this.m; k++) {
      const id = this.ids[k], kind = this.ek[k], slot = seen[kind]++;
      if (this.lockUntil[id] > time && this.lockTok[id] === this.etok[k] && this.lockCls[id] === this.cls) { if (this.lockW[id] > 0) { if (time - this.lockSince[id] > (kind === K_ENF ? 16 : 7)) { this.lockW[id] = 0; this.lockUntil[id] = time + 3; } else gslot++; } continue; } // högst 7 s i sträck med samma uppdrag: ingen ska bli passiv av ett positionsmål // fortfarande låst
      if (this.lockW[id] <= 0 || this.lockTok[id] !== this.etok[k]) this.lockSince[id] = time;
      this.lockTok[id] = this.etok[k]; this.lockCls[id] = this.cls; this.lockW[id] = 0; this.lockUntil[id] = time + 0.5; // standard: inget råd, försök igen snart
      if (this.epr[k]) continue; // pressad: sköter sig själv
      if (kind === K_HUN || (kind === K_ENF && k !== enfPick)) continue; // rollbaserat (Enforcer får bara råd som utvald avskärare, se ovan): trycket (Enforcer) och öppningarna (Hunter) styrs av kamraternas manövrer i entities, inte av positionsråd
      const side = (id & 1) ? 1 : -1, spread = (slot - (cnt[kind] - 1) / 2) * 9, d = this.dir, dxE = wrap(this.ex[k] - th) * R;
      let lth = 0, ly = yF, w = 0, tArr = 4;
      if (this.cls === CL_FLEE) {
        const ahead = dxE * d, cap = ANCHOR_CAP[kind]; // längs flygriktningen: positivt = fienden ligger framför spelaren
        const band = kind === K_GEM ? y + up * 5.5 : kind === K_HUN ? y - up * 5.5 : yF + side * 3.8; // Gemini begränsar höjdalternativen, Hunter tar andra bandet, de andra går förbi på sidan
        if (ahead > 6 && ahead < 140) { // ligger redan framför: möts rakt emot (de närmar sig varandra), mötespunkten är där spelaren är när de möts
          const T = ahead / (this.speed + cap); lth = th + d * (this.speed * T + spread) / R; tArr = T; w = kind === K_INT ? 0.7 : 0.6; ly = band;
        } else if (!longOk || (kind === K_INT && slot % 3 === 0) || cap >= this.speed * 1.05) continue; // en av tre Interceptorer följer naturligt (den kan komma ikapp i Strike)
        else { // bakom och kommer aldrig ikapp: den andra vägen runt cylindern, rakt emot (omkrets C), mötespunkten är där spelaren är då
          const b = Math.max(0, -ahead), T = (C - b) / (cap + this.speed);
          if (T > 16) continue;
          lth = th + d * (this.speed * T + spread) / R; tArr = T; w = 0.6; ly = band;
        }
      } else if (this.cls === CL_CHASE) {
        if (kind === K_ENF) continue;
        lth = th + side * (18 + 6 * slot) / R; ly = y + side * (kind === K_GEM ? 5.5 : -5), w = 0.5; tArr = 3;
        if (kind === K_INT) ly = yF + side * 3.8;
      } else { // WEAVE: lugnt runt mitten av svängarna
        lth = cth + side * (12 + 8 * slot) / R; ly = y + (kind === K_GEM ? up * 5.5 : kind === K_HUN ? -up * 5.5 : side * 3.8); w = 0.35; tArr = 4;
      }
      { const gs = gslot++; ly += ((gs % 3) - 1) * 3.8; lth += this.dir * Math.floor(gs / 3) * 9 / R; }
      ly = Math.min(ymax - 1, Math.max(ymin + 1, ly));
      const dE = Math.min(Math.abs(wrap(lth - this.ex[k])) * R, C - Math.abs(wrap(lth - this.ex[k])) * R); // kortaste vägen runt cylindern
      if (dE / ANCHOR_CAP[kind] > tArr + 1.0) continue; // går inte att nå med fiendens egen fart: inget råd
      if (kind === K_ENF) this.enfPlans++;
      this.lockTh[id] = lth; this.lockY[id] = ly; this.lockW[id] = w; this.lockUntil[id] = time + (this.cls === CL_FLEE ? 3.5 : 2.2) + 0.8 * ((id * 7 % 5) / 5);
    }
  }
}
