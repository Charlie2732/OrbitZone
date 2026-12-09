// Bana 2:s boss gräver sig upp: sandkorn och stenar kastas upp ur marken, damm driver, och sedan reser sig bossen.
import * as THREE from 'three';
import { ENTER_TIME, type Boss } from './boss';
import { CITY_BASE_Y } from './city';
import { RADIUS } from './world';

const GRAINS = 900, ROCKS = 18, DUST = 70, G = 9;
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rnd = (n: number) => Float32Array.from({ length: n }, () => Math.random());

function sprite(soft: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(soft, 'rgba(255,255,255,0.9)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function makeSandPlume(): { group: THREE.Group; update(boss: Boss, level: number, time: number): void } {
  const group = new THREE.Group();
  group.visible = false;

  // korn: kastas upp ur ett krater-ring och faller tillbaka, om och om medan bossen gräver
  const gs = rnd(GRAINS * 5); // köordning, vinkel, radie, kraft, fas
  const gpos = new Float32Array(GRAINS * 3);
  const ggeo = new THREE.BufferGeometry();
  ggeo.setAttribute('position', new THREE.BufferAttribute(gpos, 3));
  const gmat = new THREE.PointsMaterial({ map: sprite(0.6), color: 0xdcaa68, size: 0.5, transparent: true, depthWrite: false, opacity: 0 });
  const grains = new THREE.Points(ggeo, gmat); grains.frustumCulled = false;

  // damm: få, stora, genomskinliga
  const ds = rnd(DUST * 4);
  const dpos = new Float32Array(DUST * 3);
  const dgeo = new THREE.BufferGeometry();
  dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dmat = new THREE.PointsMaterial({ map: sprite(0.1), color: 0xc08a5a, size: 3.2, transparent: true, depthWrite: false, opacity: 0 });
  const dust = new THREE.Points(dgeo, dmat); dust.frustumCulled = false;

  // stenar: riktiga små block som snurrar genom luften
  const rs = rnd(ROCKS * 6);
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.4, 0), new THREE.MeshStandardMaterial({ color: 0x5a3322, roughness: 1, flatShading: true }), ROCKS);
  rocks.frustumCulled = false;
  const o = new THREE.Object3D();

  group.add(rocks, grains, dust);
  return {
    group,
    update(boss, level) {
      // sekunder sedan sandspelet började: vid entrén, eller när bossen gräver ner sig (då lite långsammare, så det varar hela tiden den är borta)
      const e = boss.burrow ? boss.burrowT * 0.8 : (1 - boss.enter / ENTER_TIME) * ENTER_TIME;
      group.visible = level === 2 && boss.active && (boss.enter > 0 || boss.burrow) && e > 0.02;
      if (!group.visible) return;
      rocks.visible = false; // inga stenar alls: bara sand
      const th = boss.theta, s = Math.sin(th), c = Math.cos(th), floor = CITY_BASE_Y + 0.2;
      const at = (x: number, y: number, z: number, out: Float32Array | THREE.Vector3, i = 0) => { // längs banan, höjd, inåt
        const px = RADIUS * s + c * x - s * z, pz = RADIUS * c - s * x - c * z;
        if (out instanceof THREE.Vector3) out.set(px, y, pz); else { out[i * 3] = px; out[i * 3 + 1] = y; out[i * 3 + 2] = pz; }
      };
      const fadeOut = 1 - step(2.9, 3.5, e);
      const power = step(0, 0.6, e) * fadeOut; // hur mycket som kastas upp just nu

      gmat.opacity = 0.95 * fadeOut;
      for (let i = 0; i < GRAINS; i++) {
        const q = gs[i * 5], ang = gs[i * 5 + 1] * Math.PI * 2, r0 = 0.4 + gs[i * 5 + 2] * 2.4, f = gs[i * 5 + 3], ph = gs[i * 5 + 4];
        const vy = 6 + f * 8, T = (2 * vy) / G;
        const age = (e * (0.8 + ph * 0.4) + ph * T) % T;
        if (q > power) { gpos[i * 3 + 1] = -50; continue; } // ännu inte med
        const r = r0 + age * (0.6 + f * 2.2);
        at(Math.cos(ang) * r, floor + vy * age - 0.5 * G * age * age, Math.sin(ang) * r, gpos, i);
      }
      ggeo.attributes.position.needsUpdate = true;

      dmat.opacity = 0.3 * step(0, 0.5, e) * fadeOut;
      for (let i = 0; i < DUST; i++) {
        const ang = ds[i * 4] * Math.PI * 2, r = 0.8 + ds[i * 4 + 1] * 3.2, life = ((e * 0.35 + ds[i * 4 + 2]) % 1);
        at(Math.cos(ang) * r * (1 + life), floor + 0.3 + life * (2 + ds[i * 4 + 3] * 3), Math.sin(ang) * r * (1 + life), dpos, i);
      }
      dgeo.attributes.position.needsUpdate = true;

      for (let i = 0; i < ROCKS; i++) {
        const tl = rs[i * 6] * 2.4, age = e - tl, vy = 8 + rs[i * 6 + 1] * 6, ang = rs[i * 6 + 2] * Math.PI * 2, r0 = 0.5 + rs[i * 6 + 3] * 2;
        const y = floor + vy * age - 0.5 * G * age * age;
        if (age < 0 || y < floor) { o.scale.setScalar(0); } else {
          const r = r0 + age * (1 + rs[i * 6 + 3] * 2.5);
          at(Math.cos(ang) * r, y, Math.sin(ang) * r, o.position);
          o.rotation.set(age * (3 + rs[i * 6 + 4] * 5), age * (2 + rs[i * 6 + 5] * 4), 0);
          o.scale.setScalar(0.5 + rs[i * 6 + 4] * 1.1);
        }
        o.updateMatrix(); rocks.setMatrixAt(i, o.matrix);
      }
      rocks.instanceMatrix.needsUpdate = true;
    },
  };
}
