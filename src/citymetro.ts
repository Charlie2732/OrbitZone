// Bana 1: metropolen. Fyra Meshy-byggnader (public/models/city_skyscraper_01..04.glb) ersätter helt de gamla blockhusen: inga socklar, ingen töjning.
// Varje byggnad skalas likformigt, och avståndet längs raden och mellan raderna räknas från byggnadens egen fot, så inget kan överlappa.
// Bara data och beräkningar (testbart). Ritningen (three, atlas, shader) ligger i citymetrorender.ts. Det gamla systemet (city.ts, citytowers.ts) finns kvar som reserv.

export type MetroTier = 'lag' | 'medel' | 'hog';
export const METRO_SECTORS = 24; // sektorer runt cylindern (15° var): var och en har egen avgränsning och egen detaljnivå efter avstånd
export const METRO_BASE_Y = -0.4; // marken (samma som CITY_BASE_Y)

/** De fyra modellerna: fotens sida (kvadratisk) och höjd i modellens egna enheter (uppmätta, kontrolleras mot meta.json i testet), och vilken sida som är fasaden. */
export interface ModelDims { name: string; foot: number; height: number; frontYaw: number }
export const MODELS: ModelDims[] = [
  { name: 'smal torn', foot: 0.2124, height: 0.9521, frontYaw: -Math.PI / 2 },
  { name: 'bred, trappad', foot: 0.504, height: 0.9513, frontYaw: 0 },
  { name: 'trappformad', foot: 0.261, height: 0.9521, frontYaw: 0 },
  { name: 'låg och bred', foot: 0.95, height: 0.6602, frontYaw: 0 },
];

/** Tre rader sett från kameran (som står utanför cylindern): främre raden ligger längst ut (radie = banans radie), de bakre längre in. */
export interface RowDef { dr: number; cap: number; landmark: number; dim: number; gap: [number, number]; weights: number[] }
export const ROWS: RowDef[] = [
  { dr: 0, cap: 0.95, landmark: 0.95, dim: 1.0, gap: [0.35, 1.0], weights: [0.10, 0.35, 0.10, 0.45] }, // fram: låga och breda, några höga
  { dr: -1.2, cap: 1.15, landmark: 1.15, dim: 0.8, gap: [0.35, 1.0], weights: [0.20, 0.35, 0.30, 0.15] }, // mitten: blandat
  { dr: -2.6, cap: 1.3, landmark: 1.35, dim: 0.6, gap: [0.35, 1.0], weights: [0.45, 0.20, 0.35, 0.0] }, // bak: höga torn och några som sticker upp
];
/** Radavstånd som krävs så att två rader aldrig överlappar: (fot1 + fot2) / 2 + marginal. Kontrolleras i testet. */
export const ROW_MARGIN = 0.05;

/** Detaljnivå (0 = originalet, 1 och 2 förenklade) per rad och kvalitetsnivå: [fram, mitten, bak]. */
export const ROW_LOD: Record<MetroTier, [number, number, number]> = { hog: [0, 0, 1], medel: [0, 1, 2], lag: [1, 2, 2] };
/** Texturupplösning per modell i atlasen. */
export const TIER_RES: Record<MetroTier, number> = { lag: 256, medel: 512, hog: 1024 };

export interface Building {
  model: number; row: number; theta: number; radius: number;
  foot: number; scale: number; height: number; // fotens sida och höjd i världen
  yaw: number; // modellens vridning så att fasaden vänder utåt mot kameran
  seed: number; neon: 0 | 1 | 2; dim: number; sector: number;
}

