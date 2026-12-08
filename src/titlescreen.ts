// Startsidan efter studiointrot: en egen sida med spelets namn och sedan "PRESS START TO PLAY". Spelet syns inte förrän du trycker.
// Start eller A på handkontrollen, valfri tangent, klick eller tryck på skärmen börjar spelet.
import { pixelText, pixelWidth, INTRO } from './studiointro';
import { makeTitlePlane } from './titleplane';

let el: HTMLDivElement | null = null;
let done = false;
let plane: ReturnType<typeof makeTitlePlane> | null = null;

function line(value: string, widest: number, maxSize: number, colour: string, glow: string): HTMLCanvasElement {
  const size = Math.max(2, Math.min(maxSize, Math.floor((window.innerWidth * widest) / pixelWidth(value))));
  const c = document.createElement('canvas');
  c.width = pixelWidth(value) * size; c.height = 7 * size;
  pixelText(c.getContext('2d')!, value, c.width / 2, 0, size, colour);
  Object.assign(c.style, { width: `${c.width}px`, height: 'auto', maxWidth: '92vw', filter: `drop-shadow(0 0 6px ${glow}) drop-shadow(0 0 18px ${glow})` });
  return c;
}

/** Stilla stjärnhimmel bakom texten. */
function stars(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = window.innerWidth; c.height = window.innerHeight;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(200,225,255,${0.15 + Math.random() ** 3 * 0.8})`;
    g.beginPath(); g.arc(Math.random() * c.width, Math.random() * c.height, 0.4 + Math.random() ** 4 * 1.4, 0, Math.PI * 2); g.fill();
  }
  Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '-1' });
  return c;
}

function build(): HTMLDivElement {
  const d = document.createElement('div');
  Object.assign(d.style, {
    position: 'fixed', inset: '0', zIndex: '25', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    gap: '5vh', background: 'radial-gradient(ellipse at 50% 42%, #10204a 0%, #070b1e 45%, #02030a 100%)', pointerEvents: 'none',
  });
  const prompt = line('PRESS START TO PLAY', 0.5, 4, '#ffffff', '#9b3dff');
  const w = Math.round(Math.min(window.innerWidth * 0.7, window.innerHeight * 1.2, 760));
  plane = makeTitlePlane(w, Math.round(w * 0.4));
  Object.assign(plane.canvas.style, { width: `${w}px`, height: `${Math.round(w * 0.4)}px` }); // sidans regel för spelytan får inte tänja den
  const name = line('PHANTOM STRIKE', 0.8, 11, '#e9d4ff', '#9b3dff');
  d.append(stars(), plane.canvas, name, prompt);
  // Plan och namn kommer fram samtidigt, när planet är färdigladdat. Uppmaningen en stund senare, sedan blinkar den.
  const parts = [plane.canvas, name, prompt];
  for (const p of parts) p.style.opacity = '0';
  const builtAt = performance.now();
  void plane.ready.then(() => {
    for (const p of [plane!.canvas, name]) { p.style.transition = 'opacity 0.4s'; p.style.opacity = '1'; }
    const introLeft = Math.max(0, (INTRO.splash + INTRO.fade) * 1000 - (performance.now() - builtAt));
    prompt.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: introLeft + 800, fill: 'forwards' })
      .finished.then(() => prompt.animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }], { duration: 1500, iterations: Infinity }));
  });
  document.body.appendChild(d);
  return d;
}

/** Sant så länge startsidan ligger uppe (då står spelet still). Anropas varje bildruta; sidan ligger under studiobilden från början. */
export function titleVisible(): boolean {
  if (done) return false;
  el ??= build();
  return true;
}

/** Spelaren har tryckt: ta bort startbilden. Gör inget om den inte visas än. */
export function dismissTitle(): void {
  if (!el || done) return;
  done = true;
  el.remove();
  plane?.stop();
}
