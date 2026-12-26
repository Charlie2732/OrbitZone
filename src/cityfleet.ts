// Horizon Bay – fordonsvariation (ordinarie trafik på bana 1; dev: &fordon=0 stänger av): skåpbilar, distributionslastbilar och stadsbussar till den rörliga trafiken.
// Samma 74 fordon som förut: 38 sedaner, 20 SUV, 10 skåpbilar (hela trafiknätet), 3 lastbilar och 3 bussar (bara yttervägens ytterfält, fasta cirkelbanor).
// Geometrin byggs i kod med samma hörnfärger och instansfärg som stadens övriga bilar (ett instansierat nät per modell, inga texturer, inga ljuskällor).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY_BASE_Y } from './city';

type RGB = [number, number, number];
/** Modellernas längd i modellens enhet (sedan, SUV, skåpbil, lastbil, buss); i världen gånger trafikens skala 1,45. */
export const FLEET_LEN = [0.5, 0.51, 0.52, 0.87, 1.3] as const, FLEET_SCALE = 1.45, FLEET_R = 51.15;
export const FLEET_TINTS: RGB[][] = [[], [],
  [[0.6, 0.6, 0.58], [0.57, 0.585, 0.6], [0.4, 0.42, 0.45], [0.07, 0.12, 0.25], [0.06, 0.06, 0.07], [0.34, 0.06, 0.05], [0.6, 0.6, 0.58], [0.22, 0.24, 0.26]],
  [[0.6, 0.6, 0.58], [0.07, 0.17, 0.36], [0.38, 0.06, 0.05]],
  [[0.44, 0.05, 0.045], [0.06, 0.17, 0.4], [0.07, 0.29, 0.22]]];

/** Vilken modell varje fordon har (54 i trafiknätet, 20 på yttervägens ytterfält) och ytterfältets mittvinklar, fördelade efter fordonens verkliga längd runt hela cirkeln. Ren beräkning (testbar). */
export function planFleet(): { net: number[]; fixed: number[]; angles: number[] } {
  const net: number[] = [], fixed: number[] = []; let vans = 0, k = 0, suv = 0;
  for (let i = 0; i < 54; i++) { if (i % 5 === 2 && vans < 10) { net.push(2); vans++; continue; } net.push(k % 3 === 1 && suv < 15 ? (suv++, 1) : 0); k++; }
  k = 0; for (let j = 0; j < 20; j++) { if (j === 1 || j === 8 || j === 15) fixed.push(3); else if (j === 4 || j === 11 || j === 18) fixed.push(4); else { fixed.push(k % 3 === 1 ? 1 : 0); k++; } }
  let s = 4711; const rnd = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const L = fixed.map((m) => FLEET_LEN[m] * FLEET_SCALE), w = fixed.map(() => 0.75 + 0.5 * rnd()), free = 2 * Math.PI * FLEET_R - L.reduce((a, b) => a + b, 0), ws = w.reduce((a, b) => a + b, 0);
  const angles = [0]; for (let j = 0; j < 19; j++) angles.push(angles[j] + (L[j] / 2 + free * w[j] / ws + L[j + 1] / 2) / FLEET_R);
  return { net, fixed, angles };
}

/** sh = [y0, y1, lo]: färgen tonas från lo × färg vid y0 till full färg vid y1 (karossen mörknar svagt nedåt, glaset speglar himlen upptill). */
function part(g: THREE.BufferGeometry, col: RGB, flag = 0, sh?: number[]): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); const pa = n.getAttribute('position'), cc = new Float32Array(pa.count * 3), ff = new Float32Array(pa.count * 2);
  for (let i = 0; i < pa.count; i++) { const k = sh ? sh[2] + (1 - sh[2]) * Math.max(0, Math.min(1, (pa.getY(i) - sh[0]) / (sh[1] - sh[0]))) : 1; cc.set([col[0] * k, col[1] * k, col[2] * k], i * 3); ff[i * 2] = flag; }
  n.setAttribute('color', new THREE.BufferAttribute(cc, 3)); n.setAttribute('aFlag', new THREE.BufferAttribute(ff, 2)); n.deleteAttribute('uv'); return n;
}
/** Sidoprofil med rundade hörn. */
function prof(pts: number[], r: number): THREE.Shape {
  const n = pts.length / 2, sh = new THREE.Shape();
  for (let i = 0; i < n; i++) { const px = pts[2 * i], py = pts[2 * i + 1], a = (i + n - 1) % n, b = (i + 1) % n, ax = pts[2 * a] - px, ay = pts[2 * a + 1] - py, bx = pts[2 * b] - px, by = pts[2 * b + 1] - py, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), ra = Math.min(r, la * 0.45), rb = Math.min(r, lb * 0.45);
    const sx = px + ax / la * ra, sy = py + ay / la * ra; if (i === 0) sh.moveTo(sx, sy); else sh.lineTo(sx, sy); sh.quadraticCurveTo(px, py, px + bx / lb * rb, py + by / lb * rb); }
  sh.closePath(); return sh;
}
const GLASS: RGB = [0.05, 0.08, 0.12], DARK: RGB = [0.028, 0.028, 0.034], TYRE: RGB = [0.007, 0.007, 0.009], RIM: RGB = [0.2, 0.205, 0.22], LAMP: RGB = [0.86, 0.86, 0.76], RED: RGB = [0.5, 0.02, 0.02];

