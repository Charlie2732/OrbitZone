// HYPERSHIFT, steg 1: presentationsprov (bara dev, &hypershift=1). Tangent C visar HUD-raden och rösterna:
// aktivering (4 s, mätaren töms) -> avaktivering -> uppladdning 30 s -> redo (rösten en gång). Ingen gameplay-effekt: rör bara hyperHud och spelar röster.
import { hyperHud } from './hud';
import { playVoice } from './voice';

const ACTIVE = 4, COOLDOWN = 30;

/** Sekunder sedan aktiveringen medan Hypershift är aktiv, annars -1. Läses ur provets befintliga tillstånd (ingen egen timer). */
export const hyperActiveT = (): number => (hyperHud.enabled && hyperHud.mode === 'a' ? ACTIVE * (1 - hyperHud.pct / 100) : -1);
/** Sekunder sedan avaktiveringen medan mätaren laddar, annars -1. */
export const hyperOffT = (): number => (hyperHud.enabled && hyperHud.mode === 'c' ? COOLDOWN * (hyperHud.pct / 100) : -1);

/** Slår på HUD-raden (måste ske före första bildrutan). */
export function enableHypershiftDemo(): void { hyperHud.enabled = true; hyperHud.mode = 'r'; hyperHud.pct = 100; }

/** Tangenten och tidsförloppet. Stegas i verklig tid av en egen rAF bara medan provet pågår (ingen loop i viloläge). */
export function installHypershiftDemo(): void {
  let t0 = 0; // när nuvarande läge började (ms)
  const step = (now: number): void => {
    const el = (now - t0) / 1000;
    if (hyperHud.mode === 'a') {
      hyperHud.pct = 100 * (1 - el / ACTIVE);
      if (el >= ACTIVE) { hyperHud.mode = 'c'; hyperHud.pct = 0; t0 = now; playVoice('hypershiftOff'); }
    } else if (hyperHud.mode === 'c') {
      hyperHud.pct = 100 * (el / COOLDOWN);
      if (el >= COOLDOWN) { hyperHud.mode = 'r'; hyperHud.pct = 100; playVoice('hypershiftReady'); return; } // redo: rösten exakt en gång, loopen slutar
    }
    requestAnimationFrame(step);
  };
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyC' || e.repeat || hyperHud.mode !== 'r') return; // ingen återaktivering under aktivt läge eller nedkylning
    hyperHud.mode = 'a'; hyperHud.pct = 100; t0 = performance.now();
    playVoice('hypershift');
    requestAnimationFrame(step);
  });
}
