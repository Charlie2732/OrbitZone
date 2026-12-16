// Bana 1:s filmiska entré: körs som i produktion (applyProductionConfig). Se src/boss1entrance.ts.
import { describe, it, expect, beforeEach } from 'vitest';
import { Game, applyProductionConfig, type Hooks, type Input } from '../../src/entities';
import { ENTER_TIME } from '../../src/boss';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS as R, angleDiff, wrapAngle } from '../../src/world';
import { ENTRANCE_TOTAL, WAVE_START, energy, LAP_END, lampLevel, coreLevel, hpFill, alarmFade, programWeight, envBoost, waveRadius, waveAlpha, WAVE_LIFE } from '../../src/boss1entrance';

const DT = 1 / 120;
const none: Input = { moveX: 0, moveY: 0, fire: false, fireDir: 0 };
const mkH = (): Hooks & { deaths: number; arrived: number } => {
  const h = { deaths: 0, arrived: 0, shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() {}, crystal() {}, bossHit() {}, bossDied() {}, bossArrived() { h.arrived++; } };
  return h as never;
};
beforeEach(resetTuning);

function start(seed = 3, o: { theta?: number; y?: number; phantom?: boolean; level?: number } = {}) {
  const g = new Game(0, false), h = mkH();
  applyProductionConfig(g);
  g.bossSeed = seed;
  if (o.phantom) g.burst = true;
  g.ship.theta = o.theta ?? 0; g.ship.y = o.y ?? 9;
  g.startBoss(h);
  return { g, h };
}
const frame = (g: Game, h: Hooks, inp: Input = none, scale = 1): void => g.update(DT * scale, inp, h);

