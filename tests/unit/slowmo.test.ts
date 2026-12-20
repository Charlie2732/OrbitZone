import { describe, expect, it } from 'vitest';
import { Game, type Hooks, type Input } from '../../src/entities';

const hooks: Hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
const still = (): Input => ({ moveX: 0, moveY: 0, fire: false });

/** Ett skott rakt mot planet, `away` enheter bort i 60 enheter/s, och du väjer direkt. */
function dodge(g: Game, away: number): void {
  g.ship.dodgeRest = 0; g.ship.dodgeLeft = 0;
  for (const b of g.enemyBullets) b.alive = false;
  Object.assign(g.enemyBullets[0], { alive: true, kind: 'spjut', theta: g.ship.theta + away / 48, y: g.ship.y, velTheta: -60 / 48, velY: 0, life: 3, age: 0 });
  g.update(1 / 120, { ...still(), dodge: true }, hooks);
}

describe('slow motion vid väjning', () => {
  it('kommer när skottet nästan är framme, inte när det är långt borta', () => {
    const g = new Game(0, false);
    dodge(g, 30);
    expect(g.ship.saves).toBe(0);
    dodge(g, 10);
    expect(g.ship.saves).toBe(1);
  });

  it('kommer inte igen förrän vilan är över', () => {
    const g = new Game(0, false);
    dodge(g, 10);
    dodge(g, 10);
    expect(g.ship.saves).toBe(1);
    g.ship.slowRest = 0;
    dodge(g, 10);
    expect(g.ship.saves).toBe(2);
  });

  it('dina skott går i full fart när allt annat är segt', () => {
    const g = new Game(0, false);
    g.timeScale = 0.1;
    g.update(0.1 / 120, { ...still(), fire: true }, hooks);
    const b = g.bullets.find((x) => x.alive)!;
    const before = b.theta;
    g.update(0.1 / 120, still(), hooks);
    expect(b.theta - before).toBeCloseTo(b.velTheta / 120, 6);
  });
});

describe('Perfect Cloak: tajmning vid aktiveringen (D3.5)', () => {
  const phantom = (): Game => { const g = new Game(0, false); g.burst = true; return g; };
  const bullet = (g: Game, away: number): void => {
    for (const b of g.enemyBullets) b.alive = false;
    Object.assign(g.enemyBullets[0], { alive: true, kind: 'spjut', theta: g.ship.theta + away / 48, y: g.ship.y, velTheta: -60 / 48, velY: 0, life: 3, age: 0 });
  };
  const activate = (g: Game): void => { g.ship.dodgeRest = 0; g.ship.dodgeLeft = 0; g.update(1 / 120, { ...still(), dodge: true }, hooks); };

  it('aktivering i sista ögonblicket (skottet inom 0,3 s) ger Perfect Cloak, slow motion och POWER', () => {
    const g = phantom(); g.crystalPoints = 0;
    bullet(g, 10); activate(g);
    expect(g.ship.dodgeLeft).toBeGreaterThan(0);
    expect(g.ship.saves).toBe(1); expect(g.ship.slowRest).toBeGreaterThan(19); expect(g.crystalPoints).toBe(25);
  });

  it('tidig aktivering ger vanlig Cloak, och ingen Perfect Cloak senare under osynligheten', () => {
    const g = phantom(); g.crystalPoints = 0;
    bullet(g, 40); activate(g); // skottet är för långt bort vid aktiveringen
    expect(g.ship.saves).toBe(0);
    for (let i = 0; i < 360; i++) g.update(1 / 120, still(), hooks); // 3 s: skottet passerar rakt genom det osynliga skeppet
    expect(g.ship.dodgeLeft).toBeGreaterThan(0); // fortfarande osynlig
    expect(g.ship.saves).toBe(0); expect(g.ship.slowRest).toBe(0); expect(g.crystalPoints).toBe(0);
  });

  it('en ny skottsvärm som kommer nära under osynligheten ger ingen Perfect Cloak', () => {
    const g = phantom();
    activate(g);
    for (let i = 0; i < 60; i++) { if (i % 20 === 0) bullet(g, 8); g.update(1 / 120, still(), hooks); }
    expect(g.ship.saves).toBe(0);
  });

  it('vilotiden (20 s) respekteras: en andra korrekt aktivering inom vilan ger ingen ny Perfect Cloak', () => {
    const g = phantom();
    bullet(g, 10); activate(g); expect(g.ship.saves).toBe(1);
    bullet(g, 10); activate(g); expect(g.ship.saves).toBe(1);
    g.ship.slowRest = 0;
    bullet(g, 10); activate(g); expect(g.ship.saves).toBe(2);
  });
});
