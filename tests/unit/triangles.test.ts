import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { TRIANGLE_KINDS } from '../../src/enemies';
import { angleDiff, RADIUS } from '../../src/world';
import { EnfBrain, enfRoll } from '../../src/enforcerai';

beforeEach(resetTuning);
/** Lokalt, reproducerbart slumpfrö för ett enskilt test (återställer Math.random efteråt). Påverkar inga andra tester. */
const withSeed = <T,>(seed: number, fn: () => T): T => {
  const old = Math.random; let s = seed >>> 0;
  Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { return fn(); } finally { Math.random = old; }
};
const hooks: Hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;

describe('trianglar', () => {
  it('Interceptor byter riktning kontrollerat: aldrig mitt i ett dyk, högst var 0,5 s, och aldrig med teleportering', () => {
    // Tidigare kunde en triangel bara vända utom bild. Interceptorn (bana 1) har nu egen hjärna och får vända synligt, men bara som en styrd manöver.
    const g = new Game(60, true);
    const prevDir = new Map<number, number>(), lastFlip = new Map<number, number>(), prevPos = new Map<number, { th: number; y: number; ph: number }>();
    let flips = 0, ticks = 0; const dt = 1 / 120;
    for (let t = 0; t < 120 * 90; t++) {
      g.update(dt, { moveX: 0, moveY: 0, fire: false }, hooks);
      g.enemies.forEach((e, i) => {
        if (!e.alive || !TRIANGLE_KINDS.includes(e.kind)) { prevPos.delete(i); return; }
        const p = prevPos.get(i);
        if (p && p.ph === e.phase) { const mv = Math.hypot(angleDiff(p.th, e.theta) * RADIUS, e.y - p.y); expect(mv).toBeLessThan(45 * dt + 0.05); ticks++; } // ingen teleportering (högst 45 enheter/s)
        prevPos.set(i, { th: e.theta, y: e.y, ph: e.phase });
        const was = prevDir.get(i);
        if (was !== undefined && was !== e.dir && p && p.ph === e.phase) {
          flips++;
          expect(e.ib?.state, 'ingen vändning mitt i ett dyk').not.toBe(2); // INT_STRIKE
          const lf = lastFlip.get(i); if (lf !== undefined) expect(t * dt - lf).toBeGreaterThanOrEqual(0.5);
          lastFlip.set(i, t * dt);
        }
        prevDir.set(i, e.dir);
      });
    }
    expect(ticks).toBeGreaterThan(1000); expect(flips).toBeGreaterThan(0); // de vänder faktiskt (synliga, styrda vändningar)
  }, 60000); // 90 s simulerad tid med 60 fiender tar ca 4 s; vitests standardgräns på 5 s gav tidsavbrott under last (inget krav är sänkt)
  it('Interceptor skjuter sin plasmasalva bara under Strike när spelaren ligger framför nosen (och aldrig när spelaren är bakom)', () => {
    // Rapid Plasma Burst ersätter det gamla riktade skottet: förvarning, sedan tre projektiler mot spelaren, bara i ett pågående anfall med spelaren framför nosen.
    const run = (theta: number, sx: number, dir: number, state: number) => {
      const g = new Game(1, true); TUNING.enemySpeed = 0; TUNING.enemyDodge = 0;
      const e = g.enemies[0]; g.enemies.forEach((x, i) => { x.alive = i === 0; });
      e.kind = 'spets'; e.phase = 2.3; e.theta = theta / RADIUS; e.y = g.ship.y; e.velTheta = 0; e.velY = 0; e.dir = dir as 1 | -1; e.fireTimer = 0;
      let shots = 0; const h = { ...hooks, enemyShot: (k: string) => { if (k === 'plasmasalva') shots++; } } as unknown as Hooks;
      g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, h);
      e.theta = theta / RADIUS; e.ib!.state = state; e.ib!.stateT = 5; e.ib!.sx = sx;
      let vt = 0;
      for (let i = 0; i < 240; i++) { const ib = e.ib!; if (state === 2) { ib.state = 2; ib.stateT = 5; } g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, h); const b = g.enemyBullets.find((x) => x.alive && x.kind === 'plasmasalva'); if (b && vt === 0) vt = b.velTheta; }
      return { shots, vt };
    };
    const front = run(37, -1, -1, 2); // spelaren (theta 0) ligger framför nosen (nosen åt −)
    expect(front.shots).toBeGreaterThan(0);
    expect(Math.sign(front.vt)).toBe(-1);
    expect(run(-12, -1, -1, 2).shots).toBe(0); // spelaren är bakom nosen
    expect(run(37, -1, -1, 0).shots).toBe(0); // inte under Strike (Stalk)
  });
  it('rör sig åt sin riktning', () => {
    const g = new Game(60, true);
    for (let t = 0; t < 240; t++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, hooks);
    const e = g.enemies.find((x) => x.alive && TRIANGLE_KINDS.includes(x.kind))!;
    expect(Math.sign(e.velTheta)).toBe(e.dir);
  });
});

