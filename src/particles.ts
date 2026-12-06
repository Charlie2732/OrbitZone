// Explosionsfragment, motorflamma och blixtar. Allt är samma sak: en kub med fart, färg och livslängd.
// En fast ringbuffert i typade arrayer, så inget skapas eller tas bort under spel.
import { TUNING } from './tuning';
import { RADIUS, localToWorld, modelUnit, toWorld } from './world';
import { TERRAIN_TOP } from './voxels';
import type { VoxelModel } from './voxels';
import type { ShipDef } from './ships';

export const MAX_PARTICLES = 6000;
const DRAG = 1.2;
const GRAVITY = 22; // enheter/s² för fragment från explosioner
export const FLOOR = TERRAIN_TOP - 0.3; // fragmenten landar på stadens tak
const WALL_OUT = 1.2, WALL_IN = -5; // fragmenten studsar mot cylinderns yta: högst så här långt ut och in från banans radie

export class Particles {
  pos = new Float32Array(MAX_PARTICLES * 3);
  vel = new Float32Array(MAX_PARTICLES * 3);
  rot = new Float32Array(MAX_PARTICLES * 2);
  spin = new Float32Array(MAX_PARTICLES * 2);
  color = new Float32Array(MAX_PARTICLES * 3);
  size = new Float32Array(MAX_PARTICLES);
  life = new Float32Array(MAX_PARTICLES);
  /** 0 = flamma/gnista (flyger och bleknar), 1 = fragment med fysik (faller, studsar, rullar, ligger kvar). */
  kind = new Uint8Array(MAX_PARTICLES);
  /** Hur lång tid före slutet som kuben krymper bort. */
  fade = new Float32Array(MAX_PARTICLES);
  maxLife = new Float32Array(MAX_PARTICLES);
  private head = 0;
  private cap = MAX_PARTICLES;
  private tmp = [0, 0, 0];
  private centre = [0, 0, 0];

  /** Lägger ett fragment i ringbufferten (skriver över det äldsta när den är full). */
  private emit(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    r: number, g: number, b: number, life: number, size: number, kind = 0, fade = life / 3,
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
    this.kind[i] = kind; this.fade[i] = fade;
  }

