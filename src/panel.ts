// Justeringspanelen (lil-gui). Varje reglage skriver direkt i TUNING, som spelet läser varje bildruta.
import GUI from 'lil-gui';
import { TUNING, TUNING_DEFS, resetTuning } from './tuning';
import { WRAITH_TUNE } from './shipmodel';

export interface Stats { fps: number; quality: number; enemies: number }

export function createPanel(visible: boolean, stats: Stats): GUI {
  const gui = new GUI({ title: 'Phantom Strike – känsla (P döljer)' });
  const folders = new Map<string, GUI>();
  for (const d of TUNING_DEFS) {
    let f = folders.get(d.group);
    if (!f) { f = gui.addFolder(d.group); folders.set(d.group, f); }
    f.add(TUNING, d.key, d.min, d.max, d.step).name(d.label);
    if (d.group !== 'Kamera') f.close(); // panelen är lång, så bara Kamera är öppen från start
  }
  if (import.meta.env.DEV || import.meta.env.VITE_DEVTOOLS === '1') { const pf = folders.get('Phantom') ?? gui; pf.addColor(WRAITH_TUNE, 'tint').name('Wraith: skrovets färgton'); pf.addColor(WRAITH_TUNE, 'mkTint').name('Mark II: skrovets färgton'); } // dev: färgväljare
  const info = gui.addFolder('Mätare');
  info.add(stats, 'fps').listen().disable().decimals(0);
  info.add(stats, 'quality').name('kvalitet').listen().disable().decimals(2);
  info.add(stats, 'enemies').name('fiender').disable();
  gui.add({ reset: () => { resetTuning(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); } }, 'reset').name('Återställ standard');

  let shown = visible;
  gui.show(shown);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' && !e.repeat) { shown = !shown; gui.show(shown); }
  });
  return gui;
}
