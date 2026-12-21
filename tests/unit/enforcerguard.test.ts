import { describe, it, expect, beforeEach } from 'vitest';
import { Game, ELITE_HP, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS } from '../../src/world';
import { ENF_CHARGE } from '../../src/enforcerai';

beforeEach(resetTuning);
const idle = { moveX: 0, moveY: 0, fire: false };
const mkHooks = () => { const r = { charge: [] as number[], shots: [] as { k: string; t: number }[], g: null as Game | null }; const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { r.shots.push({ k, t: r.g!.time }); }, enforcerCharge() { r.charge.push(r.g!.time); } } as unknown as Hooks; return { r, h }; };
/** n Enforcer ca 18 enheter från ett stillastående skepp på samma höjd, var och en med en kristall intill sig som hålls vid liv (så att de förblir vakter). */
const mk = (n: number, dist = 18) => {
  TUNING.enemyDodge = 0; const g = new Game(n, true); const th = (i: number) => (dist + i * 0.6) / RADIUS, y = (i: number) => 10 + (i - (n - 1) / 2) * 2.4;
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'skold'; x.theta = th(i); x.y = y(i); x.velTheta = 0; x.velY = 0; x.phase = 2.3 + i * 1.9; } });
  g.ship.theta = 0; g.ship.y = 10; g.ship.arrive = 0; g.introHold = 0;
  const keep = () => { for (let i = 0; i < n; i++) { const c = g.crystals[i]; c.alive = true; c.theta = th(i); c.y = y(i); c.life = 4; c.velY = 0; } };
  return { g, keep };
};