describe('bana 1:s filmiska entré', () => {
  it('varar 4,0 s i spelklockan och lämnar över exakt då; andra banor behåller 3,5 s', () => {
    const { g, h } = start();
    expect(g.boss.enterTotal).toBe(ENTRANCE_TOTAL);
    expect(ENTRANCE_TOTAL).toBe(4);
    let n = 0; while (g.boss.enter > 0 && n < 2000) { frame(g, h); n++; }
    expect(n * DT).toBeGreaterThan(3.97); expect(n * DT).toBeLessThan(4.03);
    expect(h.arrived).toBe(1);
    const g2 = new Game(0, false); applyProductionConfig(g2); g2.level = 2; g2.startBoss(mkH());
    expect(g2.boss.enterTotal).toBe(ENTER_TIME);
  });

  it('bossen kommer ovanifrån, hamnar framför dig och rör sig mjukt: inga hopp, begränsad acceleration, ingen teleport', () => {
    const { g, h } = start();
    const b = g.boss; let pt = b.theta, py = b.y, pvx = 0, pvy = 0, maxA = 0, maxStep = 0, first = 2; // första steget flyttar bossen från startläget till entréns första bild (ovanför bildens kant, osynlig)
    const y0: number[] = [];
    while (b.enter > 0) {
      frame(g, h);
      const vx = angleDiff(b.theta, pt) * R / DT, vy = (b.y - py) / DT;
      if (first <= 0) { maxA = Math.max(maxA, Math.hypot(vx - pvx, vy - pvy) / DT); maxStep = Math.max(maxStep, Math.hypot(vx, vy) * DT); }
      first--; pvx = vx; pvy = vy; pt = b.theta; py = b.y; y0.push(b.y);
    }
    expect(y0[2]).toBeGreaterThan(y0[y0.length - 1] + 8); // början högt ovanför platsen
    expect(maxStep).toBeLessThan(0.5); // < 60 enheter/s
    expect(maxA).toBeLessThan(120);
    const ahead = angleDiff(b.theta, g.ship.theta) * R;
    expect(ahead).toBeGreaterThan(8); expect(ahead).toBeLessThan(20);
    expect(Math.abs(b.y - 10.44)).toBeLessThan(2); // BOSS_BASE_Y
  });

  it('är oskadlig och skadar ingenting: hp, attacktider, kulor och krock', () => {
    const { g, h } = start();
    const b = g.boss, hp = b.hp, ring = b.ringTimer;
    g.ship.theta = wrapAngle(b.theta); g.ship.y = b.y; // rakt in i bossen
    for (let i = 0; i < 4 * 120 + 5; i++) { frame(g, h, { moveX: 0, moveY: 0, fire: true, fireDir: 1 }); if (b.enter > 0) { expect(b.hp).toBe(hp); expect(b.ringTimer).toBe(ring); expect(b.beam).toBe('off'); } }
    expect(h.deaths).toBe(0);
    expect(g.enemyBullets.some((x) => x.alive)).toBe(false);
  });

  it('ingen krockskada vid överlämningen även om du står i bossen; den räknas först efter att du varit utanför', () => {
    const { g, h } = start();
    const b = g.boss;
    while (b.enter > 0) { g.ship.theta = b.theta; g.ship.y = b.y; frame(g, h); }
    expect(g.contactSafe).toBe(true);
    for (let i = 0; i < 60; i++) { g.ship.theta = b.theta; g.ship.y = b.y; frame(g, h); }
    expect(h.deaths).toBe(0);
  });

  it('spelaren styr fullt hela entrén', () => {
    const { g, h } = start();
    const t0 = g.ship.theta;
    for (let i = 0; i < 120; i++) frame(g, h, { moveX: 1, moveY: 0, fire: false, fireDir: 0 });
    expect(Math.abs(angleDiff(g.ship.theta, t0))).toBeGreaterThan(0.2);
  });

  it('hjärnan tar över utan hopp i läge, fart, lutning och rotation', () => {
    const { g, h } = start(5);
    const b = g.boss;
    let prev = { th: b.theta, y: b.y }, v = { x: 0, y: 0 }, last = { vx: 0, vy: 0 };
    while (b.enter > 0) { frame(g, h); last = { vx: angleDiff(b.theta, prev.th) * R / DT, vy: (b.y - prev.y) / DT }; prev = { th: b.theta, y: b.y }; }
    const atEnd = { bank: b.bank, pitch: b.pitch, yaw: b.yaw, spin: b.spin, velT: b.velT, velY: b.velY };
    expect(Math.abs(atEnd.bank)).toBeLessThan(0.05); expect(Math.abs(atEnd.pitch)).toBeLessThan(0.05); expect(Math.abs(atEnd.yaw)).toBeLessThan(0.05);
    expect(atEnd.spin).toBeCloseTo(1, 1);
    v = { x: last.vx, y: last.vy };
    let maxJump = 0, pv = v;
    for (let i = 0; i < 120; i++) {
      frame(g, h);
      const vx = angleDiff(b.theta, prev.th) * R / DT, vy = (b.y - prev.y) / DT;
      maxJump = Math.max(maxJump, Math.hypot(vx - pv.x, vy - pv.y)); pv = { x: vx, y: vy }; prev = { th: b.theta, y: b.y };
    }
    expect(maxJump).toBeLessThan(2.5); // bara hjärnans egen acceleration: ingen stöt
    expect(b.mode).toBeDefined();
  });

  it('bana 1:s tefat har ingen skottring: inga ringskott efter entrén', () => {
    const { g, h } = start();
    const b = g.boss;
    while (b.enter > 0) frame(g, h);
    let balls = 0; for (let i = 0; i < 120 * 6; i++) { frame(g, h); balls += g.enemyBullets.filter((x) => x.alive && x.kind === 'boll').length; }
    expect(balls).toBe(0);
  });

  it('klarar helfart, tvära riktningsbyten och sömmen vid ±π', () => {
    for (const th of [Math.PI - 0.1, -Math.PI + 0.05, 0]) {
      const { g, h } = start(7, { theta: th });
      const b = g.boss; let pt = b.theta, maxStep = 0, i = 0;
      while (b.enter > 0) { frame(g, h, { moveX: Math.floor(i / 40) % 2 ? 1 : -1, moveY: 0, fire: false, fireDir: 0 }); i++; if (i > 1) maxStep = Math.max(maxStep, Math.abs(angleDiff(b.theta, pt)) * R); pt = b.theta; expect(Number.isFinite(b.theta) && Number.isFinite(b.y)).toBe(true); }
      expect(maxStep).toBeLessThan(0.6);
    }
  });

  it('håller sig innanför banan nära tak och golv', () => {
    for (const y of [1, 17.5]) {
      const { g, h } = start(2, { y }); const b = g.boss; let lo = 99;
      while (b.enter > 0) { frame(g, h, { moveX: 0, moveY: y > 9 ? 1 : -1, fire: false, fireDir: 0 }); lo = Math.min(lo, b.y); }
      expect(lo).toBeGreaterThan(4.2); expect(b.y).toBeLessThan(17);
    }
  });

  it('slow motion sträcker entrén i spelets tid och ger samma bana', () => {
    const a = start(4), c = start(4);
    while (a.g.boss.enter > 0) frame(a.g, a.h);
    let n = 0; while (c.g.boss.enter > 0 && n < 5000) { frame(c.g, c.h, none, 0.5); n++; }
    expect(n * DT).toBeGreaterThan(7.9);
    expect(Math.abs(angleDiff(a.g.boss.theta, c.g.boss.theta)) * R).toBeLessThan(3);
  });

  it('låg bildhastighet (60 och 30 fps) ger samma slutläge som 120', () => {
    const run = (dt: number) => { const { g, h } = start(6); while (g.boss.enter > 0) g.update(dt, none, h); return g.boss; };
    const a = run(1 / 120), b = run(1 / 60), c = run(1 / 30);
    expect(Math.abs(angleDiff(a.theta, b.theta)) * R).toBeLessThan(0.4); expect(Math.abs(angleDiff(a.theta, c.theta)) * R).toBeLessThan(0.8);
    expect(Math.abs(a.y - c.y)).toBeLessThan(0.5);
  });

  it('Phantom osynlig vid överlämningen: hjärnan får bara senast sedda läget, inte det verkliga', () => {
    const { g, h } = start(8, { phantom: true });
    const b = g.boss; let n = 0;
    while (b.enter > 0) { frame(g, h); n++; }
    const seen = g.entr.lastSeen; const seenTheta = seen.theta;
    g.ship.dodgeLeft = 1; g.ship.theta = wrapAngle(seenTheta + 2.5); g.ship.y = 15; // flyttar sig långt medan osynlig
    frame(g, h);
    expect(n).toBeGreaterThan(400);
    // hjärnans bild är inte det verkliga läget (2,5 rad bort): bossen har inte rusat dit
    expect(Math.abs(angleDiff(b.theta, g.ship.theta)) * R).toBeGreaterThan(20);
  });

  it('omstart under entrén startar om rent', () => {
    const { g, h } = start(9);
    for (let i = 0; i < 200; i++) frame(g, h);
    g.startBoss(h);
    expect(g.boss.enter).toBe(ENTRANCE_TOTAL); expect(g.entr.t).toBe(0);
    let n = 0; while (g.boss.enter > 0 && n < 2000) { frame(g, h); n++; }
    expect(n * DT).toBeGreaterThan(3.97);
  });

  it('gamla entrén kvar när den filmiska stängs av', () => {
    TUNING.boss1Entrance = 0;
    const { g } = start();
    expect(g.boss.enterTotal).toBe(ENTER_TIME); expect(g.entranceOn).toBe(false);
  });
});

