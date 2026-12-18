import { describe, it, expect, beforeEach } from 'vitest';
import { Game, stepShip, CRYO_TIME, CRYO_IMM, CRYO_SLOW, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import { GEM_HOLD } from '../../src/geminiai';

beforeEach(resetTuning);
const idle = { moveX: 0, moveY: 0, fire: false };
const mkHooks = () => { const r = { hits: 0, resist: 0, charge: [] as number[], shots: [] as { k: string; t: number }[], g: null as Game | null }; const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { r.shots.push({ k, t: r.g!.time }); }, cryoHit() { r.hits++; }, cryoResist() { r.resist++; }, geminiCharge() { r.charge.push(r.g!.time); } } as unknown as Hooks; return { r, h }; };
const fresh = () => { const g = new Game(1, true); g.enemies.forEach((e) => { e.alive = false; }); const s = g.ship; s.arrive = 0; s.shield = 0; s.grace = 0; s.dodgeRest = 0; g.introHold = 0; return g; };
const hit = (g: Game) => { const b = g.enemyBullets.find((x) => !x.alive)!; b.alive = true; b.kind = 'cryo'; b.theta = g.ship.theta; b.y = g.ship.y; b.velTheta = 0; b.velY = 0; b.life = 5; b.age = 0; b.turn = 0; };
const step = (g: Game, h: Hooks, secs: number, input = idle, fps = 120) => { for (let i = 0; i < secs * fps; i++) g.update(1 / fps, input as never, h); };

