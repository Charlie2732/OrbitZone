/**
 * Wave Director, bana 1 (fas A). Äger NÄR, VARIFRÅN och VILKA vanliga fiender som kommer in; de enskilda hjärnorna och Alien Tactical Coordinator äger striden.
 * Ren logik utan allokeringar i hot path (alla tabeller förallokeras). Seedad variation: sida, höjd, tidsjitter och entrévariant, aldrig antal eller typ.
 * Tiderna är preliminära balansvärden. Svärmen, den röda varningen, tystnaden och bossen är de befintliga händelserna, med fasta tider här.
 */
export const WD_ALERT = 66, WD_SWARM = 67, WD_HEAVY = 97, WD_QUIET = 120, WD_WARNING = 122.4, WD_BOSS = 126;
export const WD_MAX_ALIVE = 11, WD_MAX_UNITS = 6, WD_MAX_WAVES = 24;
/** Fiendetyper i tabellen: E = Enforcer (skold), I = Interceptor (spets), G = Gemini (tvilling), H = Hunter (fat). */
export const WD_KIND_ORDER = 'EIGH';

interface Spec { at: number; early: number; k: string; e: string; alt?: string; cap: number; act: number }
// act: 1 Enforcer, 2 Interceptor, 3 Gemini, 4 Hunter, 6 kombinationer, 7 slutoffensiv. e: F = framifrån, B = bakifrån (en bokstav per fiende). alt: variant av e.
const SPECS: Spec[] = [
  { act: 1, cap: 3, at: 1.5, early: 1.5, k: 'E', e: 'F' },
  { act: 1, cap: 3, at: 6.5, early: 4.5, k: 'EE', e: 'FF' },
  { act: 2, cap: 5, at: 12, early: 10, k: 'I', e: 'F' },
  { act: 2, cap: 5, at: 17.5, early: 15, k: 'II', e: 'FF' },
  { act: 2, cap: 5, at: 23, early: 20.5, k: 'EI', e: 'FF' },
  { act: 3, cap: 6, at: 28, early: 27, k: 'GG', e: 'FF' },
  { act: 3, cap: 6, at: 34, early: 31.5, k: 'EG', e: 'FF' },
  { act: 3, cap: 6, at: 40, early: 37.5, k: 'IG', e: 'FB', alt: 'FF' },
  { act: 4, cap: 6, at: 45, early: 45, k: 'H', e: 'B' },
  { act: 4, cap: 6, at: 51, early: 48.5, k: 'II', e: 'FF' },
  { act: 4, cap: 6, at: 56.5, early: 54, k: 'HE', e: 'BF' },
  { act: 6, cap: 8, at: 80, early: 79, k: 'EEG', e: 'FFF' },
  { act: 6, cap: 8, at: 86, early: 83.5, k: 'HII', e: 'BFB', alt: 'BFF' },
  { act: 6, cap: 8, at: 92, early: 89.5, k: 'GGE', e: 'FBF', alt: 'BBF' },
  { act: 6, cap: 8, at: 97, early: 95.5, k: 'HI', e: 'BF' },
  { act: 7, cap: 11, at: 100, early: 99, k: 'EIGH', e: 'FFBB' },
  { act: 7, cap: 11, at: 105.5, early: 103, k: 'IIGE', e: 'FBFB', alt: 'FFBB' },
  { act: 7, cap: 11, at: 111, early: 108.5, k: 'HHIG', e: 'BBFF', alt: 'BFBF' },
  { act: 7, cap: 11, at: 116, early: 114.5, k: 'EEIGH', e: 'FBFBF' },
];
const LAST_LAUNCH = 118.5;
/**
 * Adaptive Reinforcement Waves (standard på bana 1). När arenan varit helt tom (inkommande fiender räknas som aktiva) i minst RF_WAIT s mitt i akt 2–4
 * och nästa ordinarie våg ligger minst RF_GAP s bort, skickas en liten grupp på 1–2 fiender: aktens egen typ (Interceptor, Gemini, Hunter) och ibland en Interceptor till.
 * Högst RF_MAX per akt, aldrig närmare aktens slut än RF_GAP s. Ordinarie vågor, deras tider och tak är orörda; gruppen är så liten att nästa ordinarie våg alltid ryms under sitt tak.
 */
export const RF_WAIT = 1.5, RF_GAP = 3.5, RF_MAX = 2;
const RF_END = [0, 0, 28, 45, 62]; // aktens slut (s) för akt 2–4

