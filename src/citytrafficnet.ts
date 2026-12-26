// Horizon Bay – Connected Traffic Network (dev-provläget &stadtrafik=2): bilar svänger mellan ringvägen, de fyra anslutningsvägarna (armarna) och rondellen.
// Fördefinierade körbanor (cirklar och punktföljder), enkel följning av framförvarande bil och en luckkontroll vid varje påfart. Ingen fysik. Rena beräkningar utan Three.js (testbara).
import { ROAD } from './cityroads';

const TAU = Math.PI * 2;
export const NET = { ringR: 40.45, hubR: 18.45, lane: 0.42, vRing: 4.6, vHub: 3.2, vArm: 3.9, vTurn: 2.1, acc: 2.2, dec: 4.0, carLen: 0.725, minGap: 0.9, back: 10, front: 3, pTurn: 0.34, pHub: 0.55 };
export interface Car { path: number; s: number; v: number; cand: number; take: boolean; x: number; z: number; hx: number; hz: number; odo: number; still: number }
interface Circle { kind: 0; r: number; dir: number; len: number; vmax: number; pT?: number; exits: { s: number; to: number }[] }
interface Line { kind: 1; pts: Float32Array; cum: Float32Array; len: number; vmax: number; b0: number; b1: number; stop: number; to: number; join: number; from: number }
type Path = Circle | Line;

/** Armens mittlinje vid radien r (arm k = 0..3): läge och riktning utåt. Samma formel som vägmasken. */
export function armPoint(k: number, r: number, off: number): [number, number] {
  if (k === 4) return [-off, r]; // huvudinfarten till Horizon Bay Mall (provläget &mall=1): rak gata längs x = 0
  const f = (rr: number): [number, number] => { const s = Math.max(0, Math.min(1, (rr - ROAD.swirlFrom) / (ROAD.swirlTo - ROAD.swirlFrom))), phi = k * Math.PI / 2 + ROAD.sweep * s * s * (3 - 2 * s); return [rr * Math.sin(phi), rr * Math.cos(phi)]; };
  const a = f(r - 0.05), b = f(r + 0.05), tx = (b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]), tz = (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]), c = f(r);
  return [c[0] - tz * off, c[1] + tx * off]; // off > 0: till höger om riktningen utåt
}
const wrap = (d: number, len: number): number => ((d % len) + len) % len;

