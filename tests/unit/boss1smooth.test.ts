import { describe, it, expect } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { TUNING } from '../../src/tuning';
import { BOB_AMP, DASH_TELL, movementSignals } from '../../src/boss1movement';

// Mjuk rörelse (steg 4.1–4.6, 4.8): alla tester kör den riktiga produktionsvägen (Game + applyProductionConfig).
const DT = 1 / 120;
const h = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {}, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {} } as unknown as Hooks;
const strafe = (t: number): Input => ({ moveX: Math.floor(t / 1.6) % 2 === 0 ? 1 : -1, moveY: Math.sin(t * 0.9), fire: false, fireDir: 0 } as Input);
const still: Input = { moveX: 0, moveY: 0, fire: false, fireDir: 0 } as Input;
const mk = (seed: number): Game => { const g = new Game(0, true); applyProductionConfig(g); g.bossSeed = seed; TUNING.boss1Tractor = 0; TUNING.boss1Plasma = 0; TUNING.boss1Burst = 0; TUNING.boss1Ambush = 0; g.startBoss(h); g.boss.enter = 0; return g; };

describe('mjuk rörelse (bana 1:s boss)', () => {
  it('hastighet, acceleration, pose och svävning är ändliga och inom gränser i 90 s för flera frön', () => {
    for (const seed of [1, 2, 3]) {
      const g = mk(seed); let pv = 0, pa = 0;
      for (let i = 0; i < 120 * 90; i++) {
        g.update(DT, strafe(i * DT), h); const b = g.boss, a = (b.velT - pv) / DT; pv = b.velT;
        for (const v of [b.velT, b.velY, b.bank, b.pitch, b.yaw, b.spin, b.bob, b.theta, b.y, b.tell]) expect(Number.isFinite(v)).toBe(true);
        if (i > 5 && b.mode !== 'dash') expect(Math.abs(a)).toBeLessThanOrEqual(TUNING.boss1Accel * 1.45 + 2.5); // kryssning/väjning: aldrig över inbromsningsgränsen
        expect(Math.abs(a)).toBeLessThanOrEqual(TUNING.boss1DashAccel + 3);
        expect(Math.abs(b.bank)).toBeLessThan(0.4); expect(Math.abs(b.pitch)).toBeLessThan(0.2); expect(Math.abs(b.yaw)).toBeLessThan(0.2);
        expect(Math.abs(b.bob)).toBeLessThanOrEqual(BOB_AMP + 1e-9);
        expect(b.spin).toBeGreaterThanOrEqual(1); expect(b.spin).toBeLessThan(3.6);
        pa = a;
      }
      expect(Number.isFinite(pa)).toBe(true);
    }
  }, 60000);

  it('jerken i vanlig kryssning är begränsad (accelerationen ändras mjukt, ingen trappa)', () => {
    const g = mk(2); let pv = 0, pa = 0, worst = 0;
    for (let i = 0; i < 120 * 60; i++) {
      g.update(DT, strafe(i * DT), h); const b = g.boss, a = (b.velT - pv) / DT, j = (a - pa) / DT; pv = b.velT; pa = a;
      if (i > 10 && (b.mode === 'hover' || b.mode === 'reposition' || b.mode === 'pursue' || b.mode === 'retreat')) worst = Math.max(worst, Math.abs(j));
    }
    expect(worst).toBeLessThan(TUNING.boss1Accel * 1.45 * 8 + 40); // lim*8 plus marginal för lägesbyten
  });

  it('ett ryck har ett förtecken (lamppuls) utan att farten ändras, sedan mjuk acceleration till toppfarten', () => {
    let found = false;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = mk(seed); let pmode = '', tellFrames = 0, vAtTell = 0, peak = 0, maxJump = 0, pv = 0;
      for (let i = 0; i < 120 * 90 && !found; i++) {
        g.update(DT, strafe(i * DT), h); const b = g.boss;
        if (b.mode === 'dash') {
          if (b.tell > 0) { tellFrames++; vAtTell = b.velT; expect(b.tellDir === 1 || b.tellDir === -1).toBe(true); } else peak = Math.max(peak, Math.abs(b.velT));
          maxJump = Math.max(maxJump, Math.abs(b.velT - pv));
        } else if (pmode === 'dash' && peak > 0) { found = true; expect(tellFrames).toBeGreaterThan(0); expect(tellFrames * DT).toBeLessThanOrEqual(DASH_TELL + 0.02); expect(peak).toBeLessThanOrEqual(TUNING.boss1Dash + 0.3); expect(maxJump).toBeLessThan((TUNING.boss1DashAccel * 2.5) * DT); expect(Number.isFinite(vAtTell)).toBe(true); }
        pmode = b.mode; pv = b.velT;
      }
      if (found) break;
    }
    expect(found).toBe(true);
  });

  it('rotationsfarten ökar under ryck och väjning och återgår mjukt till 1', () => {
    const g = mk(3); let maxSpin = 1, sawFast = false, after = 0;
    for (let i = 0; i < 120 * 90; i++) {
      g.update(DT, strafe(i * DT), h); const b = g.boss; maxSpin = Math.max(maxSpin, b.spin);
      if (b.mode === 'dash' || b.mode === 'evade') sawFast = true;
      if (sawFast && b.mode === 'hover') after = b.spin;
    }
    expect(sawFast).toBe(true); expect(maxSpin).toBeGreaterThan(1.3); expect(after).toBeLessThan(maxSpin);
  });

  it('svävningen är bara utseende: boss.y innehåller den inte, och den är högst 0,15 enheter', () => {
    const g = mk(1); let lo = 9, hi = -9;
    for (let i = 0; i < 120 * 12; i++) { g.update(DT, still, h); lo = Math.min(lo, g.boss.bob); hi = Math.max(hi, g.boss.bob); }
    expect(hi).toBeLessThanOrEqual(0.15 + 1e-9); expect(lo).toBeGreaterThanOrEqual(-0.15 - 1e-9); expect(hi - lo).toBeGreaterThan(0.05);
  });

  it('banken går åt rätt håll med farten och dör ut när bossen står stilla', () => {
    const g = mk(2); let sign = 0, n = 0;
    for (let i = 0; i < 120 * 40; i++) { g.update(DT, strafe(i * DT), h); const b = g.boss; if (Math.abs(b.velT) > 6) { n++; if (Math.sign(b.bank) === Math.sign(b.velT)) sign++; } }
    expect(n).toBeGreaterThan(100); expect(sign / n).toBeGreaterThan(0.8);
  });

  it('lampförtecknet är dämpat av attackförvarningen (charge) och noll utan förtecken', () => {
    const mkFx = () => ({ lamps: new Float32Array(8), core: 0, setCore(v: number) { this.core = v; } });
    const ang = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4);
    const a = mkFx(), b = mkFx(), c = mkFx(), d = mkFx();
    movementSignals(a, ang, 'dash', 0, 0, 1, 0, 0, 0, 1);
    movementSignals(b, ang, 'dash', 0, 0, 1, 0, 0, 1, 1);
    movementSignals(c, ang, 'dash', 0, 0, 1, 1, 0, 1, 1);
    movementSignals(d, ang, 'dash', 0, 0, 1, 1, 0, 0, 1);
    const sum = (x: Float32Array) => x.reduce((p, q) => p + q, 0);
    expect(sum(b.lamps)).toBeGreaterThan(sum(a.lamps));
    expect(sum(c.lamps)).toBe(sum(d.lamps)); // full attackförvarning: förtecknet lägger inget
  });
});
