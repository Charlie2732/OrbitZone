// Bana 1: var Meshy-tornet (public/models/city_skyscraper_01.glb) står i staden. Bara data och beräkningar, så det går att testa.
// Stadens layout (city.ts) är oförändrad: varje hus som får ett torn behåller sin plats, sin bredd, sitt djup och sin totala höjd.
// Huset blir en sockel (den vanliga lådan, lägre) och tornet står centrerat ovanpå, så fasaden aldrig töjs och inget överlappar.
// Ritningen (three, texturer, shader) ligger i citytowerrender.ts.
import { CITY_BASE_Y, type Building } from './city';

export type CityTier = 'lag' | 'medel' | 'hog';
/** Hur många torn varje kvalitetsnivå ritar (de viktigaste först). Fler torn = fler trianglar (1 035 per torn). */
export const TOWER_COUNT: Record<CityTier, number> = { lag: 40, medel: 100, hog: 180 };
export const SECTORS = 24; // stadens sektorer runt cylindern (var sin instanserad mesh med egen culling)

/** Modellens mått (enheter, uppmätta ur GLB-filen): kvadratiskt fotavtryck och höjd. Förhållandet 4,5:1 bevaras alltid (högst 25 % sträckning i höjd). */
export const MODEL_W = 0.2122;
export const MODEL_H = 0.9521;
export const ASPECT = MODEL_H / MODEL_W;
const MAX_STRETCH = 5.6 / ASPECT; // tornet får aldrig vara mer än 25 % högre än modellens egna proportioner
const FOOT_SHARE = 0.9; // tornets fot fyller högst så stor del av husets minsta mått
const MIN_HEIGHT = 1.55; // lägre hus får ingen torn (tornet skulle bli under 1 enhet högt)
const TOWER_SHARE = 0.65; // tornets andel av husets höjd, om det inte behöver vara mindre

export interface Tower {
  rank: number; // 0 = viktigast; tornet ritas när rank < TOWER_COUNT[nivå]
  base: number; // index (i stadens lista) för husets nedre låda, som blir sockeln
  top: number; // index för den smalare övre lådan (några höga hus har en), annars -1. Den döljs när tornet ritas.
  theta: number; radius: number;
  foot: number; // tornets sida (kvadratisk), i världsenheter
  height: number; // tornets höjd
  podium: number; // sockelns höjd (sockel + torn = husets ursprungliga höjd)
  baseY: number; // tornets fot i världen (sockelns översida)
  totalH: number; // husets ursprungliga höjd
  seed: number; neon: 0 | 1 | 2; dim: number;
  sector: number;
}

/** Viktigast först: höga hus, och de främre raderna (ljusare, närmare) väger tyngre. */
export const towerPriority = (t: Pick<Tower, 'totalH' | 'dim'>): number => t.totalH * (0.25 + 0.75 * t.dim);

/** Väljer vilka hus som får torn och hur de står. Samma resultat varje gång. */
export function planTowers(buildings: Building[]): Tower[] {
  const out: Tower[] = [];
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i], n = buildings[i + 1];
    const top = n && n.theta === b.theta && n.radius === b.radius && n.y > b.y ? i + 1 : -1; // en smalare topp ovanpå
    const totalH = top >= 0 ? n.y + n.h / 2 - CITY_BASE_Y : b.y + b.h / 2 - CITY_BASE_Y;
    if (top >= 0) i++;
    if (totalH < MIN_HEIGHT) continue;
    const fMax = FOOT_SHARE * Math.min(b.w, b.d);
    const height = Math.min(TOWER_SHARE * totalH, MAX_STRETCH * ASPECT * fMax);
    const foot = Math.min(fMax, height / ASPECT);
    const th = ((b.theta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    out.push({
      rank: 0, base: top >= 0 ? i - 1 : i, top, theta: b.theta, radius: b.radius, foot, height, podium: totalH - height,
      baseY: CITY_BASE_Y + totalH - height, totalH, seed: b.seed, neon: b.neon, dim: b.dim,
      sector: Math.min(SECTORS - 1, Math.floor((th / (Math.PI * 2)) * SECTORS)),
    });
  }
  out.sort((a, c) => towerPriority(c) - towerPriority(a) || a.theta - c.theta);
  out.forEach((t, r) => { t.rank = r; });
  return out;
}

/** Vilken nivå spelet startar på: ?stad=lag|medel|hog (testlänkar), annars mobil = låg, dator med ett kraftfullt grafikkort = hög, annars medel. */
export function pickCityTier(query: string, mobile: boolean, gpuName: string): CityTier {
  const q = new URLSearchParams(query).get('stad')?.toLowerCase();
  if (q === 'lag' || q === 'låg') return 'lag';
  if (q === 'medel') return 'medel';
  if (q === 'hog' || q === 'hög') return 'hog';
  if (mobile) return 'lag';
  return /RTX|GTX|GeForce|Radeon RX|Radeon Pro|Apple M\d|Arc\b/i.test(gpuName) ? 'hog' : 'medel';
}
