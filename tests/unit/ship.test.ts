import { describe, it, expect, beforeEach } from 'vitest';
import { Ship, stepShip, Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING, TUNING_DEFS } from '../../src/tuning';
import { RADIUS } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false };
const hooks = (): Hooks & { shots: number; kills: number; deaths: number; enemyShots: number } => {
  const h = { shots: 0, kills: 0, deaths: 0, enemyShots: 0, shot() { h.shots++; }, enemyShot() { h.enemyShots++; }, enemyKilled() { h.kills++; }, shipKilled() { h.deaths++; } };
  return h;
};
beforeEach(resetTuning);

describe('skeppets tröghet', () => {
  it('accelererar gradvis', () => {
    const s = new Ship();
    stepShip(s, { ...none, moveX: 1 }, 1 / 120);
    expect(s.velTheta).toBeGreaterThan(0);
    expect(s.velTheta).toBeLessThan((TUNING.shipSpeedAngular / RADIUS) * 0.1);
  });
  it('glider vidare efter släppt styrning', () => {
    const s = new Ship();
    for (let i = 0; i < 240; i++) stepShip(s, { ...none, moveX: 1 }, 1 / 120);
    const v = s.velTheta;
    for (let i = 0; i < 12; i++) stepShip(s, none, 1 / 120);
    expect(s.velTheta).toBeGreaterThan(0);
    expect(s.velTheta).toBeLessThan(v);
    expect(s.velTheta).toBeGreaterThan(v * 0.5);
  });
  it('tål ytterlägen i alla justerbara värden', () => {
    for (const edge of ['min', 'max'] as const) {
      for (const d of TUNING_DEFS) TUNING[d.key] = d[edge];
      const g = new Game(50, false);
      for (let i = 0; i < 600; i++) g.update(1 / 120, { moveX: 1, moveY: 1, fire: true }, hooks());
      expect(Number.isFinite(g.ship.theta)).toBe(true);
      expect(Number.isFinite(g.ship.y)).toBe(true);
    }
  });
});

describe('spel', () => {
  it('skott avfyras i färdriktningen och kontinuerligt', () => {
    const g = new Game(0, false), h = hooks();
    for (let i = 0; i < 120; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: true }, h);
    expect(h.shots).toBeGreaterThanOrEqual(Math.floor(TUNING.fireRate) - 1);
    expect(g.bullets.some((b) => b.alive && b.velTheta > 0)).toBe(true);
  });
  it('skott förstör en fiende framför skeppet', () => {
    const g = new Game(1, false), h = hooks();
    const e = g.enemies[0];
    e.theta = 0.3; e.y = g.ship.y; e.speedMul = 0;
    TUNING.enemySpeed = 0;
    for (let i = 0; i < 120 && h.kills === 0; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: true }, h);
    expect(h.kills).toBe(1);
  });
  it('fiende som kolliderar förstör skeppet, ?ododlig skonar det', () => {
    for (const invincible of [false, true]) {
      const g = new Game(1, invincible), h = hooks();
      g.ship.shield = 0;
      const e = g.enemies[0];
      e.theta = g.ship.theta; e.y = g.ship.y;
      g.update(1 / 120, none, h);
      expect(h.deaths).toBe(invincible ? 0 : 1);
      expect(g.ship.alive).toBe(invincible);
    }
  });
  it('går att flyga över sömmen utan att skott eller fiender försvinner', () => {
    const g = new Game(0, false), h = hooks();
    g.ship.theta = Math.PI - 0.01;
    g.enemies[0].alive = true; g.enemies[0].theta = -Math.PI + 0.2; g.enemies[0].y = g.ship.y; TUNING.enemySpeed = 0;
    for (let i = 0; i < 200 && h.kills === 0; i++) g.update(1 / 120, { moveX: 1, moveY: 0, fire: true }, h);
    expect(h.kills).toBeGreaterThan(0);
  });
});

