// Ångstrimmor från vingspetsarna (Raptors väjning): ett tunt band (ribbon) per vingspets som följer planets väg. Bilden sträcks längs bandet:
// spetsen (höger sida i bilden) sitter vid vingspetsen, dimman (vänster) längst bak. Additiv blandning (svart = osynligt), ingen färgändring.
// Efter väjningen tonar bandet ut på 0,5 s. Ett enda delat material och en mesh per vingspets.
import * as THREE from 'three';

const MAX_POINTS = 64; // så många punkter i en bana (ca 1 s i 60 fps)
const FADE = 0.5; // sekunder som bandet tonar ut efter väjningen
const GAIN = 2; // bandets ljusstyrka (gånger bilden): ligger över 1 så att bloom tar den, men bilden är oförändrad i färg
const TIP_WIDTH = 0.15; // bandets bredd vid vingspetsen (andel av full bredd): smalast där, bredast längst bak
const EDGE = 0.14; // så stor del av bildens över- och underkant som inte används (där sitter hårstråna)
const MIN_STEP = 0.04; // en ny punkt läggs bara om vingspetsen flyttat sig så här långt

class Ribbon {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(MAX_POINTS * 2 * 3);
  private uv = new Float32Array(MAX_POINTS * 2 * 2);
  private col = new Float32Array(MAX_POINTS * 2 * 3);
  private posAttr: THREE.BufferAttribute; private uvAttr: THREE.BufferAttribute; private colAttr: THREE.BufferAttribute;
  /** Banan, äldst först. */
  pts: THREE.Vector3[] = [];
  private v = new THREE.Vector3(); private d = new THREE.Vector3(); private s = new THREE.Vector3();

  constructor(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr); g.setAttribute('uv', this.uvAttr); g.setAttribute('color', this.colAttr);
    const idx: number[] = [];
    for (let i = 0; i < MAX_POINTS - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  clear(): void { this.pts.length = 0; this.mesh.visible = false; }

  push(p: THREE.Vector3): void {
    const last = this.pts[this.pts.length - 1];
    if (last && last.distanceToSquared(p) < MIN_STEP * MIN_STEP) return;
    this.pts.push(p.clone());
    if (this.pts.length > MAX_POINTS) this.pts.shift();
  }

  /** Bygger bandet kameravänt: bredden läggs vinkelrätt mot banans riktning och blicken. fade = 0–1 (ljusstyrka). */
  build(cam: THREE.Vector3, width: number, fade: number): void {
    const n = this.pts.length;
    if (n < 2 || fade <= 0.001) { this.mesh.visible = false; return; }
    for (let i = 0; i < n; i++) {
      const p = this.pts[i];
      const a = this.pts[Math.max(0, i - 1)], b = this.pts[Math.min(n - 1, i + 1)];
      this.d.subVectors(b, a);
      this.v.subVectors(p, cam);
      this.s.crossVectors(this.d, this.v);
      const l = this.s.length();
      if (l < 1e-6) this.s.set(0, 1, 0); else this.s.multiplyScalar(1 / l);
      const u = i / (n - 1); // 0 = längst bak (dimman), 1 = vid vingspetsen (spetsen)
      for (const side of [0, 1]) {
        const k = (i * 2 + side) * 3, sg = (side === 0 ? 0.5 : -0.5) * (TIP_WIDTH + (1 - TIP_WIDTH) * (1 - u));
        this.pos[k] = p.x + this.s.x * width * sg; this.pos[k + 1] = p.y + this.s.y * width * sg; this.pos[k + 2] = p.z + this.s.z * width * sg;
        this.col[k] = fade * GAIN; this.col[k + 1] = fade * GAIN; this.col[k + 2] = fade * GAIN;
        const t = (i * 2 + side) * 2;
        this.uv[t] = u; this.uv[t + 1] = side === 0 ? 1 - EDGE : EDGE;
      }
    }
    this.posAttr.needsUpdate = true; this.uvAttr.needsUpdate = true; this.colAttr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, (n - 1) * 6);
    this.mesh.visible = true;
  }
}

export class VaporTrails {
  readonly group = new THREE.Group();
  private ribbons = [new Ribbon(this.makeMaterial()), new Ribbon(this.makeMaterial())];
  private active = false;
  private lastActive = -99;
  private ready = false;

  constructor(url: string) {
    // ett delat material: samma bild på båda banden
    const mat = this.ribbons[0].mesh.material as THREE.MeshBasicMaterial;
    this.ribbons[1].mesh.material = mat;
    new THREE.TextureLoader().load(url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      mat.map = tex; mat.needsUpdate = true;
      this.ready = true;
    }, undefined, () => { this.ready = false; /* bilden saknas: inga ångstrimmor */ });
    for (const r of this.ribbons) this.group.add(r.mesh);
    this.group.renderOrder = 2;
  }

  private makeMaterial(): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true, fog: false });
  }

  /** Vingspetsarnas plats just nu (en per band), medan väjningen pågår. */
  add(index: 0 | 1, p: THREE.Vector3, now: number): void {
    if (!this.ready) return;
    if (!this.active && now - this.lastActive > FADE + 0.05) for (const r of this.ribbons) r.clear(); // ny väjning: börja om
    this.ribbons[index].push(p);
    this.active = true; this.lastActive = now;
  }

  /** En gång per bildruta (efter add). Utanför väjningen tonar banden ut på 0,5 s. */
  frame(now: number, cam: THREE.Vector3, width: number): void {
    const fade = this.active ? 1 : Math.max(0, 1 - (now - this.lastActive) / FADE);
    this.active = false;
    for (const r of this.ribbons) {
      if (fade <= 0) { r.clear(); continue; }
      r.build(cam, width, fade);
    }
  }
}