class Build {
  parts: THREE.BufferGeometry[] = []; constructor(private hi: boolean) {} // hi = High och Ultra; Low, Medium och Auto använder den tidigare fina nivån
  body(pts: number[], W: number, r: number, col: RGB, flag: number, bev = 0.012): void { let y0 = 1e9, y1 = -1e9; for (let i = 1; i < pts.length; i += 2) { y0 = Math.min(y0, pts[i]); y1 = Math.max(y1, pts[i]); } const sh = [y0, y0 + (y1 - y0) * 0.55, 0.7]; this.parts.push(part(new THREE.ExtrudeGeometry(prof(pts, r), { depth: W - 2 * bev, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: this.hi ? 4 : 3, steps: 1, curveSegments: this.hi ? 8 : 6 }).translate(0, 0, -(W - 2 * bev) / 2), col, flag, sh)); }
  box(x0: number, x1: number, y0: number, y1: number, W: number, col: RGB, flag = 0): void { this.parts.push(part(new THREE.BoxGeometry(x1 - x0, y1 - y0, W).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), col, flag)); }
  /** Dubbelsidig fyrhörning (dekal strax utanför karossen). */
  quad(a: number[], b: number[], c: number[], d: number[], col: RGB): void { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c]), 3)); this.parts.push(part(g, col, 0, col === GLASS ? [Math.min(a[1], c[1]), Math.max(a[1], c[1]), 0.22] : undefined)); }
  /** Ruta på karossens sida (sides: +1 = höger sida i färdriktningen, −1 = vänster). */
  side(x0: number, x1: number, y0: number, y1: number, W: number, col: RGB, sides: number[] = [-1, 1], out = 0.003, x1t = x1, x0t = x0): void { for (const sz of sides) { const z = sz * (W / 2 + out); this.quad([x0, y0, z], [x1, y0, z], [x1t, y1, z], [x0t, y1, z], col); } }
  /** Ruta på fronten eller bakänden (x fast). */
  end(x: number, y0: number, y1: number, z0: number, z1: number, col: RGB, xt = x): void { this.quad([x, y0, z0], [x, y0, z1], [xt, y1, z1], [xt, y1, z0], col); }
  wheels(xs: number[], wr: number, W: number): void { const seg = this.hi ? 20 : 16; for (const x of xs) for (const sz of [-1, 1]) {
    this.parts.push(part(new THREE.CircleGeometry(wr * 1.34, seg, 0, Math.PI).rotateY(sz > 0 ? 0 : Math.PI).translate(x, wr, sz * (W / 2 + 0.002)), DARK)); // hjulhus
    this.parts.push(part(new THREE.CylinderGeometry(wr, wr, 0.04, seg, 1, true).rotateX(Math.PI / 2).translate(x, wr, sz * (W / 2 - 0.016)), TYRE), part(new THREE.CircleGeometry(wr, seg).rotateY(sz > 0 ? 0 : Math.PI).translate(x, wr, sz * (W / 2 + 0.004)), TYRE), part(new THREE.CircleGeometry(wr * 0.58, seg).rotateY(sz > 0 ? 0 : Math.PI).translate(x, wr, sz * (W / 2 + 0.0055)), RIM)); } }
  done(): THREE.BufferGeometry { return mergeGeometries(this.parts)!; }
}

