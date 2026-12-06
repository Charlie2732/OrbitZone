// Startpunkt: kopplar ihop allt och kör spelloopen.
import { Game, type Hooks } from './entities';
import { Renderer } from './render';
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
const stats: Stats = { fps: 60, quality: 1, enemies: params.enemies };

initInput();
createPanel(params.debug, stats);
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
    particles.spawnExplosion(getEnemyModel(e.kind), e.theta, e.y, e.facing, e.velTheta, quality.level);
    renderer.addTrauma(0.35);
    renderer.addExplosionLight(e.theta, e.y, 8);
    playExplosion();
  },
  shipKilled(s) {
    particles.spawnExplosion(ship.model, s.theta, s.y, s.facing, s.velTheta, quality.level, 4);
    renderer.addTrauma(1);
    renderer.addExplosionLight(s.theta, s.y, 30);
    playExplosion(true);
  },
};

let last = performance.now();
let acc = 0;
let statTimer = 0;

function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1); // efter flikbyte hoppar vi inte i tid
  last = now;
  quality.update(dt);

  pollInput();
  acc += dt;
  while (acc >= STEP) {
    game.update(STEP, input, hooks);
    if (quality.level >= 0.6 && TUNING.bulletTrail > 0) {
      for (const b of game.bullets) if (b.alive && Math.random() < TUNING.bulletTrail) particles.emitBulletTrail(b.theta, b.y, Math.sign(b.velTheta) || 1, quality.level);
    }
    if (game.ship.alive && quality.level >= 0.6) {
      particles.emitTrail(ship, game.ship.theta, game.ship.y + ship.engine.dx * modelUnit() * Math.sin(game.ship.pitch), game.ship.facing, game.ship.velTheta, quality.level);
    }
    particles.update(STEP);
    acc -= STEP;
  }
  renderer.draw(dt, game, particles, quality.level);
  drawRadar(dt, game, renderer.camTheta, renderer.viewHalfArc);

  statTimer += dt;
  if (statTimer > 0.25) { statTimer = 0; stats.fps = quality.fps; stats.quality = quality.level; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