export class TrafficNet {
  readonly paths: Path[] = []; readonly cars: Car[] = []; private seed = 9001; turns = [0, 0, 0, 0];
  /** Andra fordon på rondellen (trafiken genom Project Phantom): sätts av anroparen före step. x, z per fordon. */
  blockers: number[] = [];
  private rnd(): number { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  /** street: huvudinfarten till Horizon Bay Mall (provläget &mall=1) är en femte anslutning mellan ringvägen och rondellen. */
  constructor(startAngles: number[], street = false, outer?: [number[], number[]]) {
    if (street) this.turns.push(0);
    const ring: Circle = { kind: 0, r: NET.ringR, dir: 1, len: TAU * NET.ringR, vmax: NET.vRing, exits: [] }, hub: Circle = { kind: 0, r: NET.hubR, dir: -1, len: TAU * NET.hubR, vmax: NET.vHub, exits: [] };
    this.paths.push(ring, hub);
    const sOf = (c: Circle, x: number, z: number): number => wrap(c.dir * Math.atan2(z, x) * c.r, c.len), pOf = (c: Circle, s: number): [number, number] => { const a = c.dir * s / c.r; return [Math.cos(a) * c.r, Math.sin(a) * c.r]; };
    const bez = (p0: number[], p1: number[], p2: number[], out: number[]): void => { for (let i = 1; i <= 14; i++) { const t = i / 14, u = 1 - t; out.push(u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]); } };
    const line = (pts: number[], b0: number, b1: number, to: number, join: number, from: number): Line => { const n = pts.length / 2, cum = new Float32Array(n); for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
      return { kind: 1, pts: new Float32Array(pts), cum, len: cum[n - 1], vmax: NET.vArm, b0: cum[b0], b1: cum[n - 1] - cum[n - 1 - b1], stop: cum[n - 1 - b1] - 0.35, to, join, from }; };
    const rOut = ROAD.ring - ROAD.ringHalf - 0.6, rIn = ROAD.hub + ROAD.hubHalf + 0.6, D = 1.5;
    for (let k = 0; k < (street ? 5 : 4); k++) {
      { // in mot rondellen: höger körfält i riktning inåt (off < 0). Lämnar ringen, följer armen, går in i rondellen
        const c1 = armPoint(k, NET.ringR, -NET.lane), sL = wrap(sOf(ring, c1[0], c1[1]) - D, ring.len), pts: number[] = [...pOf(ring, sL)]; bez(pOf(ring, sL), c1, armPoint(k, rOut, -NET.lane), pts);
        for (let r = rOut - 0.3; r > rIn; r -= 0.3) pts.push(...armPoint(k, r, -NET.lane)); const e0 = armPoint(k, rIn, -NET.lane); pts.push(...e0);
        const c2 = armPoint(k, NET.hubR, -NET.lane), sJ = wrap(sOf(hub, c2[0], c2[1]) + D, hub.len); bez(e0, c2, pOf(hub, sJ), pts);
        ring.exits.push({ s: sL, to: this.paths.length }); this.paths.push(line(pts, 14, 14, 1, sJ, k)); }
      { // ut mot ringen: lämnar rondellen, följer armen (off > 0), går ut på ringens inre körfält
        const c1 = armPoint(k, NET.hubR, NET.lane), sL = wrap(sOf(hub, c1[0], c1[1]) - D, hub.len), pts: number[] = [...pOf(hub, sL)]; bez(pOf(hub, sL), c1, armPoint(k, rIn, NET.lane), pts);
        for (let r = rIn + 0.3; r < rOut; r += 0.3) pts.push(...armPoint(k, r, NET.lane)); const e0 = armPoint(k, rOut, NET.lane); pts.push(...e0);
        const c2 = armPoint(k, NET.ringR, NET.lane), sJ = wrap(sOf(ring, c2[0], c2[1]) + D, ring.len); bez(e0, c2, pOf(ring, sJ), pts);
        hub.exits.push({ s: sL, to: this.paths.length }); this.paths.push(line(pts, 14, 14, 0, sJ, k)); }
    }
    for (const a of startAngles) this.cars.push({ path: 0, s: wrap(a * NET.ringR, ring.len), v: NET.vRing, cand: -1, take: false, x: 0, z: 0, hx: 1, hz: 0, odo: 0, still: 0 });
    if (street && outer) { // huvudinfartens yttre del: ringvägens ytterfält och yttervägens innerfält blir banor i nätet, förbundna med gatans två körfält. Bara högersvängar: ingen bil korsar ett annat körfält
      const ro: Circle = { kind: 0, r: 41.55, dir: -1, len: TAU * 41.55, vmax: 5.4, pT: 0.3, exits: [] }, qi: Circle = { kind: 0, r: 50.25, dir: 1, len: TAU * 50.25, vmax: 5.9, pT: 0.3, exits: [] }, iRo = this.paths.length, iQi = iRo + 1; this.paths.push(ro, qi); this.turns.push(0);
      const zA = ROAD.ring + ROAD.ringHalf + 0.6, zB = 49.78 - 0.6, link = (from: Circle, to: Circle, iTo: number, x: number, za: number, zb: number): void => { const c1: [number, number] = [x, from.r], sL = wrap(sOf(from, c1[0], c1[1]) - D, from.len), pts: number[] = [...pOf(from, sL)]; bez(pOf(from, sL), c1, [x, za], pts);
        for (let z = za + Math.sign(zb - za) * 0.3; (zb - z) * Math.sign(zb - za) > 0; z += Math.sign(zb - za) * 0.3) pts.push(x, z); pts.push(x, zb); const c2: [number, number] = [x, to.r], sJ = wrap(sOf(to, c2[0], c2[1]) + D, to.len); bez([x, zb], c2, pOf(to, sJ), pts);
        from.exits.push({ s: sL, to: this.paths.length }); this.paths.push(line(pts, 14, 14, iTo, sJ, 5)); };
      link(ro, qi, iQi, -NET.lane, zA, zB); link(qi, ro, iRo, NET.lane, zB, zA); // ut mot yttervägen (x < 0) och in mot ringvägen (x > 0)
      outer.forEach((list, k) => { const c = k ? qi : ro; for (const a of list) this.cars.push({ path: iRo + k, s: wrap(c.dir * a * c.r, c.len), v: c.vmax, cand: -1, take: false, x: 0, z: 0, hx: 1, hz: 0, odo: 0, still: 0 }); }); }
    this.cars.forEach((c) => this.pose(c));
  }
  /** Skriver bilens läge och riktning. */
  pose(c: Car): void { const p = this.paths[c.path];
    if (p.kind === 0) { const a = p.dir * c.s / p.r; c.x = Math.cos(a) * p.r; c.z = Math.sin(a) * p.r; c.hx = -Math.sin(a) * p.dir; c.hz = Math.cos(a) * p.dir; return; }
    const n = p.cum.length; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.cum[m] <= c.s) lo = m; else hi = m; }
    const t = Math.max(0, Math.min(1, (c.s - p.cum[lo]) / Math.max(1e-6, p.cum[hi] - p.cum[lo]))), x0 = p.pts[lo * 2], z0 = p.pts[lo * 2 + 1], x1 = p.pts[hi * 2], z1 = p.pts[hi * 2 + 1]; c.x = x0 + (x1 - x0) * t; c.z = z0 + (z1 - z0) * t;
    const dir = (i: number): [number, number] => { const a = Math.max(0, Math.min(n - 2, i)), dx = p.pts[a * 2 + 2] - p.pts[a * 2], dz = p.pts[a * 2 + 3] - p.pts[a * 2 + 1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const d0 = dir(t < 0.5 ? lo - 1 : lo), d1 = dir(t < 0.5 ? lo : lo + 1), w = t < 0.5 ? t + 0.5 : t - 0.5, hx = d0[0] + (d1[0] - d0[0]) * w, hz = d0[1] + (d1[1] - d0[1]) * w, l = Math.hypot(hx, hz) || 1; c.hx = hx / l; c.hz = hz / l; }
  step(dt: number): void {
    const { cars, paths } = this, brake = (d: number, v1: number): number => Math.sqrt(v1 * v1 + 2 * NET.dec * 0.6 * Math.max(0, d));
    for (const c of cars) { const p = paths[c.path]; let target = p.vmax, gap = 1e9;
      if (p.kind === 0) {
        if (c.cand < 0) { let best = 1e9; p.exits.forEach((e, i) => { const d = wrap(e.s - c.s, p.len); if (d > 0.01 && d < best) { best = d; c.cand = i; } }); c.take = this.rnd() < (p.pT ?? (c.path === 0 ? NET.pTurn : NET.pHub)); }
        const ex = p.exits[c.cand], dEx = wrap(ex.s - c.s, p.len);
        for (const o of cars) { if (o === c) continue; if (o.path === c.path) gap = Math.min(gap, wrap(o.s - c.s, p.len)); else { const q = paths[o.path] as Line; if (q.to === c.path && o.s > q.stop) gap = Math.min(gap, wrap(q.join - (q.len - o.s) - c.s, p.len)); if (c.take && o.path === ex.to) gap = Math.min(gap, dEx + o.s); } }
        if (c.take) target = Math.min(target, brake(dEx, NET.vTurn));
        target = Math.min(target, brake(gap - NET.carLen - NET.minGap, 0)); if (gap < NET.carLen + NET.minGap) target = 0;
        c.v += Math.max(-NET.dec * dt, Math.min(NET.acc * dt, target - c.v)); c.v = Math.max(0, c.v); const ds = c.v * dt;
        if (c.take && ds >= dEx) { c.path = ex.to; c.s = ds - dEx; c.cand = -1; this.turns[(paths[c.path] as Line).from]++; } else { if (ds >= dEx) c.cand = -1; c.s = wrap(c.s + ds, p.len); }
      } else { const q = paths[p.to] as Circle;
        if (c.s < p.b0) target = NET.vTurn; target = Math.min(target, brake(p.len - p.b1 - c.s, NET.vTurn));
        for (const o of cars) { if (o === c) continue; if (o.path === c.path && o.s > c.s) gap = Math.min(gap, o.s - c.s); else if (o.path === p.to && c.s > p.stop) { const d = wrap(o.s - p.join, q.len); if (d < q.len / 2) gap = Math.min(gap, p.len - c.s + d); } }
        if (c.s <= p.stop) { // luckkontroll: påfarten påbörjas bara när körfältet är fritt bakåt och framåt, och ingen annan redan är på väg in
          let clear = true; for (const o of cars) { if (o === c) continue; if (o.path === p.to) { const behind = wrap(p.join - o.s, q.len), ahead = wrap(o.s - p.join, q.len); const leaves = o.take && o.cand >= 0 && wrap(q.exits[o.cand].s - o.s, q.len) < behind; if ((behind < NET.back && !(leaves && !(c.path === 10 && q.exits[o.cand].to === 3))) || ahead < NET.front) clear = false; } else { const r = paths[o.path] as Line; /* huvudinfartens påfart (bana 10) ligger intill avfarten mot anslutningsväg 0 (bana 3): väntar även på bilar som tar den avfarten */ if (c.path === 10 && o.path === 3 && o.s < 3.5) clear = false; if (r !== p && r.to === p.to && o.s > r.stop && wrap(p.join - r.join, q.len) < NET.back) clear = false; } }
          if (clear && p.to === 1) { const a = q.dir * p.join / q.r, mx = Math.cos(a) * q.r, mz = Math.sin(a) * q.r; for (let i = 0; i < this.blockers.length; i += 2) if (Math.hypot(this.blockers[i] - mx, this.blockers[i + 1] - mz) < 4.5) clear = false; }
          if (!clear) { target = Math.min(target, brake(p.stop - c.s - 0.05, 0)); if (p.stop - c.s < 0.06) target = 0; } }
        target = Math.min(target, brake(gap - NET.carLen - NET.minGap, 0)); if (gap < NET.carLen + NET.minGap) target = 0;
        c.v += Math.max(-NET.dec * dt, Math.min(NET.acc * dt, target - c.v)); c.v = Math.max(0, c.v); c.s += c.v * dt;
        if (c.s >= p.len) { c.s = wrap(p.join + (c.s - p.len), q.len); c.path = p.to; c.cand = -1; } }
      c.odo += c.v * dt; c.still = c.v < 0.05 ? c.still + dt : 0; this.pose(c); }
  }
}
