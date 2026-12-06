// Spelets tillstånd och regler: skepp, fiender, skott, kollisioner.
// Ingen rendering här. Händelser (skott, död) skickas ut via Hooks så main.ts kan lägga på effekter.
import { TUNING } from './tuning';
import { RADIUS, HEIGHT, angleDiff, modelUnit, wrapAngle } from './world';
import { TERRAIN_TOP } from './voxels';
import { getShip, DEFAULT_SHIP, type ShipDef } from './ships';

/** fireDir: -1 skjuter åt vänster, 1 åt höger, 0 (eller utelämnad) = dit skeppet tittar. */
export interface Input { moveX: number; moveY: number; fire: boolean; fireDir?: -1 | 0 | 1 }

export const MAX_ENEMIES = 500;
const MAX_BULLETS = 128;
const Y_MIN = TERRAIN_TOP + 0.8; // ovanför stadens tak
const Y_MAX = HEIGHT - 1;
const SHIP_R = 0.9;
const ENEMY_R = 0.8;
const BULLET_R = 0.4;
const RESPAWN_DELAY = 1.5;

export class Ship {
  theta = 0; y = HEIGHT / 2; velTheta = 0; velY = 0;
  facing: 1 | -1 = 1;
  fireCooldown = 0; alive = true; respawnTimer = 0;
  /** Lutning (radianer): nosen upp och vingarna vridna när skeppet flyger upp, tvärtom när det flyger ner. */
  pitch = 0; roll = 0;
}
export class Enemy {
  theta = 0; y = 0; velTheta = 0; velY = 0; phase = 0; speedMul = 1; alive = false;
}
export class Bullet {
  theta = 0; y = 0; velTheta = 0; life = 0; alive = false;
}

export interface Hooks {
  shot(): void;
  enemyKilled(e: Enemy): void;
  shipKilled(s: Ship): void;
}

/** Närmar sig målvärdet mjukt. k = tröghet; oberoende av bildhastighet. */
function approach(v: number, target: number, k: number, dt: number): number {
  return v + (target - v) * (1 - Math.exp(-k * dt));
}

/** Skeppets rörelse med tröghet. Rent räknande, lätt att testa. */
export function stepShip(ship: Ship, input: Input, dt: number): void {
  const kx = input.moveX === 0 ? TUNING.brakeInertia : TUNING.accelInertia;
  const ky = input.moveY === 0 ? TUNING.brakeInertia : TUNING.accelInertia;
  ship.velTheta = approach(ship.velTheta, (input.moveX * TUNING.shipSpeedAngular) / RADIUS, kx, dt);
  ship.velY = approach(ship.velY, input.moveY * TUNING.shipSpeedVertical, ky, dt);
  // Lutningen styrs av vad spelaren trycker (W/S), inte av farten, så skeppet slutar luta direkt när man släpper.
  const k = TUNING.shipTiltSpeed;
  ship.pitch = approach(ship.pitch, input.moveY * (TUNING.shipPitch * Math.PI) / 180, k, dt);
  ship.roll = approach(ship.roll, input.moveY * (TUNING.shipBank * Math.PI) / 180, k, dt);
  ship.theta = wrapAngle(ship.theta + ship.velTheta * dt);
  ship.y += ship.velY * dt;
  if (ship.y < Y_MIN) { ship.y = Y_MIN; ship.velY = 0; }
  if (ship.y > Y_MAX) { ship.y = Y_MAX; ship.velY = 0; }
  // Skeppet vänder sig dit det skjuter (som i Resogun), annars dit det flyger.
  if (input.fire && input.fireDir) ship.facing = input.fireDir;
  else if (input.moveX !== 0) ship.facing = input.moveX > 0 ? 1 : -1;
}

export class Game {
  ship = new Ship();
  enemies: Enemy[] = [];
  bullets: Bullet[] = [];
  time = 0;

  constructor(public targetEnemies: number, public invincible: boolean, public shipDef: ShipDef = getShip(DEFAULT_SHIP)) {
    for (let i = 0; i < MAX_ENEMIES; i++) this.enemies.push(new Enemy());
    for (let i = 0; i < MAX_BULLETS; i++) this.bullets.push(new Bullet());
    this.reset();
  }

  /** Startläge: skeppet i mitten, fiender utspridda över resten av cylindern. */
  reset(): void {
    const s = this.ship;
    s.theta = 0; s.y = (Y_MIN + Y_MAX) / 2; s.velTheta = 0; s.velY = 0; s.facing = 1;
    s.fireCooldown = 0; s.alive = true; s.respawnTimer = 0; s.pitch = 0; s.roll = 0;
    for (const b of this.bullets) b.alive = false;
    const n = Math.min(this.targetEnemies, MAX_ENEMIES);
    const arc = Math.PI * 2 - 1.6;
    this.enemies.forEach((e, i) => {
      e.alive = i < n;
      if (e.alive) this.placeEnemy(e, 0.8 + ((i + Math.random() * 0.5) / n) * arc);
    });
  }

