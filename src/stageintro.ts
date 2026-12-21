// Banintro: stor text i mitten ("STAGE 1" och banans namn) med glöd i banans färg. Ren HTML/CSS-overlay.
// Texten tonar in, står en stund och tonar ut. Spelet går igång bakom; fienderna kommer när texten är borta (Game.holdIntro).

export interface StageInfo { name: string; text: string; glow: string; outer: string }

/** Namn och färger per bana: 1 lila/cyan, 2 orange/sand, 3 isblå, 4 röd/orange. */
export const STAGES: Record<number, StageInfo> = {
  1: { name: 'NEON CITY', text: '#ecd9ff', glow: '#b36bff', outer: '#27e0ff' },
  2: { name: 'SAHARA STORM', text: '#ffe9c4', glow: '#ff9a2e', outer: '#e8b866' },
  3: { name: 'FROZEN AURORA', text: '#e6f8ff', glow: '#5ec8ff', outer: '#2a7fff' },
  4: { name: 'INFERNO CORE', text: '#ffd2b8', glow: '#ff4a14', outer: '#ff9a1a' },
};

export const STAGE_FADE_IN = 0.6; // sekunder
export const STAGE_HOLD = 2; // så länge texten står still
export const STAGE_FADE_OUT = 0.6;
/** Hela introt: så länge hålls fienderna borta. */
export const STAGE_TOTAL = STAGE_FADE_IN + STAGE_HOLD + STAGE_FADE_OUT;

export const stageInfo = (level: number): StageInfo => STAGES[level] ?? STAGES[1];

let current: HTMLElement | null = null;

/** Visar banintrot för en bana. Ett pågående intro ersätts. */
export function showStageIntro(level: number, total = STAGE_TOTAL): void { // total: kortare varaktighet när kommandorösten är kortare (samma förhållande mellan inton, stillastående och utton)
  const info = stageInfo(level);
  current?.remove();
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', inset: '0', zIndex: '8', pointerEvents: 'none', display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center', gap: '1.2vmin', textAlign: 'center', opacity: '0', paddingBottom: '16vh', // 16vh extra nedtill flyttar texten upp ungefär 8 % av höjden
    font: 'bold 16px monospace', // samma teckensnitt som HUD:en (monospace, fetstil, brett teckenavstånd)
  });
  const stage = document.createElement('div');
  stage.textContent = `STAGE ${level}`;
  Object.assign(stage.style, {
    fontSize: 'clamp(40px, 11vmin, 130px)', letterSpacing: '0.22em', paddingLeft: '0.22em', color: info.text,
    textShadow: `0 0 10px ${info.glow}, 0 0 28px ${info.glow}, 0 0 60px ${info.outer}`,
  });
  const name = document.createElement('div');
  name.textContent = info.name;
  Object.assign(name.style, {
    fontSize: 'clamp(22px, 5.5vmin, 66px)', letterSpacing: '0.3em', paddingLeft: '0.3em', color: info.text,
    textShadow: `0 0 8px ${info.glow}, 0 0 22px ${info.glow}, 0 0 44px ${info.outer}`,
  });
  box.append(stage, name);
  document.body.append(box);
  current = box;
  const a = STAGE_FADE_IN / STAGE_TOTAL, b = (STAGE_FADE_IN + STAGE_HOLD) / STAGE_TOTAL;
  const anim = box.animate([{ opacity: 0, offset: 0 }, { opacity: 1, offset: a }, { opacity: 1, offset: b }, { opacity: 0, offset: 1 }], { duration: total * 1000, fill: 'forwards' });
  anim.onfinish = () => { box.remove(); if (current === box) current = null; };
}