describe('Cryo Pulse: effekten på spelaren', () => {
  it('sänker målfarten 45 % (CRYO_SLOW) i 1,5 s (mjuk in- och utgång), ger sedan 5 s immunitet, utan skada', () => {
    const { h } = mkHooks(), g = fresh(); g.ship.y = 15; const lives = g.lives;
    step(g, h, 2, { moveX: 1, moveY: 0, fire: false });
    const vFull = Math.abs(g.ship.velTheta * RADIUS);
    hit(g); g.update(1 / 120, { moveX: 1, moveY: 0, fire: false } as never, h);
    expect(g.ship.cryoT).toBeGreaterThan(CRYO_TIME - 0.05);
    step(g, h, 1.0, { moveX: 1, moveY: 0, fire: false });
    const vSlow = Math.abs(g.ship.velTheta * RADIUS);
    expect(vSlow / vFull).toBeGreaterThan(1 - CRYO_SLOW - 0.04); expect(vSlow / vFull).toBeLessThan(1 - CRYO_SLOW + 0.04);
    step(g, h, 0.6, { moveX: 1, moveY: 0, fire: false });
    expect(g.ship.cryoT).toBe(0); expect(g.ship.cryoImm).toBeGreaterThan(CRYO_IMM - 0.5);
    step(g, h, 1.5, { moveX: 1, moveY: 0, fire: false });
    expect(Math.abs(g.ship.velTheta * RADIUS) / vFull).toBeGreaterThan(0.97); // farten är helt återställd
    expect(g.lives).toBe(lives); expect(g.ship.alive).toBe(true); // ingen skada
  });
  it('staplas eller förlängs inte, och en ny träff efter immuniteten fungerar', () => {
    const { r, h } = mkHooks(), g = fresh(); r.g = g;
    hit(g); g.update(1 / 120, idle as never, h); step(g, h, 0.5); hit(g); step(g, h, 0.05);
    expect(r.hits).toBe(1); expect(r.resist).toBe(1); expect(g.ship.cryoT).toBeLessThan(CRYO_TIME - 0.45); // varken förlängd eller ny
    step(g, h, 1.2); expect(g.ship.cryoT).toBe(0);
    hit(g); step(g, h, 0.05); expect(r.hits).toBe(1); expect(r.resist).toBe(2); // under immunitet
    step(g, h, CRYO_IMM + 0.2); hit(g); step(g, h, 0.05); expect(r.hits).toBe(2); expect(g.ship.cryoT).toBeGreaterThan(0);
  });
  it('en faktiskt aktiverad undanmanöver (Phantom: Cloak, Raptor: Break Turn) bryter effekten och startar immuniteten; en otillgänglig gör inte det', () => {
    for (const raptor of [false, true]) {
      const { h } = mkHooks(), g = fresh(); g.raptor = raptor; g.burst = !raptor;
      hit(g); step(g, h, 0.1);
      expect(g.ship.cryoT).toBeGreaterThan(0);
      g.ship.dodgeRest = 5; g.update(1 / 120, { ...idle, dodge: true } as never, h); // förmågan är inte tillgänglig
      expect(g.ship.cryoT, 'otillgänglig').toBeGreaterThan(0);
      g.ship.dodgeRest = 0; g.update(1 / 120, { ...idle, dodge: true } as never, h); // faktiskt aktiverad
      expect(g.ship.cryoT, 'bruten').toBe(0); expect(g.ship.cryoImm).toBeGreaterThan(CRYO_IMM - 0.1);
    }
  });
  it('bomb, chockvåg och robotar bryter inte effekten; ingen effekt under väjning, entré eller sköld', () => {
    const { h } = mkHooks(), g = fresh(); hit(g); step(g, h, 0.1); g.bombs = 3;
    g.update(1 / 120, { ...idle, bomb: true } as never, h); expect(g.ship.cryoT).toBeGreaterThan(0);
    for (const prep of [(s: Game['ship']) => { s.dodgeLeft = 0.5; s.cloak = false; }, (s: Game['ship']) => { s.arrive = 1; }, (s: Game['ship']) => { s.shield = 2; }]) {
      const g2 = fresh(); prep(g2.ship); hit(g2); step(g2, h, 0.05); expect(g2.ship.cryoT).toBe(0);
    }
  });
  it('återställs vid död, respawn och banbyte', () => {
    const { h } = mkHooks(), g = fresh(); hit(g); step(g, h, 0.1); expect(g.ship.cryoT).toBeGreaterThan(0);
    g.reset(); expect(g.ship.cryoT).toBe(0); expect(g.ship.cryoImm).toBe(0); expect(g.ship.cryoF).toBe(0);
    hit(g); step(g, h, 0.1); g.startLevel(2); expect(g.ship.cryoT).toBe(0); expect(g.ship.cryoImm).toBe(0);
  });
  it('påverkar inte tid, eldhastighet eller accelerationens tidskonstant', () => {
    const run = (cryo: boolean) => {
      const { h } = mkHooks(), g = fresh(); let shots = 0; const hh = { ...h, shot: () => { shots++; } } as unknown as Hooks;
      g.ship.y = 15; if (cryo) hit(g);
      const vs: number[] = []; for (let i = 0; i < 120 * 1.4; i++) { g.update(1 / 120, { moveX: 1, moveY: 0, fire: true } as never, hh); if (i < 12) vs.push(g.ship.velTheta); }
      return { shots, ts: g.timeScale, vs };
    };
    const a = run(false), b = run(true);
    expect(b.shots).toBe(a.shots); expect(b.ts).toBe(a.ts);
    // samma tröghet: förhållandet mellan två första stegen i farten (kx) är detsamma; den sänkta farten är bara en skalad kopia
    const ratio = (b.vs[b.vs.length - 1] ?? 0) / (a.vs[a.vs.length - 1] || 1); expect(ratio).toBeGreaterThan(1 - CRYO_SLOW - 0.1); expect(ratio).toBeLessThan(1.001);
  });
  it('samma varaktighet och återställning vid 21, 60 och 120 fps', () => {
    for (const fps of [21, 60, 120]) {
      const { h } = mkHooks(), g = fresh(); hit(g); g.update(1 / fps, idle as never, h); let t = 1 / fps;
      while (g.ship.cryoT > 0 && t < 3) { g.update(1 / fps, idle as never, h); t += 1 / fps; }
      expect(t, 'fps ' + fps).toBeGreaterThan(CRYO_TIME - 0.1); expect(t).toBeLessThan(CRYO_TIME + 2 / fps + 0.05);
    }
  });
  it('stepShip utan Cryo ger samma fart som förut (cryoF = 0)', () => {
    const g = fresh(); const s = g.ship; for (let i = 0; i < 240; i++) stepShip(s, { moveX: 1, moveY: 0, fire: false } as never, 1 / 120);
    expect(Math.abs(s.velTheta * RADIUS)).toBeGreaterThan(TUNING.shipSpeedAngular * 0.97);
  });
});

