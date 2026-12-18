import { describe, it, expect, beforeEach } from 'vitest';
import { Game, FILL_GOAL, LIVES, type Hooks } from '../../src/entities';
import { bossShape } from '../../src/boss';
import { resetTuning, TUNING } from '../../src/tuning';
import { RADIUS, angleDiff as angleD } from '../../src/world';

const none = { moveX: 0, moveY: 0, fire: false, fireDir: 0 as const };
type H = Hooks & { deaths: number; over: number; hits: number; eyeHits: number; died: number; crystals: number };
const mk = (): H => {
  const h = {
    deaths: 0, over: 0, hits: 0, eyeHits: 0, died: 0, crystals: 0,
    shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() { h.deaths++; }, gameOver() { h.over++; },
    crystal() { h.crystals++; }, bossHit(eye: boolean) { h.hits++; if (eye) h.eyeHits++; }, bossDied() { h.died++; },
  };
  return h as unknown as H;
};
beforeEach(resetTuning);

const shoot = (g: Game, theta: number, y: number) => {
  const b = g.bullets.find((x) => !x.alive)!;
  b.alive = true; b.theta = theta; b.y = y; b.velTheta = 0; b.life = 1;
};
/** Skjuter ner en fiende rakt framför skeppet och returnerar var den stod. */
const killOne = (g: Game, h: Hooks) => {
  const e = g.enemies.find((x) => x.alive)!;
  e.kind = 'spets'; e.theta = g.ship.theta + 0.5; e.y = g.ship.y; e.velTheta = 0; e.velY = 0;
  shoot(g, e.theta, e.y);
  const at = { theta: e.theta, y: e.y };
  g.update(1 / 120, none, h);
  return at;
};

describe('bossen', () => {
  it('syns bara med ?boss och gör annars inget', () => {
    const g = new Game(0, false), h = mk();
    g.ship.shield = 0; g.ship.theta = 0.12; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(false);
    expect(g.ship.alive).toBe(true);
  });
  it('flyger du in i bossen exploderar du, förbi går bra', () => {
    const g = new Game(0, false), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    g.update(1 / 120, none, h);
    g.ship.shield = 0; g.ship.theta = g.boss.theta + 1; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(true);
    g.ship.theta = g.boss.theta; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(false);
  });
  it('ögat tar mer skada än kroppen, och bossen blinkar vid träff', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    g.ship.theta = g.boss.theta + 1; // skeppet till höger: ögat sitter på den sidan
    const sh = bossShape(), hp0 = g.boss.hp;
    shoot(g, g.boss.theta + (sh.eyeDx) / RADIUS, g.boss.y + sh.eyeDy);
    g.update(1 / 120, none, h);
    expect(hp0 - g.boss.hp).toBe(3);
    expect(h.eyeHits).toBe(1);
    expect(g.boss.flash).toBeGreaterThan(0);
    const hp1 = g.boss.hp;
    shoot(g, g.boss.theta - sh.rx * 0.8 / RADIUS, g.boss.y);
    g.update(1 / 120, none, h);
    expect(hp1 - g.boss.hp).toBe(1);
  });
  it('skott som missar bossen flyger förbi', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    const hp0 = g.boss.hp;
    shoot(g, g.boss.theta, g.boss.y + bossShape().ry * 2 + 2);
    g.update(1 / 120, none, h);
    expect(g.boss.hp).toBe(hp0);
  });
  it('bossen besegrad: spelet är vunnet och ingen ny boss kommer', () => {
    const g = new Game(5, true), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    g.boss.hp = 1;
    shoot(g, g.boss.theta, g.boss.y);
    g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(false);
    expect(g.state).toBe('won');
    expect(h.died).toBe(1);
    g.crystalPoints = FILL_GOAL; g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(false);
  });
});