describe('krock med husen', () => {
  it('skeppet exploderar om det flyger för lågt, även under skyddet', () => {
    const g = new Game(0, false), h = hooks();
    g.ship.shield = 7;
    for (let i = 0; i < 600 && g.ship.alive; i++) g.update(1 / 120, { moveX: 0, moveY: -1, fire: false }, h);
    expect(g.ship.alive).toBe(false);
    expect(h.deaths).toBe(1);
  });
  it('?ododlig studsar upp i stället för att explodera', () => {
    const g = new Game(0, true), h = hooks();
    for (let i = 0; i < 600; i++) g.update(1 / 120, { moveX: 0, moveY: -1, fire: false }, h);
    expect(g.ship.alive).toBe(true);
    expect(h.deaths).toBe(0);
  });
  it('går att flyga strax ovanför husen', () => {
    const g = new Game(0, false), h = hooks();
    for (let i = 0; i < 120; i++) g.update(1 / 120, { moveX: 0, moveY: i < 60 ? -1 : 1, fire: false }, h);
    expect(g.ship.alive).toBe(true);
  });
});

describe('skjuta oberoende av flygriktning (som Resogun)', () => {
  it('skeppet kan flyga höger och skjuta vänster, och vänder sig åt skjutriktningen', () => {
    const g = new Game(0, false), h = hooks();
    for (let i = 0; i < 60; i++) g.update(1 / 120, { moveX: 1, moveY: 0, fire: true, fireDir: -1 }, h);
    expect(g.ship.velTheta).toBeGreaterThan(0);
    expect(g.ship.facing).toBe(-1);
    const live = g.bullets.filter((b) => b.alive);
    expect(live.length).toBeGreaterThan(0);
    expect(live.every((b) => b.velTheta < 0)).toBe(true);
  });
  it('utan fireDir skjuts det dit skeppet flyger (mellanslag)', () => {
    const g = new Game(0, false), h = hooks();
    for (let i = 0; i < 60; i++) g.update(1 / 120, { moveX: -1, moveY: 0, fire: true }, h);
    expect(g.ship.facing).toBe(-1);
    expect(g.bullets.filter((b) => b.alive).every((b) => b.velTheta < 0)).toBe(true);
  });
  it('byter skjutriktning direkt', () => {
    const g = new Game(0, false), h = hooks();
    g.update(1 / 120, { moveX: 0, moveY: 0, fire: true, fireDir: 1 }, h);
    expect(g.ship.facing).toBe(1);
    g.update(1 / 120, { moveX: 0, moveY: 0, fire: true, fireDir: -1 }, h);
    expect(g.ship.facing).toBe(-1);
  });
});

describe('skeppet rullar när man flyger upp och ner', () => {
  it('nosen lutar inte som standard, bara vingarna rullar', () => {
    const s = new Ship();
    s.y = 12;
    for (let i = 0; i < 60; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.pitch).toBe(0);
    expect(s.roll).toBeGreaterThan(0.4);
  });
  it('med lutning på går nosen upp med W, ner med S, och tillbaka direkt när man släpper', () => {
    TUNING.shipPitch = 18;
    const s = new Ship();
    s.y = 12;
    for (let i = 0; i < 30; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.pitch).toBeGreaterThan(0.2);
    expect(s.roll).toBeGreaterThan(0.4);
    for (let i = 0; i < 30; i++) stepShip(s, { moveX: 0, moveY: -1, fire: false }, 1 / 120);
    expect(s.pitch).toBeLessThan(-0.2);
    expect(s.roll).toBeLessThan(-0.4);
    for (let i = 0; i < 40; i++) stepShip(s, none, 1 / 120);
    expect(Math.abs(s.pitch)).toBeLessThan(0.02);
    expect(Math.abs(s.roll)).toBeLessThan(0.02);
  });
  it('rullningen följer tangenten även när skeppet står mot taket och inte rör sig', () => {
    const s = new Ship();
    s.y = 100; // utanför banan, klampas till taket
    for (let i = 0; i < 200; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.velY).toBe(0);
    expect(s.roll).toBeGreaterThan(0.4);
  });
  it('går att stänga av med reglagen', () => {
    TUNING.shipPitch = 0; TUNING.shipBank = 0;
    const s = new Ship();
    for (let i = 0; i < 60; i++) stepShip(s, { moveX: 0, moveY: 1, fire: false }, 1 / 120);
    expect(s.pitch).toBe(0); expect(s.roll).toBe(0);
  });
});

