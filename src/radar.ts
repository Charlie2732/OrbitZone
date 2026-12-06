// Radar överst: visar hela cylindern utrullad, så man ser fiender bakom sig. Ritas i 2D.
import { HEIGHT, angleDiff } from './world';
import type { Game } from './entities';

const canvas = document.getElementById('radar') as HTMLCanvasElement;
const g = canvas.getContext('2d')!;
let acc = 0;

/** Anropas varje bildruta; ritar om ca 30 gånger per sekund. */
export function drawRadar(dt: number, game: Game, camTheta: number, halfArc: number): void {
  acc += dt;
  if (acc < 1 / 30) return;
  acc = 0;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  g.clearRect(0, 0, w, h);
  const x = (theta: number) => (0.5 + angleDiff(theta, camTheta) / (Math.PI * 2)) * w;
  const y = (wy: number) => h - 3 - (wy / HEIGHT) * (h - 6);

  // synligt fönster
  const vw = (halfArc / Math.PI) * w;
  g.fillStyle = 'rgba(90,240,255,0.10)';
  g.fillRect(w / 2 - vw, 0, vw * 2, h);
  g.strokeStyle = 'rgba(90,240,255,0.8)';
  g.strokeRect(w / 2 - vw + 0.5, 0.5, vw * 2 - 1, h - 1);

  g.fillStyle = '#ff4fb0';
  for (const e of game.enemies) if (e.alive) g.fillRect(x(e.theta) - 1, y(e.y) - 1, 3, 3);
  if (game.ship.alive) {
    g.fillStyle = '#ffffff';
    g.fillRect(x(game.ship.theta) - 2, y(game.ship.y) - 2, 5, 5);
  }
}