describe('bossens attacker', () => {
  beforeEach(() => { TUNING.bossLaserEvery = 10; }); // lasern är av i spelet, men koden testas
  it('lasern är avstängd som standard', () => {
    resetTuning();
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    for (let i = 0; i < 120 * 25; i++) { g.update(1 / 120, none, h); expect(g.boss.beam).toBe('off'); }
  });
  const run = (g: Game, h: Hooks, secs: number) => { for (let i = 0; i < secs * 120; i++) g.update(1 / 120, none, h); };
  it('alla kulor går framåt, och fortare än bossen när den jagar dig', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0; g.boss.ringTimer = 0.001;
    g.ship.theta = g.boss.theta + 1.5; g.ship.y = g.boss.y; g.boss.velT = 11;
    g.update(1 / 120, none, h);
    const ring = g.enemyBullets.filter((b) => b.alive && b.kind === 'boll');
    expect(Math.min(...ring.map((b) => b.velTheta * RADIUS))).toBeGreaterThan(g.boss.velT * 0.9);
  });
  it('ringen har en lucka att slinka igenom', () => {
    const g = new Game(0, true), h = mk(); g.level = 4; // bana 1:s tefat har ingen skottring längre: ringen gäller övriga bossar
    g.startBoss(h); g.boss.enter = 0; g.boss.ringTimer = 0.001;
    g.update(1 / 120, none, h);
    expect(g.enemyBullets.filter((b) => b.alive && b.kind === 'boll').length).toBe(15);
  });
  it('skjuter en ring av små skott var 5:e sekund som växer', () => {
    TUNING.bossRingGap = 0;
    const g = new Game(0, true), h = mk(); g.level = 4;
    g.startBoss(h); g.boss.enter = 0;
    g.ship.theta = 2.5;
    run(g, h, 3.2); // första ringen efter 3 s
    const ring = g.enemyBullets.filter((b) => b.alive && b.kind === 'boll');
    expect(ring.length).toBe(18);
    expect(new Set(ring.map((b) => Math.round(Math.atan2(b.velY, b.velTheta * RADIUS) * 10))).size).toBeGreaterThan(6); // en ring: spridda riktningar (alla framåt, så smalare kon)
    expect(ring[0].age).toBeLessThan(0.3);
    run(g, h, 3.8); // de första skotten har flugit i 4 s och är större
    expect(g.enemyBullets.filter((b) => b.alive && b.kind === 'boll' && b.age > 1.5).length).toBeGreaterThan(0); // de som flyger sidledes finns kvar
    run(g, h, 1.1); // nästa ring kom 5 s efter första
    expect(g.enemyBullets.filter((b) => b.alive && b.kind === 'boll' && b.age < 0.5).length).toBe(18);
  });
  it('ringen är rund och skjuts mot dit du är', () => {
    TUNING.bossRingGap = 0;
    for (const sideTheta of [2.5, -2.5, 0.8]) {
      const g = new Game(0, true), h = mk(); g.level = 4;
      g.startBoss(h); g.boss.enter = 0;
      g.ship.theta = sideTheta; g.ship.velTheta = 0; g.ship.y = 8;
      run(g, h, 3.05);
      const ring = g.enemyBullets.filter((b) => b.alive && b.kind === 'boll');
      expect(ring.length).toBe(18);
      const vx = ring.map((b) => b.velTheta * RADIUS), vy = ring.map((b) => b.velY);
      const mx = vx.reduce((p, c) => p + c, 0) / 18, my = vy.reduce((p, c) => p + c, 0) / 18; // ringens mitt
      const toward = Math.sign(angleD(g.ship.theta, g.boss.theta));
      expect(Math.sign(mx) * toward).toBeGreaterThan(0); // mitten åker mot dig
      const radii = ring.map((_, i) => Math.hypot(vx[i] - mx, vy[i] - my));
      expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(0.01); // runt: lika vidgning åt alla håll
    }
  });
  it('ögat skjuter en laser var 10:e sekund, med varning först', () => {
    const g = new Game(0, true), h = mk(); g.level = 4; // bana 1:s laser är ersatt av Plasma Beam: lasern gäller övriga bossar
    const beams: string[] = [];
    (h as unknown as { bossBeam: (p: string) => void }).bossBeam = (p) => beams.push(p);
    g.startBoss(h); g.boss.enter = 0;
    g.ship.theta = 2.5;
    run(g, h, 6.5); // första lasern efter 6 s: varning
    expect(beams).toEqual(['warn']);
    expect(g.boss.beam).toBe('warn');
    run(g, h, 1.6);
    expect(beams).toEqual(['warn', 'fire']);
    run(g, h, 1.2);
    expect(g.boss.beam).toBe('off');
    run(g, h, 8.5); // nästa varning 10 s efter den första
    expect(beams.filter((x) => x === 'warn').length).toBe(2);
  });
  it('strålen är rak från ögat och skadar bara när den är på, och bara där den går', () => {
    const g = new Game(0, false), h = mk(); g.level = 4;
    g.startBoss(h); g.boss.enter = 0;
    g.ship.shield = 0;
    g.boss.laserTimer = 0.001; g.boss.ringTimer = 99;
    const stay = () => { g.ship.theta = g.boss.theta + 0.5; g.ship.y = g.boss.y + 0.5; g.ship.velY = 0; g.ship.velTheta = 0; g.boss.dodgeRest = 99; };
    for (let i = 0; i < 120 * 1; i++) { stay(); g.update(1 / 120, none, h); } // varningen
    expect(g.boss.beam).toBe('warn');
    expect(g.ship.alive).toBe(true);
    for (let i = 0; i < 120 * 1.2 && g.ship.alive; i++) { stay(); g.update(1 / 120, none, h); }
    expect(g.ship.alive).toBe(false); // strålen siktade på dig och träffade
  });
  it('lasern missar om du flyttar dig efter att den låsts', () => {
    const g = new Game(0, false), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    g.ship.shield = 0;
    g.boss.laserTimer = 0.001; g.boss.ringTimer = 99;
    const at = (y: number) => { g.ship.theta = g.boss.theta + 0.5; g.ship.y = y; g.ship.velY = 0; g.ship.velTheta = 0; g.boss.dodgeRest = 99; };
    for (let i = 0; i < 120 * 0.95; i++) { at(g.boss.y + 0.5); g.update(1 / 120, none, h); } // siktet följer dig under början av varningen
    for (let i = 0; i < 120 * 2; i++) { at(g.boss.y - 5); g.update(1 / 120, none, h); } // du har flyttat dig ner innan strålen går
    expect(g.ship.alive).toBe(true);
  });
});

