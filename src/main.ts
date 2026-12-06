// Startpunkt: kopplar ihop allt och kör spelloopen.
import { Game, type Hooks } from './entities';
import { Renderer, IS_MOBILE } from './render';
import { Particles } from './particles';
import { Quality } from './quality';
import { parseParams } from './params';
import { initInput, pollInput, input } from './input';
import { initAudio, playShot, playExplosion, playEnemyShot } from './audio';
import { startMusic, toggleMusic } from './music';
import { createPanel, type Stats } from './panel';
import { drawRadar } from './radar';
import { getEnemyModel } from './enemies';
import { getShip } from './ships';
import { modelUnit } from './world';
import { TUNING } from './tuning';

const STEP = 1 / 120; // simuleringen går alltid i 120 Hz, oavsett skärmens bildhastighet
const params = parseParams(window.location.search);
const ship = getShip(params.ship);
const game = new Game(params.enemies, params.invincible, ship);
const renderer = new Renderer(document.getElementById('game') as HTMLCanvasElement, ship);
const particles = new Particles();
const quality = new Quality();
if (IS_MOBILE) quality.level = 0.7; // telefoner börjar lägre i stället för att behöva ramla ner först
const stats: Stats = { fps: 60, quality: 1, enemies: params.enemies };

initInput();
createPanel(params.debug, stats);

// En stor fps-ruta i hörnet för test på mobil (visas med ?fps eller ?debug), där panelen är svår att läsa.
const fpsBox = document.createElement('div');
if (params.debug || new URLSearchParams(location.search).has('fps')) {
  Object.assign(fpsBox.style, {
    position: 'fixed', top: '8px', right: '8px', zIndex: '20', padding: '6px 10px', pointerEvents: 'none',
    font: 'bold 20px monospace', color: '#7dff9b', background: 'rgba(0,0,0,0.6)', borderRadius: '6px',
  });
  document.body.appendChild(fpsBox);
}
for (const ev of ['keydown', 'pointerdown'] as const) window.addEventListener(ev, () => { initAudio(); startMusic(); });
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
let hitstop = 0; // sekunder kvar av ett kort stopp i spelet vid träff

function frame(now: number): void {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1); // efter flikbyte hoppar vi inte i tid, och tiden går aldrig bakåt
  last = now;
  quality.update(dt);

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
  if (hitstop > 0) hitstop -= dt; else acc += dt; // hitstop: simuleringen står still, bilden och skakningen går vidare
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
  drawRadar(dt, game, renderer.camTheta, renderer.viewHalfArc);

  statTimer += dt;
  if (statTimer > 0.25) { statTimer = 0; stats.fps = quality.fps; stats.quality = quality.level; fpsBox.textContent = `${Math.round(quality.fps)} fps · kvalitet ${quality.level.toFixed(2)}`; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