  private placeEnemy(e: Enemy, theta: number): void {
    e.theta = wrapAngle(theta);
    e.y = Y_MIN + Math.random() * (Y_MAX - Y_MIN);
    e.velTheta = 0; e.velY = 0;
    e.phase = Math.random() * 6.28;
    e.speedMul = 0.6 + Math.random() * 0.6;
    e.alive = true;
  }

  private killEnemy(e: Enemy, hooks: Hooks): void {
    e.alive = false;
    hooks.enemyKilled(e);
    // Håll antalet uppe: ny fiende på andra sidan cylindern.
    this.placeEnemy(e, this.ship.theta + Math.PI + (Math.random() - 0.5) * 1.5);
  }

  update(dt: number, input: Input, hooks: Hooks): void {
    this.time += dt;
    const ship = this.ship;

    if (ship.alive) {
      stepShip(ship, input, dt);
      ship.fireCooldown -= dt;
      if (input.fire && ship.fireCooldown <= 0) {
        this.spawnBullet();
        hooks.shot();
        ship.fireCooldown += 1 / TUNING.fireRate;
        if (ship.fireCooldown < 0) ship.fireCooldown = 0;
      } else if (!input.fire && ship.fireCooldown < 0) {
        ship.fireCooldown = 0;
      }
    } else {
      ship.respawnTimer -= dt;
      if (ship.respawnTimer <= 0) this.reset();
    }

    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.theta = wrapAngle(b.theta + b.velTheta * dt);
      b.life -= dt;
      if (b.life <= 0) b.alive = false;
    }

    for (const e of this.enemies) {
      if (!e.alive) continue;
      let wantTheta: number;
      let wantY: number;
      if (ship.alive) {
        const d = angleDiff(ship.theta, e.theta);
        wantTheta = Math.sign(d) * Math.min((TUNING.enemySpeed * e.speedMul) / RADIUS, Math.abs(d) * 3);
        wantY = (ship.y - e.y) * 0.8;
      } else {
        wantTheta = e.speedMul * 0.1;
        wantY = 0;
      }
      wantY += Math.sin(this.time * 1.7 + e.phase) * 2;
      e.velTheta = approach(e.velTheta, wantTheta, 3, dt);
      e.velY = approach(e.velY, wantY, 3, dt);
      e.theta = wrapAngle(e.theta + e.velTheta * dt);
      e.y = Math.min(Y_MAX, Math.max(Y_MIN, e.y + e.velY * dt));
    }

    this.collide(hooks);
  }

  private spawnBullet(): void {
    const b = this.bullets.find((x) => !x.alive);
    if (!b) return;
    const s = this.ship;
    b.alive = true;
    // Skottet startar vid G-kuben längst fram på skeppet.
    b.theta = wrapAngle(s.theta + (s.facing * this.shipDef.muzzle.dx * modelUnit()) / RADIUS);
    // Nosen lutar med skeppet, så mynningen gör det också; skottet själv flyger rakt.
    const m = this.shipDef.muzzle;
    b.y = s.y + (m.dx * Math.sin(s.pitch) + m.dy * Math.cos(s.pitch)) * modelUnit();
    b.velTheta = (s.facing * TUNING.bulletSpeed) / RADIUS;
    b.life = TUNING.bulletLife;
  }

  private collide(hooks: Hooks): void {
    const ship = this.ship;
    const sc = TUNING.modelScale; // träffytorna följer modellernas storlek
    const rb = ((ENEMY_R + BULLET_R) * sc) ** 2;
    for (const b of this.bullets) {
      if (!b.alive) continue;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dx = angleDiff(b.theta, e.theta) * RADIUS;
        const dy = b.y - e.y;
        if (dx * dx + dy * dy < rb) {
          b.alive = false;
          this.killEnemy(e, hooks);
          break;
        }
      }
    }
    if (!ship.alive) return;
    const rs = ((ENEMY_R + SHIP_R) * sc) ** 2;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = angleDiff(ship.theta, e.theta) * RADIUS;
      const dy = ship.y - e.y;
      if (dx * dx + dy * dy >= rs) continue;
      if (this.invincible) {
        this.killEnemy(e, hooks);
      } else {
        ship.alive = false;
        ship.respawnTimer = RESPAWN_DELAY;
        hooks.shipKilled(ship);
        return;
      }
    }
  }
}
