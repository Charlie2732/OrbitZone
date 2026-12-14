// Plasma storm (Phantoms bomb på test, ?plasma): raka blixtar mellan skeppet och fienderna, ritade som additiva sprites.
// Bilder: public/vfx/plasma_blixt.png (sträcks ut mellan två mål) och public/vfx/plasma_traff.png (växer i varje träffad fiende).
import * as THREE from 'three';
import { STORM_CHAINS, STORM_HOPS, STORM_SHOW, type Game } from './entities';

const MAX = STORM_CHAINS * STORM_HOPS + 8; // flest blixtar som syns samtidigt
const HALF = 2.4; // blixtens halva tjocklek (världsenheter)
const HIT_TIME = 0.15; // träffbilden syns så här länge (s)
const HIT_FROM = 2.2, HIT_TO = 3.6; // träffbildens halva storlek, växer från – till
const FLICKER = 12; // blixten byter spegling/förskjutning så här många gånger per sekund

const hash = (n: number): number => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const wrap = (d: number): number => ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

export function makePlasma(radius: number): { mesh: THREE.Group; update(storm: Game['plasmaStorm'], time: number, camera: THREE.Camera): void } {
  const loader = new THREE.TextureLoader(), base = import.meta.env.BASE_URL + 'vfx/';
  const boltTex = loader.load(base + 'plasma_blixt.png'), hitTex = loader.load(base + 'plasma_traff.png');
  boltTex.colorSpace = hitTex.colorSpace = THREE.SRGBColorSpace;
  boltTex.wrapS = THREE.RepeatWrapping; // så att förskjutningen i längdled går runt

  const make = (tex: THREE.Texture) => {
    const pos = new Float32Array(MAX * 4 * 3), uv = new Float32Array(MAX * 4 * 2), col = new Float32Array(MAX * 4 * 3), idx: number[] = [];
    for (let q = 0; q < MAX; q++) idx.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false }));
    mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
    return { mesh, pos, uv, col, geo };
  };
  const bolts = make(boltTex), hits = make(hitTex);
  const group = new THREE.Group(); group.add(bolts.mesh, hits.mesh);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Vector3();
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  const world = (p: { theta: number; y: number }, out: THREE.Vector3) => out.set(radius * Math.sin(p.theta), p.y, radius * Math.cos(p.theta));

  const quad = (m: ReturnType<typeof make>, q: number, p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, uvs: number[], k: number) => {
    const ps = [p0, p1, p2, p3];
    for (let c = 0; c < 4; c++) {
      const o = (q * 4 + c) * 3;
      m.pos[o] = ps[c].x; m.pos[o + 1] = ps[c].y; m.pos[o + 2] = ps[c].z;
      m.col[o] = k; m.col[o + 1] = k; m.col[o + 2] = k;
      m.uv[(q * 4 + c) * 2] = uvs[c * 2]; m.uv[(q * 4 + c) * 2 + 1] = uvs[c * 2 + 1];
    }
  };

  const update = (storm: Game['plasmaStorm'], time: number, camera: THREE.Camera): void => {
    const n = Math.min(storm.strikes.length, MAX);
    bolts.mesh.visible = hits.mesh.visible = n > 0;
    if (!n) return;
    camera.getWorldPosition(C);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion); up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const frame = Math.floor(time * FLICKER);
    let nb = 0, nh = 0;
    for (let i = 0; i < n; i++) {
      const k = storm.strikes[i], fade = Math.max(0, 1 - k.age / STORM_SHOW);
      world(k.a, A);
      // ta den korta vägen runt cylindern (theta-skillnaden wrappas)
      B.set(radius * Math.sin(k.a.theta + wrap(k.b.theta - k.a.theta)), k.b.y, radius * Math.cos(k.a.theta + wrap(k.b.theta - k.a.theta)));
      D.subVectors(B, A);
      if (D.lengthSq() > 1e-6) {
        S.crossVectors(D, S.subVectors(C, A).add(D.clone().multiplyScalar(-0.5))).normalize().multiplyScalar(HALF);
        const seed = i * 53 + frame * 7, fu = hash(seed) > 0.5, fv = hash(seed + 3) > 0.5, off = hash(seed + 9);
        const u0 = (fu ? 1 : 0) + off, u1 = (fu ? 0 : 1) + off, v0 = fv ? 1 : 0, v1 = fv ? 0 : 1;
        const p0 = A.clone().add(S), p1 = A.clone().sub(S), p2 = B.clone().sub(S), p3 = B.clone().add(S);
        quad(bolts, nb++, p0, p1, p2, p3, [u0, v0, u0, v1, u1, v1, u1, v0], fade);
      }
      if (k.age < HIT_TIME) {
        const g = k.age / HIT_TIME, size = HIT_FROM + (HIT_TO - HIT_FROM) * g, kk = 1 - g;
        const r = right.clone().multiplyScalar(size), u = up.clone().multiplyScalar(size);
        quad(hits, nh++, B.clone().sub(r).sub(u), B.clone().add(r).sub(u), B.clone().add(r).add(u), B.clone().sub(r).add(u), [0, 0, 1, 0, 1, 1, 0, 1], kk);
      }
    }
    bolts.geo.setDrawRange(0, nb * 6); hits.geo.setDrawRange(0, nh * 6);
    bolts.mesh.visible = nb > 0; hits.mesh.visible = nh > 0;
    for (const m of [bolts, hits]) for (const a of ['position', 'uv', 'color'] as const) m.geo.attributes[a].needsUpdate = true;
  };
  return { mesh: group, update };
}
