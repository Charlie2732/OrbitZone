import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning, TUNING } from '../../src/tuning';

beforeEach(resetTuning);
const idle = { moveX: 0, moveY: 0, fire: false };
const mkHooks = () => { const r = { charge: [] as number[], shots: [] as { k: string; t: number; guard: boolean }[], g: null as Game | null }; const h = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot(k: string) { r.shots.push({ k, t: r.g!.time, guard: r.g!.enemies.some((e) => e.alive && e.guard) }); }, cryoHit() {}, cryoResist() {}, geminiCharge() { r.charge.push(r.g!.time); } } as unknown as Hooks; return { r, h }; };
/** n Gemini ca 20 enheter från ett stillastående skepp, var och en med en kristall intill sig som hålls vid liv (så att de förblir vakter). */
const mk = (n: number) => {
  TUNING.enemyDodge = 0; const g = new Game(n, true);
  g.enemies.forEach((x, i) => { x.alive = i < n; if (i < n) { x.kind = 'tvilling'; x.theta = 0.42 + i * 0.08; x.y = 7 + i * 3; x.velTheta = 0; x.velY = 0; x.phase = 2.3 + i * 1.9; } });
  g.ship.theta = 0; g.ship.y = 9; g.ship.arrive = 0; g.introHold = 0;
  const keep = () => { for (let i = 0; i < n; i++) { const c = g.crystals[i]; c.alive = true; c.theta = 0.42 + i * 0.08; c.y = 7 + i * 3; c.life = 4; c.velY = 0; } };
  return { g, keep };
};

