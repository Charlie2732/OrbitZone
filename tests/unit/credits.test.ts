import { describe, it, expect } from 'vitest';
import src from '../../src/credits.ts?raw';
import menuSrc from '../../src/mainmenu.ts?raw';
import { CREDIT_SECTIONS, EXTERNAL_CREDITS, LICENSES, CREDITS_CLOSING, CREDITS_COPYRIGHT, CREDITS_TITLE } from '../../src/credits';

describe('Credits fas A', () => {
  it('innehållet är exakt det angivna, i rätt ordning', () => {
    expect(CREDITS_TITLE).toBe('PHANTOM STRIKE');
    expect(CREDIT_SECTIONS.map((s) => [s.title, ...s.lines])).toEqual([
      ['DEVELOPED BY', 'Dutch Game Studios'], ['CREATOR & GAME DIRECTOR', 'Charlie Samuel'], ['GAME DESIGN & CREATIVE DIRECTION', 'Charlie Samuel'],
      ['GAME DEVELOPMENT', 'Dutch Game Studios'], ['ART DIRECTION & VISUAL DESIGN', 'Charlie Samuel'],
      ['DEVELOPMENT & CREATIVE TOOLS', 'Claude Code', 'ChatGPT', 'Meshy AI'], ['TECHNOLOGY', 'Three.js', 'TypeScript', 'Vite'],
      ['SPECIAL THANKS', 'To everyone who supports independent game development.'],
    ]);
    expect(CREDITS_CLOSING).toEqual(['Thank you for playing Phantom Strike.']);
    expect(CREDITS_COPYRIGHT).toBe('\u00A9 2026 Dutch Game Studios');
  });
  it('platser för externa skapare och licenser finns men är tomma (inga påhittade uppgifter)', () => {
    expect(EXTERNAL_CREDITS).toEqual([]); expect(LICENSES).toEqual([]);
  });
  it('bara CSS-rullning: inga timers, rAF-loopar, 3D eller fönsterlyssnare; reduced-motion respekteras', () => {
    const code = (src + menuSrc).replace(/\/\*[\s\S]*?\*\//g, (m) => (m.includes('@') || m.includes('{') ? m : '')).replace(/^\s*\/\/.*$/gm, '');
    expect(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/Three\.js/g, '')).not.toMatch(/setInterval|setTimeout|requestAnimationFrame|three|WebGL/i);
    expect(menuSrc).toMatch(/animation:pm-roll 50s linear/);
    expect(menuSrc).toMatch(/prefers-reduced-motion:reduce\)\{\.pm-roll\{animation:none/);
    expect(code).toMatch(/case 'credits': openCredits\(\)/);
  });
});
