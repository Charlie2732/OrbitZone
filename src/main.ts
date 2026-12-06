// Startpunkt: kopplar ihop allt och kör spelloopen.
import { Game, type Hooks } from './entities';
import { Renderer, IS_MOBILE } from './render';
import { Particles } from './particles';
import { Quality } from './quality';
import { parseParams } from './params';
import { initInput, pollInput, input } from './input';
import { initAudio, playShot, playExplosion, playEnemyShot } from './audio';
import { preloadMusic, startMusic, toggleMusic } from './music';
import { startIntro, updateIntro, introVisible } from './studiointro';
import { needsRotate, tryLandscape, addFullscreenButton } from './orientation';
import { createPanel, type Stats } from './panel';
import { getEnemyModel } from './enemies';
import { getShip } from './ships';
import { modelUnit } from './world';
import { TUNING } from './tuning';

const STEP = 1 / 120; // simuleringen går alltid i 120 Hz, oavsett skärmens bildhastighet
const params = parseParams(window.location.search);
const ship = getShip(params.ship);
const game = new Game(params.enemies, params.invincible, ship);
game.boss.active = params.boss; // ?boss: visa bossen (den gör inget än, bara svävar och är farlig att flyga in i)
const renderer = new Renderer(document.getElementById('game') as HTMLCanvasElement, ship);

const particles = new Particles();
const quality = new Quality();
// På telefon backar kameran långt ut, så samma fart ser långsammare ut på skärmen: upp/ner får 1,5 gånger så hög fart (reglaget visar värdet).
if (IS_MOBILE) TUNING.shipSpeedVertical = Math.min(20, TUNING.shipSpeedVertical * 1.5);
if (IS_MOBILE) quality.level = 0.7; // telefoner börjar lägre i stället för att behöva ramla ner först
const stats: Stats = { fps: 60, quality: 1, enemies: params.enemies };

initInput();
createPanel(params.debug, stats);
preloadMusic(); // låten (7,7 MB) laddas medan studiobilden visas, så den kan starta direkt när spelet börjar
startIntro(); // "DUTCH GAME STUDIOS presents": tyst, spelet står still, och inget startar förrän den är klar
for (const ev of ['keydown', 'pointerdown'] as const) window.addEventListener(ev, () => { if (introVisible()) return; initAudio(); startMusic(); });
window.addEventListener('pointerup', () => { if (!introVisible()) tryLandscape(); }); // helskärm godkänns bara när fingret släpps, inte när det trycks ner
addFullscreenButton();
window.addEventListener('keydown', (e) => { if (e.code === 'KeyM') toggleMusic(); }); // M: musik av/på

const hooks: Hooks = {
  shot() {
    playShot();
    // mynning och motor sitter på det lutande skeppet, så deras höjd följer lutningen
    const noseY = (ship.muzzle.dx + 1) * modelUnit() * Math.sin(game.ship.pitch);
    particles.emitMuzzle(ship, game.ship.theta, game.ship.y + noseY, game.ship.facing, quality.level);
  },
  enemyShot(kind) { playEnemyShot(kind); },
  enemyKilled(e) {
    hitstop = Math.max(hitstop, TUNING.hitstop / 1000);
    particles.spawnExplosion(getEnemyModel(e.kind), e.theta, e.y, e.facing, e.velTheta, quality.level, 1, true);
    renderer.addTrauma(0.35);
    renderer.addExplosionLight(e.theta, e.y, 8);
    playExplosion();
  },
  shipKilled(s) {
    hitstop = Math.max(hitstop, (TUNING.hitstop * 3) / 1000);
    // en stor första smäll, sedan fem mindre som följer efter över en halv sekund
    particles.spawnExplosion(ship.model, s.theta, s.y, s.facing, s.velTheta, quality.level, 3);
    renderer.addTrauma(0.8);
    renderer.addExplosionLight(s.theta, s.y, 18);
    playExplosion(true);
    for (let i = 0; i < 5; i++) {
      blasts.push({ at: performance.now() / 1000 + 0.1 + i * 0.11 + Math.random() * 0.05, theta: s.theta + (Math.random() - 0.5) * 0.05, y: s.y + (Math.random() - 0.5) * 2.5 });
    }
  },
};

let last = performance.now();
let acc = 0;
let statTimer = 0;
const blasts: { at: number; theta: number; y: number }[] = []; // fördröjda sekundärexplosioner när du dör
let musicTried = false;
let hitstop = 0; // sekunder kvar av ett kort stopp i spelet vid träff

function frame(now: number): void {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1); // efter flikbyte hoppar vi inte i tid, och tiden går aldrig bakåt
  last = now;
  quality.update(dt);
  const holding = updateIntro(dt) || needsRotate(); // spelet står still medan studiobilden visas, och när telefonen är stående
  if (!musicTried && !introVisible()) { musicTried = true; startMusic(); } // direkt när spelet börjar; blockerar webbläsaren det startar den vid första trycket

  for (let i = blasts.length - 1; i >= 0; i--) {
    const bl = blasts[i];
    if (now / 1000 < bl.at) continue;
    blasts.splice(i, 1);
    particles.spawnExplosion(ship.model, bl.theta, bl.y, 1, 0, quality.level, 1);
    renderer.addTrauma(0.2);
    renderer.addExplosionLight(bl.theta, bl.y, 7);
    playExplosion();
  }

  pollInput();
  if (holding) acc = 0; else if (hitstop > 0) hitstop -= dt; else acc += dt; // hitstop: simuleringen står still, bilden och skakningen går vidare
  while (acc >= STEP) {
    game.update(STEP, input, hooks);
    if (quality.level >= 0.6 && TUNING.bulletTrail > 0) {
      for (const b of game.bullets) if (b.alive && Math.random() < TUNING.bulletTrail) particles.emitBulletTrail(b.theta, b.y, Math.sign(b.velTheta) || 1, quality.level);
    }
    if (game.ship.alive) { // motorflamman är skeppets glow: den stängs aldrig av, bara tunnas ut av kvalitetsnivån
      particles.emitTrail(ship, game.ship.theta, game.ship.y + ship.engine.dx * modelUnit() * Math.sin(game.ship.pitch), game.ship.facing, game.ship.velTheta, quality.level);
    }
    particles.update(STEP);
    acc -= STEP;
  }
  renderer.draw(dt, game, particles, quality.level);

  statTimer += dt;
  if (statTimer > 0.25) { statTimer = 0; stats.fps = quality.fps; stats.quality = quality.level; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
