// Mobil: spelet är gjort för liggande skärm (banan är bred). Stående ber vi spelaren vrida telefonen och pausar spelet.
// Vid första tryck försöker vi också gå till helskärm och låsa liggande läge (går bara på Android, och bara i helskärm).
import { IS_MOBILE } from './render';

/** Smalare än så här (bredd/höjd) räknas som stående. En nästan kvadratisk skärm (t.ex. insidan av en vikbar) får vara som den är. */
const PORTRAIT_BELOW = 0.85;

let overlay: HTMLElement | null = null;
let shown = false;

function build(): HTMLElement {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'fixed', inset: '0', zIndex: '90', display: 'none', flexDirection: 'column', alignItems: 'center',
    justifyContent: 'center', gap: '18px', background: '#0d0b1a', color: '#c9c2e8', textAlign: 'center',
    font: 'bold 20px monospace', letterSpacing: '1px', padding: '24px', touchAction: 'none',
  });
  el.innerHTML = `
    <svg width="96" height="96" viewBox="0 0 96 96" fill="none" stroke="#ffb030" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
      <rect x="30" y="8" width="36" height="64" rx="6" transform="rotate(-90 48 40)"/>
      <path d="M18 78c10 10 30 12 46 4M64 82l-8-1M64 82l1-8"/>
    </svg>
    <div style="color:#ffb030">ROTATE YOUR PHONE</div>
    <div style="font-size:14px;font-weight:normal">Phantom Strike is played in landscape</div>`;
  document.body.appendChild(el);
  return el;
}

/** Sant medan telefonen är stående: spelet ska stå still och rutan visas. Anropas varje bildruta. */
export function needsRotate(): boolean {
  if (!IS_MOBILE) return false;
  const portrait = window.innerWidth / window.innerHeight < PORTRAIT_BELOW;
  if (portrait !== shown) {
    shown = portrait;
    overlay ??= build();
    overlay.style.display = portrait ? 'flex' : 'none';
  }
  return portrait;
}

/** Helskärm och låst liggande läge. Måste anropas när fingret släpps (pointerup) eller vid en knapptryckning: då godkänner webbläsaren det. */
function goFullscreen(): void {
  const root = document.documentElement;
  void root.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => { /* blockerat eller stöds inte: rutan "Vrid telefonen" tar över */ });
}

let tried = false;
/** Första gången fingret släpps: försök gå till helskärm. Bara en gång, så spelaren inte tvingas tillbaka efter att ha gått ur. */
export function tryLandscape(): void {
  if (!IS_MOBILE || tried || document.fullscreenElement) return;
  tried = true;
  goFullscreen();
}

/** En liten helskärmsknapp uppe till höger på telefon (försvinner i helskärm). Fungerar även när automatiken blockeras. */
export function addFullscreenButton(): void {
  if (!IS_MOBILE || !document.documentElement.requestFullscreen) return;
  const b = document.createElement('button');
  b.textContent = '⛶';
  b.setAttribute('aria-label', 'Fullscreen');
  Object.assign(b.style, {
    position: 'fixed', top: '8px', right: '8px', zIndex: '30', width: '44px', height: '44px', fontSize: '24px',
    color: '#c9c2e8', background: 'rgba(13,11,26,0.55)', border: '1px solid rgba(201,194,232,0.4)', borderRadius: '8px',
    touchAction: 'manipulation', cursor: 'pointer',
  });
  const sync = (): void => { b.style.display = document.fullscreenElement ? 'none' : 'block'; };
  b.addEventListener('click', goFullscreen);
  document.addEventListener('fullscreenchange', sync);
  document.body.appendChild(b);
  sync();
}