describe('säker startposition och krockskydd vid överlämningen', () => {
  const toBoss = (g: Game): 1 | -1 => (angleDiff(g.boss.theta, g.ship.theta) >= 0 ? 1 : -1);
  type Ctl = (t: number, g: Game) => Input;
  const ctls: Record<string, Ctl> = {
    'full fart framåt': () => ({ moveX: 1, moveY: 0, fire: true, fireDir: 1 }),
    'full fart bakåt': () => ({ moveX: -1, moveY: 0, fire: true, fireDir: -1 }),
    'ryck var 0,3 s': (t) => { const d = Math.floor(t / 0.3) % 2 ? 1 : -1; return { moveX: d, moveY: 0, fire: true, fireDir: d }; },
    'ryck var 0,15 s med höjd': (t) => { const d = Math.floor(t / 0.15) % 2 ? 1 : -1; return { moveX: d, moveY: Math.sin(t * 9), fire: true, fireDir: d }; },
    'jaga bossen': (_t, g) => { const d = toBoss(g); return { moveX: d, moveY: 0, fire: true, fireDir: d }; },
    'extrem: tvärvänd 3,8 s': (t) => (t < 3.8 ? { moveX: 1, moveY: 0, fire: true, fireDir: 1 } : { moveX: -1, moveY: 0, fire: true, fireDir: -1 }),
    'extrem: ryck var 0,05 s sista 0,6 s': (t, g) => { if (t < 3.4) { const d = toBoss(g); return { moveX: d, moveY: 0, fire: true, fireDir: d }; } const d = Math.floor(t / 0.05) % 2 ? 1 : -1; return { moveX: d, moveY: 0, fire: true, fireDir: d }; },
  };
  const run = (ctl: Ctl, seed: number, th = 0) => {
    const { g, h } = start(seed, { theta: th }); const b = g.boss; let t = 0, pt = b.theta, py = b.y, pvx = 0, pvy = 0, maxLate = 0, maxStep = 0, minX = 1e9, n = 0;
    const side0 = Math.sign(angleDiff(b.theta, g.ship.theta));
    while (b.enter > 0 && t < 6) {
      frame(g, h, ctl(t, g)); t += DT; n++;
      const vx = angleDiff(b.theta, pt) * R / DT, vy = (b.y - py) / DT;
      if (n > 3) { maxStep = Math.max(maxStep, Math.hypot(vx, vy) * DT); if (t > 2.6) maxLate = Math.max(maxLate, Math.hypot(vx - pvx, vy - pvy) / DT); }
      if (Math.abs(b.y - g.ship.y) < 4.5) minX = Math.min(minX, Math.abs(angleDiff(b.theta, g.ship.theta) * R));
      pvx = vx; pvy = vy; pt = b.theta; py = b.y;
    }
    const dx = angleDiff(b.theta, g.ship.theta) * R;
    return { g, h, dx: Math.abs(dx), dy: b.y - g.ship.y, maxLate, maxStep, minX, sameSide: Math.sign(dx) === side0, t };
  };
  for (const [name, ctl] of Object.entries(ctls)) {
    it('överlämning på ≥ 10 enheters avstånd, utanför träffytan och med rimlig acceleration: ' + name, () => {
      for (const seed of [1, 2, 3, 4]) for (const th of [0, Math.PI - 0.15]) {
        const r = run(ctl, seed, th);
        expect(r.t).toBeGreaterThan(3.97); expect(r.t).toBeLessThan(4.03); // längden är oförändrad
        expect(r.dx).toBeGreaterThanOrEqual(10); // säkert avstånd (mål 14)
        expect(r.g.contactSafe).toBe(false); // ingen ligger i träffytan: inget skydd behövs
        expect(r.maxLate).toBeLessThan(38.7); // efter ankomsten aldrig över hjärnans egen gräns
        expect(r.maxStep).toBeLessThan(0.5); // inget hopp
        expect(Math.abs(r.dx)).toBeLessThan(31.8); // inom synfältet
      }
    });
  }
  it('stilla och full fart ger målavståndet 14 (släpet kompenseras)', () => {
    expect(run(() => ({ moveX: 0, moveY: 0, fire: false, fireDir: 0 }), 1).dx).toBeCloseTo(14, 0);
    expect(run(ctls['full fart framåt'], 1).dx).toBeGreaterThan(13); expect(run(ctls['full fart bakåt'], 1).dx).toBeGreaterThan(13);
  });
  it('sidan är stabil: bossen byter aldrig sida om dig under entrén vid täta riktningsbyten', () => {
    for (const k of ['ryck var 0,3 s', 'ryck var 0,15 s med höjd', 'extrem: ryck var 0,05 s sista 0,6 s']) expect(run(ctls[k], 2).sameSide).toBe(true);
  });
  it('hela entrén igenom håller bossen ≥ 10 enheter i sidled (vid samma höjd) även när du jagar den', () => {
    for (const k of ['full fart framåt', 'full fart bakåt', 'jaga bossen', 'ryck var 0,3 s']) expect(run(ctls[k], 3).minX).toBeGreaterThanOrEqual(10);
  });
  it('krockskyddet varar högst 1,5 s efter överlämningen, även om du står kvar i bossen', () => {
    const { g, h } = start(); const b = g.boss;
    while (b.enter > 0) frame(g, h);
    g.ship.theta = b.theta; g.ship.y = b.y; // du flyttar in i bossen precis vid överlämningen
    g.contactSafeT = 1.5; // som om du varit inne vid överlämningen
    let diedAt = -1;
    for (let i = 0; i < 3 * 120 && diedAt < 0; i++) { g.ship.theta = b.theta; g.ship.y = b.y; frame(g, h); if (h.deaths > 0) diedAt = i * DT; }
    expect(diedAt).toBeGreaterThan(1.4); expect(diedAt).toBeLessThan(1.7);
  });
  it('skyddet slutar direkt när du lämnat bossen: att flyga in igen ger krockskada', () => {
    const { g, h } = start(); const b = g.boss;
    while (b.enter > 0) frame(g, h);
    g.contactSafeT = 1.5; g.ship.theta = b.theta; g.ship.y = b.y; frame(g, h); expect(g.contactSafe).toBe(true);
    g.ship.theta = wrapAngle(b.theta + 20 / R); frame(g, h); expect(g.contactSafe).toBe(false);
    g.ship.theta = b.theta; g.ship.y = b.y; frame(g, h); frame(g, h);
    expect(h.deaths).toBe(1);
  });
  it('osynlig Phantom vid slutet: bossen styrs av senast sedda läget, inte av den verkliga positionen', () => {
    const a = start(8, { phantom: true }), c = start(8, { phantom: true });
    for (let i = 0; i < 3.3 * 120; i++) { frame(a.g, a.h); frame(c.g, c.h); }
    for (let i = 0; i < 0.6 * 120; i++) { a.g.ship.dodgeLeft = 1; c.g.ship.dodgeLeft = 1; a.g.ship.theta = wrapAngle(a.g.ship.theta + 0.0); c.g.ship.theta = wrapAngle(0.8); frame(a.g, a.h); frame(c.g, c.h); } // c flyger iväg osynlig, a står kvar
    expect(Math.abs(angleDiff(a.g.boss.theta, c.g.boss.theta)) * R).toBeLessThan(1.5); // samma bana trots olika verkliga lägen
  });
});

