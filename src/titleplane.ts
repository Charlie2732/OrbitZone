// Ditt plan på startsidan: samma 3D-modell som i spelet, svävande med motorn tänd.
import * as THREE from 'three';
import { loadShipModel } from './shipmodel';

/** Planet i en egen liten genomskinlig ritruta. stop() slutar rita och städar bort den. */
export function makeTitlePlane(width: number, height: number): { canvas: HTMLCanvasElement; ready: Promise<void>; stop(): void } {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  const canvas = renderer.domElement;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, width / height, 0.1, 100);
  camera.position.set(0, 1.15, 10.6);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x201830, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(4, 6, 5);
  scene.add(sun);

  const ship = new THREE.Group();
  scene.add(ship);

  // motorlågan: mjukt sken bakom planet
  const glow = document.createElement('canvas');
  glow.width = glow.height = 64;
  const g = glow.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,248,225,1)');
  grad.addColorStop(0.25, 'rgba(255,170,60,0.8)');
  grad.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(glow), blending: THREE.AdditiveBlending, depthWrite: false }));

  // klart när planet verkligen är ritat (eller om det inte gick att ladda, så att sidan inte blir tom)
  const ready = loadShipModel(import.meta.env.BASE_URL + 'models/klinga.glb', 6).then((model) => {
    model.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && m.isMeshStandardMaterial) { m.emissiveMap = m.map; m.emissive.setScalar(1); m.emissiveIntensity = 0.55; m.metalness = Math.min(m.metalness, 0.35); }
    });
    ship.add(model, flame);
    renderer.render(scene, camera); // första ritningen tar längst tid: gör den innan något visas
  }).catch((e) => console.warn('Planet gick inte att ladda på startsidan', e));

  let frame = 0;
  const draw = (now: number): void => {
    const t = now / 1000;
    ship.rotation.set(0.22 + Math.sin(t * 0.9) * 0.09, -0.38 + Math.sin(t * 0.55) * 0.12, 0.05 + Math.sin(t * 0.7) * 0.03);
    ship.position.y = Math.sin(t * 1.3) * 0.12;
    const flicker = 1 + 0.12 * Math.sin(t * 37) + 0.08 * Math.sin(t * 61);
    flame.position.set(-3.05, -0.1, 0);
    flame.scale.set(2.1 * flicker, 0.95 * flicker, 1);
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);

  return {
    canvas,
    ready,
    stop() { cancelAnimationFrame(frame); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
