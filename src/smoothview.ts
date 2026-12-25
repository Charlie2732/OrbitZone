// Dev-provläget &smooth=2: rörelseinterpolering i bilden, helt skild från simuleringen.
// Simuleringen stegas exakt som originalet (fasta 1/120 s). Före ritningen flyttas de RITADE lägena
// (skepp, fiender, skott, fiendeskott, kristaller, boss) till en utjämnad visningstid längs den rörelse
// som simuleringen faktiskt gjorde under bildrutan, och direkt efter ritningen läggs de exakta värdena
// tillbaka. Ingenting i spellogiken ser de flyttade värdena. Inga allokeringar efter första bildrutan.
import type { Game } from './entities';
import { RADIUS, angleDiff, wrapAngle } from './world';

interface P { alive?: boolean; active?: boolean; theta: number; y: number }
const JUMP = 70; // enheter/s: större förflyttning än så under bildrutan är ett byte av föremål (poolen), inte rörelse

export class SmoothView {
  private prev = new Float64Array(0); private cur = new Float64Array(0); private was = new Uint8Array(0); private live = new Uint8Array(0);
  private keep = new Float64Array(0); private list: P[] = []; private span = 0; private shifted = false;

  private collect(g: Game): void {
    const n = 2 + g.enemies.length + g.bullets.length + g.enemyBullets.length + g.crystals.length;
    if (this.list.length === n) return;
    this.list = [g.ship as P, g.boss as unknown as P, ...(g.enemies as P[]), ...(g.bullets as P[]), ...(g.enemyBullets as P[]), ...(g.crystals as P[])];
    this.prev = new Float64Array(n * 2); this.cur = new Float64Array(n * 2); this.keep = new Float64Array(n * 2); this.was = new Uint8Array(n); this.live = new Uint8Array(n); this.span = 0;
  }
  /** Före bildrutans simuleringssteg: lägena som de är nu. */
  begin(g: Game): void {
    this.collect(g); const l = this.list, c = this.cur, a = this.live;
    for (let i = 0; i < l.length; i++) { const o = l[i]; a[i] = i === 1 ? (o.active ? 1 : 0) : o.alive ? 1 : 0; c[i * 2] = o.theta; c[i * 2 + 1] = o.y; }
  }
  /** Efter stegen: `simT` = simulerad tid i bildrutan. Utan steg behålls förra bildrutans rörelse. */
  end(simT: number): void {
    if (simT <= 0) return;
    const p = this.prev; this.prev = this.cur; this.cur = p; const w = this.was; this.was = this.live; this.live = w; this.span = simT;
  }
  /** Flyttar de ritade lägena `off` sekunder längs bildrutans rörelse (negativt = bakåt). */
  shift(off: number): void {
    const s = this.span; if (s <= 0 || off === 0) return;
    const l = this.list, p = this.prev, k = this.keep, w = this.was, u = off / s, lim = JUMP * s + 0.5;
    for (let i = 0; i < l.length; i++) {
      const o = l[i]; k[i * 2] = o.theta; k[i * 2 + 1] = o.y;
      if (!w[i] || !(i === 1 ? o.active : o.alive)) continue;
      const dth = angleDiff(o.theta, p[i * 2]), dy = o.y - p[i * 2 + 1];
      if (Math.abs(dth) * RADIUS > lim || Math.abs(dy) > lim) continue;
      o.theta = wrapAngle(o.theta + dth * u); o.y += dy * u;
    }
    this.shifted = true;
  }
  /** Lägger tillbaka simuleringens exakta värden. */
  restore(): void {
    if (!this.shifted) return; this.shifted = false;
    const l = this.list, k = this.keep; for (let i = 0; i < l.length; i++) { l[i].theta = k[i * 2]; l[i].y = k[i * 2 + 1]; }
  }
}