describe('kristallvaktande Enforcer (bana 1) skjuter Heavy Plasma Bolt', () => {
  it('vakten står kvar vid kristallen och avfyrar bolten från vaktpositionen med samma laddtid och nedkylning, aldrig det gamla laser-skottet', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; let guardFrames = 0, far = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); const e = g.enemies[0]; if (e.guard) guardFrames++; far = Math.max(far, Math.abs(e.y - 10)); }
    expect(guardFrames).toBeGreaterThan(120 * 38); expect(far).toBeLessThan(4);
    const tung = r.shots.filter((s) => s.k === 'tung');
    expect(tung.length).toBeGreaterThanOrEqual(2); expect(r.shots.every((s) => s.k === 'tung')).toBe(true); // inget laser-skott
    expect(r.charge.length).toBeGreaterThanOrEqual(tung.length);
    for (const s of tung) { const c = r.charge.filter((t) => t <= s.t).pop()!, w = s.t - c; expect(w).toBeGreaterThanOrEqual(0.7 - 0.02); expect(w).toBeLessThanOrEqual(0.9 + 0.04); } // laddtid 0,7–0,9 s
    for (let i = 1; i < tung.length; i++) expect(tung[i].t - tung[i - 1].t).toBeGreaterThanOrEqual(3 - 0.05); // personlig nedkylning minst 3 s
  });
  it('ett normalt vaktpass på 5 s: vakten hinner avfyra bolten (flera frön), och bara bolten', () => {
    let fired = 0;
    for (let s = 0; s < 12; s++) { const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; g.enemies[0].phase = 0.7 + s * 0.83;
      for (let i = 0; i < 120 * 5; i++) { keep(); g.update(1 / 120, idle as never, h); }
      expect(r.shots.every((x) => x.k === 'tung')).toBe(true); if (r.shots.length > 0) fired++; }
    expect(fired).toBeGreaterThanOrEqual(8);
  });
  it('utanför avståndet (under 10 enheter): vakten skjuter varken bolt eller laser', () => {
    const { g, keep } = mk(1, 6), { r, h } = mkHooks(); r.g = g;
    for (let i = 0; i < 120 * 20; i++) { keep(); g.ship.theta = 0; g.update(1 / 120, idle as never, h); }
    expect(r.shots.length).toBe(0);
  });
  it('tre vakter: en laddar åt gången, minst 0,9 s mellan avfyringar, högst tre bolter i luften', () => {
    const { g, keep } = mk(3), { r, h } = mkHooks(); r.g = g; let maxChg = 0, maxLive = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); maxChg = Math.max(maxChg, g.enemies.filter((e) => e.alive && e.eb && e.eb.state === ENF_CHARGE).length); maxLive = Math.max(maxLive, g.enemyBullets.filter((b) => b.alive && b.kind === 'tung').length); }
    const tung = r.shots.filter((s) => s.k === 'tung');
    expect(tung.length).toBeGreaterThanOrEqual(3); expect(maxChg).toBeLessThanOrEqual(1); expect(maxLive).toBeLessThanOrEqual(3); expect(r.shots.every((s) => s.k === 'tung')).toBe(true);
    for (let i = 1; i < tung.length; i++) expect(tung[i].t - tung[i - 1].t).toBeGreaterThanOrEqual(0.9 - 0.02);
  });
  it('Stealth före mållåsningen avbryter laddningen: inget skott och ingen ny laddning medan du är dold; Cryo på spelaren avbryter laddningen', () => {
    const a = mk(1), ha = mkHooks(); ha.r.g = a.g; a.g.burst = true; const e = a.g.enemies[0];
    for (let i = 0; i < 120 * 20 && e.eb?.state !== ENF_CHARGE; i++) { a.keep(); a.g.update(1 / 120, idle as never, ha.h); }
    expect(e.eb?.state).toBe(ENF_CHARGE); expect(e.guard).toBeTruthy(); const n0 = ha.r.shots.length, c0 = ha.r.charge.length;
    for (let i = 0; i < 2; i++) { a.keep(); a.g.update(1 / 120, { ...idle, dodge: true } as never, ha.h); } // Stealth före mållåsningen
    expect((a.g as unknown as { aiCloaked: boolean }).aiCloaked).toBe(true);
    let cloakedFrames = 0;
    for (let i = 0; i < 120 * 1.2; i++) { a.keep(); a.g.update(1 / 120, idle as never, ha.h); if ((a.g as unknown as { aiCloaked: boolean }).aiCloaked) { cloakedFrames++; expect(e.eb?.state).not.toBe(ENF_CHARGE); expect(ha.r.shots.length).toBe(n0); expect(ha.r.charge.length).toBe(c0); } }
    expect(cloakedFrames).toBeGreaterThan(10);
    const c = mk(1), hc = mkHooks(); hc.r.g = c.g; let guard = 0;
    while (c.g.enemies[0].eb?.state !== ENF_CHARGE && guard++ < 120 * 20) { c.keep(); c.g.update(1 / 120, idle as never, hc.h); }
    expect(c.g.enemies[0].eb?.state).toBe(ENF_CHARGE); const before = hc.r.shots.length;
    for (let i = 0; i < 120; i++) { c.keep(); c.g.ship.cryoT = 1; c.g.update(1 / 120, idle as never, hc.h); }
    expect(hc.r.shots.length).toBe(before); expect(c.g.enemies[0].eb?.state).not.toBe(ENF_CHARGE);
  });
  it('Stealth efter mållåsningen: det låsta siktet uppdateras inte medan du är dold, och bolten går mot det låsta läget', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; g.burst = true; const e = g.enemies[0];
    for (let i = 0; i < 120 * 20 && !(e.eb?.state === ENF_CHARGE && e.eb.lockSet); i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(e.eb?.state).toBe(ENF_CHARGE); expect(e.eb!.lockSet).toBe(true);
    const lth = e.eb!.lockTh, ly = e.eb!.lockY, lvt = e.eb!.lockVT, lvy = e.eb!.lockVY, n0 = r.shots.length; let cloaked = 0, moved = 0; const y0 = g.ship.y;
    for (let i = 0; i < 120 && e.eb!.state === ENF_CHARGE; i++) { keep(); g.update(1 / 120, { moveX: 0, moveY: 1, fire: false, dodge: i < 2 } as never, h); // dold och på väg uppåt
      if ((g as unknown as { aiCloaked: boolean }).aiCloaked) cloaked++; moved = Math.max(moved, Math.abs(g.ship.y - y0));
      expect(e.eb!.lockTh).toBe(lth); expect(e.eb!.lockY).toBe(ly); expect(e.eb!.lockVT).toBe(lvt); expect(e.eb!.lockVY).toBe(lvy); }
    expect(cloaked).toBeGreaterThan(5); expect(moved).toBeGreaterThan(0.2);
    expect(r.shots.length).toBe(n0 + 1); expect(r.shots[n0].k).toBe('tung');
    const bolt = g.enemyBullets.find((x) => x.alive && x.kind === 'tung')!; expect(bolt.velTheta).toBeLessThan(0); // mot det låsta läget (skeppet ligger åt minus-hållet)
    expect(Math.abs(bolt.velY)).toBeLessThan(Math.abs(bolt.velTheta) * RADIUS * 0.25); // i huvudsak vågrätt mot låst höjd, inte upp mot det dolda skeppet
  });
  it('Elite Enforcer som kristallvakt: skjuter bolt enligt samma regler, behåller Elite-flaggan och tål tre träffar', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; const e = g.enemies[0]; e.elite = true; e.hp = ELITE_HP;
    for (let i = 0; i < 120 * 30; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(e.alive).toBe(true); expect(e.guard).toBeTruthy(); expect(e.elite).toBe(true); expect(e.hp).toBe(ELITE_HP);
    const tung = r.shots.filter((x) => x.k === 'tung'); expect(tung.length).toBeGreaterThanOrEqual(2); expect(r.shots.every((x) => x.k === 'tung')).toBe(true);
    for (let i = 1; i < tung.length; i++) expect(tung[i].t - tung[i - 1].t).toBeGreaterThanOrEqual(3 - 0.05);
    let hits = 0; // tre normala träffar (ett skott i taget lagt på vakten, som i eliteenforcer.test.ts)
    const ph = e.phase; // en förstörd fiende återkommer direkt i arenan: ny individ = annan phase
    for (let k = 0; k < 6 && e.alive && e.phase === ph; k++) { const b = g.bullets.find((x) => !x.alive)!; b.alive = true; b.theta = e.theta; b.y = e.y; b.velTheta = 0; b.velY = 0; b.life = 1; b.dmg = 1; hits++; keep(); g.update(1 / 120, idle as never, h); }
    expect(!e.alive || e.phase !== ph).toBe(true); expect(hits).toBe(ELITE_HP);
  });
  it('vanlig Enforcer (utan kristall) är oförändrad: skjuter bolt via sin hjärna, aldrig laser', () => {
    const { g } = mk(1), { r, h } = mkHooks(); r.g = g;
    for (let i = 0; i < 120 * 30; i++) g.update(1 / 120, idle as never, h);
    expect(r.shots.length).toBeGreaterThan(0); expect(r.shots.every((s) => s.k === 'tung')).toBe(true);
  });
});
