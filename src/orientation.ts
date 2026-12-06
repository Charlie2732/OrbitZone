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
    <div style="color:#ffb030">VRID TELEFONEN</div>
    <div style="font-size:14px;font-weight:normal">OrbitZone spelas liggande</div>`;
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

/** Första trycket på en telefon: helskärm och låst liggande läge, om webbläsaren tillåter det. Misslyckas det händer inget. */
let tried = false;
export function tryLandscape(): void {
  if (!IS_MOBILE || tried || document.fullscreenElement) return;
  tried = true; // bara en gång: går spelaren ur helskärm ska den inte tvingas tillbaka vid nästa tryck
  const root = document.documentElement;
  void root.requestFullscreen?.()
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => { /* blockerat eller stöds inte: rutan "Vrid telefonen" tar över */ });
}