describe('smart boss', () => {
  const run = (g: Game, h: Hooks, secs: number) => { for (let i = 0; i < secs * 120; i++) g.update(1 / 120, none, h); };
  it('jagar dig: står du långt bort kommer den ikapp, så du kan inte skjuta på långt håll', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    g.ship.theta = 2.5; g.ship.velTheta = 0;
    run(g, h, 15);
    expect(Math.abs(angleD(g.boss.theta, g.ship.theta))).toBeLessThan(0.8); // inom skotthåll
  });
  it('rör sig mjukt med fart: ingen hoppar mellan två bildrutor', () => {
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0; g.ship.theta = 2.5;
    let prevT = g.boss.theta, prevY = g.boss.y, maxStep = 0;
    for (let i = 0; i < 120 * 20; i++) {
      g.update(1 / 120, none, h);
      maxStep = Math.max(maxStep, Math.abs(angleD(g.boss.theta, prevT)) * RADIUS, Math.abs(g.boss.y - prevY));
      prevT = g.boss.theta; prevY = g.boss.y;
    }
    expect(maxStep).toBeLessThan(0.2); // högst ~24 enheter/s per steg på 1/120 s
  });
  it('kastar sig ur vägen för ett skott med en knuff i farten, och glider sedan vidare', () => {
    TUNING.bossDodge = 1;
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0; g.ship.theta = g.boss.theta - 1; g.boss.y = 10;
    for (let i = 0; i < 240; i++) g.update(1 / 120, none, h); // lugnar sig
    const y0 = g.boss.y;
    const b = g.bullets[0]; b.alive = true; b.theta = g.boss.theta - 8 / RADIUS; b.y = g.boss.y; b.velTheta = TUNING.bulletSpeed / RADIUS; b.life = 1;
    let moved = 0, jump = 0, prev = g.boss.y;
    for (let i = 0; i < 120 * 1.2; i++) { g.update(1 / 120, none, h); moved = Math.max(moved, Math.abs(g.boss.y - y0)); jump = Math.max(jump, Math.abs(g.boss.y - prev)); prev = g.boss.y; }
    expect(moved).toBeGreaterThan(1);
    expect(jump).toBeLessThan(0.12); // mjukt, inget ryck
  });
  it('väjer inte om skottet ändå skulle missa, och inte alls om chansen är noll', () => {
    TUNING.bossDodge = 1;
    const g = new Game(0, true), h = mk();
    g.startBoss(h); g.boss.enter = 0; g.ship.theta = g.boss.theta - 1; g.boss.y = 10;
    for (let i = 0; i < 240; i++) g.update(1 / 120, none, h);
    const v0 = g.boss.velY;
    const b = g.bullets[0]; b.alive = true; b.theta = g.boss.theta - 8 / RADIUS; b.y = g.boss.y + 8; b.velTheta = TUNING.bulletSpeed / RADIUS; b.life = 1;
    for (let i = 0; i < 60; i++) g.update(1 / 120, none, h);
    expect(Math.abs(g.boss.velY - v0)).toBeLessThan(2);
    TUNING.bossDodge = 0;
    const g2 = new Game(0, true); g2.startBoss(h); g2.boss.enter = 0; g2.ship.theta = g2.boss.theta - 1; g2.boss.y = 10;
    for (let i = 0; i < 240; i++) g2.update(1 / 120, none, h);
    const w0 = g2.boss.velY;
    const b2 = g2.bullets[0]; b2.alive = true; b2.theta = g2.boss.theta - 8 / RADIUS; b2.y = g2.boss.y; b2.velTheta = TUNING.bulletSpeed / RADIUS; b2.life = 1;
    for (let i = 0; i < 60; i++) g2.update(1 / 120, none, h);
    expect(Math.abs(g2.boss.velY - w0)).toBeLessThan(2);
  });
  it('under halva livet blir bossen arg och skjuter oftare', () => {
    const calm = new Game(0, true), angry = new Game(0, true), h = mk(); calm.level = 4; angry.level = 4;
    calm.startBoss(h); angry.startBoss(h); calm.boss.enter = 0; angry.boss.enter = 0;
    angry.boss.hp = Math.floor(angry.boss.maxHp * 0.4);
    expect(angry.boss.rage).toBe(true);
    expect(calm.boss.rage).toBe(false);
    const t = (g: Game) => { g.boss.ringTimer = 0.001; g.update(1 / 120, none, h); return g.boss.ringTimer; };
    expect(t(angry)).toBeLessThan(t(calm) * 0.7);
  });
});