describe('kristallvaktande Gemini (bana 1) behåller Cryo Pulse', () => {
  it('vakten står kvar vid kristallen och avfyrar Cryo Pulse med samma förvarning och nedkylning, aldrig det gamla skottet', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; let guardFrames = 0, far = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); const e = g.enemies[0]; if (e.guard) guardFrames++; far = Math.max(far, Math.abs(e.y - 7)); }
    expect(guardFrames).toBeGreaterThan(120 * 38); // den vaktar hela tiden
    expect(far).toBeLessThan(4); // och håller sig vid kristallen (vaktens svävning)
    const cry = r.shots.filter((s) => s.k === 'cryo');
    expect(cry.length).toBeGreaterThanOrEqual(2); expect(r.shots.every((s) => s.k === 'cryo' && s.guard)).toBe(true);
    expect(r.charge.length).toBe(cry.length);
    cry.forEach((s, i) => { const w = s.t - r.charge[i]; expect(w).toBeGreaterThanOrEqual(0.8 - 0.02); expect(w).toBeLessThanOrEqual(1.0 + 0.04); });
    for (let i = 1; i < cry.length; i++) expect(cry[i].t - cry[i - 1].t).toBeGreaterThanOrEqual(10 - 0.05);
  });
  it('tre vakter: högst två projektiler inklusive laddningar, minst 2,5 s mellan avfyringar', () => {
    const { g, keep } = mk(3), { r, h } = mkHooks(); r.g = g; let maxLoad = 0;
    for (let i = 0; i < 120 * 40; i++) { keep(); g.update(1 / 120, idle as never, h); const live = g.enemyBullets.filter((b) => b.alive && b.kind === 'cryo').length, chg = g.enemies.filter((e) => e.alive && e.gb && e.gb.cState === 1).length; maxLoad = Math.max(maxLoad, live + chg); }
    const cry = r.shots.filter((s) => s.k === 'cryo');
    expect(cry.length).toBeGreaterThanOrEqual(3); expect(maxLoad).toBeLessThanOrEqual(2);
    for (let i = 1; i < cry.length; i++) expect(cry[i].t - cry[i - 1].t).toBeGreaterThanOrEqual(2.5 - 0.02);
  });
  it('Cloak avbryter vaktens laddning och inget skott avfyras mot det dolda läget', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; g.burst = true; const e = g.enemies[0];
    for (let i = 0; i < 120 * 60 && e.gb?.cState !== 1; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(e.gb?.cState).toBe(1); expect(e.guard).not.toBeNull();
    for (let i = 0; i < 2; i++) { keep(); g.update(1 / 120, { ...idle, dodge: true } as never, h); }
    const before = r.shots.length;
    for (let i = 0; i < 120 * 2; i++) { keep(); g.update(1 / 120, idle as never, h); }
    expect(e.gb?.cState).toBe(0); expect(r.shots.length).toBe(before);
  });
  it('vaktens sikte bygger på aktuell observation: den följer din rörelse (ca 5 Hz) och skotten leder åt det håll du rör dig', () => {
    const { g, keep } = mk(1), { r, h } = mkHooks(); r.g = g; const e = g.enemies[0]; type B = { n: number; mx: number; my: number; cReady: number };
    const brain = () => (e as unknown as { gb: B }).gb;
    let n0 = 0, lead = 0, tot = 0, lastMy = 0, seen = 0, frames = 0, worst = 0; const win = new Float32Array(288); let wi = 0, wsum = 0; // egen facit: din verkliga höjdfart i medel över samma 2,4 s
    for (let i = 0; i < 120 * 60; i++) {
      const t = i / 120; keep();
      const before = r.shots.length; if (brain()) lastMy = brain().my;
      g.update(1 / 120, { moveX: 0, moveY: Math.floor(t / 2.4) % 2 === 0 ? 0.5 : -0.5, fire: false } as never, h);
      const b = brain(); if (i === 60) n0 = b.n; // efter 0,5 s har den redan samplat
      wsum += g.ship.velY - win[wi]; win[wi] = g.ship.velY; wi = (wi + 1) % 288;
      if (i > 360) { frames++; const d = Math.abs(b.my - wsum / 288); worst = Math.max(worst, d); if (d < 1.5) seen++; }
      if (r.shots.length > before) { b.cReady = 0; // fler skott att mäta (den globala spärren på 2,5 s gäller ändå)
        const bl = g.enemyBullets.filter((x) => x.alive && x.kind === 'cryo').pop()!; const dy = g.ship.y - e.y;
        if (Math.abs(lastMy) > 2) { tot++; if (Math.sign(bl.velY - dy * 0.5) === Math.sign(lastMy) || Math.sign(bl.velY) === Math.sign(lastMy)) lead++; } }
    }
    expect(n0).toBeGreaterThanOrEqual(2); expect(brain().n).toBe(12); // ringbufferten fylls under vaktpasset
    expect(seen / frames, `störst avvikelse ${worst.toFixed(2)}`).toBeGreaterThan(0.9); // observationens medelfart följer din verkliga fart över samma fönster
    expect(e.guard).toBeTruthy();
    expect(tot).toBeGreaterThanOrEqual(5); expect(lead / tot).toBeGreaterThanOrEqual(0.7);
  });
  it('Cloak nollställer vaktens observation, och övergången vakt ↔ vanlig Gemini behåller den', () => {
    const { g, keep } = mk(1), { h, r } = mkHooks(); r.g = g; const e = g.enemies[0]; const brain = () => (e as unknown as { gb: { n: number; mx: number; my: number; seed: number } }).gb;
    for (let i = 0; i < 120 * 3; i++) { keep(); g.update(1 / 120, { moveX: 0, moveY: 0.5, fire: false } as never, h); }
    expect(e.guard).toBeTruthy(); const nGuard = brain().n; expect(nGuard).toBe(12);
    // kristallen försvinner: vanlig Gemini med samma hjärna och samma observation (ingen omstart)
    g.crystals.forEach((c) => { c.alive = false; });
    let minN = 99; for (let i = 0; i < 60; i++) { g.update(1 / 120, { moveX: 0, moveY: 0.5, fire: false } as never, h); minN = Math.min(minN, brain().n); }
    expect(e.guard).toBeFalsy(); expect(minN).toBe(12); expect(brain().seed).toBe(e.phase);
    // och tillbaka till vakt: observationen fortsätter
    e.theta = 0.42; e.y = 7; for (let i = 0; i < 120 * 4; i++) { keep(); if (!e.guard) { e.theta = 0.42; e.y = 7; } g.update(1 / 120, idle as never, h); }
    expect(e.guard).toBeTruthy(); expect(brain().n).toBe(12); expect(Math.abs(brain().my)).toBeLessThan(1); // stilla skepp: medelfarten har gått mot noll
    // Cloak: ingen sampling av det dolda läget, observationen börjar om
    g.burst = true; let nMax = 0, cloakFrames = 0;
    for (let i = 0; i < 120; i++) { keep(); g.update(1 / 120, { moveX: 0, moveY: 0, fire: false, dodge: i < 2 } as never, h); if ((g as unknown as { aiCloaked: boolean }).aiCloaked && i > 30) { cloakFrames++; nMax = Math.max(nMax, brain().n); } }
    expect(cloakFrames).toBeGreaterThan(0); expect(nMax).toBe(0);
  });
  it('återupptäckt efter Stealth: vakten läser bara perceive(), så din dolda rörelse syns inte i observationen förrän dess egen reaktionstid har gått', () => {
    const { g, keep } = mk(1), { h, r } = mkHooks(); r.g = g; g.burst = true; const e = g.enemies[0];
    const fly = (t: number) => (Math.floor(t / 1.2) % 2 === 0 ? 0.5 : -0.5);
    for (let i = 0; i < 120 * 3; i++) { keep(); g.update(1 / 120, { moveX: 0, moveY: fly(i / 120), fire: false } as never, h); }
    expect(e.guard).toBeTruthy(); expect(e.gb!.n).toBe(12);
    let phase = 0, blindAfter = 0, leak = 0, leakT = -1, stale = 0, movedHidden = 0, cloakStart = -1, cloakEnd = -1, seenAgain = -1; const cloaked = () => (g as unknown as { aiCloaked: boolean }).aiCloaked;
    for (let i = 0; i < 120 * 9; i++) {
      const t = i / 120; keep(); g.update(1 / 120, { moveX: 0, moveY: fly(t + 3), fire: false, dodge: i < 2 } as never, h);
      const p = g.perceive(e.phase), pv = p.velY, real = g.ship.velY, b = e.gb!;
      if (phase === 0 && cloaked()) { phase = 1; cloakStart = t; }
      if (phase === 1 && !cloaked()) { phase = 2; cloakEnd = t; }
      if (phase >= 1 && phase < 3) { // dold, eller synlig men ännu inte återupptäckt av just den här individen
        if (phase === 2 && pv !== 0) { phase = 3; seenAgain = t; continue; }
        if (Math.abs(real) > 1) movedHidden++;
        if (b.my !== 0 || b.mx !== 0) { if (t - cloakStart < 0.25) stale++; else { leak++; leakT = t; } } // ingen dold rörelse i observationen; den gamla bilden (från före Stealth) släpps vid nästa beslut, högst ca 0,2 s
        if (phase === 2) blindAfter++;
        expect(b.cState).toBe(0); // och ingen laddning hinner bli skott mot ett läge den inte ser (laddning avbryts vid Stealth)
      }
    }
    expect(cloakEnd).toBeGreaterThan(4.5); expect(movedHidden).toBeGreaterThan(120 * 3); // du rörde dig verkligen medan du var dold
    expect(seenAgain - cloakEnd).toBeGreaterThanOrEqual(0.4 - 0.02); expect(seenAgain - cloakEnd).toBeLessThanOrEqual(1.2 + 0.02); // den befintliga individuella reaktionstiden (0,4–1,2 s)
    expect(blindAfter).toBeGreaterThan(40); expect(leak, `vid ${leakT.toFixed(2)} s`).toBe(0); expect(stale).toBeLessThanOrEqual(30);
    expect(Math.abs(e.gb!.my) + e.gb!.n).toBeGreaterThan(0); // därefter observerar den igen
  });
});
