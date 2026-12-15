// Poäng, kombo, rekord och betyg. Betygsgränserna och komboluckan ligger i tuning.ts (grupp "Poäng").
import type { EnemyKind } from './enemies';
import { TUNING } from './tuning';

/** Poäng per nedskjuten fiende, före komboutdelningen. */
export const ENEMY_SCORE: Record<EnemyKind, number> = { skold: 100, spets: 120, tvilling: 150, fat: 200, jagare: 300, krigsskepp: 250, halvmane: 200, tefat: 250, dronare: 300 };
export const BOSS_SCORE = 5000; // bossen är mest värd; ingen multiplikator
export const COMBO_MAX = 8;

export type Grade = 'S' | 'A' | 'B' | 'C';
export function gradeFor(score: number): Grade {
  return score >= TUNING.gradeS ? 'S' : score >= TUNING.gradeA ? 'A' : score >= TUNING.gradeB ? 'B' : 'C';
}

/** Rekordet sparas i webbläsaren, separat per skepp och per bana. ship = 'klinga' | 'jakt' | 'skepp2'. */
const key = (ship: string, level: number) => `phantomstrike.record.${ship}.${level}`;
export function getRecord(ship: string, level: number): number {
  try { return Number(localStorage.getItem(key(ship, level))) || 0; } catch { return 0; }
}
export function saveRecord(ship: string, level: number, score: number): void {
  try { localStorage.setItem(key(ship, level), String(Math.round(score))); } catch { /* sparas inte */ }
}