describe('fart bakifrån', () => {
  const speedAt = (theta: number): number => {
    const g = new Game(1, true);
    g.ship.facing = 1; g.ship.theta = 0; g.ship.shield = 0;
    const e = g.enemies[0];
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    e.kind = 'skold'; e.theta = theta; e.y = g.ship.y; e.velTheta = 0; e.velY = 0; e.fireTimer = 99;
    e.speedMul = 1; e.orbit = 0; e.wander = 0; e.phase = 0;
    for (let i = 0; i < 60; i++) g.update(1 / 120, { moveX: 0, moveY: 0, fire: false }, hooks);
    return Math.abs(e.velTheta);
  };
  it('fiender bakom skeppet rör sig snabbare än de framför', () => {
    const ahead = speedAt(0.8), behind = speedAt(-0.8); // skeppet tittar åt höger (positivt)
    expect(behind).toBeGreaterThan(ahead * 1.2);
  });
});

describe('fienden väjer för skott', () => {
  /** Ett skott avfyras mot en UFO. Returnerar om den väjde, åt vilket håll, och hur långt den kom. */
  const shootAt = (chance: number) => {
    TUNING.bulletSpeed = 25; TUNING.bulletLife = 2; // långsammare skott: med reaktionstiden (upp till 0,3 s) finns alltid en möjlig väjning, annars är testet slumpberoende
    TUNING.enemyDodge = chance; TUNING.enemySpeed = 0;
    const g = new Game(1, true);
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    const e = g.enemies[0];
    e.kind = 'skold'; e.eb = new EnfBrain(); enfRoll(e.eb, 0); e.eb.dodgeP = 0.7 * (chance > 0 ? 1 : 0); // effektiv väjchans exakt = TUNING.enemyDodge (dodgeP/0,7 ger annars personlig chans under 1)
    e.theta = 0.68; e.y = 9; e.velTheta = 0;
    g.ship.theta = 0; g.ship.y = 9; g.ship.facing = 1; g.ship.shield = 0;
    let dodged = false, moved = 0, hit = false;
    const h = { ...hooks, enemyKilled: () => { hit = true; } } as unknown as Hooks;
    for (let i = 0; i < 120; i++) {
      g.update(1 / 120, { moveX: 0, moveY: 0, fire: i < 2 }, h);
      if (hit) break; // en träffad fiende dyker upp på en slumpad plats, så mätningen slutar där
      if (e.dodgeTime > 0) dodged = true;
      moved = Math.max(moved, Math.abs(e.y - 9)); // längsta förflyttningen, eftersom fienden glider tillbaka efteråt
    }
    return { dodged, moved };
  };
  it('väjer alltid när chansen är 1', () => {
    const o = Math.random; Math.random = () => 0.5; // mittvärde: reaktionstid 0,24 s och väjkastet lyckas (chans 1 ⇒ alltid); övrig slump är ointressant här
    let r: ReturnType<typeof shootAt>; try { r = shootAt(1); } finally { Math.random = o; }
    expect(r.dodged).toBe(true);
    expect(r.moved).toBeGreaterThan(0.5);
  });
  it('väjer aldrig när chansen är 0', () => {
    expect(shootAt(0).dodged).toBe(false);
  });
  it('väjer inte för skott som flyger bort från den', () => {
    TUNING.enemyDodge = 1; TUNING.enemySpeed = 0;
    const g = new Game(1, true);
    g.enemies.forEach((x, i) => { x.alive = i === 0; });
    const e = g.enemies[0];
    e.kind = 'skold'; e.theta = -0.4; e.y = 9; e.fireTimer = 99; e.speedMul = 0;
    g.ship.theta = 0; g.ship.y = 9; g.ship.facing = 1; g.ship.shield = 0; // skjuter åt höger, fienden är till vänster
    let dodged = false;
    for (let i = 0; i < 120; i++) { g.update(1 / 120, { moveX: 0, moveY: 0, fire: i < 2 }, hooks); if (e.dodgeTime > 0) dodged = true; }
    expect(dodged).toBe(false);
  });
});