function seeded(seed: number): () => number {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

/** Tillåtna vridningar (utöver fasadriktningen) per modell: alla fyra har kvadratisk fot, så ett kvartsvarv ändrar aldrig fotavtrycket. */
export const TURNS: number[][] = [[0, Math.PI / 2, Math.PI, -Math.PI / 2], [0, Math.PI / 2, Math.PI, -Math.PI / 2], [0, Math.PI / 2, Math.PI, -Math.PI / 2], [0, Math.PI / 2, Math.PI, -Math.PI / 2]];

/** Variation utan kopior. Platserna, fotavtrycken och antalet ändras inte; bara vilken modell som står på platsen och hur den är vriden.
 *  Regler: aldrig samma modell som grannen i raden (hela varvet runt), och helst inte samma modell som närmaste byggnad i raden framför. Egen slumpföljd (fast frö), så planen är densamma varje gång. */
function diversify(plan: Building[]): void {
  const rnd = seeded(29), rows = ROWS.map((_, ri) => plan.filter((b) => b.row === ri)); // varje rad ligger redan i vinkelordning
  rows.forEach((row, ri) => {
    const w = ROWS[ri].weights, n = row.length, front = ri > 0 ? rows[ri - 1] : null; let fi = 0;
    for (let i = 0; i < n; i++) {
      const b = row[i]; let near = -1;
      if (front) { while (fi + 1 < front.length && Math.abs(front[fi + 1].theta - b.theta) <= Math.abs(front[fi].theta - b.theta)) fi++; near = front[fi].model; }
      const prev = i > 0 ? row[i - 1].model : -1, next = i === n - 1 ? row[0].model : -1;
      const ok = (m: number, cross: boolean): boolean => m !== prev && m !== next && (!cross || m !== near);
      if (!ok(b.model, true)) for (const cross of [true, false]) {
        if (!cross && ok(b.model, false)) break; // bara raden framför krockar och inget annat val finns: behåll
        let tot = 0; for (let m = 0; m < w.length; m++) if (w[m] > 0 && ok(m, cross)) tot += w[m];
        if (tot <= 0) continue;
        let pick = rnd() * tot, chosen = b.model; for (let m = 0; m < w.length; m++) if (w[m] > 0 && ok(m, cross)) { chosen = m; pick -= w[m]; if (pick <= 0) break; }
        b.model = chosen; b.scale = b.foot / MODELS[chosen].foot; b.height = b.scale * MODELS[chosen].height; break;
      }
      const turns = TURNS[b.model]; b.yaw = b.theta + MODELS[b.model].frontYaw + turns[Math.floor(rnd() * turns.length)];
    }
  });
}

/** Dev-provläget ?kvarter: en efterbearbetning av planen (höghus flyttas in bland kvarteren). null = ordinarie stad. Sätts en gång före första planen, så alla delar (byggnader, skyltar, skuggor) får samma plan. */
let planHook: ((p: Building[]) => Building[]) | null = null;
export function setPlanHook(h: ((p: Building[]) => Building[]) | null): void { planHook = h; }

/** Placerar byggnaderna längs tre rader. Samma resultat varje gång. */
export function planMetropolis(radius: number): Building[] {
  const out: Building[] = [];
  const rnd = seeded(11);
  ROWS.forEach((row, ri) => {
    const r = radius + row.dr, circ = Math.PI * 2 * r;
    let at = 0.3;
    for (;;) {
      let pick = rnd(), model = 0, acc = 0;
      for (let m = 0; m < row.weights.length; m++) { acc += row.weights[m]; if (pick < acc) { model = m; break; } model = m; }
      const tallType = MODELS[model].height / MODELS[model].foot > 3; // smala torn kan vara 'landmärken' som får större fot
      const cap = tallType && rnd() < 0.18 ? row.landmark : row.cap;
      const foot = cap * (0.6 + 0.4 * rnd()); // 60–100 % av radens tak: stor spridning i storlek och därmed höjd (likformig skala, ingen töjning)
      if (at + foot > circ - 0.3) break;
      const scale = foot / MODELS[model].foot;
      const th = ((at + foot / 2) / circ) * Math.PI * 2;
      out.push({
        model, row: ri, theta: th, radius: r, foot, scale, height: scale * MODELS[model].height, yaw: th + MODELS[model].frontYaw,
        seed: rnd() * 1000, neon: rnd() < 0.5 ? 1 : 2, dim: row.dim, sector: Math.min(METRO_SECTORS - 1, Math.floor((th / (Math.PI * 2)) * METRO_SECTORS)),
      });
      at += foot + row.gap[0] + rnd() * (row.gap[1] - row.gap[0]);
    }
  });
  diversify(out);
  return planHook ? planHook(out) : out;
}

/** Vilken nivå spelet startar på: ?stad=lag|medel|hog (testlänkar); annars mobil = låg, kraftigt grafikkort = hög, annars medel. */
export function pickMetroTier(query: string, mobile: boolean, gpuName: string): MetroTier {
  const q = new URLSearchParams(query).get('stad')?.toLowerCase();
  if (q === 'lag' || q === 'låg') return 'lag';
  if (q === 'medel') return 'medel';
  if (q === 'hog' || q === 'hög') return 'hog';
  if (mobile) return 'lag';
  return /RTX|GTX|GeForce|Radeon RX|Radeon Pro|Apple M\d|Arc\b/i.test(gpuName) ? 'hog' : 'medel';
}

/** Vilket system som ritar staden på bana 1: 'metro' (standard), 'gammal' (blockhus + torn, reserv) eller 'ingen' (bara blockhusen). Aldrig två samtidigt. */
export function cityMode(query: string): 'metro' | 'gammal' | 'ingen' {
  const q = new URLSearchParams(query).get('stad')?.toLowerCase();
  return q === 'gammal' ? 'gammal' : q === 'ingen' ? 'ingen' : 'metro';
}
