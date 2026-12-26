// Horizon Bay – stadsmiljö (dev-provläge ?kvarter): trottoarer, parkeringar med infarter, parkerade bilar, träd, buskar, planteringslådor och bänkar.
// Allt är instansierat: en yta för markplattorna, ett nät för bilarna (fem modeller), två för träden och ett för småsaker. Inga ljuskällor, inga texturer.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD, ROAD_OUTER } from './cityroads';
import { roadClearance, mallStreetGap } from './cityroadmask';
import { corners, quadsOverlap, clearOfRoads, OUTER_IN, BLOCK_IN, BLOCK_OUT, BLOCK_ROAD_GAP, type Block } from './cityblocks';
import type { Building } from './citymetro';

/** Markplatta: 0 trottoar runt ett hus, 1 parkering (två rader), 2 parkering (en rad), 3 infart, 4 trottoar runt ett höghus. */
export interface Plate { kind: number; x: number; z: number; yaw: number; w: number; d: number; open: number }
export interface Item { v: number; x: number; z: number; yaw: number; s: number; tint: [number, number, number] }
export interface Urban { plates: Plate[]; cars: Item[]; trees: Item[]; small: Item[]; lots: number; drives: number }

export const STREET_W = 0.5; // lokalgatans halva bredd (två körfält)
export const FLARE = 0.3; // infartens svängradie mot vägen
export const PAVE = 0.5, STALL = 0.3, STALL_D = 0.6, AISLE = 0.55, DRIVE_W = 0.62;
const CAR_TINTS: [number, number, number][] = [[0.5, 0.52, 0.56], [0.05, 0.055, 0.07], [0.62, 0.62, 0.6], [0.3, 0.05, 0.06], [0.06, 0.12, 0.3], [0.2, 0.22, 0.25], [0.42, 0.36, 0.26], [0.07, 0.2, 0.2]];
function seeded(seed: number): () => number { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

/** Planerar stadsmiljön. Samma resultat varje gång. Ingenting läggs på en väg, i ett hus eller i en infart. */
export function planUrban(blocks: Block[], towers: Building[]): Urban {
  const rnd = seeded(911), plates: Plate[] = [], cars: Item[] = [], trees: Item[] = [], small: Item[] = [];
  const bq = blocks.map((b) => corners(b.x, b.z, b.w, b.d, b.yaw, 0.12)), tw = towers.map((t) => ({ x: t.radius * Math.sin(t.theta), z: t.radius * Math.cos(t.theta), r: t.foot * 0.71 + 0.15 }));
  const pads: number[] = [];
  const occ: number[][] = []; // parkeringar och infarter: hålls fria från grönska och möbler
  const hitsBuilding = (q: number[], self: number): boolean => bq.some((o, k) => k !== self && quadsOverlap(o, q)) || tw.some((t) => quadsOverlap(q, corners(t.x, t.z, t.r * 1.5, t.r * 1.5, 0)));
  const onRoad = (x: number, z: number): boolean => { const r = Math.hypot(x, z); return mallStreetGap(x, z) < 0.02 || (r > OUTER_IN - 1 ? r < ROAD_OUTER + 0.02 || r > 49.78 : r > BLOCK_OUT + BLOCK_ROAD_GAP - 0.02 || r < BLOCK_IN - BLOCK_ROAD_GAP + 0.02 || roadClearance(x, z) < 0.02); };
  // trottoarer
  blocks.forEach((b, bi) => { const outer = Math.hypot(b.x, b.z) > OUTER_IN; let pad = 0.32; for (const c of [1.0, 0.75, PAVE]) if (clearOfRoads(b.x, b.z, b.w + 2 * c, b.d + 2 * c, b.yaw, 0.04, outer)) { pad = c; break; } pads.push(pad); plates.push({ kind: 0, x: b.x, z: b.z, yaw: b.yaw, w: b.w + 2 * pad, d: b.d + 2 * pad, open: pad >= 0.75 && bi % 3 === 1 ? 2 : bi % 2 }); });
  towers.forEach((t) => { const x = t.radius * Math.sin(t.theta), z = t.radius * Math.cos(t.theta), w = t.foot + 0.7; if (clearOfRoads(x, z, w, w, t.theta, 0.04, t.radius > OUTER_IN)) plates.push({ kind: 4, x, z, yaw: t.theta, w, d: w, open: 0 }); });
  // parkeringar: köpcentrum alltid, vartannat kontor, var tredje bostadshus. Bara där en rak infart når en väg.
  blocks.forEach((b, i) => {
    if (!(b.model === 2 || b.model === 0 || (b.model === 1 && i % 2 === 0))) return;
    const c = Math.cos(b.yaw), sn = Math.sin(b.yaw), outer = Math.hypot(b.x, b.z) > OUTER_IN, at = (lx: number, lz: number): [number, number] => [b.x + lx * c + lz * sn, b.z - lx * sn + lz * c];
    const cands: { n: number; rows: number; x: number; z: number; w: number; d: number; front: boolean }[] = [];
    if (outer && b.model !== 1) for (const rows of [2, 1]) { const n = Math.floor((b.w - 0.5) / STALL), w = n * STALL + 0.16, d = rows === 2 ? 2 * STALL_D + AISLE : STALL_D + AISLE, [x, z] = at(0, b.d / 2 + 0.55 + d / 2); cands.push({ n, rows, x, z, w, d, front: true }); } // stor parkering framför entrén, mot yttervägen
    for (const [n, rows] of [[10, 2], [8, 2], [7, 2], [5, 2], [6, 1], [4, 1]]) { const w = n * STALL + 0.16, d = rows === 2 ? 2 * STALL_D + AISLE : STALL_D + AISLE; for (const side of i % 2 ? [1, -1] : [-1, 1]) { const [x, z] = at(side * (b.w / 2 + PAVE + 0.06 + w / 2), 0); cands.push({ n, rows, x, z, w, d, front: false }); } }
    for (const { n, rows, x, z, w, d, front } of cands) { { const q = corners(x, z, w, d, b.yaw, 0.08);
        if (front ? [0, 2, 4, 6].some((k) => Math.hypot(q[k], q[k + 1]) > 49.62) || hitsBuilding(q, i) || occ.some((o) => quadsOverlap(o, q)) : !clearOfRoads(x, z, w, d, b.yaw, 0.3, outer) || hitsBuilding(q, i) || occ.some((o) => quadsOverlap(o, q))) continue;
        // infart: rakt ut från parkeringens mitt, framåt eller bakåt, tills en väg nås
        let best: { len: number; dir: number } | null = null;
        for (const dir of [1, -1]) { for (let len = 0.2; len <= 3.4; len += 0.1) { const lz = dir * (d / 2 + len); const px = x + lz * sn, pz = z + lz * c; if (onRoad(px, pz)) { const mid = dir * (d / 2 + len / 2), dq = corners(x + mid * sn, z + mid * c, DRIVE_W + 0.1, len, b.yaw);
              if (!hitsBuilding(dq, -1) && !occ.some((o) => quadsOverlap(o, dq)) && (!best || len < best.len)) best = { len, dir }; break; } } }
        if (!best) continue;
        const mid = best.dir * (d / 2 + (best.len + 0.12) / 2);
        plates.push({ kind: rows === 2 ? 1 : 2, x, z, yaw: b.yaw, w, d, open: best.dir }); plates.push({ kind: 3, x: x + mid * sn, z: z + mid * c, yaw: b.yaw, w: DRIVE_W + 2 * FLARE, d: best.len + 0.12, open: best.dir });
        occ.push(q, corners(x + mid * sn, z + mid * c, DRIVE_W + 0.5, best.len + 0.3, b.yaw));
        const rowZ = rows === 2 ? [-(d / 2 - STALL_D / 2 - 0.03), d / 2 - STALL_D / 2 - 0.03] : [-best.dir * (d / 2 - STALL_D / 2 - 0.03)];
        for (const rz of rowZ) for (let k = 0; k < n; k++) { const lx = -w / 2 + 0.08 + STALL * (k + 0.5); if (rnd() > 0.5) continue; if (rows === 2 && Math.sign(rz) === best.dir && Math.abs(lx) < DRIVE_W / 2 + 0.16) continue; // infartens öppning hålls fri
          const jx = lx + (rnd() - 0.5) * 0.03, jz = rz + (rnd() - 0.5) * 0.07; cars.push({ v: Math.floor(rnd() * 5), x: x + jx * c + jz * sn, z: z - jx * sn + jz * c, yaw: b.yaw + (rnd() < 0.5 ? Math.PI / 2 : -Math.PI / 2) + (rnd() - 0.5) * 0.06, s: 1, tint: CAR_TINTS[Math.floor(rnd() * CAR_TINTS.length)] }); }
        return; } }
  });
  // lokalgator: raka gator genom ytterraden, från ringvägen till yttervägen, i de större öppningarna mellan husen (högst sex, väl spridda). Hålls fria från föremål.
  { const picked: number[] = []; for (let k = 0; k < 120 && picked.length < 6; k++) { const a = (k / 120) * Math.PI * 2 + 0.013; if (picked.some((pa) => { let da = Math.abs(pa - a) % (Math.PI * 2); if (da > Math.PI) da = Math.PI * 2 - da; return da < 0.75; })) continue;
      const r0 = ROAD_OUTER - 0.06, r1 = 49.86, rm = (r0 + r1) / 2, x = rm * Math.sin(a), z = rm * Math.cos(a), q = corners(x, z, 2 * STREET_W + 0.7, r1 - r0, a);
      if (hitsBuilding(q, -1) || occ.some((o) => quadsOverlap(o, q)) || [0, 2, 4, 6].some((c) => mallStreetGap(q[c], q[c + 1]) < 1.2)) continue; picked.push(a); // ingen lokalgata på eller intill huvudinfarten
      plates.push({ kind: 8, x, z, yaw: a, w: 2 * (STREET_W + FLARE), d: r1 - r0, open: 1 }); occ.push(corners(x, z, 2 * STREET_W + 0.5, r1 - r0, a)); } }
  // grönska och möbler i grupper på trottoaren: trädrad längs ena gaveln, planteringslådor vid entrén, buskar i bakre hörnen, bänk vid vissa entréer
  const free = (x: number, z: number, self: number, r = 0.16): boolean => { const q = corners(x, z, r * 2, r * 2, 0); return !onRoad(x, z) && roadClearanceOk(x, z) && !hitsBuilding(q, self) && !occ.some((o) => quadsOverlap(o, q)); };
  const roadClearanceOk = (x: number, z: number): boolean => { const r = Math.hypot(x, z); return mallStreetGap(x, z) > 0.2 && (r > OUTER_IN - 1 ? r > ROAD_OUTER + 0.2 && r < 49.6 : roadClearance(x, z) > 0.2 && r < ROAD.ring - ROAD.ringHalf - 0.2); };
  const green = (): [number, number, number] => { const k = 0.8 + 0.4 * rnd(); return [0.75 * k, k, 0.7 * k]; };
  blocks.forEach((b, i) => {
    const c = Math.cos(b.yaw), sn = Math.sin(b.yaw), at = (lx: number, lz: number): [number, number] => [b.x + lx * c + lz * sn, b.z - lx * sn + lz * c], side = i % 2 ? 1 : -1;
    if (i % 4 !== 3) { const n = b.d > 2.2 ? 3 : 2; let ok = 0; for (let k = 0; k < n; k++) { const [x, z] = at(side * (b.w / 2 + 0.36), (k - (n - 1) / 2) * 0.8); if (free(x, z, i)) { ok++; trees.push({ v: i % 3 === 0 ? 1 : 0, x, z, yaw: rnd() * 6.28, s: 1.5 + 0.6 * rnd(), tint: green() }); if (k > 0 && b.ring >= 3) { const [bx, bz] = at(side * (b.w / 2 + 0.36), (k - 0.5 - (n - 1) / 2) * 0.8); small.push({ v: 0, x: bx, z: bz, yaw: rnd() * 6.28, s: 1.2 + 0.4 * rnd(), tint: green() }); } } }
      if (ok === n) { const [x, z] = at(side * (b.w / 2 + 0.36), 0); plates.push({ kind: 6, x, z, yaw: b.yaw, w: 0.46, d: n * 0.8 + 0.16, open: 0 }); } } // sammanhängande planteringsyta under trädraden
    if (pads[i] >= 0.75 && i % 3 === 1) { const pz = b.d / 2 + pads[i] - 0.5, [x, z] = at(0, pz); if (free(x, z, i, 0.3)) { plates.push({ kind: 6, x, z, yaw: b.yaw, w: 0.44, d: 0.44, open: 0 }); trees.push({ v: 1, x, z, yaw: 0, s: 1.5, tint: green() }); for (const sx of [-1, 1]) { const [bx, bz] = at(sx * 0.2, pz), [ex, ez] = at(sx * 0.46, pz); small.push({ v: 0, x: bx, z: bz, yaw: rnd() * 6.28, s: 1.3, tint: green() }, { v: 2, x: ex, z: ez, yaw: b.yaw + sx * Math.PI / 2, s: 1.4, tint: [1, 1, 1] }); } } } // torg: planteringsö med träd och buskar, en bänk på var sida
    if (i % 5 !== 4) for (const sx of [-1, 1]) { const [x, z] = at(sx * b.w * 0.28, b.d / 2 + 0.3); if (free(x, z, i, 0.12)) small.push({ v: b.ring === 4 ? 3 : 1, x, z, yaw: b.yaw, s: 1.5, tint: green() }); }
    if (i % 3 === 1) for (const sx of [-1, 1]) { const [x, z] = at(sx * (b.w / 2 + 0.2), -(b.d / 2 + 0.22)); if (free(x, z, i, 0.12)) small.push({ v: 0, x, z, yaw: rnd() * 6.28, s: 1.4 + 0.6 * rnd(), tint: green() }); }
    if (i % 4 === 1) for (const sx of [-1, 1]) { const [x, z] = at(sx * b.w * 0.47, b.d / 2 + 0.52); if (free(x, z, i)) trees.push({ v: i % 3 === 0 ? 1 : 0, x, z, yaw: rnd() * 6.28, s: 1.3 + 0.5 * rnd(), tint: green() }); } // gatuträd framför entrésidan
    if (i % 4 === 0) { const [x, z] = at(0, b.d / 2 + 0.42); if (free(x, z, i, 0.1)) small.push({ v: 2, x, z, yaw: b.yaw, s: 1.4, tint: [1, 1, 1] }); }
  });
  // träd och buskar vid parkeringarnas gavlar
  plates.forEach((pl) => { if (pl.kind !== 1 && pl.kind !== 2) return; const c = Math.cos(pl.yaw), sn = Math.sin(pl.yaw);
    for (const sx of [-1, 1]) { const lx = sx * (pl.w / 2 + 0.28), x = pl.x + lx * c, z = pl.z - lx * sn, q = corners(x, z, 0.3, 0.3, 0); if (!onRoad(x, z) && roadClearanceOk(x, z) && !hitsBuilding(q, -1)) trees.push({ v: 0, x, z, yaw: rnd() * 6.28, s: 1.4 + 0.4 * rnd(), tint: green() }); } });
  trees.forEach((t) => plates.push({ kind: 7, x: t.x, z: t.z, yaw: 0, w: 0.34 * t.s, d: 0.34 * t.s, open: 0 })); // kontaktskugga under varje träd
  cars.forEach((cr) => plates.push({ kind: 7, x: cr.x, z: cr.z, yaw: cr.yaw, w: 0.66, d: 0.36, open: 0 })); // kontaktskugga under varje bil
  const rank = [0, 2, 2, 3, 0, 0, 1, 4, 3]; plates.sort((a, b2) => rank[a.kind] - rank[b2.kind]);
  return { plates, cars, trees, small, lots: plates.filter((p) => p.kind === 1 || p.kind === 2).length, drives: plates.filter((p) => p.kind === 3).length };
}

type RGB = [number, number, number];
/** Färglägger en geometri per hörn. flag = 1: färgen byts mot instansens färg (karossen, lövverket). */
function part(g: THREE.BufferGeometry, col: RGB | ((y: number) => RGB), flag = 0, v = 0): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); const pa = n.getAttribute('position'), cc = new Float32Array(pa.count * 3), ff = new Float32Array(pa.count * 2);
  for (let i = 0; i < pa.count; i++) { cc.set(typeof col === 'function' ? col(pa.getY(i)) : col, i * 3); ff[i * 2] = flag; ff[i * 2 + 1] = v; }
  n.setAttribute('color', new THREE.BufferAttribute(cc, 3)); n.setAttribute('aFlag', new THREE.BufferAttribute(ff, 2)); n.deleteAttribute('uv'); return n;
}
/** En bil: kaross ur en sidoprofil, glashus med tak, fyra hjul, släckta strålkastare och baklyktor. Fronten mot +x, längd ca 0,5. */
function carGeo(v: number, body: number[], cabin: number[], W: number, wr: number, wb: number, lite = false, seg = 7): THREE.BufferGeometry {
  const ex = (pts: number[], w: number, bev: number): THREE.BufferGeometry => { const sh = new THREE.Shape(); for (let i = 0; i < pts.length; i += 2) (i ? sh.lineTo(pts[i], pts[i + 1]) : sh.moveTo(pts[i], pts[i + 1])); return new THREE.ExtrudeGeometry(sh, { depth: w - 2 * bev, bevelEnabled: !lite, bevelSize: bev, bevelThickness: bev, bevelSegments: 1, steps: 1 }).translate(0, 0, -(w - 2 * bev) / 2); };
  const RT = 0.016, [x0, y0, x1, y1, x2, y2, x3, y3] = cabin, tf = (y2 - RT - y1) / (y2 - y1), tr = (y3 - RT - y0) / (y3 - y0), fx = x1 + (x2 - x1) * tf, rx = x0 + (x3 - x0) * tr; // takets underkant: glashuset delas i glas (nedre delen) och ett tak i karossfärg som fortsätter samma form
  const glass = [x0, y0, x1, y1, fx, y2 - RT, rx, y3 - RT], roof = [rx, y3 - RT, fx, y2 - RT, x2, y2, x3, y3], px = (rx + fx) / 2 - 0.01, ph = (y2 - RT - y1);
  const parts = [part(ex(body, W, 0.014), [1, 1, 1], 1, v), part(ex(glass, W * 0.84, 0.01), [0.012, 0.022, 0.04], 0, v), part(ex(roof, W * 0.85, 0.012), [1, 1, 1], 1, v), part(new THREE.BoxGeometry(0.014, ph, W * 0.845).translate(px, y1 + ph / 2, 0), [1, 1, 1], 1, v)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { parts.push(part(new THREE.CylinderGeometry(wr, wr, 0.034, lite ? 5 : seg, 1, true).rotateX(Math.PI / 2).translate(sx * wb / 2, wr, sz * (W / 2 - 0.012)), [0.006, 0.006, 0.008], 0, v), part(new THREE.CircleGeometry(wr, lite ? 5 : seg).rotateY(sz > 0 ? 0 : Math.PI).translate(sx * wb / 2, wr, sz * (W / 2 + 0.005)), [0.03, 0.032, 0.04], 0, v)); } // däck utan insida, med en ljusare fälg utåt
  const L = Math.max(...body.filter((_, i) => i % 2 === 0)), R = Math.min(...body.filter((_, i) => i % 2 === 0)), hy = body[5] - 0.018;
  for (const sz of [-1, 1]) { parts.push(part(new THREE.PlaneGeometry(0.045, 0.016).rotateY(Math.PI / 2).translate(L + 0.016, hy, sz * W * 0.3), [0.3, 0.3, 0.27], 0, v), part(new THREE.PlaneGeometry(0.05, 0.014).rotateY(-Math.PI / 2).translate(R - 0.016, hy + 0.008, sz * W * 0.3), [0.2, 0.012, 0.012], 0, v)); }
  return mergeGeometries(parts)!;
}
/** Två av bilmodellerna (sedan och SUV) för rörlig trafik (provläget &stadtrafik=1). hi = full detalj (High och Ultra), annars den enklare varianten. */
export function trafficCarGeos(hi: boolean): THREE.BufferGeometry[] {
  return [carGeo(0, [-0.25, 0.035, 0.25, 0.035, 0.25, 0.085, 0.22, 0.097, -0.22, 0.102, -0.25, 0.09], [-0.15, 0.1, 0.09, 0.098, 0.035, 0.152, -0.1, 0.152], 0.21, 0.04, 0.3, !hi, 12),
    carGeo(2, [-0.255, 0.048, 0.255, 0.048, 0.255, 0.112, 0.22, 0.126, -0.255, 0.13, -0.255, 0.12], [-0.235, 0.128, 0.12, 0.126, 0.065, 0.19, -0.22, 0.19], 0.225, 0.05, 0.31, !hi, 12)];
}
function blob(r: number, x: number, y: number, z: number, sy = 1, det = 0): THREE.BufferGeometry { return new THREE.IcosahedronGeometry(r, det).scale(1, sy, 1).translate(x, y, z); }
const leaf = (y0: number, y1: number) => (y: number): RGB => { const k = Math.min(1, Math.max(0, (y - y0) / (y1 - y0))); return [0.012 + 0.075 * k, 0.04 + 0.15 * k, 0.018 + 0.04 * k]; };

export interface UrbanMesh { group: THREE.Group; triangles(): number; drawCalls: number; info: string; update(cx: number, cz: number): void }
/** Bygger stadsmiljöns nät. groundY = markens höjd. */
export function buildUrban(blocks: Block[], towers: Building[], groundY: number, only = '', hi = false, extra?: { trees: Item[]; small: Item[]; plates: Plate[] }): UrbanMesh {
  const u = planUrban(blocks, towers); if (extra) { u.trees.push(...extra.trees); u.small.push(...extra.small); u.plates.push(...extra.plates); } // &stadgron=1: parkernas träd, buskar och ytor ritas i samma instansierade nät
  const group = new THREE.Group(), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let tri = 0, dc = 0;
  if (only !== 'prop') { // markplattor: ett ritanrop. Trottoar med plattmönster och ljusare kantsten, asfalterade parkeringar med diskreta rutor, infarter.
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), n = u.plates.length, size = new Float32Array(n * 4), im = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec4 aSize; varying vec2 vP; varying vec4 vS; void main() { vS = aSize; vP = position.xz * aSize.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; varying vec4 vS;
        void main() { vec2 h = vS.xy * 0.5; float kind = vS.z; if (kind > 6.5 && kind < 7.5) { float sh = 1.0 - smoothstep(0.35, 1.0, length(vP / h)); gl_FragColor = vec4(0.0, 0.0, 0.01, sh * 0.6); return; } float rad = (kind > 2.5 && kind < 3.5) || kind > 7.5 ? 0.02 : kind > 5.5 ? 0.07 : 0.16; vec2 dd = abs(vP) - (h - rad); float sd = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0) - rad; float e = -sd; float a = smoothstep(0.0, 0.025, e); vec3 col;
          if (kind > 5.5 && kind < 6.5) { col = vec3(0.014, 0.034, 0.018) * (0.8 + 0.4 * fract(sin(dot(floor(vP * 30.0), vec2(12.9898, 78.233))) * 43758.5453)); col = mix(col, vec3(0.2, 0.205, 0.235), 1.0 - smoothstep(0.03, 0.05, e)); }
          else if (kind < 0.5 || (kind > 3.5 && kind < 4.5)) { vec2 g1 = vP / 0.21; vec2 g2 = vP / vec2(0.36, 0.18); g2.x += 0.5 * floor(g2.y); vec2 gq = vS.w > 0.5 && kind < 0.5 ? g2 : g1; vec2 t = abs(fract(gq) - 0.5); float joint = smoothstep(0.44, 0.49, max(t.x, t.y)); vec3 stone = vS.w > 0.5 && kind < 0.5 ? vec3(0.12, 0.112, 0.118) : vec3(0.105, 0.108, 0.135); col = stone * (1.0 - 0.3 * joint); if (vS.w > 1.5 && kind < 0.5) { float pr = length(vP - vec2(0.0, h.y - 0.5)); float ring = smoothstep(0.42, 0.5, abs(fract(pr / 0.17) - 0.5)); float inP = 1.0 - smoothstep(0.62, 0.66, pr); col = mix(col, vec3(0.15, 0.135, 0.125) * (1.0 - 0.35 * ring), inP); } float path = (1.0 - smoothstep(0.26, 0.32, abs(vP.x))) * step(0.0, vP.y) * step(kind, 0.5); col = mix(col, vec3(0.16, 0.145, 0.135), path * 0.8); col = mix(col, vec3(0.23, 0.235, 0.27), 1.0 - smoothstep(0.035, 0.06, e)); }
          else if (kind < 2.5) { col = vec3(0.034, 0.036, 0.05); float two = step(kind, 1.5); float sdp = ${STALL_D.toFixed(2)}; float row = two > 0.5 ? step(h.y - sdp - 0.03, abs(vP.y)) : step(h.y - sdp - 0.03, -vP.y * vS.w); float gap = two * step(0.0, vP.y * vS.w) * (1.0 - step(${(DRIVE_W / 2 + 0.16).toFixed(2)}, abs(vP.x))); float lx = abs(fract((vP.x + h.x - 0.08) / ${STALL.toFixed(2)}) - 0.5); float line = smoothstep(0.42, 0.46, lx) * row * (1.0 - gap) * step(abs(vP.x), h.x - 0.06); float open = (1.0 - step(${(DRIVE_W / 2).toFixed(2)}, abs(vP.x))) * step(0.0, vP.y * vS.w); col = mix(col, vec3(0.42, 0.44, 0.5), line * 0.9); col = mix(col, vec3(0.19, 0.195, 0.225), (1.0 - smoothstep(0.03, 0.05, e)) * (1.0 - open)); }
          else { bool st = kind > 7.5; float W = st ? ${STREET_W.toFixed(2)} : ${(DRIVE_W / 2).toFixed(2)}, R = ${FLARE.toFixed(2)}; float yy = st ? abs(vP.y) : vP.y * vS.w; float ax = abs(vP.x); float dEdge = W - ax; if (yy > h.y - R) { float fd = length(vec2(ax - (W + R), yy - (h.y - R))); dEdge = max(dEdge, fd - R) * step(ax, W + R) + dEdge * step(W + R, ax); if (ax > W) dEdge = fd - R; } a = smoothstep(0.0, 0.025, dEdge); col = vec3(0.034, 0.036, 0.05); col = mix(col, vec3(0.19, 0.195, 0.225), 1.0 - smoothstep(0.03, 0.05, dEdge)); float zb = (st ? step(h.y - 0.85, yy) * step(yy, h.y - 0.6) : step(-h.y + 0.1, yy) * step(yy, -h.y + 0.34)) * step(ax, W - 0.06) * step(0.5, fract(vP.x / 0.1 + 0.25)); col = mix(col, vec3(0.5, 0.52, 0.58), zb * 0.85); if (st) { float dsh = (1.0 - step(0.014, ax)) * step(0.5, fract(vP.y / 0.5)) * step(yy, h.y - 1.0); col = mix(col, vec3(0.42, 0.44, 0.5), dsh * 0.8); } }
          gl_FragColor = vec4(col, a); }` }), n);
    u.plates.forEach((pl, i) => { q.setFromAxisAngle(up, pl.yaw); p.set(pl.x, groundY + 0.01, pl.z); s.set(pl.w, 1, pl.d); im.setMatrixAt(i, mt.compose(p, q, s)); size.set([pl.w, pl.d, pl.kind, pl.open], i * 4); });
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 4)); im.frustumCulled = false; im.renderOrder = -5.5; im.name = 'cityPaving'; group.add(im); tri += n * 2; dc++; }
  const plateTri = tri;
  // föremål: gemensamt material (hörnfärg, enkel fast ljussättning uppifrån, ingen ljuskälla). Varje nät kan bära flera varianter; instansen väljer en och övriga faller ihop till en punkt.
  const mat = new THREE.ShaderMaterial({ fog: false,
    vertexShader: 'attribute vec3 color; attribute vec2 aFlag; attribute vec4 aTint; varying vec3 vC; void main() { float on = step(abs(aFlag.y - aTint.w), 0.5); vec3 n = normalize(mat3(instanceMatrix) * normal); float l = 0.42 + 0.58 * max(dot(n, vec3(0.31, 0.86, 0.4)), 0.0) + 0.1 * max(n.y, 0.0); vC = mix(color, color * aTint.rgb, aFlag.x) * l; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * on, 1.0); }',
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }' });
  // Avståndsstyrd detaljnivå: den halva av föremålen som är närmast kameran ritas med full detalj, resten med en enklare variant. Följer med när staden roterar. High och Ultra ritar allt med full detalj.
  interface Lod { a: THREE.InstancedMesh; b: THREE.InstancedMesh | null; list: Item[]; mats: Float32Array; d: Float32Array; ord: number[]; per: number; perFar: number }
  const lods: Lod[] = [];
  const inst = (geo: THREE.BufferGeometry, list: Item[], name: string, per: number, far?: THREE.BufferGeometry): void => { if (!list.length || only === 'mark') return;
    const mk = (g: THREE.BufferGeometry, nm: string): THREE.InstancedMesh => { const im = new THREE.InstancedMesh(g, mat, list.length); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4)); im.frustumCulled = false; im.name = nm; group.add(im); dc++; return im; };
    const mats = new Float32Array(list.length * 16); list.forEach((it, k) => { q.setFromAxisAngle(up, it.yaw); p.set(it.x, groundY + 0.012, it.z); s.set(it.s, it.s, it.s); mt.compose(p, q, s).toArray(mats, k * 16); });
    lods.push({ a: mk(geo, name), b: far && !hi ? mk(far, name + 'Far') : null, list, mats, d: new Float32Array(list.length), ord: list.map((_, k) => k), per, perFar: far ? far.getAttribute('position').count / 3 : 0 }); };
  let lastX = 1e9, lastZ = 1e9;
  const update = (cx: number, cz: number): void => { if (Math.hypot(cx - lastX, cz - lastZ) < 1.5) return; lastX = cx; lastZ = cz; tri = plateTri;
    for (const o of lods) { const n = o.list.length, half = o.b ? Math.ceil(n / 2) : n; if (o.b) { for (let k = 0; k < n; k++) o.d[k] = Math.hypot(o.list[k].x - cx, o.list[k].z - cz); o.ord.sort((x, y) => o.d[x] - o.d[y]); }
      const put = (im: THREE.InstancedMesh, from: number, to: number): void => { const ma = im.instanceMatrix.array as Float32Array, ta = im.geometry.getAttribute('aTint') as THREE.InstancedBufferAttribute, tt = ta.array as Float32Array; for (let r = from; r < to; r++) { const k = o.ord[r], it = o.list[k], w = r - from; ma.set(o.mats.subarray(k * 16, k * 16 + 16), w * 16); tt[w * 4] = it.tint[0]; tt[w * 4 + 1] = it.tint[1]; tt[w * 4 + 2] = it.tint[2]; tt[w * 4 + 3] = it.v; } im.count = to - from; im.visible = im.count > 0; im.instanceMatrix.needsUpdate = true; ta.needsUpdate = true; };
      put(o.a, 0, half); if (o.b) put(o.b, half, n); tri += half * o.per + (n - half) * o.perFar; } };
  const tris = (g: THREE.BufferGeometry): number => g.getAttribute('position').count / 3;
  { // fem bilmodeller: sedan, sportbil, SUV, halvkombi, kombi
    const spec: [number[], number[], number, number, number][] = []; const carGeo2 = (v: number, bo: number[], ca: number[], W: number, wr: number, wb: number): THREE.BufferGeometry => { spec.push([bo, ca, W, wr, wb]); return carGeo(v, bo, ca, W, wr, wb, false, hi ? 12 : 7); };
    const cg = [carGeo2(0, [-0.25, 0.035, 0.25, 0.035, 0.25, 0.085, 0.22, 0.097, -0.22, 0.102, -0.25, 0.09], [-0.15, 0.1, 0.09, 0.098, 0.035, 0.152, -0.1, 0.152], 0.21, 0.04, 0.3),
      carGeo2(1, [-0.25, 0.028, 0.26, 0.028, 0.26, 0.06, 0.14, 0.082, -0.22, 0.094, -0.25, 0.08], [-0.17, 0.09, 0.05, 0.083, -0.02, 0.124, -0.11, 0.127], 0.215, 0.041, 0.31),
      carGeo2(2, [-0.255, 0.048, 0.255, 0.048, 0.255, 0.112, 0.22, 0.126, -0.255, 0.13, -0.255, 0.12], [-0.235, 0.128, 0.12, 0.126, 0.065, 0.19, -0.22, 0.19], 0.225, 0.05, 0.31),
      carGeo2(3, [-0.21, 0.035, 0.22, 0.035, 0.22, 0.086, 0.19, 0.098, -0.21, 0.104, -0.21, 0.09], [-0.2, 0.102, 0.08, 0.1, 0.03, 0.152, -0.17, 0.154], 0.205, 0.039, 0.27),
      carGeo2(4, [-0.26, 0.035, 0.25, 0.035, 0.25, 0.085, 0.22, 0.097, -0.26, 0.103, -0.26, 0.09], [-0.25, 0.101, 0.08, 0.099, 0.03, 0.15, -0.22, 0.152], 0.21, 0.04, 0.31)];
    cg.forEach((g, k) => inst(g, u.cars.filter((c) => c.v === k), 'cityCars' + k, tris(g), carGeo(k, ...spec[k], true))); }
  { // två trädsorter: rundkronigt (flera sammanvuxna kronor på en avsmalnande stam) och smalt, högre
    const bark: RGB = [0.05, 0.036, 0.028];
    const a = mergeGeometries([part(new THREE.CylinderGeometry(0.014, 0.024, 0.2, 4, 1, true).translate(0, 0.1, 0), bark), part(blob(0.12, 0, 0.3, 0, 0.9, 1), leaf(0.18, 0.46), 1), part(blob(0.085, 0.085, 0.25, 0.03, 0.85), leaf(0.18, 0.46), 1), part(blob(0.08, -0.07, 0.26, -0.05, 0.85), leaf(0.18, 0.46), 1)])!;
    const b = mergeGeometries([part(new THREE.CylinderGeometry(0.012, 0.02, 0.16, 4, 1, true).translate(0, 0.08, 0), bark), part(blob(0.085, 0, 0.26, 0, 1.5, 1), leaf(0.13, 0.5), 1), part(blob(0.06, 0.01, 0.4, 0, 1.4), leaf(0.13, 0.5), 1)])!;
    const d1 = hi ? 1 : 0, aN = mergeGeometries([part(new THREE.CylinderGeometry(0.014, 0.024, 0.2, 5, 1, true).translate(0, 0.1, 0), bark), part(blob(0.12, 0, 0.3, 0, 0.9, 1), leaf(0.18, 0.46), 1), part(blob(0.085, 0.085, 0.25, 0.03, 0.85, d1), leaf(0.18, 0.46), 1), part(blob(0.08, -0.07, 0.26, -0.05, 0.85, d1), leaf(0.18, 0.46), 1), part(blob(0.075, -0.01, 0.37, 0.04, 0.9, d1), leaf(0.18, 0.46), 1)])!; // nära: fyra kronlober (den fjärde är tillbaka)
    const aF = mergeGeometries([part(new THREE.CylinderGeometry(0.014, 0.024, 0.2, 3, 1, true).translate(0, 0.1, 0), bark), part(blob(0.125, 0, 0.3, 0, 0.92), leaf(0.18, 0.46), 1), part(blob(0.09, 0.07, 0.26, 0.0, 0.85), leaf(0.18, 0.46), 1)])!, bF = mergeGeometries([part(new THREE.CylinderGeometry(0.012, 0.02, 0.16, 3, 1, true).translate(0, 0.08, 0), bark), part(blob(0.088, 0, 0.28, 0, 1.75), leaf(0.13, 0.5), 1)])!;
    void a; inst(aN, u.trees.filter((t) => t.v === 0).map((t) => ({ ...t, v: 0 })), 'cityTreesA', tris(aN), aF); inst(b, u.trees.filter((t) => t.v === 1).map((t) => ({ ...t, v: 0 })), 'cityTreesB', tris(b), bF); }
  { // småsaker i ett nät: 0 buske, 1 planteringslåda med häck, 2 parkbänk
    const stone: RGB = [0.16, 0.165, 0.19], wood: RGB = [0.13, 0.085, 0.05], iron: RGB = [0.02, 0.022, 0.03];
    const bush = [part(blob(0.07, 0, 0.05, 0, 0.75), leaf(0, 0.11), 1, 0), part(blob(0.055, 0.065, 0.04, 0.03, 0.75), leaf(0, 0.11), 1, 0)];
    const box = [part(new THREE.BoxGeometry(0.62, 0.06, 0.16).translate(0, 0.03, 0), stone, 0, 1), part(new THREE.BoxGeometry(0.56, 0.07, 0.11).translate(0, 0.09, 0), leaf(0.05, 0.13), 1, 1)];
    const bench = [part(new THREE.BoxGeometry(0.2, 0.012, 0.06).translate(0, 0.045, 0), wood, 0, 2), part(new THREE.BoxGeometry(0.2, 0.04, 0.01).translate(0, 0.08, -0.03), wood, 0, 2), part(new THREE.BoxGeometry(0.012, 0.045, 0.055).translate(-0.085, 0.022, 0), iron, 0, 2), part(new THREE.BoxGeometry(0.012, 0.045, 0.055).translate(0.085, 0.022, 0), iron, 0, 2)];
    const hedge = [...box.map((g) => { const c2 = g.clone(); const f = c2.getAttribute('aFlag'); for (let j = 0; j < f.count; j++) f.setY(j, 1); return c2; }), part(blob(0.05, -0.17, 0.13, 0, 0.8), leaf(0.05, 0.17), 1, 1), part(blob(0.055, 0.02, 0.135, 0, 0.8), leaf(0.05, 0.17), 1, 1), part(blob(0.05, 0.2, 0.13, 0, 0.8), leaf(0.05, 0.17), 1, 1)]; // ytterradens lådor (närmast kameran) har fyllig häck
    [bush, bench].forEach((ps, k) => { const g = mergeGeometries(ps)!, kk = k === 0 ? 0 : 2; inst(g, u.small.filter((x) => x.v === kk), 'citySmall' + kk, tris(g)); });
    { const gN = mergeGeometries(hedge)!, gF = mergeGeometries(box)!; inst(gN, u.small.filter((x) => x.v === 1 || x.v === 3).map((x) => ({ ...x, v: 1 })), 'cityPlanters', tris(gN), gF); } } // häcktoppen är tillbaka på alla lådor i den närmaste halvan
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('bilvy')) { // dev: de fem bilmodellerna i närbild framför kameran
    const cm = group.children.filter((o) => o.name.startsWith('cityCars') && !o.name.endsWith('Far')) as THREE.InstancedMesh[]; cm.forEach((im, k) => { const big = new THREE.InstancedMesh(im.geometry.clone(), mat, 1); big.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array([...CAR_TINTS[[0, 3, 2, 4, 6][k]], k]), 4)); q.setFromAxisAngle(up, 0.5); p.set((k - 2) * 7, groundY + 3.2, 49); s.set(11, 11, 11); big.setMatrixAt(0, mt.compose(p, q, s)); big.frustumCulled = false; group.add(big); }); }
  update(0, 60);
  return { group, update, triangles: () => Math.round(tri), drawCalls: dc, info: `${u.plates.filter((x) => x.kind === 1).map((x) => Math.round((x.w - 0.16) / STALL) * 2).concat(u.plates.filter((x) => x.kind === 2).map((x) => Math.round((x.w - 0.16) / STALL))).join('/')} rutor per parkering, ${u.plates.length} markplattor, ${u.lots} parkeringar med ${u.drives} infarter, ${u.cars.length} bilar, ${u.trees.length} träd, ${u.small.filter((x) => x.v === 0).length} buskar, ${u.small.filter((x) => x.v === 1).length} planteringslådor, ${u.small.filter((x) => x.v === 2).length} bänkar` };
}