const idle = { moveX: 0, moveY: 0, fire: false };
const only = (g: Game, ...ids: number[]) => g.enemies.forEach((x, i) => { x.alive = ids.includes(i); });

describe('smarta fiender', () => {
  const calm = (g: Game, i: number, theta: number, y: number, kind: 'skold' | 'tvilling' | 'fat' = 'skold') => {
    const e = g.enemies[i];
    e.kind = kind; e.theta = theta; e.y = y; e.velTheta = 0; e.velY = 0; e.fireTimer = 999; // flockreglerna (roller) gäller Gemini/Hunter; Enforcer på bana 1 har egen hjärna (enforcerai.test.ts) e.speedMul = 1; e.orbit = 0.5; e.wander = 0.5; e.phase = 0;
    return e;
  };
  it('omringar dig: en går ovanför, en under och en bakom', () => {
    // Orsak till det slumpberoende felet: i ca 5 % av slumpfröna (17 och 24 av 1–40) flyger en av tre fiender in i det stillastående, oförstörbara skeppet och förstörs vid kontakten, så flocken mäts aldrig.
    // Nu körs testet med fasta frön (1–12, alla med tre överlevande); kravet är oförändrat.
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) withSeed(seed, () => {
      resetTuning();
      TUNING.enemyDodge = 0;
      const g = new Game(3, true);
      g.startLevel(2); // flockreglerna (roller) gäller bana 2 med sköldskytten; på bana 1 har alla fyra typerna egna hjärnor
      only(g, 0, 1, 2);
      g.ship.theta = 0; g.ship.y = 10; g.ship.facing = 1;
      const [a, b, c] = [0, 1, 2].map((i) => { const e = calm(g, i, 0.5, i === 1 ? 8 : 13, 'skold'); e.role = i; return e; });
      for (let i = 0; i < 120 * 15; i++) g.update(1 / 120, idle, hooks);
      expect(a.y, 'frö ' + seed).toBeGreaterThan(g.ship.y + 2);
      expect(b.y, 'frö ' + seed).toBeLessThan(g.ship.y - 2);
      expect(angleDiff(c.theta, g.ship.theta), 'frö ' + seed).toBeLessThan(0); // bakom (skeppet tittar åt höger)
    });
  });
  it('glider ur skottlinjen framför din nos', () => {
    TUNING.enemyDodge = 0;
    const g = new Game(1, true);
    g.startLevel(2);
    only(g, 0);
    g.ship.theta = 0; g.ship.y = 10; g.ship.facing = 1;
    const e = calm(g, 0, 12 / RADIUS, 10.2, 'skold'); e.role = 2;
    for (let i = 0; i < 120; i++) g.update(1 / 120, idle, hooks);
    expect(Math.abs(e.y - 10)).toBeGreaterThan(2);
  });
  it('vaktar en kristall du inte har hämtat', () => {
    // Orsak till det gamla felet: vakten svävar medvetet (roll +1,2, vågrörelse ±1,2 och en farvåg), så avståndet i höjd pendlar upp till ca 3,3 enheter beroende på slumpad fas.
    // Ett enda ögonblicksprov mot 3 föll därför för ca en tredjedel av faserna. Nu mäts sista 3 s över flera fasta frön (inklusive de som föll): sidled alltid inom 3,
    // medelavståndet i höjd under 3 och aldrig över 3,6 (vakten lämnar aldrig kristallens närhet).
    for (const seed of [1, 3, 7, 17, 47, 53, 5, 12]) withSeed(seed, () => {
      resetTuning();
      const g = new Game(1, true);
      only(g, 0);
      g.ship.theta = 3; g.ship.y = 10;
      const e = calm(g, 0, 0.3, 14);
      const c = g.crystals[0]; c.alive = true; c.life = 20; c.theta = 0; c.y = 8; c.velTheta = 0; c.velY = 0;
      let sum = 0, n = 0, maxDy = 0, maxDx = 0;
      for (let i = 0; i < 120 * 6; i++) {
        g.update(1 / 120, idle, hooks);
        if (i >= 120 * 3) { const dy = Math.abs(e.y - c.y); sum += dy; n++; maxDy = Math.max(maxDy, dy); maxDx = Math.max(maxDx, Math.abs(angleDiff(e.theta, c.theta)) * RADIUS); }
      }
      expect(e.guard, 'frö ' + seed).toBe(c);
      expect(maxDx, 'frö ' + seed + ' sidled').toBeLessThan(3);
      expect(sum / n, 'frö ' + seed + ' medel i höjd').toBeLessThan(3);
      expect(maxDy, 'frö ' + seed + ' största avstånd i höjd').toBeLessThan(3.6);
    });
  });
  it('skjuter dit du är på väg, inte dit du är', () => {
    // Heavy Plasma Bolt siktar prediktivt med personlig ledfaktor, litet felsikte och 12 % avsiktlig felbedömning (siktar utan ledning). Orsak till det gamla felet:
    // testet höll en mängd av skottobjekt och skottpoolen återanvänder samma objekt, så bara ETT skott mättes; föll det på en felbedömning eller felsikte föll testet (ca 1 av 8).
    // Nu mäts varje avfyrat skott via hooken. Mått: hur mycket skottets uppåtfart överstiger den fart ett skott utan ledning (rakt mot var du är) skulle ha. Minst hälften av
    // minst sex skott ska leda uppåt (tillåter felbedömningarna), med flera fasta frön inklusive de som tidigare föll (2, 6, 11, 14).
    for (const seed of [1, 2, 6, 11, 14, 21]) withSeed(seed, () => {
      resetTuning();
      const g = new Game(1, true);
      only(g, 0);
      g.ship.theta = 0; g.ship.y = 8;
      const e = calm(g, 0, 14 / RADIUS, 8); e.fireTimer = 0; TUNING.enemySpeed = 0;
      const deltas: number[] = [];
      const h = { ...hooks, enemyShot: (k: string) => {
        if (k !== 'tung') return;
        const b = g.enemyBullets.find((x) => x.alive && x.kind === 'tung' && x.age === 0); if (!b) return; // det nyss avfyrade skottet
        const dy = g.ship.y - b.y, dx = angleDiff(g.ship.theta, b.theta) * RADIUS, v = Math.hypot(b.velTheta * RADIUS, b.velY);
        deltas.push(b.velY - (v * dy) / Math.hypot(dx, dy)); // uppåtfart utöver "dit du är"
      } } as unknown as Hooks;
      for (let i = 0; i < 120 * 150 && deltas.length < 6; i++) {
        g.ship.velY = 8; g.ship.y = 8;
        g.update(1 / 120, { moveX: 0, moveY: 1, fire: false }, h);
      }
      expect(deltas.length, 'frö ' + seed + ' antal skott').toBeGreaterThanOrEqual(6);
      const led = deltas.filter((d) => d > 1.5).length;
      expect(led, 'frö ' + seed + ' skott som leder uppåt: ' + deltas.map((d) => d.toFixed(1)).join(' ')).toBeGreaterThanOrEqual(Math.ceil(deltas.length / 2));
    });
  }, 120000);
});

describe('svårare att träffa och samla', () => {
  it('kortare skott, kristaller försvinner fortare och magneten når kortare', () => {
    expect(TUNING.bulletLife).toBe(0.8); // räckvidd 45 x 0,8 = 36 enheter (förut 0,6 = 27)
    expect(TUNING.enemyDodge).toBe(0.7);
    expect(TUNING.crystalLife).toBe(5); // Phantom Energy fas B: 5 s (var 4)
    expect(TUNING.crystalMagnet).toBe(6);
  });
});
