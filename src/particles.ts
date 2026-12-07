// Explosionsfragment, motorflamma och blixtar. Allt är samma sak: en kub med fart, färg och livslängd.
// En fast ringbuffert i typade arrayer, så inget skapas eller tas bort under spel.
import { TUNING } from './tuning';
import { RADIUS, localToWorld, modelUnit, toWorld } from './world';
import type { VoxelModel } from './voxels';
import { nose, type ShipDef } from './ships';

export const MAX_PARTICLES = 6000;
const DRAG = 1.2;

export class Particles {
  pos = new Float32Array(MAX_PARTICLES * 3);
  vel = new Float32Array(MAX_PARTICLES * 3);
  rot = new Float32Array(MAX_PARTICLES * 2);
  spin = new Float32Array(MAX_PARTICLES * 2);
  color = new Float32Array(MAX_PARTICLES * 3);
  size = new Float32Array(MAX_PARTICLES);
  life = new Float32Array(MAX_PARTICLES);
  maxLife = new Float32Array(MAX_PARTICLES);
  private head = 0;
  private cap = MAX_PARTICLES;
  private tmp = [0, 0, 0];
  private centre = [0, 0, 0];

  /** Lägger ett fragment i ringbufferten (skriver över det äldsta när den är full). */
  private emit(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    r: number, g: number, b: number, life: number, size: number,
  ): void {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    const p = i * 3;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.vel[p] = vx; this.vel[p + 1] = vy; this.vel[p + 2] = vz;
    this.color[p] = r; this.color[p + 1] = g; this.color[p + 2] = b;
    this.rot[i * 2] = Math.random() * 6.28; this.rot[i * 2 + 1] = Math.random() * 6.28;
    this.spin[i * 2] = (Math.random() - 0.5) * 16; this.spin[i * 2 + 1] = (Math.random() - 0.5) * 16;
    this.size[i] = size;
    this.maxLife[i] = this.life[i] = life;
  }

  /**
   * Spränger ett objekt: fragmenten startar där modellens egna kuber satt och flyger utåt,
   * med en kort ljusblixt i mitten. `amount` multiplicerar antalet (skeppet exploderar större).
   */
  spawnExplosion(model: VoxelModel, theta: number, y: number, facing: number, velTheta: number, quality: number, amount = 1, red = false): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    toWorld(theta, y, this.centre);
    const c = this.centre;
    // Ingen stor blixt-kub: ljuset kommer från explosionslampan och bloom, annars ser det ut som en vit kloss.

