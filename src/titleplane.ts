// Ditt plan på startsidan: en stillbild tagen ur 3D-modellen (klinga.glb eller x09.glb), som svävar mjukt.
// Två bilder ovanpå varandra per skepp, utan och med motorlåga: lågan fladdrar genom att den övre tonas.
// Byter man skepp i menyn tonas det gamla ut medan det nya tonas in (och glider in från sidan). Skeppets namn står under det.

/** Bilderna och namnfärgen per skepp (valbara i startmenyn). */
/**
 * scale/dy: planets visade storlek och sänkning (procent av bildens höjd), så att båda planen får ungefär lika stor yta och inget går upp över rubriken.
 * Raptors bild är hög (planet sett uppifrån), Phantoms är bred, därför olika faktorer.
 */
const PLANES: Record<string, { still: string; flame?: string; glow: string; scale: number; dy: number }> = {
  klinga: { still: 'plan-start.webp', flame: 'plan-start-eld.webp', glow: '#c05cff', scale: 0.65, dy: 0 },
  jakt: { still: 'plan-start-jakt.png', flame: 'plan-start-jakt-eld.png', glow: '#4aa8ff', scale: 0.74, dy: 8 }, // Raptor (x09): bilden uppifrån och en blå eld bakom utblåsen
};
const SWITCH_MS = 420;

/** Planet som ett litet block med bredden `width`. ready löser när bilderna är avkodade och kan visas. setShip byter skepp med en övertoning. */
export function makeTitlePlane(width: number, first = 'klinga', names: Record<string, string> = {}, captionPx = 16): { el: HTMLDivElement; ready: Promise<void>; setShip: (id: string) => void } {
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'relative', width: `${width}px`, height: `${Math.round(width * 0.4)}px` });

  const layers = new Map<string, HTMLDivElement>();
  const decoded: Promise<unknown>[] = [];
  for (const [id, p] of Object.entries(PLANES)) {
    const layer = document.createElement('div');
    Object.assign(layer.style, { position: 'absolute', inset: '0', opacity: id === first ? '1' : '0' });
    const inner = document.createElement('div'); // skalan ligger här, så att övertoningen vid skeppsbyte (som styr lagrets egen transform) inte skriver över den
    Object.assign(inner.style, { position: 'absolute', inset: '0', transform: `translateY(${p.dy}%) scale(${p.scale})` });
    layer.appendChild(inner);
    const images = [p.still, p.flame].filter((n): n is string => !!n).map((name) => {
      const img = new Image();
      img.src = import.meta.env.BASE_URL + name;
      img.alt = '';
      Object.assign(img.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
      inner.appendChild(img);
      return img;
    });
    images[1]?.animate([{ opacity: 1 }, { opacity: 0.55 }, { opacity: 0.9 }, { opacity: 0.65 }, { opacity: 1 }], { duration: 260, iterations: Infinity });
    layers.set(id, layer);
    el.appendChild(layer);
    if (id === first) decoded.push(...images.map((i) => i.decode())); // bara det valda skeppets bilder måste vara klara när sidan visas
  }

  const caption = document.createElement('div');
  const showCaption = captionPx > 0; // 0 = inget namn i bilden (skeppsvalet visar namnet ovanför)
  Object.assign(caption.style, { position: 'absolute', left: '0', right: '0', bottom: '2%', textAlign: 'center', font: `bold ${captionPx}px monospace`, letterSpacing: '0.3em', paddingLeft: '0.3em', color: '#ffffff' });
  const paint = (id: string) => {
    caption.textContent = names[id] ?? id.toUpperCase();
    caption.style.textShadow = `0 0 8px ${PLANES[id]?.glow ?? '#9b3dff'}, 0 0 18px ${PLANES[id]?.glow ?? '#9b3dff'}`;
  };
  paint(first);
  if (showCaption) el.appendChild(caption);

  el.animate([{ transform: 'translateY(-6px) rotate(-0.6deg)' }, { transform: 'translateY(6px) rotate(0.6deg)' }],
    { duration: 2600, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  const ready = Promise.all(decoded).then(() => {}, () => {}); // även om en bild saknas ska sidan visas

  let current = first;
  const setShip = (id: string): void => {
    if (id === current || !layers.has(id)) return;
    const out = layers.get(current)!, inn = layers.get(id)!;
    current = id;
    out.animate([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-6%)' }], { duration: SWITCH_MS, fill: 'forwards', easing: 'ease-in' });
    inn.animate([{ opacity: 0, transform: 'translateX(6%)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: SWITCH_MS, fill: 'forwards', easing: 'ease-out' });
    if (!showCaption) return;
    caption.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SWITCH_MS / 2, fill: 'forwards' }).finished.then(() => {
      paint(id);
      caption.animate([{ opacity: 0 }, { opacity: 1 }], { duration: SWITCH_MS / 2, fill: 'forwards' });
    });
  };
  return { el, ready, setShip };
}
