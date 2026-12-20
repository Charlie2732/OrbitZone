import { describe, it, expect } from 'vitest';
import dossierSrc from '../../src/phantomdossier.ts?raw';
import src from '../../src/shipselect.ts?raw';
import titleSource from '../../src/titlescreen.ts?raw';
import mainSource from '../../src/main.ts?raw';
import { shipSummary, shipFacts } from '../../src/shipinfo';
import { TUNING } from '../../src/tuning';

const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('Ship Select fas A: hangar', () => {
  it('sammanfattningen läser samma värden som SHIP DETAILS (tre förmågor per skepp, rätt namn)', () => {
    const p = shipSummary('klinga'), r = shipSummary('jakt');
    expect(p.items.map((i) => i.title)).toEqual(['OVERDRIVE', 'SHOCK WAVE', 'STEALTH MODE']);
    expect(r.items.map((i) => i.title)).toEqual(['PIERCE', 'HOMING MISSILES', 'BREAK TURN']);
    expect(p.sub).toBe(''); expect(r.sub).toBe('STEALTH FIGHTER');
    expect(p.items[0].text).toContain(`${Number(TUNING.burstTime.toFixed(1))} s`);
    expect(p.items[1].text).toContain(`${Math.round(TUNING.bombRange)}-unit`);
    expect(r.items[1].text).toContain(`${Math.round(TUNING.missileCount)} missiles`);
    expect(shipFacts().klinga.story).toBeTruthy(); expect(shipFacts().jakt.rows.length).toBe(3);
  });
  it('SHIP DETAILS återanvänder de fullständiga korten (berättelse, Perfect Cloak/Break Turn, styrkor, begränsningar, vapen)', () => {
    expect(code).toMatch(/buildShipCards\(id\)/);
    expect(shipFacts().klinga.rows[2][2]).toMatch(/PERFECT STEALTH/); expect(shipFacts().jakt.rows[2][2]).toMatch(/PERFECT BREAK TURN/);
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

describe('Phantom dossier (D3.2)', () => {
  it('berättelsen återges ord för ord', async () => {
    const { PROJECT_PHANTOM_STORY, PROJECT_PHANTOM_MOTTO, PROJECT_PHANTOM_TITLE, PHANTOM_TAGLINE } = await import('../../src/phantomdossier');
    expect(PROJECT_PHANTOM_TITLE).toBe('PROJECT PHANTOM'); expect(PROJECT_PHANTOM_MOTTO).toBe('BUILT BY HUMANITY. POWERED BY THE ENEMY.');
    expect(PROJECT_PHANTOM_STORY.join('\n')).toBe([
      "When an unknown alien fleet invaded Earth, humanity's conventional military forces were overwhelmed by technology that defied the known laws of physics.",
      'By studying recovered alien spacecraft and reverse engineering their technology, military scientists launched Project Phantom, a classified development program dedicated to creating a new generation of combat aircraft.',
      'The result was Phantom, an experimental strike fighter combining advanced human military engineering with extraterrestrial technology.',
      'Powered by twin gravity cores, Phantom possesses exceptional maneuverability, allowing it to perform movements impossible for conventional aircraft.',
      "Its advanced plasma weaponry delivers concentrated energy projectiles, while its Cloak system allows the fighter to temporarily evade enemy detection. The Overdrive system pushes its energy output beyond normal operational limits, dramatically increasing firepower. Phantom is also equipped with Shock Wave bombs designed to destroy surrounding enemies and neutralize incoming projectiles.",
      "With Earth's defenses facing collapse, Phantom was deployed into active combat before its technology was fully understood.",
      "Humanity would fight the invasion with the enemy's own technology.",
    ].join('\n'));
    expect(PHANTOM_TAGLINE).toBe('An experimental strike fighter combining advanced human military engineering with extraterrestrial technology.');
  });
  it('fyra flikar, Project Phantom först, och Phantom använder dossiern i SHIP DETAILS', async () => {
    const { DOSSIER_TABS } = await import('../../src/phantomdossier');
    expect([...DOSSIER_TABS]).toEqual(['PROJECT PHANTOM', 'TECHNOLOGY', 'WEAPONS & ABILITIES', 'SPECIFICATIONS']);
    expect(code).toMatch(/buildPhantomDossier\(\)/); expect(dossierSrc.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')).not.toMatch(/from 'three'|WebGL|shader|setInterval|requestAnimationFrame/i);
  });
});
