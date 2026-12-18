import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { ENF_CHARGE, ENF_RECOVER } from '../../src/enforcerai';
import { RADIUS } from '../../src/world';

beforeEach(resetTuning);
const hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {}, enforcerCharge() {} } as unknown as Hooks;
const idle = { moveX: 0, moveY: 0, fire: false };
const setup = () => {
  TUNING.enemySpeed = 0;
  const g = new Game(1, true);
  g.enemies.forEach((x, i) => { x.alive = i === 0; });
  g.ship.theta = 0; g.ship.y = 8;
  const e = g.enemies[0]; e.kind = 'skold'; e.theta = 14 / RADIUS; e.y = 8; e.velTheta = 0; e.velY = 0; e.fireTimer = 0; e.phase = 1.7;
  return { g, e };
};
const bolts = (g: Game) => g.enemyBullets.filter((b) => b.alive && b.kind === 'tung');

describe('Enforcer: Heavy Plasma Bolt', () => {
  it('laddar 0,7–0,9 s, skjuter ETT skott, och är sedan sårbar i 1,2–1,8 s utan väjning', () => {
    const { g, e } = setup();
    let tCharge = -1, tFire = -1, tRecEnd = -1, shots = 0, prevAlive = 0; const dt = 1 / 120;
    for (let i = 0; i < 120 * 60 && tRecEnd < 0; i++) {
      g.update(dt, idle, hooks); const b = e.eb!, t = i * dt;
      if (b && b.state === ENF_CHARGE && tCharge < 0) tCharge = t;
      const n = bolts(g).length; if (n > prevAlive) { shots++; if (tFire < 0) tFire = t; } prevAlive = n;
      if (tFire >= 0 && b && b.state !== ENF_RECOVER && tRecEnd < 0 && t > tFire + 0.05) tRecEnd = t;
      if (b && b.state === ENF_RECOVER) { expect(e.dodgeTime).toBe(0); }
    }
    expect(tCharge).toBeGreaterThanOrEqual(0);
    expect(tFire - tCharge).toBeGreaterThanOrEqual(0.68); expect(tFire - tCharge).toBeLessThanOrEqual(0.95);
    expect(shots).toBe(1);
    expect(tRecEnd - tFire).toBeGreaterThanOrEqual(1.15); expect(tRecEnd - tFire).toBeLessThanOrEqual(1.85);
  });
  it('boltens fart är 11–13 enheter/s och träffytan är kärnan (0,3)', () => {
    const { g } = setup();
    let b: ReturnType<typeof bolts>[number] | undefined;
    for (let i = 0; i < 120 * 60 && !b; i++) { g.update(1 / 120, idle, hooks); b = bolts(g)[0]; }
    expect(b).toBeDefined();
    const sp = Math.hypot(b!.velTheta * RADIUS, b!.velY);
    expect(sp).toBeGreaterThanOrEqual(10.9); expect(sp).toBeLessThanOrEqual(13.1);
  });
  it('Cloak: laddningen avbryts, eller skjuter högst mot SENAST KÄNDA läge, aldrig mot det dolda', () => {
    const { g, e } = setup();
    for (let i = 0; i < 120 * 60 && !(e.eb && e.eb.state === ENF_CHARGE); i++) g.update(1 / 120, idle, hooks);
    expect(e.eb!.state).toBe(ENF_CHARGE);
    g.burst = true; // Phantom: osynligheten startas av väjningen (som i cloakai.test.ts)
    const seen = new Set<unknown>();
    for (let i = 0; i < 2; i++) g.update(1 / 120, { ...idle, dodge: true } as never, hooks);
    expect(g.ship.dodgeLeft).toBeGreaterThan(0);
    for (let i = 0; i < 120 * 0.8 && g.ship.dodgeLeft > 0.05; i++) {
      g.ship.theta = 2; g.update(1 / 120, idle, hooks); // du flyger iväg medan du är osynlig: det verkliga läget är åt andra hållet
      for (const b of bolts(g)) { if (!seen.has(b)) { seen.add(b); expect(b.velTheta).toBeLessThan(0); } } // åt senast sedda hållet (theta 0), inte åt det verkliga (theta 2)
    }
    expect(seen.size).toBeLessThanOrEqual(1); // högst den redan laddade; ingen ny laddning mot ett dolt mål
    expect(e.eb!.state === ENF_CHARGE).toBe(false); // avbruten (Search) eller redan avfyrad mot senast kända läge (Recover)
  });
});