describe('entréns utseendekurvor', () => {
  it('lamporna är nästan släckta först, går två varv och tonar till vanligt mönster', () => {
    const sum = (t: number) => { let s = 0; for (let i = 0; i < 24; i++) s += lampLevel(t, i); return s / 24; };
    expect(sum(0.2)).toBeLessThan(0.12);
    expect(sum(1.5)).toBeLessThan(0.3);
    let peaks = 0, up = false; // lampa 12 passeras av huvudet en gång per varv: två varv under aktiveringen
    for (let t = 2.5; t < 3.5; t += 0.002) { const v = lampLevel(t, 12); if (!up && v > 1.0) { peaks++; up = true; } else if (up && v < 0.7) up = false; }
    expect(peaks).toBe(2);
    expect(programWeight(1)).toBe(1); expect(programWeight(4)).toBe(0);
  });
  it('kärnan laddas, aldrig över bloomtaket, och hälsomätaren fylls 0→1 under aktiveringen', () => {
    let mx = 0; for (let t = 0; t <= 4; t += 0.005) mx = Math.max(mx, coreLevel(t));
    expect(mx).toBeLessThanOrEqual(3.2);
    expect(coreLevel(0)).toBeLessThan(0.15);
    expect(hpFill(2.5)).toBe(0); expect(hpFill(WAVE_START)).toBeCloseTo(1, 5); expect(hpFill(3)).toBeGreaterThan(0.4); expect(hpFill(3)).toBeLessThan(0.6);
    expect(alarmFade(0)).toBe(1); expect(alarmFade(3.4)).toBe(0);
  });
  it('laddningen E är jämn och stigande: 0 vid 2,5 s, 1,0 exakt när vågen släpps, inga hopp', () => {
    expect(energy(2.4)).toBe(0); expect(energy(2.5)).toBe(0); expect(energy(WAVE_START)).toBeCloseTo(1, 6); expect(energy(4)).toBe(1);
    let prev = 0, maxStep = 0;
    for (let t = 2.5; t <= 3.6; t += 0.001) { const e = energy(t); expect(e).toBeGreaterThanOrEqual(prev - 1e-12); maxStep = Math.max(maxStep, e - prev); prev = e; }
    expect(maxStep).toBeLessThan(0.0025); // ≤ 0,25 % per ms: ingen språngvis fyllning
  });
  it('lamporna tänds i en tydlig sekvens: varje passerad lampa förblir tänd och antalet tända växer med laddningen', () => {
    const lit = (t: number, min: number) => { let n = 0; for (let i = 0; i < 24; i++) if (lampLevel(t, i) > min) n++; return n; };
    // efter varv 1 (≈2,92 s) är alla lampor över vilonivån; före starten ingen
    expect(lit(2.45, 0.2)).toBe(0);
    const a = lit(2.7, 0.2), b = lit(2.9, 0.2);
    expect(b).toBeGreaterThanOrEqual(a); expect(a).toBeGreaterThan(3); expect(a).toBeLessThan(24);
    for (let i = 0; i < 24; i++) expect(lampLevel(2.95, i)).toBeGreaterThan(0.4); // efter varv 1 är alla tända (svagt)
    expect(lampLevel(2.5, 10)).toBeLessThan(0.06); // och före huvudet är de släckta
    for (let i = 0; i < 20; i++) expect(lampLevel(LAP_END - 0.05, i)).toBeGreaterThan(0.9); // under varv 2 stiger de passerade till full nivå
    // en tidigt passerad lampa (0) lyser kvar medan en sen (20) ännu inte tänts
    expect(lampLevel(2.65, 0)).toBeGreaterThan(lampLevel(2.65, 20) + 0.1);
  });
  it('reflexförstärkningen är tillbaka på noll efter vågen och vågen klingar ut mjukt', () => {
    expect(envBoost(0)).toBe(0); expect(envBoost(4.6)).toBeLessThan(0.02);
    expect(waveRadius(0)).toBe(0); expect(waveRadius(WAVE_LIFE)).toBe(1);
    let prev = waveAlpha(0.1), maxDrop = 0;
    for (let s = 0.11; s <= WAVE_LIFE; s += 0.01) { const a = waveAlpha(s); maxDrop = Math.max(maxDrop, prev - a); prev = a; }
    expect(maxDrop).toBeLessThan(0.05); expect(waveAlpha(WAVE_LIFE)).toBe(0);
  });
});
