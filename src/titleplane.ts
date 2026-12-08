// Ditt plan på startsidan: en stillbild tagen ur 3D-modellen (klinga.glb), som svävar mjukt.
// Två bilder ovanpå varandra, utan och med motorlåga: lågan fladdrar genom att den övre tonas.

/** Planet som ett litet block med bredden `width`. ready löser när bilderna är avkodade och kan visas. */
export function makeTitlePlane(width: number): { el: HTMLDivElement; ready: Promise<void> } {
  const el = document.createElement('div');
  Object.assign(el.style, { position: 'relative', width: `${width}px`, height: `${Math.round(width * 0.4)}px` });
  const images = ['plan-start.webp', 'plan-start-eld.webp'].map((name) => {
    const img = new Image();
    img.src = import.meta.env.BASE_URL + name;
    img.alt = '';
    Object.assign(img.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
    el.appendChild(img);
    return img;
  });
  images[1].animate([{ opacity: 1 }, { opacity: 0.55 }, { opacity: 0.9 }, { opacity: 0.65 }, { opacity: 1 }], { duration: 260, iterations: Infinity });
  el.animate([{ transform: 'translateY(-6px) rotate(-0.6deg)' }, { transform: 'translateY(6px) rotate(0.6deg)' }],
    { duration: 2600, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
  const ready = Promise.all(images.map((i) => i.decode())).then(() => {}, () => {}); // även om en bild saknas ska sidan visas
  return { el, ready };
}
