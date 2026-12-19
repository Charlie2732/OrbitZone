import { describe, it, expect } from 'vitest';
import src from '../../src/shipselect.ts?raw';
import titleSource from '../../src/titlescreen.ts?raw';
import mainSource from '../../src/main.ts?raw';
import { shipSummary, shipFacts } from '../../src/shipinfo';
import { TUNING } from '../../src/tuning';

const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('Ship Select fas A: hangar', () => {
  it('sammanfattningen läser samma värden som SHIP DETAILS (tre förmågor per skepp, rätt namn)', () => {
    const p = shipSummary('klinga'), r = shipSummary('jakt');
    expect(p.items.map((i) => i.title)).toEqual(['OVERDRIVE', 'SHOCK WAVE', 'CLOAK']);
    expect(r.items.map((i) => i.title)).toEqual(['PIERCE', 'HOMING MISSILES', 'BREAK TURN']);
    expect(p.sub).toBe(''); expect(r.sub).toBe('STEALTH FIGHTER');
    expect(p.items[0].text).toContain(`${Number(TUNING.burstTime.toFixed(1))} s`);
    expect(p.items[1].text).toContain(`${Math.round(TUNING.bombRange)}-unit`);
    expect(r.items[1].text).toContain(`${Math.round(TUNING.missileCount)} missiles`);
    expect(shipFacts().klinga.story).toBeTruthy(); expect(shipFacts().jakt.rows.length).toBe(3);
  });
  it('SHIP DETAILS återanvänder de fullständiga korten (berättelse, Perfect Cloak/Break Turn, styrkor, begränsningar, vapen)', () => {
    expect(code).toMatch(/buildShipCards\(id\)/);
    expect(shipFacts().klinga.rows[2][2]).toMatch(/PERFECT CLOAK/); expect(shipFacts().jakt.rows[2][2]).toMatch(/PERFECT BREAK TURN/);
  });
  it('statisk WebP-hangar, ingen WebGL/three/shader, inga rAF-loopar, intervall eller fönsterlyssnare', () => {
    expect(code).toMatch(/phantom-ship-select[.]png/); expect(code).not.toMatch(/plan-start-p4/); expect(code).toMatch(/raptor-hangar\.webp/);
    expect(code).not.toMatch(/three|WebGL|shader|setInterval|window\.addEventListener/i);
    expect(code.match(/requestAnimationFrame/g)?.length).toBe(1); // bara för att starta övertoningen
  });
  it('destroy städar: timer, animationer, element och stil', () => {
    expect(code).toMatch(/clearTimeout\(timer\)/); expect(code).toMatch(/getAnimations\(\{ subtree: true \}\)/); expect(code).toMatch(/root\.remove\(\); style\.remove\(\)/);
  });
  it('valet är en förhandsvisning: bara SELECT SHIP bekräftar (onConfirm), BACK ändrar inget', () => {
    expect(code).toMatch(/if \(sel !== confirmed\) actions\.onConfirm\(sel\)/);
    expect(code).toMatch(/actions\.onBack\(false\)/);
    expect(titleSource).toMatch(/picker\.current = id; picker\.onPick\(id\)/);
    expect(titleSource).not.toMatch(/dismissTitle/);
  });
  it('mus, tangentbord och handkontroll är kopplade', () => {
    expect(mainSource).toMatch(/selectMove\(-1\)/); expect(mainSource).toMatch(/selectFocus\(1\)/); expect(mainSource).toMatch(/selectActivate\(\)/); expect(mainSource).toMatch(/selectBack\(\)/);
    expect(mainSource).toMatch(/selectMove\(pad\.side\)/); expect(mainSource).toMatch(/selectFocus\(pad\.nav\)/);
    expect(code).toMatch(/addEventListener\('click'/); expect(code).toMatch(/pointerenter/);
  });
  it('referensbilderna ligger inte i public/ (ingår inte i bygget)', () => {
    const files = Object.keys(import.meta.glob('../../public/menu/*'));
    expect(files.some((f) => /reference/i.test(f))).toBe(false);
    expect(files.some((f) => f.endsWith('phantom-ship-select.png'))).toBe(true); expect(files.some((f) => f.endsWith('raptor-hangar.webp'))).toBe(true);
  });
});
