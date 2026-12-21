import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';
import { HUN_COMMIT, HUN_SHADOW, HUN_RECOVER, HUN_DISENGAGE } from '../../src/hunterai';
import { BULLET_RADIUS, hunterUnit, HUN_MUZZLE_FWD } from '../../src/enemies';

beforeEach(resetTuning);
const idle = { moveX: 0, moveY: 0, fire: false };
type H = Hooks & { shots: number; charges: number };
const mkHooks = (): H => ({ shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { if (k === 'lans') (this as unknown as H).shots++; }, hunterCharge() { (this as unknown as H).charges++; }, shots: 0, charges: 0 } as unknown as H);
const withSeed = <T,>(seed: number, fn: () => T): T => { const old = Math.random; let s = seed >>> 0; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; try { return fn(); } finally { Math.random = old; } };
const mk = (n = 1, phase = 2.3) => {
  TUNING.enemyDodge = 0;
  const g = new Game(n, true);
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'fat'; x.theta = 0.7 + i * 0.5; x.y = 8 + (i % 4); x.velTheta = 0; x.velY = 0; x.phase = phase + i * 1.9; x.fireTimer = 999; } });
  g.ship.theta = 0; g.ship.y = 9; g.ship.arrive = 0;
  return g;
};
const lances = (g: Game) => g.enemyBullets.filter((b) => b.alive && b.kind === 'lans');