/** Modern skåpbil: integrerad hytt och lastutrymme, kort motorhuv, brant vindruta, skjutdörr och bakdörrar. */
function vanGeo(hi: boolean): THREE.BufferGeometry {
  const b = new Build(hi), W = 0.222;
  b.body([-0.25, 0.045, 0.245, 0.045, 0.252, 0.112, 0.22, 0.142, 0.16, 0.262, -0.245, 0.27, -0.252, 0.25], W, 0.034, [1, 1, 1], 1);
  b.quad([0.2362, 0.1553, -0.088], [0.2362, 0.1553, 0.088], [0.1852, 0.2553, 0.084], [0.1852, 0.2553, -0.084], GLASS); // vindruta
  b.side(0.07, 0.212, 0.168, 0.248, W, GLASS, [-1, 1], 0.003, 0.172); // hyttens sidorutor
  for (const x of [0.058, -0.105]) b.side(x, x + 0.004, 0.075, 0.255, W, DARK); // dörrspringor (förardörr, skjutdörr)
  b.side(-0.235, -0.105, 0.158, 0.162, W, DARK, [1]); // skjutdörrens skena
  b.side(-0.2, 0.2, 0.052, 0.068, W, DARK); // tröskellist
  b.end(0.2665, 0.045, 0.07, -0.105, 0.105, DARK); b.end(0.2665, 0.078, 0.094, -0.045, 0.045, DARK); // stötfångare och grill
  for (const sz of [-1, 1]) { b.end(0.2672, 0.09, 0.112, sz * 0.058, sz * 0.1, LAMP); b.end(-0.2665, 0.13, 0.215, sz * 0.094, sz * 0.106, RED); b.end(-0.2665, 0.175, 0.24, sz * 0.012, sz * 0.088, GLASS); }
  b.end(-0.2668, 0.075, 0.255, -0.002, 0.002, DARK); b.end(-0.2665, 0.045, 0.068, -0.105, 0.105, DARK); // bakdörrarnas mittspringa och bakre stötfångare
  b.wheels([0.168, -0.165], 0.041, W); return b.done();
}
/** Distributionslastbil: frambyggd hytt, separat lastskåp, ram, underkörningsskydd. */
function truckGeo(hi: boolean): THREE.BufferGeometry {
  const b = new Build(hi), W = 0.262, WB = 0.276;
  b.box(-0.42, 0.21, 0.055, 0.118, 0.19, DARK); // ram
  b.body([-0.427, 0.12, 0.178, 0.12, 0.178, 0.392, -0.427, 0.392], WB, 0.014, [0.6, 0.6, 0.585], 0, 0.008); // lastskåp
  b.side(-0.43, 0.18, 0.118, 0.128, WB, [0.22, 0.22, 0.23]); b.end(-0.4365, 0.125, 0.388, -0.002, 0.002, [0.22, 0.22, 0.23]); // bottenlist och bakdörrarnas springa
  for (const sz of [-1, 1]) b.end(-0.4365, 0.125, 0.388, sz * 0.13, sz * 0.134, [0.22, 0.22, 0.23]);
  b.body([0.205, 0.072, 0.423, 0.072, 0.429, 0.165, 0.409, 0.3, 0.385, 0.316, 0.205, 0.316], W, 0.034, [1, 1, 1], 1); // hytt
  b.quad([0.4405, 0.19, -0.112], [0.4405, 0.19, 0.112], [0.4255, 0.292, 0.106], [0.4255, 0.292, -0.106], GLASS); // vindruta
  b.side(0.275, 0.404, 0.195, 0.286, W, GLASS, [-1, 1], 0.003, 0.392); b.side(0.262, 0.266, 0.095, 0.3, W, DARK); // sidorutor och dörrspringa
  b.end(0.4425, 0.072, 0.112, -0.125, 0.125, DARK); b.end(0.4428, 0.125, 0.165, -0.07, 0.07, DARK); // stötfångare och grill
  for (const sz of [-1, 1]) { b.end(0.4432, 0.085, 0.105, sz * 0.078, sz * 0.118, LAMP); b.end(-0.4205, 0.07, 0.098, sz * 0.06, sz * 0.094, RED); }
  b.box(-0.42, -0.41, 0.06, 0.075, 0.25, DARK); // underkörningsskydd
  b.side(-0.16, 0.19, 0.06, 0.118, 0.236, DARK); // sidoskydd mellan axlarna
  b.wheels([0.315, -0.275], 0.05, W); return b.done();
}
/** Stadsbuss: stor vindruta, sammanhängande fönsterrader, två dörrar på höger sida, destinationsskylt. */
function busGeo(hi: boolean): THREE.BufferGeometry {
  const b = new Build(hi), W = 0.277;
  b.body([-0.632, 0.05, 0.632, 0.05, 0.638, 0.12, 0.632, 0.325, 0.608, 0.343, -0.62, 0.343, -0.636, 0.325], W, 0.042, [1, 1, 1], 1);
  b.side(-0.612, 0.606, 0.178, 0.302, W, [0.02, 0.022, 0.028], [-1, 1], 0.002); // mörkt fönsterband: rutorna läses som en sammanhängande rad
  b.box(-0.6, 0.58, 0.343, 0.356, 0.24, [0.5, 0.5, 0.49]); b.box(-0.25, 0.12, 0.356, 0.376, 0.17, [0.3, 0.3, 0.31]); // tak och klimataggregat
  b.side(-0.61, 0.6, 0.05, 0.078, W, DARK); // sockel
  const win = (x0: number, x1: number, sides: number[]): void => b.side(x0, x1, 0.185, 0.295, W, GLASS, sides);
  for (let i = 0; i < 9; i++) { const x0 = -0.6 + i * 0.123, x1 = x0 + 0.115; win(x0, x1, [-1]); if (!(x0 < 0.085 && x1 > -0.065)) win(x0, x1, [1]); } // fönsterrad; dörrsidan har lucka för mittdörren
  b.side(0.52, 0.598, 0.185, 0.295, W, GLASS, [-1]); // förarens sidoruta
  for (const [x0, x1] of [[-0.055, 0.075], [0.515, 0.598]]) { b.side(x0 - 0.006, x1 + 0.006, 0.078, 0.302, W, DARK, [1], 0.0035); const m = (x0 + x1) / 2; b.side(x0, m - 0.003, 0.09, 0.296, W, GLASS, [1], 0.005); b.side(m + 0.003, x1, 0.09, 0.296, W, GLASS, [1], 0.005); } // passagerardörrar (höger sida)
  b.quad([0.6525, 0.15, -0.124], [0.6525, 0.15, 0.124], [0.647, 0.298, 0.122], [0.647, 0.298, -0.122], GLASS); // vindruta
  b.quad([0.6468, 0.304, -0.095], [0.6468, 0.304, 0.095], [0.6455, 0.328, 0.095], [0.6455, 0.328, -0.095], [0.5, 0.3, 0.04]); // destinationsskylt
  b.end(0.6535, 0.05, 0.082, -0.13, 0.13, DARK);
  for (const sz of [-1, 1]) { b.end(0.654, 0.09, 0.11, sz * 0.082, sz * 0.124, LAMP); b.end(-0.6515, 0.1, 0.165, sz * 0.106, sz * 0.126, RED); }
  b.end(-0.651, 0.2, 0.3, -0.11, 0.11, GLASS); b.end(-0.6515, 0.085, 0.16, -0.075, 0.075, DARK); b.end(-0.6515, 0.05, 0.075, -0.13, 0.13, DARK); // bakruta, motorlucka, stötfångare
  b.wheels([0.43, -0.385], 0.053, W); return b.done();
}

