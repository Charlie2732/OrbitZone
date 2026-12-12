// Öppningsbilden "DUTCH GAME STUDIOS presents": samma som i studions andra spel (DropZone, SwarmZone).
// Svart skärm med texten i studions egen pixelfont i 3 sekunder, tyst, sedan tonar spelet fram i 8 steg på 1 sekund.
// Under bilden står spelet still och tangenter eller tryck startar inget.

const INK = '#0d0b1a', AMBER = '#ffb030', MIST = '#c9c2e8'; // studions färger
export const INTRO = { splash: 3, fade: 1, fadeSteps: 8 };

/** Studions egen 5×7-pixelfont (från DropZone). Bara de bokstäver som studiotexten och startbilden behöver. */
const GLYPHS: Record<string, string> = {
  A: '.###. #...# #...# ##### #...# #...# #...#',
  B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.###. #...# #.... #.... #.... #...# .###.',
  D: '###.. #..#. #...# #...# #...# #..#. ###..',
  E: '##### #.... #.... ####. #.... #.... #####',
  F: '##### #.... #.... ####. #.... #.... #....',
  G: '.###. #...# #.... #.### #...# #...# .####',
  H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
  L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#',
  N: '#...# #...# ##..# #.#.# #..## #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.',
  P: '####. #...# #...# ####. #.... #.... #....',
  R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.#### #.... #.... .###. ....# ....# ####.',
  T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
  Z: '##### ....# ...#. ..#.. .#... #.... #####',
  ' ': '..... ..... ..... ..... ..... ..... .....',
};

export const pixelWidth = (value: string): number => (value.length ? value.length * 6 - 1 : 0);

/** En centrerad rad i pixelfonten. `size` är bredden på en fontpixel. */
export function pixelText(g: CanvasRenderingContext2D, value: string, cx: number, y: number, size: number, colour: string): void {
  const left = Math.round(cx - (pixelWidth(value) * size) / 2);
  g.fillStyle = colour;
  [...value.toUpperCase()].forEach((letter, i) => {
    const glyph = GLYPHS[letter];
    if (!glyph) return;
    glyph.split(' ').forEach((row, py) => [...row].forEach((dot, px) => {
      if (dot === '#') g.fillRect(left + (i * 6 + px) * size, y + py * size, size, size);
    }));
  });
}

let elapsed = 0;
let el: HTMLElement | null = null;
let finished = false;

/** Bygger bilden och lägger den över hela sidan. */
export function startIntro(): void {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '100', background: INK, imageRendering: 'pixelated' });
  document.body.appendChild(canvas);
  el = canvas;
  const w = (canvas.width = window.innerWidth);
  const h = (canvas.height = window.innerHeight);
  const g = canvas.getContext('2d')!;
  g.fillStyle = INK; g.fillRect(0, 0, w, h);
  // Pixelstorleken följer skärmens bredd, så texten ryms även på en smal telefon.
  const big = Math.max(2, Math.min(6, Math.floor(w / (pixelWidth('DUTCH GAME') + 6))));
  const small = Math.max(1, Math.floor(big / 2));
  const y = Math.round(h / 2);
  pixelText(g, 'DUTCH GAME', w / 2, y - 14 * big, big, AMBER);
  pixelText(g, 'STUDIOS', w / 2, y - 3 * big, big, AMBER);
  pixelText(g, 'presents', w / 2, y + 10 * big, small, MIST);
}

/** Anropas varje bildruta med bildtiden. Returnerar true så länge spelet ska stå still. */
export function updateIntro(dt: number): boolean {
  if (finished) return false;
  elapsed += dt;
  if (elapsed >= INTRO.splash + INTRO.fade) {
    finished = true;
    el?.remove();
    return false;
  }
  if (elapsed >= INTRO.splash && el) {
    // tonar ut i åtta steg
    const shown = Math.floor(((elapsed - INTRO.splash) / INTRO.fade) * INTRO.fadeSteps) / INTRO.fadeSteps;
    el.style.opacity = String(1 - shown);
  }
  return elapsed < INTRO.splash; // spelet börjar röra sig när bilden börjar tona ut
}

/** Sant medan bilden syns (även under toningen): då startar varken musik eller tangenter något. */
export const introVisible = (): boolean => !finished;