  /**
   * Spränger ett objekt: fragmenten startar där modellens egna kuber satt och flyger utåt,
   * med en kort ljusblixt i mitten. `amount` multiplicerar antalet (skeppet exploderar större).
   */
  spawnExplosion(model: VoxelModel, theta: number, y: number, facing: number, velTheta: number, quality: number, amount = 1): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    toWorld(theta, y, this.centre);
    const c = this.centre;
    this.emit(c[0], c[1], c[2], 0, 0, 0, 4, 4, 4, 0.14, 9 * Math.min(1.5, amount ** 0.5)); // blixt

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
        hot ? 3.4 * h : v.r, hot ? 1.7 * h : v.g, hot ? 0.45 * h : v.b,
        TUNING.explosionLife * (0.5 + Math.random() * 0.5) + TUNING.debrisRest, 1.1 + Math.random() * 1.6, 1, 0.8,
      );
    }
  }

  /** Motorflamma bakom skeppet. Anropas en gång per simuleringssteg. */
  emitTrail(ship: ShipDef, theta: number, y: number, facing: number, velTheta: number, quality: number): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    localToWorld(theta, y, facing, ship.engine.dx, (Math.random() - 0.5) * 2, 0, this.tmp, 0, modelUnit());
    const back = -facing * (2 + Math.random() * 2) + velTheta * RADIUS * 0.3;
    const hot = Math.random();
    this.emit(
      this.tmp[0], this.tmp[1], this.tmp[2],
      Math.cos(theta) * back, (Math.random() - 0.5) * 1.2, -Math.sin(theta) * back,
      ship.engine.r * (0.3 + hot * 0.2), ship.engine.g * (0.3 + hot * 0.2), ship.engine.b * (0.3 + hot * 0.2),
      0.25 + Math.random() * 0.2, 0.8 + Math.random() * 0.6,
    );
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

  /** Gnistor vid mynningen när skeppet skjuter. */
  emitMuzzle(ship: ShipDef, theta: number, y: number, facing: number, quality: number): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    localToWorld(theta, y, facing, ship.muzzle.dx + 1, ship.muzzle.dy, 0, this.tmp, 0, modelUnit());
    const fwd = facing * (6 + Math.random() * 6);
    for (let i = 0; i < 4; i++) {
      this.emit(
        this.tmp[0], this.tmp[1], this.tmp[2],
        Math.cos(theta) * fwd, (Math.random() - 0.5) * 8, -Math.sin(theta) * fwd,
        3, 2.4, 0.9, 0.1 + Math.random() * 0.08, 0.7 + Math.random() * 0.6,
      );
    }
  }

  update(dt: number): void {
    const drag = Math.exp(-DRAG * dt);
    const airDrag = Math.exp(-0.5 * dt);
    const rollDrag = Math.exp(-3.5 * dt); // friktion mot taket: fragmenten rullar och saktar in
    const unit = modelUnit() * 0.46;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const p = i * 3;
      if (this.kind[i] === 0) {
        this.pos[p] += this.vel[p] * dt; this.pos[p + 1] += this.vel[p + 1] * dt; this.pos[p + 2] += this.vel[p + 2] * dt;
        this.vel[p] *= drag; this.vel[p + 1] *= drag; this.vel[p + 2] *= drag;
      } else {
        this.stepDebris(i, dt, airDrag, rollDrag, unit * this.size[i]);
      }
      this.rot[i * 2] += this.spin[i * 2] * dt; this.rot[i * 2 + 1] += this.spin[i * 2 + 1] * dt;
    }
  }

  /** Ett fragment med fysik: tyngd, studs mot taket och mot cylinderns yta, rullning och friktion. */
  private stepDebris(i: number, dt: number, airDrag: number, rollDrag: number, half: number): void {
    const p = i * 3;
    const pos = this.pos, vel = this.vel;
    vel[p + 1] -= GRAVITY * dt;
    pos[p] += vel[p] * dt; pos[p + 1] += vel[p + 1] * dt; pos[p + 2] += vel[p + 2] * dt;

    // taket
    const floor = FLOOR + half;
    if (pos[p + 1] < floor) {
      pos[p + 1] = floor;
      vel[p + 1] = vel[p + 1] < -2 ? -vel[p + 1] * 0.38 : 0; // studsar, små studsar dör ut
      vel[p] *= rollDrag; vel[p + 2] *= rollDrag;
      const sp = Math.hypot(vel[p], vel[p + 2]);
      // rullar: snurrar i takt med farten, och står stilla när farten är slut
      this.spin[i * 2] = sp * 1.6 * Math.sign(this.spin[i * 2] || 1);
      this.spin[i * 2 + 1] = sp * 0.9 * Math.sign(this.spin[i * 2 + 1] || 1);
    } else {
      vel[p] *= airDrag; vel[p + 1] *= airDrag; vel[p + 2] *= airDrag;
    }

    // cylinderns yta: ett band runt banans radie, och fragmenten studsar tillbaka in i det
    const r = Math.hypot(pos[p], pos[p + 2]) || 1;
    const dr = r - RADIUS;
    if (dr > WALL_OUT || dr < WALL_IN) {
      const edge = dr > WALL_OUT ? WALL_OUT : WALL_IN;
      const nx = pos[p] / r, nz = pos[p + 2] / r;
      pos[p] = nx * (RADIUS + edge); pos[p + 2] = nz * (RADIUS + edge);
      const vr = vel[p] * nx + vel[p + 2] * nz; // fart rakt ut
      if ((dr > WALL_OUT && vr > 0) || (dr < WALL_IN && vr < 0)) {
        vel[p] -= 1.4 * vr * nx; vel[p + 2] -= 1.4 * vr * nz; // reflektera och ta bort 30 % av farten
      }
    }
  }
}
