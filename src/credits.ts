/**
 * Eftertexterna (CREDITS). Bara data och DOM: ingen logik, inga timers. Rullningen är en CSS-animation (mainmenu.ts) som försvinner när sidan lämnas.
 * Texten är exakt den som användaren har angett. EXTERNAL och LICENSES är tomma platshållare för senare externa modellskapare, musikskapare och obligatoriska
 * licensangivelser: inga namn eller rättighetsuppgifter är påhittade, och tomma listor visas inte.
 */
export interface CreditSection { title: string; lines: string[] }

export const CREDITS_TITLE = 'PHANTOM STRIKE';

export const CREDIT_SECTIONS: CreditSection[] = [
  { title: 'DEVELOPED BY', lines: ['Dutch Game Studios'] },
  { title: 'CREATOR & GAME DIRECTOR', lines: ['Charlie Samuel'] },
  { title: 'GAME DESIGN & CREATIVE DIRECTION', lines: ['Charlie Samuel'] },
  { title: 'GAME DEVELOPMENT', lines: ['Dutch Game Studios'] },
  { title: 'ART DIRECTION & VISUAL DESIGN', lines: ['Charlie Samuel'] },
  { title: 'DEVELOPMENT & CREATIVE TOOLS', lines: ['Claude Code', 'ChatGPT', 'Meshy AI'] },
  { title: 'TECHNOLOGY', lines: ['Three.js', 'TypeScript', 'Vite'] },
  { title: 'SPECIAL THANKS', lines: ['To everyone who supports independent game development.'] },
];

/** Plats för externa modellskapare och musikskapare (till exempel { title: '3D MODELS', lines: [...] }). Tom tills riktiga uppgifter finns. */
export const EXTERNAL_CREDITS: CreditSection[] = [];
/** Plats för obligatoriska licensangivelser (en rad per angivelse, exakt som licensen kräver). Tom tills riktiga uppgifter finns. */
export const LICENSES: string[] = [];

export const CREDITS_CLOSING = ['Thank you for playing Phantom Strike.'];
export const CREDITS_COPYRIGHT = '\u00A9 2026 Dutch Game Studios';

export function buildCredits(): HTMLDivElement {
  const root = document.createElement('div'); root.className = 'pm-roll';
  const add = (cls: string, text: string): void => { const e = document.createElement('div'); e.className = cls; e.textContent = text; root.append(e); };
  add('pm-ct', CREDITS_TITLE);
  for (const s of [...CREDIT_SECTIONS, ...EXTERNAL_CREDITS]) {
    const g = document.createElement('div'); g.className = 'pm-cg';
    const h = document.createElement('div'); h.className = 'pm-ch'; h.textContent = s.title; g.append(h);
    for (const l of s.lines) { const n = document.createElement('div'); n.className = 'pm-cn'; n.textContent = l; g.append(n); }
    root.append(g);
  }
  if (LICENSES.length) { const g = document.createElement('div'); g.className = 'pm-cg'; for (const l of LICENSES) { const n = document.createElement('div'); n.className = 'pm-cl'; n.textContent = l; g.append(n); } root.append(g); }
  for (const l of CREDITS_CLOSING) add('pm-cx', l);
  add('pm-cc', CREDITS_COPYRIGHT);
  return root;
}