describe('liv och sköld', () => {
  it('tre liv: efter tredje dödsfallet är spelet slut och du dyker inte upp igen', () => {
    const g = new Game(0, false), h = mk();
    expect(g.lives).toBe(LIVES);
    for (let i = 0; i < 3; i++) {
      g.ship.shield = 0; g.ship.y = 0.1; // under husen
      g.update(1 / 120, none, h);
      expect(g.ship.alive).toBe(false);
      for (let k = 0; k < 120 * 3; k++) g.update(1 / 120, none, h); // väntar förbi återuppståndelsen
    }
    expect(h.deaths).toBe(3);
    expect(g.lives).toBe(0);
    expect(g.state).toBe('over');
    expect(h.over).toBe(1);
    expect(g.ship.alive).toBe(false);
  });
  it('efter varje död får du en sköld i 7 sekunder', () => {
    const g = new Game(0, false), h = mk();
    g.ship.shield = 0; g.ship.y = 0.1;
    g.update(1 / 120, none, h);
    for (let k = 0; k < 120 * 2.4; k++) g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(true);
    expect(g.ship.shield).toBeGreaterThan(6.5);
    expect(g.ship.shield).toBeLessThanOrEqual(7);
    for (let k = 0; k < 120 * 7.1; k++) g.update(1 / 120, none, h);
    expect(g.ship.shield).toBeLessThanOrEqual(0);
  });
});