describe('fiendeskott (spec 002)', () => {
  /** Hunter på bana 1 skjuter bara Predator Lance via hjärnan (laddning i Commit, avfyring efter förvarningen). Fienden hålls på plats bakom spelaren (enemySpeed = 0) och anfallet tvingas fram: Shadow med fullt tålamod, så att hjärnan väljer Commit. */
  const forceLance = (g: Game, h: Hooks, secs: number, stopOnShot = true) => {
    const e = g.enemies[0];
    for (let i = 0; i < secs * 120 && !(stopOnShot && (h as unknown as { enemyShots: number }).enemyShots > 0); i++) {
      const hb = e.hb; if (hb && hb.state !== 2 && hb.state !== 3 && hb.lState === 0) { hb.state = 1; hb.stateT = hb.shadowT - 2; hb.wait = 20; hb.n = 15; hb.lReady = 0; }
      g.update(1 / 120, none, h);
    }
  };
  const place = (g: Game, kind: 'skold' | 'spets' | 'tvilling' | 'fat', dx: number, dy: number) => {
    TUNING.enemySpeed = 0; // fienden står kvar där vi la den
    const e = g.enemies[0];
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    e.kind = kind; e.theta = dx / RADIUS; e.y = g.ship.y + dy;
    e.velTheta = 0; e.velY = 0; e.fireTimer = 0;
    e.dir = dx > 0 ? -1 : 1; // trianglar flyger mot spelaren, och skjuter bara rakt fram
    return e;
  };
  const run = (g: Game, h: Hooks, secs: number) => { for (let i = 0; i < secs * 120; i++) g.update(1 / 120, none, h); };

  it('varje typ skjuter sitt eget vapen', () => {
    const counts = { skold: 3, spets: 1, tvilling: 1, fat: 1 }; // spets är en triangel: ett riktat skott rakt fram
    for (const kind of ['skold', 'spets', 'tvilling', 'fat'] as const) {
      const g = new Game(1, true), h = hooks();
      place(g, kind, kind === 'fat' ? -26 : kind === 'tvilling' ? 25 : 10, kind === 'fat' ? 4 : 0);
      if (kind === 'tvilling') { // Gemini på bana 1 skjuter bara Cryo Pulse (från Hold, efter en förvarning); hållet tvingas och personligheten är fast
        const e = g.enemies[0]; TUNING.enemyDodge = 0; e.phase = 2.3; g.update(1 / 120, none, h);
        for (let i = 0; i < 6 * 120 && h.enemyShots === 0; i++) { const b = e.gb!; if (b.cState === 0) { b.state = 2; b.stateT = 0; b.cReady = 0; } g.update(1 / 120, none, h); }
        expect(g.enemyBullets.some((x) => x.alive && x.kind === 'cryo')).toBe(true);
      } else if (kind === 'spets') { // Rapid Plasma Burst avfyras bara under Strike (fienden står stilla i detta test, så anfallet tvingas): fast personlighet, spelaren framför nosen
        const e = g.enemies[0]; TUNING.enemyDodge = 0; e.phase = 2.3; g.update(1 / 120, none, h); e.theta = 37 / RADIUS; e.dir = -1;
        for (let i = 0; i < 4 * 120 && h.enemyShots === 0; i++) { e.ib!.state = 2; e.ib!.stateT = 5; e.ib!.sx = -1; g.update(1 / 120, none, h); }
      } else if (kind === 'skold') { for (let i = 0; i < 40 * 120 && h.enemyShots === 0; i++) g.update(1 / 120, none, h); } // Enforcer (bana 1) laddar sin Heavy Plasma Bolt först (0,7–0,9 s) och skjuter när hjärnan är i anfallsläge
      else { TUNING.enemyDodge = 0; g.enemies[0].phase = 2.3; g.update(1 / 120, none, h); forceLance(g, h, 8); expect(g.enemyBullets.some((x) => x.alive && x.kind === 'lans'), 'Predator Lance').toBe(true); } // Hunter (bana 1): bara Predator Lance
      expect(h.enemyShots, kind).toBeGreaterThan(0);
      expect(g.enemyBullets.filter((b) => b.alive).length, kind).toBeGreaterThanOrEqual(counts[kind] === 3 ? 1 : counts[kind]);
      if (kind === 'fat') expect(g.enemyBullets.some((b) => b.alive && b.kind === 'drop'), 'inget gammalt droppskott').toBe(false);
    }
  });
  it('skjuter inte när spelaren är utom räckhåll', () => {
    const g = new Game(1, true), h = hooks();
    place(g, 'skold', 60, 0);
    run(g, h, 2);
    expect(h.enemyShots).toBe(0);
  });
  it('Hunter på bana 1 släpper aldrig det gamla droppskottet (en kristallvaktande Hunter behåller det: ej automatiskt testat, spelet nollställer en påhittad vakt)', () => {
    const g = new Game(1, true), h = hooks();
    place(g, 'fat', -26, 4); g.enemies[0].phase = 2.3; TUNING.enemyDodge = 0; g.update(1 / 120, none, h);
    forceLance(g, h, 6, false);
    expect(g.enemyBullets.some((b) => b.kind === 'drop' && b.alive)).toBe(false);
  });
  it('ett skott som träffar förstör skeppet, men inte en oförstörbar spelare', () => {
    for (const invincible of [false, true]) {
      const g = new Game(0, invincible), h = hooks();
      g.ship.shield = 0;
      const b = g.enemyBullets[0];
      b.alive = true; b.kind = 'klot'; b.theta = g.ship.theta; b.y = g.ship.y; b.velTheta = 0; b.velY = 0; b.life = 2;
      g.update(1 / 120, none, h);
      expect(h.deaths).toBe(invincible ? 0 : 1);
      expect(b.alive).toBe(false);
    }
  });
  it('skeppet är oskadbart en stund efter att det dykt upp, sedan inte', () => {
    const g = new Game(0, false), h = hooks();
    expect(g.ship.shield).toBe(0); // ingen sköld vid start
    g.reset(7); // som när man dykt upp igen efter att ha dött
    const b = g.enemyBullets[0];
    b.alive = true; b.kind = 'klot'; b.theta = g.ship.theta; b.y = g.ship.y; b.velTheta = 0; b.velY = 0; b.life = 9;
    g.update(1 / 120, none, h);
    expect(h.deaths).toBe(0); // skyddet tog emot
    for (let i = 0; i < 120 * 7.2; i++) g.update(1 / 120, none, h); // skyddet tar slut
    expect(g.ship.shield).toBeLessThanOrEqual(0);
    b.alive = true; b.theta = g.ship.theta; b.y = g.ship.y; b.life = 9;
    g.update(1 / 120, none, h);
    expect(h.deaths).toBe(1);
  });
  it('skotten försvinner av sig själva', () => {
    const g = new Game(0, true), h = hooks();
    const b = g.enemyBullets[0];
    b.alive = true; b.kind = 'lang'; b.theta = 1; b.y = 8; b.velTheta = 0.1; b.velY = 0; b.life = 0.05;
    run(g, h, 0.2);
    expect(b.alive).toBe(false);
  });
  it('takten följer reglaget', () => {
    TUNING.enemyFireInterval = 0.4;
    const fast = new Game(1, true), hf = hooks(); fast.startLevel(2);
    place(fast, 'skold', 10, 0); run(fast, hf, 4); // bana 2: sköldskytten använder det gamla vapnet och reglaget
    TUNING.enemyFireInterval = 8;
    const slow = new Game(1, true), hs = hooks(); slow.startLevel(2);
    place(slow, 'skold', 10, 0); run(slow, hs, 4);
    expect(hf.enemyShots).toBeGreaterThan(hs.enemyShots + 3);
  });
});

describe('entrén', () => {
  it('planet varken skjuter eller skadas medan det swishar in, sedan som vanligt', () => {
    const g = new Game(0, false), h = hooks();
    g.ship.arrive = 1.2;
    const b = g.enemyBullets[0];
    b.alive = true; b.theta = g.ship.theta; b.y = g.ship.y; b.velTheta = 0; b.velY = 0; b.life = 9;
    g.update(1 / 120, { moveX: 0, moveY: 0, fire: true }, h);
    expect(h.shots).toBe(0);
    expect(g.ship.alive).toBe(true);
    b.alive = false;
    for (let i = 0; i < 180; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: true }, h);
    expect(h.shots).toBeGreaterThan(0);
  });
});

describe('vändningen', () => {
  it('elden väntar tills nosen kommit runt', () => {
    const g = new Game(0, true), h = hooks();
    const left = { moveX: -1, moveY: 0, fire: true };
    for (let i = 0; i < 30; i++) g.update(1 / 120, left, h);
    expect(h.shots).toBe(0);
    for (let i = 0; i < 60; i++) g.update(1 / 120, left, h);
    expect(h.shots).toBeGreaterThan(0);
  });
});