export interface Fleet { geos: THREE.BufferGeometry[]; net: number[]; fixed: number[]; angles: number[] }
/** Fem modeller (sedan och SUV är stadens befintliga) och fördelningen. hi = full detalj (High och Ultra). */
export function makeFleet(cars: THREE.BufferGeometry[], hi: boolean): Fleet { return { geos: [cars[0], cars[1], vanGeo(hi), truckGeo(hi), busGeo(hi)] /* de tre nya modellerna har fin geometri i alla profiler; hi ger ännu fler segment */, ...planFleet() }; }

/** Dev (&fordonvy): de tre nya modellerna i stort format framför staden, för granskning. Färgen bakas in i kopior; spelets fordon påverkas inte. */
export function fleetShowcase(f: Fleet): THREE.Group {
  const grp = new THREE.Group(), xs = [-10, -2.5, 8];
  [2, 3, 4].forEach((m, k) => FLEET_TINTS[m].slice(m === 2 ? 3 : 0, m === 2 ? 4 : 1).forEach((tint) => { const g = f.geos[m].clone(), c = g.getAttribute('color'), fl = g.getAttribute('aFlag');
    for (let i = 0; i < c.count; i++) if (fl.getX(i) > 0.5) c.setXYZ(i, tint[0], tint[1], tint[2]);
    for (const side of [0, 1]) { const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); mesh.scale.setScalar(7.5); mesh.rotation.y = side ? Math.PI * 0.82 : -0.22; mesh.position.set(xs[k], CITY_BASE_Y + 6.5 + side * 4.2, 44); grp.add(mesh); } }));
  return grp;
}
