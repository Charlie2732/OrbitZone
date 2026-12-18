/**
 * Utvecklingsverktyg (testlägen och debugvisning). Importeras bara från main.ts bakom `DEV_TOOLS`, så de försvinner helt ur
 * produktionsbygget (vite ersätter import.meta.env.DEV med false och rollup tar bort modulen). Behövs de i ett bygge: VITE_DEVTOOLS=1.
 * Inget här har några top-level-effekter; allt sker först när installDevTools anropas.
 */
import type { Game } from './entities';
import type { EnemyKind } from './enemies';
import { makeEnemyDebug } from './enemydebug';

const FIENDETYP: Record<string, EnemyKind> = { enforcer: 'skold', interceptor: 'spets', gemini: 'tvilling', hunter: 'fat' };

/**
 * ?fiendetyp=enforcer|interceptor|gemini|hunter&fiender=N: bara den typen spawnar på bana 1 (inga vågor, ingen boss, förstörda återkommer).
 * ?enemydebug: typ och AI-tillstånd vid varje fiende. Returnerar uppdateringsfunktionen (eller null om inget är påslaget).
 */
export function installDevTools(game: Game, level: number, search: string, project: (theta: number, y: number, out: { x: number; y: number; ok: boolean }) => void): ((g: Game) => void) | null {
  const q = new URLSearchParams(search);
  const kind = FIENDETYP[q.get('fiendetyp') ?? ''];
  if (kind && level === 1) game.setIsolated(kind);
  return q.has('enemydebug') ? makeEnemyDebug(project) : null;
}