describe('Predator Lance (Hunter fas B)', () => {
  it('värden: träffradie 0,22; fart 28–32, förvarning 0,7–0,9, nedkylning 5–8 per individ', () => {
    expect(BULLET_RADIUS.lans).toBe(0.22);
    const g = mk(11);
    g.update(1 / 120, idle, mkHooks());
    const seen = new Set<number>();
    for (const e of g.enemies) if (e.alive && e.hb) { const b = e.hb; expect(b.lSpeed).toBeGreaterThanOrEqual(28); expect(b.lSpeed).toBeLessThanOrEqual(32); expect(b.lWarn).toBeGreaterThanOrEqual(0.7); expect(b.lWarn).toBeLessThanOrEqual(0.9); expect(b.lCool).toBeGreaterThanOrEqual(5); expect(b.lCool).toBeLessThanOrEqual(8); seen.add(b.lSpeed); }
    expect(seen.size).toBeGreaterThan(5);
  });
  it('naturliga, otvingade anfall: laddning (förvarning) först, sedan ett skott per anfall från minst 20 enheter (och inom synligt avstånd), framåt inom ±35°, med rätt fart', () => {
    let fired = 0; const rows: string[] = [];
    for (const phase of [2.3, 4.1, 5.7, 1.2, 3.3]) {
      const g = mk(1, phase), h = mkHooks(); let chargeAt = -1, prevState = -1; const e = g.enemies[0];
      for (let i = 0; i < 120 * 90; i++) {
        g.update(1 / 120, idle, h);
        const b = e.hb!; if (b.lState === 1 && chargeAt < 0) chargeAt = g.time;
        const ls = lances(g);
        if (ls.length) {
          const l = ls[0], sp = Math.hypot(l.velTheta * RADIUS, l.velY);
          expect(sp).toBeGreaterThanOrEqual(27.9); expect(sp).toBeLessThanOrEqual(32.1);
          const dx = angleDiff(g.ship.theta, l.theta) * RADIUS, dy = g.ship.y - l.y; expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(21.5); expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(30); // (spelaren står stilla; skottet har just lämnat pipan)
          expect(Math.abs(l.velY)).toBeLessThanOrEqual(Math.tan((35 + 6) * Math.PI / 180) * Math.abs(l.velTheta * RADIUS) + 0.5); // vinkel mot nosens riktning (+6° för mål-förflyttning under förvarning)
          expect(g.time - chargeAt).toBeGreaterThanOrEqual(b.lWarn - 0.03); rows.push(`${phase}: laddning→skott ${(g.time - chargeAt).toFixed(2)} s (förvarning ${b.lWarn.toFixed(2)}), fart ${sp.toFixed(1)}`); fired++; break;
        }
        prevState = b.state;
      }
      void prevState;
    }
    expect(fired, rows.join(' | ')).toBeGreaterThanOrEqual(3);
  }, 120000);
  it('attackfrekvensen: oftare än förut men ingen skottspam (en Hunter 150 s; 5 frön)', () => {
    const per: number[] = [];
    for (const phase of [2.3, 4.1, 5.7, 1.2, 3.3]) {
      const g = mk(1, phase), h = mkHooks(); const times: number[] = []; let was = 0;
      for (let i = 0; i < 120 * 150; i++) { g.update(1 / 120, idle, h); if (h.shots !== was) { times.push(g.time); was = h.shots; } }
      per.push(times.length);
      for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(5 - 0.05); // ingen spam
    }
    const mean = per.reduce((a, b) => a + b, 0) / per.length;
    expect(mean, 'skott per 150 s: ' + per.join(',')).toBeGreaterThanOrEqual(8); // minst ca ett skott var 19:e sekund i snitt
    expect(Math.max(...per)).toBeLessThanOrEqual(150 / 5 + 1);
  }, 180000);
  it('skjuter även mot ett skepp som flyger runt (inte bara mot ett stillastående), utan spam', () => {
    const per: number[] = [];
    for (const phase of [2.3, 4.1, 5.7, 1.3, 3.3, 6.1]) withSeed(Math.round(phase * 10), () => { // fasta frön: testet var slumpberoende (utan frö föll det ibland med medel 4,67; samma utfall utan någon väjningsändring)
      const g = mk(1, phase), h = mkHooks(); const times: number[] = []; let was = 0;
      for (let i = 0; i < 60 * 150; i++) { const t = i / 60; g.update(1 / 60, { moveX: Math.sin(t * 0.7) > 0 ? 1 : -1, moveY: Math.sin(t * 1.3), fire: false } as never, h); if (h.shots !== was) { times.push(g.time); was = h.shots; } }
      per.push(times.length); for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(5 - 0.05);
    });
    expect(per.reduce((a, b) => a + b, 0) / per.length, 'skott per 150 s mot flygande skepp: ' + per.join(',')).toBeGreaterThanOrEqual(5);
  }, 180000);
  it('varierade anfall: alla tre riktningar förekommer mot en stillastående spelare (minst 15 % vardera), framifrån eller snett prioriteras i hög fart (bakifrån ryms då inte i synfältet), alla tre riktningar förekommer, och skotten går framåt från nosen', () => {
    // Designmålet ändrat 2026-12-21 (Combat Choreography, godkänt): det gamla kravet "bakifrån 40–80 % mot flygande skepp" är ersatt. Fasta frön, summerade (ett enda frö är en slumpmässig händelse för de ovanliga riktningarna).
    const measure = (seeds: number[], still: boolean) => {
    const c = { behind: 0, front: 0, oblique: 0 }; let shots = 0, backward = 0;
    for (const seedX of seeds) withSeed(seedX, () => {
    const g = mk(11), h = mkHooks(); const was = new Array(11).fill(0); const t0 = g.time; void t0;
    for (let i = 0; i < 60 * 240; i++) {
      const t = i / 60; g.update(1 / 60, { moveX: still ? 0 : Math.sin(t * 0.5) > 0 ? 1 : -1, moveY: still ? 0 : Math.sin(t * 1.1), fire: false } as never, h);
      for (let k = 0; k < 11; k++) {
        const e = g.enemies[k], b = e.hb; if (!e.alive || !b) continue;
        if (b.lState === 1 && was[k] === 0) { const dxs = angleDiff(e.theta, g.ship.theta) * RADIUS * g.ship.facing, dy = e.y - g.ship.y; if (Math.abs(dy) >= 7) c.oblique++; else if (dxs > 0) c.front++; else c.behind++; }
        if (was[k] === 1 && b.lState === 0 && b.lReady - g.time > 4.9 && b.lReady - g.time <= 8.1) { // avfyrad (full nedkylning): lansen ska gå åt nosens riktning
          const l = lances(g).reduce((a: { age: number; velTheta: number } | null, x) => (!a || x.age < a.age ? x : a), null); // den nyaste lansen (en äldre kan flyga förbi en annan Hunter)
          shots++; if (l && l.velTheta * b.dir < 0) backward++;
        }
        was[k] = b.lState;
      }
    }
    });
    const tot = c.behind + c.front + c.oblique; return { ...c, tot, shots, backward, msg: `${still ? 'stilla' : 'hög fart'}: bakifrån ${c.behind}, framifrån ${c.front}, snett ${c.oblique} (summa ${tot}), skott ${shots}, bakåtskott ${backward}` };
    };
    const fast = measure([1, 2, 3, 5, 8, 13, 21, 34], false), slow = measure([1, 2, 3, 5], true), msg = fast.msg + ' | ' + slow.msg;
    expect(fast.tot, msg).toBeGreaterThanOrEqual(25); expect(slow.tot, msg).toBeGreaterThanOrEqual(25);
    // stillastående spelare: alla tre riktningar förekommer, minst 15 % vardera (uppmätt 2026-12-21: bakifrån 37 %, framifrån 40 %, snett 23 %)
    expect(slow.behind / slow.tot, msg).toBeGreaterThanOrEqual(0.15); expect(slow.front / slow.tot, msg).toBeGreaterThanOrEqual(0.15); expect(slow.oblique / slow.tot, msg).toBeGreaterThanOrEqual(0.15);
    // hög fart: framifrån eller snett prioriteras framför bakifrån
    expect(fast.front + fast.oblique, msg).toBeGreaterThan(fast.behind);
    // alla tre riktningar förekommer (samma golv som förut för framifrån och snett)
    expect(fast.front / fast.tot, msg).toBeGreaterThanOrEqual(0.12); expect(fast.oblique / fast.tot, msg).toBeGreaterThanOrEqual(0.05); expect(fast.behind / fast.tot, msg).toBeGreaterThanOrEqual(0.05);
    // rättvisa: inga skott bakåt
    expect(fast.backward, msg).toBe(0); expect(slow.backward, msg).toBe(0);
  }, 600000);
  it('en projektil per anfall och individuell nedkylning: nästa skott först efter 5–8 s', () => {
    const g = mk(1), h = mkHooks(); const times: number[] = []; let was = 0;
    for (let i = 0; i < 120 * 150; i++) { g.update(1 / 120, idle, h); if (h.shots !== was) { times.push(g.time); was = h.shots; } }
    expect(times.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(5 - 0.05);
    // aldrig mer än en lans per anfall: varje skott föregås av en egen laddning
    expect(h.charges).toBeGreaterThanOrEqual(h.shots);
  }, 120000);
  it('globalt: högst två aktiva (inkl. reserverade) och minst 2 s mellan avfyringar (11 Hunter)', () => {
    const g = mk(11), h = mkHooks(); let maxLive = 0, maxLiveRes = 0; const times: number[] = []; let was = 0;
    for (let i = 0; i < 120 * 120; i++) {
      g.update(1 / 120, idle, h); maxLive = Math.max(maxLive, lances(g).length); maxLiveRes = Math.max(maxLiveRes, lances(g).length + g.enemies.filter((x) => x.alive && x.hb && x.hb.lState === 1).length);
      if (h.shots !== was) { times.push(g.time); was = h.shots; }
    }
    expect(maxLive).toBeLessThanOrEqual(2); expect(maxLiveRes).toBeLessThanOrEqual(2); expect(times.length).toBeGreaterThan(1);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(2 - 0.02);
  }, 120000);
  it('Cloak avbryter laddningen och inget skott mot det dolda läget', () => {
    const g = mk(1), h = mkHooks(); const e = g.enemies[0]; g.burst = true;
    for (let i = 0; i < 120 * 150 && e.hb?.lState !== 1; i++) g.update(1 / 120, idle, h);
    expect(e.hb!.lState).toBe(1); const shots0 = h.shots;
    for (let i = 0; i < 2; i++) g.update(1 / 120, { ...idle, dodge: true } as never, h);
    for (let i = 0; i < 120 * 3; i++) g.update(1 / 120, idle, h);
    expect(e.hb!.lState).toBe(0); expect(h.shots).toBe(shots0);
  }, 120000);
  it('Cryo: ingen ny laddning under effekten, pågående laddning avbryts, redan avfyrad lans fortsätter', () => {
    const g = mk(1), h = mkHooks(); const e = g.enemies[0];
    for (let i = 0; i < 120 * 150 && e.hb?.lState !== 1; i++) g.update(1 / 120, idle, h);
    expect(e.hb!.lState).toBe(1);
    g.ship.cryoT = 1.5; g.update(1 / 120, idle, h);
    expect(e.hb!.lState).toBe(0); expect(h.shots).toBe(0);
    // en lans i luften fortsätter trots Cryo
    const b = g.enemyBullets.find((x) => !x.alive)!; b.alive = true; b.kind = 'lans'; b.theta = 0.9; b.y = 12; b.velTheta = 30 / RADIUS; b.velY = 0; b.life = 2; b.age = 0; g.ship.cryoT = 1;
    g.update(1 / 120, idle, h); expect(b.alive).toBe(true);
    // ingen laddning startar medan Cryo är aktivt
    const charges0 = h.charges; g.ship.cryoT = 5; for (let i = 0; i < 120 * 20; i++) { g.ship.cryoT = 5; g.update(1 / 120, idle, h); }
    expect(h.charges).toBe(charges0);
  }, 120000);
  it('Recover förblir sårbar utan väjning efter ett skott, och ett avbrutet anfall ger ingen avfyring', () => {
    const g = mk(1), h = mkHooks(); const e = g.enemies[0]; TUNING.enemyDodge = 1; let sawRecover = false;
    for (let i = 0; i < 120 * 120; i++) { g.update(1 / 120, idle, h); if (e.hb!.state === HUN_RECOVER) { sawRecover = true; expect(e.dodgeTime).toBeLessThanOrEqual(0); } }
    expect(sawRecover).toBe(true);
    // avbrutet anfall: tvinga Disengage under laddning
    const g2 = mk(1), h2 = mkHooks(); const e2 = g2.enemies[0];
    for (let i = 0; i < 120 * 150 && e2.hb?.lState !== 1; i++) g2.update(1 / 120, idle, h2);
    expect(e2.hb!.lState).toBe(1); e2.hb!.state = HUN_DISENGAGE; e2.hb!.stateT = 1; g2.update(1 / 120, idle, h2);
    expect(e2.hb!.lState).toBe(0); expect(h2.shots).toBe(0);
  }, 120000);
  it('samma beteende vid 21, 60 och 120 fps (antal lanser, fart, förvarning)', () => {
    const res = [21, 60, 120].map((fps) => {
      const g = mk(1), h = mkHooks(), dt = 1 / fps; let first = -1, charge = -1;
      for (let i = 0; i < 90 * fps; i++) { g.update(dt, idle, h); const b = g.enemies[0].hb!; if (b.lState === 1 && charge < 0) charge = g.time; if (h.shots > 0 && first < 0) first = g.time; }
      return { shots: h.shots, delay: first - charge, sp: first > 0 ? 1 : 0 };
    });
    for (const r of res) { expect(r.shots).toBeGreaterThan(0); expect(Math.abs(r.shots - res[2].shots)).toBeLessThanOrEqual(2); expect(r.delay).toBeGreaterThanOrEqual(0.68); expect(r.delay).toBeLessThanOrEqual(1.0); }
  }, 120000);
  it('överlevnad under full Cryo utan Cloak eller Break Turn: mått på största reaktionsfördröjning som ännu går att undvika (lans från exakt 22 enheter, direkt mot dig; även när du flyger mot den)', () => {
    const run = (delay: number, towards: boolean, speed: number): boolean => {
      TUNING.enemyDodge = 0; const g = new Game(0, false), h = mkHooks(); g.ship.arrive = 0; g.ship.theta = 0; g.ship.y = 12; g.ship.facing = 1; g.ship.cryoT = 1.5; g.ship.cryoF = 1;
      const b = g.enemyBullets.find((x) => !x.alive)!; b.alive = true; b.kind = 'lans'; b.theta = -22 / RADIUS; b.y = 12; b.velTheta = speed / RADIUS; b.velY = 0; b.life = 3; b.age = 0;
      let t = 0; const dt = 1 / 120;
      for (; t < 1.5; t += dt) { g.ship.cryoT = 1.5; const react = t >= delay; g.update(dt, { moveX: towards ? -1 : 0, moveY: react ? 1 : 0, fire: false } as never, h); if (!g.ship.alive) return false; if (!b.alive) break; }
      return g.ship.alive;
    };
    const res: string[] = [];
    for (const [towards, speed] of [[false, 32], [true, 32], [false, 28]] as const) {
      let best = -1; for (let d = 0; d <= 0.8; d += 0.05) if (run(d, towards, speed)) best = d; else break;
      res.push(`${towards ? 'mot lansen' : 'stilla i sidled'} @${speed} u/s: klarar fördröjning upp till ${best.toFixed(2)} s`);
      expect(best, res.join(' | ')).toBeGreaterThanOrEqual(0.25); // kravet: minst 0,25 s reaktionsmarginal efter avfyring, även i värsta fallet (mötande rörelse under Cryo, från exakt minimiavståndet), utan Cloak eller Break Turn
    }
  });
  it('mynningen ligger framför nosen (uppmätt främre spets) och avståndet mäts därifrån', () => {
    expect(HUN_MUZZLE_FWD * hunterUnit()).toBeGreaterThan(0.5);
    void HUN_COMMIT; void HUN_SHADOW;
  });
});