function mulberry(seed: number): () => number { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class WaveDirector {
  readonly n = SPECS.length;
  private at = new Float32Array(WD_MAX_WAVES); private early = new Float32Array(WD_MAX_WAVES); private cap = new Int8Array(WD_MAX_WAVES);
  private cnt = new Int8Array(WD_MAX_WAVES); private act = new Int8Array(WD_MAX_WAVES); private side = new Int8Array(WD_MAX_WAVES); private wy = new Float32Array(WD_MAX_WAVES);
  private kinds = new Int8Array(WD_MAX_WAVES * WD_MAX_UNITS); private entry = new Int8Array(WD_MAX_WAVES * WD_MAX_UNITS); // entry: 1 = framifrån, -1 = bakifrån
  private done = new Uint8Array(WD_MAX_WAVES);
  next = 0; seed = 0; swarmN = 7; launched = 0; dropped = 0;
  reinf = true; reinforced = 0; private clearT = -1; private rfN = new Int8Array(8); private rr: () => number = Math.random; // förstärkningar: på/av, antal skickade, tiden då arenan blev tom, antal per akt, egen slumpföljd (den ordinarie följden rörs inte)
  /** Utdata från update(): enheter att skapa (index 0..outN-1). */
  outN = 0; outKind = new Int8Array(WD_MAX_UNITS); outEntry = new Int8Array(WD_MAX_UNITS); outSide = 1; outY = 0; outWave = 0;

  reset(seed: number): void {
    this.seed = seed >>> 0; const r = mulberry(this.seed);
    this.next = 0; this.launched = 0; this.dropped = 0; this.done.fill(0); this.outN = 0; this.clearT = -1; this.rfN.fill(0); this.reinforced = 0; this.rr = mulberry((this.seed ^ 0x9e3779b9) >>> 0);
    this.swarmN = 6 + Math.floor(r() * 3); // 6–8
    let prev = -9;
    for (let i = 0; i < SPECS.length; i++) {
      const s = SPECS[i], j = (r() - 0.5) * 1.6; // tidsjitter ±0,8 s, ordningen och aktgränserna bevaras
      const a = Math.max(prev + 2.5, s.at + j);
      this.at[i] = a; this.early[i] = Math.min(a, Math.max(prev + 1.5, s.early + j)); prev = a;
      this.cap[i] = s.cap; this.act[i] = s.act; this.cnt[i] = s.k.length;
      this.side[i] = r() < 0.5 ? -1 : 1; this.wy[i] = (r() - 0.5) * 8;
      const e = s.alt && r() < 0.5 ? s.alt : s.e;
      for (let u = 0; u < s.k.length; u++) { this.kinds[i * WD_MAX_UNITS + u] = WD_KIND_ORDER.indexOf(s.k[u]); this.entry[i * WD_MAX_UNITS + u] = e[u] === 'F' ? 1 : -1; }
    }
  }

  /** Adaptive Reinforcement Waves: en liten extra grupp när arenan stått tom mitt i akt 2–4 (se RF_*). Rör inte this.next: ordinarie vågor påverkas inte. */
  private reinforce(t: number, maxAlive: number): number {
    const act = this.actAt(t);
    if (act < 2 || act > 4 || this.clearT < 0 || t - this.clearT < RF_WAIT || this.rfN[act] >= RF_MAX || maxAlive < 2) return 0;
    if (this.at[this.next] - t < RF_GAP || RF_END[act] - t < RF_GAP) return 0; // nästa ordinarie våg eller aktens slut är nära: ingen förstärkning
    const two = this.rr() < 0.5, n = two ? 2 : 1;
    this.rfN[act]++; this.reinforced++; this.clearT = -1;
    this.outN = n; this.outSide = this.rr() < 0.5 ? -1 : 1; this.outY = (this.rr() - 0.5) * 8; this.outWave = -1;
    this.outKind[0] = act - 1; this.outEntry[0] = act === 4 ? -1 : 1; // akt 2 Interceptor, 3 Gemini, 4 Hunter (index i WD_KIND_ORDER); Hunter kommer bakifrån som i sin akt
    if (two) { this.outKind[1] = 1; this.outEntry[1] = 1; } // en Interceptor framifrån
    return n;
  }

  /** Hoppar till en tidpunkt (test, ?manus=): alla vågor som skulle ha startat före t räknas som redan skedda. */
  skipTo(t: number): void { while (this.next < this.n && this.at[this.next] < t) { this.done[this.next] = 1; this.next++; } }

  /** Aktuell akt vid tiden t (för debug): 1–4 enskilda typer, 5 svärm, 6 kombinationer, 7 slutoffensiv, 0 före första, 8 tystnad/boss. */
  actAt(t: number): number { return t >= WD_QUIET ? 8 : t >= 100 ? 7 : t >= 80 ? 6 : t >= WD_ALERT ? 5 : t >= 62 ? 0 : t >= 45 ? 4 : t >= 28 ? 3 : t >= 12 ? 2 : 1; }

  /** Anropas varje bildruta med banans tid och antal levande vanliga fiender. Returnerar antalet fiender att skapa nu (0 oftast); data i out*. */
  update(t: number, alive: number, maxAlive: number): number {
    this.outN = 0;
    if (alive === 0) { if (this.clearT < 0) this.clearT = t; } else this.clearT = -1;
    if (this.next >= this.n) return 0;
    const i = this.next, n = this.cnt[i], cap = Math.min(this.cap[i], maxAlive, WD_MAX_ALIVE);
    let go = 0; // antal att skapa
    if (t >= this.at[i]) {
      if (alive + n <= cap) go = n;
      else if (t >= this.at[i] + 6 && cap - alive >= 1) go = cap - alive; // trångt: en mindre grupp i stället för att vänta för evigt, aldrig över taket
      else if (t >= this.at[i] + 10) { this.done[i] = 1; this.next++; this.dropped++; return 0; } // släpps helt: ingen ansamling
    } else if (t >= this.early[i] && alive <= 1 && alive + n <= cap) go = n; // snabb spelare: nästa grupp tidigare
    if (go <= 0) return this.reinf ? this.reinforce(t, maxAlive) : 0;
    if (t > LAST_LAUNCH) { this.done[i] = 1; this.next++; this.dropped++; return 0; } // för sent för sin akt
    this.next++; this.launched++; this.done[i] = 1;
    this.outN = go; this.outSide = this.side[i]; this.outY = this.wy[i]; this.outWave = i;
    for (let u = 0; u < go; u++) { this.outKind[u] = this.kinds[i * WD_MAX_UNITS + u]; this.outEntry[u] = this.entry[i * WD_MAX_UNITS + u]; }
    return go;
  }
}