    const n = Math.round(TUNING.explosionCubes * quality * amount);
    const inherit = velTheta * RADIUS * 0.5;
    const tx = Math.cos(theta) * inherit;
    const tz = -Math.sin(theta) * inherit;
    for (let k = 0; k < n; k++) {
      const v = model[k % model.length];
      localToWorld(theta, y, facing, v.dx, v.dy, v.dz, this.tmp, 0, modelUnit());
      // Riktning: bort från objektets mitt, plus slump så det blir ett moln.
      let ox = this.tmp[0] - c[0] + (Math.random() - 0.5) * 0.8;
      let oy = this.tmp[1] - c[1] + (Math.random() - 0.5) * 0.8;
      let oz = this.tmp[2] - c[2] + (Math.random() - 0.5) * 0.8;
      const len = Math.hypot(ox, oy, oz) || 1;
      const speed = TUNING.explosionSpeed * (0.3 + Math.random() * 0.9);
      ox = (ox / len) * speed; oy = (oy / len) * speed; oz = (oz / len) * speed;
      // Var tredje fragment är glödande orangevitt, resten behåller objektets färg.
      const hot = k % 3 === 0;
      const h = 0.6 + Math.random() * 0.8;
      this.emit(
        this.tmp[0], this.tmp[1], this.tmp[2], ox + tx, oy, oz + tz,
        // eld: hetast vitgult, resten orange med en aning av objektets färg; röd explosion: rött och djuprött
        red ? (hot ? 3.4 * h : 2.4 * h) : hot ? 3.4 * h : 0.4 * v.r + 1.7 * h,
        red ? (hot ? 0.9 * h : 0.18 * h) : hot ? 1.7 * h : 0.4 * v.g + 0.75 * h,
        red ? (hot ? 0.3 * h : 0.05 * h) : hot ? 0.45 * h : 0.4 * v.b + 0.15 * h,
        TUNING.explosionLife * (0.5 + Math.random() * 0.5), 0.4 + Math.random() * 0.7,
      );
    }
    if (red) this.emitSparks(theta, y, Math.round(40 * quality * Math.sqrt(amount)));
  }

  /** Snabba, små, ljusa gnistor som sprutar åt alla håll. Används för röda explosioner. */
  private emitSparks(theta: number, y: number, count: number): void {
    toWorld(theta, y, this.centre);
    const c = this.centre;
    for (let k = 0; k < count; k++) {
      const dir = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5];
      const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      const sp = TUNING.explosionSpeed * (1.2 + Math.random() * 1.6) / len;
      this.emit(c[0], c[1], c[2], dir[0] * sp, dir[1] * sp, dir[2] * sp, 3.2, 1.1 + Math.random() * 0.8, 0.25, 0.25 + Math.random() * 0.35, 0.18 + Math.random() * 0.16);
    }
  }

  /** Motorflamma bakom skeppet. Anropas en gång per simuleringssteg. */
  emitTrail(ship: ShipDef, theta: number, y: number, facing: number, velTheta: number, quality: number): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    for (const side of [-1, 1]) { // en flamma bakom varje motor
      localToWorld(theta, y, facing, ship.engine.dx, (Math.random() - 0.5) * 0.6, side * ship.engine.dz, this.tmp, 0, modelUnit());
      const back = -facing * (2 + Math.random() * 2) + velTheta * RADIUS * 0.3;
      const hot = Math.random();
      this.emit(
        this.tmp[0], this.tmp[1], this.tmp[2],
        Math.cos(theta) * back, (Math.random() - 0.5) * 0.6, -Math.sin(theta) * back,
        ship.engine.r * (0.3 + hot * 0.2), ship.engine.g * (0.3 + hot * 0.2), ship.engine.b * (0.3 + hot * 0.2),
        0.2 + Math.random() * 0.15, 0.22 + Math.random() * 0.2,
      );
    }
  }

  /** Svans efter ett skott. Anropas en gång per simuleringssteg och skott. */
  emitBulletTrail(theta: number, y: number, facing: number, quality: number): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    localToWorld(theta, y, facing, -3, 0, 0, this.tmp, 0, modelUnit());
    this.emit(
      this.tmp[0], this.tmp[1], this.tmp[2],
      (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5,
      2.4, 1.0, 0.2, 0.2 + Math.random() * 0.12, 0.6 + Math.random() * 0.4,
    );
  }

  /**
   * Mynningsflamma: en mycket kort, spetsig eldslåga rakt ut ur nosen (vit i roten, orange i spetsen),
   * som följer med skeppet. Inga gnistor som sprätter åt sidorna.
   */
  emitMuzzle(ship: ShipDef, theta: number, y: number, facing: number, velTheta: number, quality: number): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    const along = velTheta * RADIUS;
    const vx = Math.cos(theta) * along, vz = -Math.sin(theta) * along;
    const flicker = 0.85 + Math.random() * 0.3;
    const tip = nose(ship, TUNING.shipScale);
    for (let i = 0; i < 5; i++) {
      const f = i / 4; // 0 = vid mynningen, 1 = flammans spets
      localToWorld(theta, y, facing, tip.dx + i * 0.9 * flicker, tip.dy, 0, this.tmp, 0, modelUnit());
      this.emit(
        this.tmp[0], this.tmp[1], this.tmp[2], vx, 0, vz,
        2.6 - f * 0.8, 2.2 - f * 1.5, 1.4 - f * 1.3,
        0.055, (0.62 - f * 0.4) * flicker,
      );
    }
  }

  update(dt: number): void {
    const drag = Math.exp(-DRAG * dt);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const p = i * 3;
      this.pos[p] += this.vel[p] * dt; this.pos[p + 1] += this.vel[p + 1] * dt; this.pos[p + 2] += this.vel[p + 2] * dt;
      this.vel[p] *= drag; this.vel[p + 1] *= drag; this.vel[p + 2] *= drag;
      this.rot[i * 2] += this.spin[i * 2] * dt; this.rot[i * 2 + 1] += this.spin[i * 2 + 1] * dt;
    }
  }
}
