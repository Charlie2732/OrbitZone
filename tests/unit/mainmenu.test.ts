import { describe, it, expect } from 'vitest';
import menuRaw from '../../src/mainmenu.ts?raw';
const menuSource = menuRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''); // utan kommentarer
import titleSource from '../../src/titlescreen.ts?raw';
import shipSelectSource from '../../src/shipselect.ts?raw';
import mainSource from '../../src/main.ts?raw';

// Det finns ingen DOM i testmiljön, så huvudmenyn kontrolleras statiskt (struktur, koppling och prestandakrav). Den visuella och interaktiva delen provas manuellt.
describe('Huvudmeny (fas A)', () => {
  it('sju menyval i rätt ordning', () => {
    const labels = [...menuSource.matchAll(/label: '([A-Z ]+)'/g)].map((m) => m[1]);
    expect(labels).toEqual(['START GAME', 'SHIP SELECT', 'LEADERBOARDS', 'ALIEN ARCHIVES', 'OPTIONS', 'CREDITS', 'QUIT GAME']);
  });
  it('riktiga knappar, och bara START GAME och SHIP SELECT har egen funktion; övriga är tomma undersidor med väg tillbaka', () => {
    expect(menuSource).toMatch(/createElement\('button'\)/);
    expect(menuSource).toMatch(/case 'start': go\(actions\.start\)/); expect(menuSource).toMatch(/case 'ship': go\(actions\.shipSelect\)/);
    for (const k of ['archives']) expect(menuSource).toMatch(new RegExp("case '" + k + "': .*openPage[(]")); expect(menuSource).toMatch(/case 'options': openOptions[(][)]/); // OPTIONS är nu en riktig sida (grafikval)
    expect(menuSource).toMatch(/case 'leaders': openLeaders[(][)]/); expect(menuSource).toMatch(/case 'quit': openQuit[(][)]/); // D1: riktiga sidor (lokala rekord) och QUIT med besked
    expect(menuSource).toMatch(/'BACK'/);
  });
  it('prestandakrav: ingen 3D, inga intervall eller rAF-loopar, ingen shader; allt tas bort när spelet startar', () => {
    for (const bad of [/setInterval/, /three/i, /WebGL/i, /shader/i, /requestAnimationFrame\([^)]*requestAnimationFrame/]) expect(menuSource).not.toMatch(bad);
    expect(menuSource).toMatch(/destroy\(\)[^\n]*clearTimeout/); expect(menuSource).toMatch(/root\.remove\(\); style\.remove\(\)/);
    expect(titleSource).toMatch(/start: \(\) => \{[^}]*menu\?\.destroy\(\)[^}]*el\?\.remove\(\)/);
  });
  it('ingen PRESS START-skärm, window.close bara i QUIT GAME (med tydligt besked om webbläsaren vägrar), knapparna har sin stil (klass), och SHIP SELECT har BACK med städning', () => {
    expect(titleSource).not.toMatch(/PRESS START/); expect(menuSource.match(/window[.]close[(][)]/g)?.length).toBe(1); expect(menuSource).toMatch(/does not allow a game to close its own tab/);
    expect(menuSource).toMatch(/b\.className = 'pm-btn'/);
    expect(shipSelectSource).toMatch(/'BACK'/); expect(shipSelectSource).toMatch(/getAnimations\(\{ subtree: true \}\)/);
  });
  it('kopplad till mus, tangentbord och handkontroll', () => {
    expect(menuSource).toMatch(/pointerenter/); expect(menuSource).toMatch(/'click'/);
    expect(mainSource).toMatch(/titleStage\(\) === 'menu'/); expect(mainSource).toMatch(/menuMove\(-1\)/); expect(mainSource).toMatch(/menuActivate\(\)/); expect(mainSource).toMatch(/menuBack\(\)/);
    expect(mainSource).toMatch(/menuMove\(pad\.nav\)/);
  });
  it('bakgrund och logotyp finns som resurser, och referensbilden ligger inte i public (alltså inte i produktionsbygget)', () => {
    const files = Object.keys(import.meta.glob('../../public/menu/*')).map((f) => f.split('/').pop());
    expect(files).toContain('phantom-menu-background.png'); expect(files.some((f) => /reference/i.test(f ?? ''))).toBe(false);
  });
});