describe('Geminis Cryo Pulse: vapnet', () => {
  const mk = (n: number, phase = 2.3) => {
    TUNING.enemyDodge = 0; const g = new Game(n, true);
    g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'tvilling'; x.theta = 0.7 + i * 0.5; x.y = 8 + (i % 4); x.velTheta = 0; x.velY = 0; x.phase = phase + i * 1.9; } });
    g.ship.theta = 0; g.ship.y = 9; g.ship.arrive = 0; return g;
  };
  it('en projektil per anfall: förvarning 0,8–1 s, fart 14–17 u/s, nedkylning 10–14 s, aldrig det gamla sidoskottet', () => {
    const g = mk(1), { r, h } = mkHooks(); r.g = g; const speeds: number[] = []; let seen = 0;
    for (let i = 0; i < 120 * 70; i++) {
      g.update(1 / 120, idle as never, h);
      for (const b of g.enemyBullets) if (b.alive && b.kind === 'cryo' && b.age < 0.02 && seen < r.shots.length) { speeds.push(Math.hypot(b.velTheta * RADIUS, b.velY)); seen = r.shots.length; }
    }
    const cry = r.shots.filter((s) => s.k === 'cryo');
    expect(cry.length).toBeGreaterThanOrEqual(2); expect(r.shots.every((s) => s.k === 'cryo')).toBe(true); // inga 'lang'-skott från Gemini på bana 1
    expect(r.charge.length).toBe(cry.length);
    cry.forEach((s, i) => { const w = s.t - r.charge[i]; expect(w).toBeGreaterThanOrEqual(0.8 - 0.02); expect(w).toBeLessThanOrEqual(1.0 + 0.04); });
    for (let i = 1; i < cry.length; i++) expect(cry[i].t - cry[i - 1].t).toBeGreaterThanOrEqual(10 - 0.05);
    for (const v of speeds) { expect(v).toBeGreaterThanOrEqual(14 - 0.05); expect(v).toBeLessThanOrEqual(17 + 0.05); }
  });
  it('11 Gemini: högst två aktiva projektiler (inklusive laddningar), minst 2,5 s mellan avfyringar, och skott med låst riktning', () => {
    const g = mk(11), { r, h } = mkHooks(); r.g = g; let maxLive = 0, maxLoad = 0; const dirs = new Map<object, string>(); let changed = false;
    for (let i = 0; i < 120 * 70; i++) {
      g.update(1 / 120, idle as never, h);
      let live = 0; for (const b of g.enemyBullets) if (b.alive && b.kind === 'cryo') { live++; const k = b.velTheta + ',' + b.velY; if (!dirs.has(b)) dirs.set(b, k); else if (dirs.get(b) !== k && b.age > 0.05) changed = true; }
      let chg = 0; for (const e of g.enemies) if (e.alive && e.gb && e.gb.cState === 1) chg++;
      maxLive = Math.max(maxLive, live); maxLoad = Math.max(maxLoad, live + chg);
      for (const b of g.enemyBullets) if (!b.alive) dirs.delete(b);
    }
    const cry = r.shots.filter((s) => s.k === 'cryo');
    expect(cry.length).toBeGreaterThan(0); expect(maxLoad).toBeLessThanOrEqual(2); expect(maxLive).toBeLessThanOrEqual(2); expect(changed).toBe(false);
    for (let i = 1; i < cry.length; i++) expect(cry[i].t - cry[i - 1].t).toBeGreaterThanOrEqual(2.5 - 0.02);
  });
  it('Cloak avbryter laddningen och inget skott avfyras mot det dolda läget', () => {
    const g = mk(1), { r, h } = mkHooks(); r.g = g; g.burst = true; const e = g.enemies[0];
    for (let i = 0; i < 120 * 60 && e.gb?.cState !== 1; i++) { const b = e.gb; if (b && b.state !== GEM_HOLD && b.cState === 0) { /* låt hjärnan arbeta */ } g.update(1 / 120, idle as never, h); }
    expect(e.gb?.cState).toBe(1);
    for (let i = 0; i < 2; i++) g.update(1 / 120, { ...idle, dodge: true } as never, h);
    const before = r.shots.length;
    for (let i = 0; i < 120 * 2; i++) { g.ship.theta = 2; g.update(1 / 120, idle as never, h); }
    expect(e.gb?.cState).toBe(0); expect(r.shots.length).toBe(before);
  });
  it('projektilen träffar bara med den tillfälliga effekten (ingen skada) och passerar förbi en väjande Phantom', () => {
    const { r, h } = mkHooks(), g = fresh(); r.g = g; g.burst = true; g.ship.dodgeLeft = 0.5; g.ship.cloak = true; const lives = g.lives;
    hit(g); step(g, h, 0.05); expect(g.ship.cryoT).toBe(0); expect(g.lives).toBe(lives);
  });
  void angleDiff;
});
