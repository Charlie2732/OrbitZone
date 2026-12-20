// Explosionsfragment, motorflamma och blixtar. Allt är samma sak: en kub med fart, färg och livslängd.
// En fast ringbuffert i typade arrayer, så inget skapas eller tas bort under spel.
import { TUNING } from './tuning';
import { RADIUS, localToWorld, modelUnit, toWorld } from './world';
import type { VoxelModel } from './voxels';
import { GUN_SEPARATION, onTrack, type GunTip } from './guns';

export const MAX_PARTICLES = 6000;

/** Explosionsprofil per fiendetyp (bana 1). Skillnaden ligger i färg, fart, spridning, storlek och riktning, inte i antalet partiklar. Fasta konstanter, inget skapas under spel. */
export interface ExplosionFx {
  hot: readonly number[]; body: readonly number[]; spark: readonly number[]; // färger (över 1 så att bloom tar dem)
  alt?: readonly number[]; altEvery?: number; // en andra fragmentfärg (metall, teal) på vart n:te fragment
  speed: number; size: number; life: number; // fart-, storleks- och livstidsmultiplikator
  sparks: number; sparkSpeed: number; // gnistor (högst som den gamla röda explosionen: 40)
  along: number; across: number; // riktad spridning: fragmentfart längs respektive tvärs mot färdriktningen (1 = jämn sfär)
  inherit: number; // hur mycket av fiendens fart fragmenten ärver (gamla värdet 0,5)
}
export const EXPLOSION_FX: Record<string, ExplosionFx> = {
  skold: { hot: [3.4, 1.3, 0.4], body: [2.3, 0.14, 0.04], spark: [3.4, 0.5, 0.25], alt: [0.75, 0.78, 0.9], altEvery: 4, speed: 0.8, size: 1.35, life: 1.15, sparks: 40, sparkSpeed: 0.8, along: 1, across: 1, inherit: 0.4 }, // Enforcer: tung, röda energignistor och metallfragment
  spets: { hot: [1.6, 3.4, 1.0], body: [0.3, 2.1, 0.5], spark: [0.7, 3.4, 0.9], speed: 1.5, size: 0.7, life: 0.8, sparks: 30, sparkSpeed: 1.4, along: 1.7, across: 0.55, inherit: 1.1 }, // Interceptor: snabb och koncentrerad, riktade grönaktiga fragment
  tvilling: { hot: [1.9, 3.0, 3.8], body: [0.35, 1.2, 2.7], spark: [1.2, 2.4, 3.8], speed: 0.65, size: 0.9, life: 0.95, sparks: 32, sparkSpeed: 0.7, along: 1, across: 1, inherit: 0.3 }, // Gemini: kompakt isblå energiexplosion
  fat: { hot: [3.6, 2.0, 0.4], body: [2.5, 0.95, 0.08], spark: [3.6, 1.6, 0.3], alt: [0.1, 1.7, 1.4], altEvery: 4, speed: 1.3, size: 1.0, life: 1.0, sparks: 40, sparkSpeed: 1.5, along: 1, across: 1, inherit: 0.5 }, // Hunter: intensiv energipuls, bärnstenspuls och tealkanaler, aggressiv spridning
};
const DRAG = 1.2;
/** Phantoms dödsexplosion (D3.7): turkos energiurladdning (var tredje fragment), mörka titan- och silverfragment, och orange eld som kontrast (vart fjärde). Inga gnistor (som förut: samma antal partiklar), inga lila eller magenta färger. */
export const SHIP_DEATH_FX: ExplosionFx = { hot: [0.4, 2.6, 3.0], body: [0.95, 1.0, 1.15], spark: [3.4, 1.4, 0.35], alt: [3.2, 1.3, 0.3], altEvery: 4, speed: 1, size: 1, life: 1, sparks: 0, sparkSpeed: 1, along: 1, across: 1, inherit: 0.5 };
/** Phantoms träffgnistor per vapenläge (Normal, Weapon Up, Overdrive): mättad turkos med ljus cyanfärgad kärna; Overdrive blågrön plasma. Samma antal och livslängd som förut, bara färg. */
const PLASMA_SPARKS: readonly { body: readonly number[]; core: readonly number[] }[] = [
  { body: [0.1, 1.9, 1.9], core: [0.5, 2.6, 3.0] },
  { body: [0.12, 2.2, 2.5], core: [0.65, 3.0, 3.4] },
  { body: [0.05, 2.4, 1.7], core: [0.5, 3.0, 3.2] },
];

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
  spawnExplosion(model: VoxelModel, theta: number, y: number, facing: number, velTheta: number, quality: number, amount = 1, red: boolean | 'green' = false, fx?: ExplosionFx): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    toWorld(theta, y, this.centre);
    const c = this.centre;
    // Ingen stor blixt-kub: ljuset kommer från explosionslampan och bloom, annars ser det ut som en vit kloss.

    const n = Math.round(TUNING.explosionCubes * quality * amount);
    const inherit = velTheta * RADIUS * (fx ? fx.inherit : 0.5);
    const dl = Math.hypot(Math.cos(theta), Math.sin(theta)) || 1, dirX = Math.cos(theta) / dl * Math.sign(velTheta || 1), dirZ = -Math.sin(theta) / dl * Math.sign(velTheta || 1); // färdriktningen i planet (för riktade fragment)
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
      const speed = TUNING.explosionSpeed * (0.3 + Math.random() * 0.9) * (fx ? fx.speed : 1);
      ox = (ox / len) * speed; oy = (oy / len) * speed; oz = (oz / len) * speed;
      if (fx && fx.along !== 1) { const d = ox * dirX + oz * dirZ; const k = fx.along - fx.across; ox = ox * fx.across + dirX * d * k / 1; oz = oz * fx.across + dirZ * d * k / 1; oy *= fx.across; } // riktad spridning: förstärk längs färdriktningen, dämpa tvärs
      // Var tredje fragment är glödande orangevitt, resten behåller objektets färg.
      const hot = k % 3 === 0;
      const h = 0.6 + Math.random() * 0.8;
      if (fx) { // egen profil: färger, storlek och livstid per fiendetyp
        const alt = fx.alt && k % (fx.altEvery ?? 4) === 1, c = alt ? fx.alt! : hot ? fx.hot : fx.body;
        this.emit(this.tmp[0], this.tmp[1], this.tmp[2], ox + tx, oy, oz + tz, c[0] * h, c[1] * h, c[2] * h, TUNING.explosionLife * fx.life * (0.5 + Math.random() * 0.5), (0.4 + Math.random() * 0.7) * fx.size);
        continue;
      }
      if (red === 'green') {
        this.emit(this.tmp[0], this.tmp[1], this.tmp[2], ox + tx, oy, oz + tz,
          hot ? 1.5 * h : 0.12 * h, hot ? 3.4 * h : 2.0 * h, hot ? 0.7 * h : 0.12 * h,
          TUNING.explosionLife * (0.5 + Math.random() * 0.5), 0.4 + Math.random() * 0.7);
        continue;
      }
      this.emit(
        this.tmp[0], this.tmp[1], this.tmp[2], ox + tx, oy, oz + tz,
        // eld: hetast vitgult, resten orange med en aning av objektets färg; röd explosion: rött och djuprött
        red ? (hot ? 3.4 * h : 2.4 * h) : hot ? 3.4 * h : 0.4 * v.r + 1.7 * h,
        red ? (hot ? 0.9 * h : 0.18 * h) : hot ? 1.7 * h : 0.4 * v.g + 0.75 * h,
        red ? (hot ? 0.3 * h : 0.05 * h) : hot ? 0.45 * h : 0.4 * v.b + 0.15 * h,
        TUNING.explosionLife * (0.5 + Math.random() * 0.5), 0.4 + Math.random() * 0.7,
      );
    }
    if (fx) this.emitSparks(theta, y, Math.round(fx.sparks * quality * Math.sqrt(amount)), false, fx.sparkSpeed, fx.spark);
    else if (red) this.emitSparks(theta, y, Math.round((red === 'green' ? 70 : 40) * quality * Math.sqrt(amount)), red === 'green');
  }

  /** Snabba, små, ljusa gnistor som sprutar åt alla håll. Används för röda och gröna explosioner. */
  /** Några få gnistor där ett skott träffar (fienden dör inte alltid av det). */
  emitHitSparks(theta: number, y: number, quality: number, weight = 1, mode = -1): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    const pal = mode >= 0 ? PLASMA_SPARKS[Math.min(2, mode)] : undefined; // Phantom (D3.6): turkos plasma efter skottets läge vid avfyringen
    this.emitSparks(theta, y, Math.max(2, Math.round(7 * quality * weight)), false, 0.55 * Math.sqrt(weight), pal?.body, pal?.core); // tunga fiender ger fler och kraftigare gnistor
  }

  /** Pansarträff (Enforcer, Hunter): en kort intensiv blixt på skrovet och ett fåtal metalliska gnistor. Samma partikelpool, ingen ny draw call. */
  emitArmorHit(theta: number, y: number, quality: number): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    toWorld(theta, y, this.centre);
    const c = this.centre;
    this.emit(c[0], c[1], c[2], 0, 0, 0, 4.2, 3.6, 3, 0.1, 1.5); // blixten
    this.emitSparks(theta, y, Math.max(3, Math.round(5 * quality)), false, 0.7);
  }

  private emitSparks(theta: number, y: number, count: number, green = false, speedMul = 1, body?: readonly number[], core?: readonly number[]): void {
    toWorld(theta, y, this.centre);
    const c = this.centre;
    for (let k = 0; k < count; k++) {
      const col = core && k % 3 === 0 ? core : body; // var tredje gnista är den ljusa kärnan
      const dir = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5];
      const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      const sp = TUNING.explosionSpeed * speedMul * (1.2 + Math.random() * 1.6) / len;
      this.emit(c[0], c[1], c[2], dir[0] * sp, dir[1] * sp, dir[2] * sp, col ? col[0] : green ? 0.9 : 3.2, col ? col[1] * (0.7 + Math.random() * 0.6) : green ? 3.4 : 1.1 + Math.random() * 0.8, col ? col[2] : green ? 0.4 + Math.random() * 0.6 : 0.25, 0.25 + Math.random() * 0.35, 0.18 + Math.random() * 0.16);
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
   * Mynningsflamma: en mycket kort rosa låga vid varje spjutspets (nästan vit i roten), som följer med skeppet.
   */
  emitMuzzle(tips: GunTip[], theta: number, y: number, facing: number, velTheta: number, quality: number, boost = 1, sepDir: 1 | -1 = 1, magenta = false, overdrive = false): void {
    this.cap = Math.max(1, Math.floor(MAX_PARTICLES * quality));
    const along = velTheta * RADIUS;
    const flicker = 0.85 + Math.random() * 0.3;
    for (let k = 0; k < tips.length; k++) {
      const tip = tips[k];
      const lift = tips.length < 2 ? 0 : (k === 0 ? sepDir : -sepDir) * GUN_SEPARATION * TUNING.modelScale; // samma lodräta avstånd som skotten
      const at = onTrack(tip), r = RADIUS + at.out;
      const nP = magenta ? (overdrive ? 5 : 4) : 4; // Phantom (D2.4): kort spetsig turkos urladdning, en avsmalnande rad små partiklar i skottets riktning; Overdrive något längre och intensivare
      for (let i = 0; i < nP; i++) {
        const f = i / (nP - 1); // 0 = vid mynningen, 1 = flammans spets
        const th = theta + at.angle + (facing * i * (magenta ? (overdrive ? 0.62 : 0.5) : 0.7) * flicker * modelUnit()) / RADIUS;
        this.emit(
          r * Math.sin(th), y + tip.up + lift, r * Math.cos(th), Math.cos(th) * along, 0, -Math.sin(th) * along,
          (magenta ? 0.15 - f * 0.1 : 3.4 - f * 0.6) * Math.sqrt(boost) * (magenta && overdrive ? 1.3 : 1), (magenta ? 1.9 - f * 0.7 : 2.4 - f * 1.4) * Math.sqrt(boost) * (magenta && overdrive ? 1.3 : 1), (magenta ? 2.3 - f * 0.9 : 1.2 - f * 0.9) * Math.sqrt(boost) * (magenta && overdrive ? 1.3 : 1), // vitgul vid mynningen, orange i spetsen (som skotten); Phantom: kort intensiv magentablixt
          0.06, magenta ? 0.9 * (overdrive ? 1.5 * 0.5 : boost * 0.7) * Math.pow(1 - 0.8 * f, 1.3) * flicker * 0.75 : (0.9 - f * 0.5) * flicker * boost,
        );
      }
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
