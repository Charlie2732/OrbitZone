// Indata: tangentbord (dator) och touch (mobil) blir samma tre värden: moveX, moveY, fire.
import type { Input } from './entities';

export const input: Input = { moveX: 0, moveY: 0, fire: false };

const keys = new Set<string>();
const STICK_RADIUS = 50; // px för full utslag
const DEADZONE = 0.15;
let stickId = -1, fireId = -1;
let mouseFire = false;

// Skjuttangenter. Flera, eftersom många tangentbord inte klarar piltangent + piltangent + mellanslag samtidigt.
const FIRE_KEYS = ['Space', 'Enter', 'KeyZ', 'KeyX', 'KeyJ', 'KeyK'];
const GAME_KEYS = new Set([...FIRE_KEYS, 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD']);
let stickX = 0, stickY = 0; // -1..1
let originX = 0, originY = 0;

export function initInput(): void {
  const stick = document.getElementById('stick')!;
  const fireBtn = document.getElementById('fire')!;

  // Capture-läge: vi hinner före panelens egna reglage. Tryck på en spelknapp släpper panelens fokus,
  // annars skulle piltangenterna ändra ett reglage i stället för att styra skeppet.
  window.addEventListener('keydown', (e) => {
    if (!GAME_KEYS.has(e.code)) return;
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body) el.blur();
    e.preventDefault();
    keys.add(e.code);
  }, true);
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  window.addEventListener('pointerdown', (e) => {
    if (e.target === fireBtn) { fireId = e.pointerId; return; }
    // Mus: håll ner knappen på spelytan för att skjuta (inte i panelen).
    if (e.pointerType === 'mouse' && (e.target as HTMLElement).tagName === 'CANVAS') { mouseFire = true; return; }
    if (e.pointerType === 'mouse' || stickId !== -1 || e.clientX > window.innerWidth * 0.6) return;
    stickId = e.pointerId;
    originX = e.clientX; originY = e.clientY;
    stick.style.display = 'block';
    stick.style.left = originX + 'px'; stick.style.top = originY + 'px';
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let x = (e.clientX - originX) / STICK_RADIUS;
    let y = -(e.clientY - originY) / STICK_RADIUS;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    stickX = Math.abs(x) < DEADZONE ? 0 : x;
    stickY = Math.abs(y) < DEADZONE ? 0 : y;
  });
  const release = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') mouseFire = false;
    if (e.pointerId === fireId) fireId = -1;
    if (e.pointerId === stickId) { stickId = -1; stickX = stickY = 0; stick.style.display = 'none'; }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
}

const down = (...codes: string[]) => codes.some((c) => keys.has(c));

/** Läser av tangenter och touch till `input`. Anropas en gång per bildruta. */
export function pollInput(): void {
  const kx = (down('ArrowRight', 'KeyD') ? 1 : 0) - (down('ArrowLeft', 'KeyA') ? 1 : 0);
  const ky = (down('ArrowUp', 'KeyW') ? 1 : 0) - (down('ArrowDown', 'KeyS') ? 1 : 0);
  input.moveX = Math.max(-1, Math.min(1, kx + stickX));
  input.moveY = Math.max(-1, Math.min(1, ky + stickY));
  input.fire = down(...FIRE_KEYS) || fireId !== -1 || mouseFire;
}