describe('kristaller och bossens ankomst', () => {
  it('varje fiende du skjuter släpper en kristall som ger poäng när du tar den', () => {
    TUNING.enemySpeed = 0;
    const g = new Game(4, true), h = mk();
    const e = killOne(g, h);
    const c = g.crystals.find((x) => x.alive)!;
    expect(c).toBeTruthy();
    expect(Math.abs(c.theta - e.theta)).toBeLessThan(0.05);
    expect(g.crystalPoints).toBe(0);
    g.ship.theta = c.theta; g.ship.y = c.y;
    g.update(1 / 120, none, h);
    expect(g.crystalPoints).toBe(TUNING.crystalValue);
    expect(h.crystals).toBe(1);
  });
  it('kristaller nära skeppet dras mot det, långt bort ligger de kvar', () => {
    const g = new Game(0, true), h = mk();
    const c = g.crystals[0]; c.alive = true; c.life = 10; c.velTheta = 0; c.velY = 0;
    c.theta = g.ship.theta + 1.8 / RADIUS; c.y = g.ship.y;
    for (let i = 0; i < 120; i++) g.update(1 / 120, none, h);
    expect(g.crystalPoints).toBeGreaterThan(0);
  });
  it('kristaller försvinner efter en stund', () => {
    const g = new Game(0, true), h = mk();
    const c = g.crystals[0]; c.alive = true; c.life = 1; c.velTheta = 0; c.velY = 0; c.theta = 3; c.y = 10;
    for (let i = 0; i < 120 * 1.2; i++) g.update(1 / 120, none, h);
    expect(c.alive).toBe(false);
    expect(g.crystalPoints).toBe(0);
  });
  const take = (g: Game, h: Hooks) => { // lägger en kristall på skeppet och plockar den
    g.crystalPoints = FILL_GOAL - TUNING.crystalValue;
    const c = g.crystals[0]; c.alive = true; c.life = 10; c.velTheta = 0; c.velY = 0; c.theta = g.ship.theta; c.y = g.ship.y;
    g.update(1 / 120, none, h);
  };
  it('bana 1–2: full POWER-mätare startar rouletten (här BOMB: +1 bomb), mätaren börjar om och bossen kommer aldrig av den', () => {
    for (const level of [1, 2]) {
      const g = new Game(8, true), h = mk();
      g.startLevel(level); g.firstFillDone = true; g.bombs = 1; g.pickReward = () => 'bomb'; // belöningarna testas i roulette.test.ts
      take(g, h);
      expect(g.fills).toBe(1);
      expect(g.bombs).toBe(2);
      expect(g.crystalPoints).toBe(0);
      take(g, h); take(g, h);
      expect(g.fills).toBe(3); // fortsätter fyllas hela banan
      expect(g.boss.active).toBe(false);
    }
  });
  it('bana 1–2: en kristall ger poäng och förlänger kombots tid (men inte över fönstret)', () => {
    for (const level of [1, 2]) {
      const g = new Game(8, true), h = mk();
      g.startLevel(level);
      g.comboT = 0.5; const s0 = g.score;
      take(g, h);
      expect(g.score - s0).toBe(TUNING.crystalScore);
      expect(g.comboT).toBeCloseTo(0.5 + TUNING.crystalComboTime - 1 / 120, 2);
      g.comboT = TUNING.comboWindow; take(g, h);
      expect(g.comboT).toBeLessThanOrEqual(TUNING.comboWindow);
      g.comboT = 0; g.combo = 1; take(g, h);
      expect(g.comboT).toBe(0); // inget kombo att förlänga
    }
  });
  it('bana 2: bossen kommer av manuset (l2BossAt), inte före', () => {
    const g = new Game(8, true), h = mk();
    g.startLevel(2); g.ship.arrive = 0;
    g.stageTime = TUNING.l2BossAt - 1;
    g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(false);
    g.stageTime = TUNING.l2BossAt;
    g.update(1 / 120, none, h);
    expect(g.boss.active).toBe(true);
  });
  it('bana 3–4: mätaren är som förut, andra fyllningen startar bossen på bana 4', () => {
    const g = new Game(8, true), h = mk();
    g.startLevel(4); g.score = 0;
    take(g, h); expect(g.fills).toBe(1); expect(g.score).toBe(0);
    take(g, h); expect(g.fills).toBe(2); expect(g.boss.active).toBe(true);
  });
  it('(bana 4) andra fyllningen: bossen kommer, alla andra fiender försvinner', () => {
    TUNING.enemySpeed = 0;
    const g = new Game(8, true), h = mk();
    g.startLevel(4);
    take(g, h); take(g, h);
    expect(g.fills).toBe(2);
    expect(g.boss.active).toBe(true);
    expect(g.enemies.some((e) => e.alive)).toBe(true); // de flyr först
    for (let i = 0; i < 480; i++) g.update(1 / 120, none, h);
    expect(g.enemies.some((e) => e.alive)).toBe(false);
  });
  it('dör du under bosskampen dyker du upp igen med bossen kvar, utan vanliga fiender', () => {
    const g = new Game(6, false), h = mk();
    g.startBoss(h); g.boss.enter = 0;
    g.ship.shield = 0; g.ship.theta = g.boss.theta; g.ship.y = g.boss.y;
    g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(false);
    for (let k = 0; k < 120 * 2.5; k++) g.update(1 / 120, none, h);
    expect(g.ship.alive).toBe(true);
    expect(g.boss.active).toBe(true);
    expect(g.enemies.some((e) => e.alive)).toBe(false);
    expect(Math.abs(g.ship.theta - g.boss.theta)).toBeGreaterThan(0.3);
  });
});

