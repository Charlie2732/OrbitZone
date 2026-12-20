import { describe, expect, it } from 'vitest';
import hudRaw from '../../src/hud.ts?raw';
import mainRaw from '../../src/main.ts?raw';
import musicRaw from '../../src/music.ts?raw';
import { Game, type Hooks } from '../../src/entities';

const src = hudRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const main = mainRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };

describe('Game Over och PLAY AGAIN (regression efter D3.7)', () => {
  it('panelen fördröjs 1,5 s, men poäng och rekord räknas direkt och panelen visas bara om spelet fortfarande är över', () => {
    expect(src).toMatch(/GAME_OVER_DELAY = 1500/);
    expect(src).toMatch(/const st = results\(false\);\s*window\.setTimeout\(\(\) => \{ if \(game\.state === 'over'\) showEnd\(/);
  });
  it('PLAY AGAIN går att trycka med mus (knappens click), tangentbord (Enter/mellanslag/piltangenter) och handkontroll (padMenu)', () => {
    expect(src).toMatch(/button\('PLAY AGAIN'/);
    expect(src).toMatch(/addEventListener\('click', onClick\)/);
    expect(src).toMatch(/window\.addEventListener\('keydown'[\s\S]*?'Enter'[\s\S]*?'Space'[\s\S]*?padMenu\(0, true\)/);
  });
  it('ingen omstart under fördröjningen eller direkt efter att panelen visats: tangent och handkontroll kräver synlig panel och 0,9 s', () => {
    expect(src).toMatch(/if \(end\.style\.display !== 'flex'\) return;/);
    expect(src).toMatch(/performance\.now\(\) - endShownAt > 900/);
  });
  it('PLAY AGAIN startar spelet direkt: flaggan sätts före omladdning och main.ts hoppar då över studiointro och huvudmeny, och förbrukar flaggan', () => {
    expect(src).toMatch(/sessionStorage\.setItem\('ps\.restart', '1'\)[\s\S]*?window\.location\.href/);
    expect(main).toMatch(/sessionStorage\.getItem\('ps\.restart'\)[\s\S]*?sessionStorage\.removeItem\('ps\.restart'\)/);
    expect(main).toMatch(/if \(restarting\) skipTitle\(\); else startIntro\(\);/);
    expect(main).toMatch(/restarting \? false : updateIntro\(dt\)/);
  });
  it('PLAY AGAIN startar om på plats utan sidomladdning när main.ts registrerat en omstart (modeller och renderingsresurser laddas inte om)', () => {
    expect(src).toMatch(/if \(restartHandler\) \{ end\.style\.display = 'none'; restartHandler\(\); return; \}/);
    expect(main).toMatch(/setRestartHandler\(restartRun\)/);
    expect(main).toMatch(/function restartRun\(\): void \{[\s\S]*?game\.startLevel\(game\.level\);/);
    const body = main.slice(main.indexOf('function restartRun'), main.indexOf('setRestartHandler(restartRun)'));
    expect(body).not.toMatch(/location|renderer\.setLevel|new Renderer/);
    expect(body).toMatch(/restartMusic\(\)/); // musiken börjar om från början (samma ljudelement, ingen ny instans)
    const fn = musicRaw.slice(musicRaw.indexOf('export function restartMusic'), musicRaw.indexOf('export function toggleMusic'));
    expect(fn).toMatch(/currentTime = 0/);
    expect(fn).not.toMatch(/new Audio|muted/);
  });
  it('nytt spel efter Game Over återställer liv, poäng, bana och förmågor', () => {
    const g = new Game(0, false); g.burst = true;
    g.startLevel(2); g.score = 5000; g.combo = 4; g.bombs = 0; g.weaponT = 8; g.burstT = 3; g.fills = 1; g.crystalPoints = 200;
    g.lives = 1; g.ship.cloak = true; g.ship.dodgeRest = 9;
    (g as unknown as { killShip(h: Hooks, a: boolean): void }).killShip(hooks, false);
    expect(g.state).toBe('over');
    g.startLevel(1);
    expect(g.state).toBe('play'); expect(g.level).toBe(1); expect(g.lives).toBeGreaterThanOrEqual(3);
    expect(g.score).toBe(0); expect(g.combo).toBe(1); expect(g.bombs).toBeGreaterThan(0);
    expect(g.weaponT).toBe(0); expect(g.burstT).toBe(0); expect(g.fills).toBe(0); expect(g.crystalPoints).toBe(0);
    expect(g.ship.alive).toBe(true); expect(g.ship.dodgeRest).toBe(0);
  });
});
