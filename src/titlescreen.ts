// Startsidan efter studiointrot: huvudmenyn (mainmenu.ts) och skeppsvalet (shipselect.ts). Spelet syns inte förrän START GAME.
// Skeppsvalet är en förhandsvisning: det bekräftade skeppet (picker.current) ändras bara med SELECT SHIP, och BACK ändrar ingenting.
import { buildMainMenu, type MainMenu } from './mainmenu';
import { buildShipSelect, type ShipSelect } from './shipselect';

let el: HTMLDivElement | null = null;
let done = false;
let stage: 'menu' | 'select' = 'menu';
let select: ShipSelect | null = null; // skeppsvalet när det är uppe
let menu: MainMenu | null = null;

/** Skeppsvalet (satt av main.ts innan startsidan byggs). */
let picker: { options: { id: string; label: string }[]; current: string; onPick: (id: string) => void } | null = null;

/** PLAY AGAIN efter Game Over: ingen huvudmeny, spelet startar direkt. */
export function skipTitle(): void { done = true; }

export function setShipPicker(options: { id: string; label: string }[], current: string, onPick: (id: string) => void): void { picker = { options, current, onPick }; }

function build(): HTMLDivElement {
  const d = document.createElement('div');
  Object.assign(d.style, { position: 'fixed', inset: '0', zIndex: '25', background: '#06020f', pointerEvents: 'none' });
  document.body.appendChild(d);
  el = d;
  showMenu(0);
  return d;
}

/** Steg 2: skeppsvalet (hangaren). SELECT SHIP bekräftar valet (onPick) och går tillbaka till menyn med START GAME markerat, BACK går tillbaka med SHIP SELECT markerat. */
function showSelect(): void {
  if (!el) return;
  stage = 'select';
  menu?.destroy(); menu = null;
  select = buildShipSelect(el, picker?.current ?? 'klinga', {
    onConfirm: (id) => { if (picker && picker.current !== id) { picker.current = id; picker.onPick(id); } },
    onBack: (confirmed) => { select?.destroy(); select = null; showMenu(confirmed ? 0 : 1); },
  });
}

/** Huvudmenyn (direkt efter studiointrot): statisk bild och riktiga knappar, se mainmenu.ts. START GAME startar med det skepp som är valt, SHIP SELECT öppnar skeppsvalet (och BACK därifrån kommer hit). */
function showMenu(initial: number): void {
  if (!el) return;
  stage = 'menu';
  for (const child of [...el.children]) child.remove();
  menu = buildMainMenu(el, {
    start: () => { if (done) return; done = true; menu?.destroy(); menu = null; el?.remove(); }, // allt menyrelaterat (DOM, CSS, timers) tas bort när spelet börjar
    shipSelect: () => showSelect(),
  }, initial, revealed);
}
let revealed = false;
/** Visar menyn (anropas av main.ts när studiointrot är över). Menyn ligger redan byggd under det. */
export function revealMenu(): void { if (revealed) return; revealed = true; menu?.reveal(); }
/** Skeppsvalets tangentbord och handkontroll (bara i skeppsvalet): byt skepp, flytta markeringen, välj, tillbaka (stänger SHIP DETAILS först). */
export function selectMove(dir: -1 | 1): void { if (stage === 'select') select?.move(dir); }
export function selectFocus(dir: -1 | 1): void { if (stage === 'select') select?.focus(dir); }
export function selectActivate(): void { if (stage === 'select') select?.activate(); }
export function selectBack(): void { if (stage === 'select') select?.back(); }

/** Menyns tangentbord och handkontroll (bara i menysteget). */
export function menuMove(dir: -1 | 1): void { if (stage === 'menu') menu?.move(dir); }
export function menuActivate(): void { if (stage === 'menu') menu?.activate(); }
export function menuBack(): void { if (stage === 'menu') menu?.back(); }

/** Sant så länge startsidan ligger uppe (då står spelet still). Anropas varje bildruta; sidan ligger under studiobilden från början. */
export function titleVisible(): boolean {
  if (done) return false;
  el ??= build();
  return true;
}

/** Vilket steg startsidan är i: huvudmenyn eller skeppsvalet. */
export function titleStage(): 'menu' | 'select' { return stage; }