describe('nya vapen', () => {
  const fire = { moveX: 0, moveY: 0, fire: true, fireDir: 0 as const };
  it('utan fyllning: ett skott i taget', () => {
    const g = new Game(4, true), h = mk();
    g.update(1 / 120, fire, h);
    expect(g.bullets.filter((b) => b.alive).length).toBe(1);
  });
  it('ingen trippelskott: alltid ett skott i taget, även efter fyllningar', () => {
    const g = new Game(0, true), h = mk();
    g.fills = 1;
    g.update(1 / 120, fire, h);
    expect(g.bullets.filter((x) => x.alive).length).toBe(1);
  });
});

describe('bossens entré', () => {
  it('kan varken skadas eller skada förrän den är framme, och fienderna försvinner då', () => {
    const g = new Game(5, false), h = mk();
    g.startBoss(h);
    g.ship.theta = g.boss.theta; g.ship.y = g.boss.y;
    shoot(g, g.boss.theta, g.boss.y);
    g.update(1 / 120, none, h);
    expect(g.boss.hp).toBe(g.boss.maxHp);
    expect(g.ship.alive).toBe(true);
    g.ship.theta = g.boss.theta + 2;
    for (let i = 0; i < 480; i++) g.update(1 / 120, none, h);
    expect(g.boss.enter).toBe(0);
    expect(g.enemies.some((e) => e.alive)).toBe(false);
  });
});
