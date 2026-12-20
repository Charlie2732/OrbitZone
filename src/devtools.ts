/**
 * Utvecklingsverktyg (testlägen och debugvisning). Importeras bara från main.ts bakom `DEV_TOOLS`, så de försvinner helt ur
 * produktionsbygget (vite ersätter import.meta.env.DEV med false och rollup tar bort modulen). Behövs de i ett bygge: VITE_DEVTOOLS=1.
 * Inget här har några top-level-effekter; allt sker först när installDevTools anropas.
 */
import { TUNING } from './tuning';
import { HIT_FLASH, HIT_FLASH_GAP, ARRIVE_TIME } from './entities';
import { RADIUS } from './world';
import type { Game } from './entities';
import type { EnemyKind } from './enemies';
import { makeEnemyDebug } from './enemydebug';

const FIENDETYP: Record<string, EnemyKind> = { enforcer: 'skold', interceptor: 'spets', gemini: 'tvilling', hunter: 'fat' };

/** Mixed Enemy Test Arena: högst så här många fiender totalt i det här utvecklingssteget. */
export const MIX_MAX = 11;
const MIX_ORDER: [string, EnemyKind][] = [['enforcer', 'skold'], ['interceptor', 'spets'], ['gemini', 'tvilling'], ['hunter', 'fat']];

/**
 * ?enforcer=N&interceptor=N&gemini=N&hunter=N (N = 0–11, heltal; andra värden som ?hunter=2048 för texturstorlek ignoreras): listan av typer, i den ordningen, högst MIX_MAX totalt.
 * Null om ingen av de fyra parametrarna har ett giltigt antal, eller om summan är noll (då gäller ?fiendetyp= eller ordinarie spel).
 */
export function parseMix(search: string): EnemyKind[] | null {
  const q = new URLSearchParams(search);
  const list: EnemyKind[] = []; let any = false;
  for (const [name, kind] of MIX_ORDER) {
    const raw = q.get(name);
    if (raw === null || !/^\d+$/.test(raw) || Number(raw) > MIX_MAX) continue;
    any = true;
    for (let i = 0; i < Number(raw) && list.length < MIX_MAX; i++) list.push(kind);
  }
  return any && list.length > 0 ? list : null;
}

/**
 * ?fiendetyp=enforcer|interceptor|gemini|hunter&fiender=N: bara den typen spawnar på bana 1 (inga vågor, ingen boss, förstörda återkommer).
 * ?enemydebug: typ och AI-tillstånd vid varje fiende. Returnerar uppdateringsfunktionen (eller null om inget är påslaget).
 */
export function installDevTools(game: Game, level: number, search: string, project: (theta: number, y: number, out: { x: number; y: number; ok: boolean }) => void): ((g: Game) => void) | null {
  const q = new URLSearchParams(search);
  const kind = FIENDETYP[q.get('fiendetyp') ?? ''];
  const sk = Number(q.get('skala')); if (q.has('skala') && sk >= 0.8 && sk <= 2) { TUNING.shipScale = sk; TUNING.enemyScale = sk; } // dev: ?skala=1.3 = föreslagen visuell storlek på ditt skepp och fienderna (träffytorna ändras inte)
  if (q.get('tactics') === '0') game.tac.anchors = false; // &tactics=0: stänger av gemensam taktik (A/B-jämförelse); standard är på
  const mix = parseMix(search);
  if (mix && level === 1) game.setMix(mix); // blandad arena går före ?fiendetyp=
  else if (kind && level === 1) game.setIsolated(kind);
  // Raptor WEAPON UP-test (bara dev): ?raptorwu=9 sätter takten (0/saknas = nuvarande 6/s), &wu håller WEAPON UP på, &pierceon håller Pierce på
  const rw = q.get('raptorwu'); if (rw !== null && /^[0-9]{1,2}$/.test(rw)) TUNING.raptorWuRate = Number(rw);
  if (q.has('fxgammal')) game.visualFx = false; // &fxgammal: de gamla stridseffekterna (före/efter)
  const keepWu = q.has('wu'), keepPierce = q.has('pierceon') || q.has('odon'); // &pierceon (Raptor) / &odon (Phantom Overdrive): håller förmågan på
  const keep = keepWu || keepPierce ? (g: Game) => { if (keepWu) g.weaponT = TUNING.weaponUpTime; if (keepPierce && (g.pierce || g.burst)) g.burstT = g.pierce ? TUNING.pierceTime : TUNING.burstTime; } : null;
  if (q.has('fxtest') && level === 1) { // ?fxtest: en av varje typ står stilla framför skeppet inom skotträckvidd (9–24 enheter) (träffreaktion, explosioner, intensiv eld); i konsolen: __fxFlash() blinkar alla fyra
    game.setMix(['skold', 'spets', 'tvilling', 'fat']);
    (window as unknown as { __fxFlash: () => void }).__fxFlash = () => { for (const e of game.enemies) if (e.alive) { e.hitFlash = HIT_FLASH; e.flashGap = HIT_FLASH + HIT_FLASH_GAP; } };
    return (g: Game) => {
      let i = 0; const hold = (window as unknown as { __fxHold?: boolean }).__fxHold === true; // __fxHold = true håller träffreaktionen på (för skärmbild)
      for (const e of g.enemies) { if (!e.alive) continue; if (hold) e.hitFlash = HIT_FLASH; e.waiting = false; e.velTheta = 0; e.velY = 0; e.theta = g.ship.theta + g.ship.facing * (9 + (i % 4) * 5) / RADIUS; e.y = g.ship.y + (i % 2 ? 0.9 : -0.9); i++; }
    };
  }
  const dbg0 = q.has('enemydebug') ? makeEnemyDebug(project) : null;
  const dbg = keep ? (g: Game) => { dbg0?.(g); keep(g); } : dbg0;
  if (q.has('belonings')) { // ?belonings: snabb kontroll av belöningspresentationen. POWER startar på 250 och en kristall läggs vid skeppet varje 1,5 s (bara dev)
    game.crystalPoints = 250; let last = 0;
    return (g: Game) => {
      dbg?.(g);
      const now = performance.now();
      if (now - last < 1500 || g.state !== 'play') return;
      last = now;
      const c = g.crystals.find((x) => !x.alive);
      if (c) { c.alive = true; c.theta = g.ship.theta; c.y = g.ship.y; c.life = TUNING.crystalLife; c.velTheta = 0; c.velY = 0; c.value = 0; }
    };
  }
  if (q.has('entrelopp')) { // ?entrelopp: skeppets entré spelas om var 5:e sekund, så du slipper starta om spelet (bara dev)
    let t = 0, last = performance.now();
    return (g: Game) => {
      dbg?.(g);
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (g.state !== 'play' || g.introHold > 0 || g.ship.arrive > 0 || !g.ship.alive) { t = 0; return; }
      if ((t += dt) >= 5) { t = 0; g.ship.arrive = ARRIVE_TIME; }
    };
  }
  return dbg;
}
