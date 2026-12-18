// Indata: tangentbord, handkontroll (se gamepad.ts) och touch (mobil) blir samma fyra värden: moveX, moveY, fire, fireDir.
// Som i Resogun är flygriktning och skjutriktning två olika saker:
//   flyga:   WASD (↑/↓ går också för höjd), på mobil: dra var som helst (en osynlig joystick under fingret)
//   skjuta:  ← skjuter åt vänster, → åt höger (Z/X likadant), oavsett hur du flyger
//            Mellanslag/Enter/J/K/mus skjuter åt det håll skeppet tittar
//   överdrift (Phantom): V / X på kontrollen
//   bomb:    B, dubbeltryck på mobil (där går elden dessutom av sig själv)
//   väja:    Shift (bara dator), upp/ner väljer håll
import type { Input } from './entities';
import { readPad, type PadState } from './gamepad';

export const input: Input = { moveX: 0, moveY: 0, fire: false, fireDir: 0 };

const keys = new Set<string>();
const STICK_RADIUS = 36; // px: så långt fingret får vara från mitten innan mitten följer efter (då går det snabbt att byta håll)
const STICK_FULL = 0.55; // full fart redan vid så här stor andel av radien (snabbare svar, du behöver inte dra långt)
const DEADZONE = 0.18;
const AXIS_LOCK = 1.8; // är draget så här mycket mer åt ena hållet nollas det andra, så fingret inte driver upp och ner av misstag
let stickId = -1;
let touchMode = false;
const TAP_MS = 250;    // kortare tryck än så, utan att dra, är ett "tryck"
const TAP_SLOP = 16;   // px: så långt får fingret glida och ändå räknas som tryck
const DOUBLE_MS = 350; // två tryck inom så här kort tid = bomb
let pressedAt = 0, travel = 0, lastX = 0, lastY = 0, lastTap = -1e9;
let mouseFire = false;
let stickX = 0, stickY = 0; // -1..1
let originX = 0, originY = 0;

const FACING_FIRE_KEYS = ['Space', 'Enter', 'KeyJ', 'KeyK'];
const LEFT_FIRE_KEYS = ['KeyZ'];
const RIGHT_FIRE_KEYS = ['KeyX'];
const GAME_KEYS = new Set([
  ...FACING_FIRE_KEYS, ...LEFT_FIRE_KEYS, ...RIGHT_FIRE_KEYS,
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyB', 'KeyV', 'ShiftLeft', 'ShiftRight',
]);

/**
 * Safari på iPhone bryr sig inte om att sidan förbjuder zoom: snabba tryck och två fingrar zoomar ändå.
 * Därför stoppar vi webbläsarens egna gester. Riktiga knappar och justeringspanelen får vara som vanligt.
 */
function blockZoom(): void {
  const stop = (e: Event) => {
    if (!(e.target as Element).closest?.('button, .lil-gui') && e.cancelable) e.preventDefault();
  };
  for (const ev of ['touchstart', 'touchmove', 'touchend', 'gesturestart', 'gesturechange', 'dblclick']) {
    document.addEventListener(ev, stop, { passive: false });
  }
}

export function initInput(touch = false): void {
  touchMode = touch;
  blockZoom();

  // Capture-läge: vi hinner före panelens egna reglage. Tryck på en spelknapp släpper panelens fokus,
  // annars skulle piltangenterna ändra ett reglage i stället för att styra skeppet.
  window.addEventListener('keydown', (e) => {
    if (!GAME_KEYS.has(e.code)) return;
    const el = document.activeElement;
    if (el instanceof HTMLElement && el !== document.body) el.blur();
    e.preventDefault();
    keys.add(e.code);
    if (e.code === 'KeyV' && !e.repeat) input.power = true; // Phantoms överdrift
    if (e.code === 'KeyB' && !e.repeat) input.bomb = true; // ett tryck, en bomb (spelet nollar den)
    if (e.code.startsWith('Shift') && !e.repeat) input.dodge = true;
  }, true);
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  window.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest?.('button, .lil-gui')) return;
    // Mus: håll ner knappen på spelytan för att skjuta (inte i panelen).
    if (!touchMode) { if (e.pointerType === 'mouse' && (e.target as HTMLElement).tagName === 'CANVAS') mouseFire = true; return; }
    stickId = e.pointerId; // nyaste fingret styr, var som helst på skärmen
    stickX = stickY = 0;
    pressedAt = e.timeStamp; travel = 0; lastX = e.clientX; lastY = e.clientY;
    originX = e.clientX; originY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    travel += Math.hypot(e.clientX - lastX, e.clientY - lastY); lastX = e.clientX; lastY = e.clientY;
    let dx = e.clientX - originX, dy = e.clientY - originY;
    const d = Math.hypot(dx, dy);
    if (d > STICK_RADIUS) {
      // Mitten följer efter fingret: byter du håll räcker det att dra tillbaka lite, du behöver inte dra förbi startpunkten.
      const k = (d - STICK_RADIUS) / d;
      originX += dx * k; originY += dy * k;
      dx = e.clientX - originX; dy = e.clientY - originY;
    }
    const full = STICK_RADIUS * STICK_FULL;
    let x = Math.max(-1, Math.min(1, dx / full));
    let y = Math.max(-1, Math.min(1, -dy / full));
    if (Math.abs(x) > AXIS_LOCK * Math.abs(y)) y = 0; else if (Math.abs(y) > AXIS_LOCK * Math.abs(x)) x = 0;
    stickX = Math.abs(x) < DEADZONE ? 0 : x;
    stickY = Math.abs(y) < DEADZONE ? 0 : y;
  });
  const release = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') mouseFire = false;
    if (e.pointerId !== stickId) return;
    stickId = -1; stickX = stickY = 0;
    if (e.type === 'pointerup' && e.timeStamp - pressedAt < TAP_MS && travel < TAP_SLOP) {
      if (e.timeStamp - lastTap < DOUBLE_MS) { input.bomb = true; lastTap = -1e9; }
      else lastTap = e.timeStamp;
    }
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
}

const down = (codes: string[]) => codes.some((c) => keys.has(c));

let prevPad: PadState = readPad();

/** Knapptryck på handkontrollen sedan förra bildrutan (för bomb, musik och menyer). */
export interface PadPress { any: boolean; start: boolean; ok: boolean; back: boolean; nav: -1 | 0 | 1; side: -1 | 0 | 1 } // side: ett tryck vänster/höger (spak eller kryss), för menyer

/** Läser av tangenter, handkontroll och touch till `input`. Anropas en gång per bildruta. */
export function pollInput(): PadPress {
  const pad = readPad(), was = prevPad;
  prevPad = pad;
  if (pad.bomb && !was.bomb) input.bomb = true;
  if (pad.power && !was.power) input.power = true;
  if (pad.dodge && !was.dodge) input.dodge = true;
  input.dodgeHeld = down(['ShiftLeft', 'ShiftRight']) || pad.dodge; // hålls väja-knappen in (skepp 2 laddar railgun så länge)
  const kx = (down(['KeyD', 'ArrowRight']) ? 1 : 0) - (down(['KeyA', 'ArrowLeft']) ? 1 : 0);
  const ky = (down(['KeyW', 'ArrowUp']) ? 1 : 0) - (down(['KeyS', 'ArrowDown']) ? 1 : 0);
  input.moveX = Math.max(-1, Math.min(1, kx + stickX + pad.moveX));
  input.moveY = Math.max(-1, Math.min(1, ky + stickY + pad.moveY));

  // Skjutriktning: -1 vänster, 1 höger, 0 = dit skeppet tittar. Båda åt olika håll samtidigt = dit skeppet tittar.
  let left = down(LEFT_FIRE_KEYS) || pad.left, right = down(RIGHT_FIRE_KEYS) || pad.right;
  const facingFire = down(FACING_FIRE_KEYS) || mouseFire || pad.fire;
  input.fire = left || right || facingFire || touchMode; // mobil: elden går hela tiden
  input.fireDir = left && !right ? -1 : right && !left ? 1 : 0;

  const start = pad.start && !was.start, ok = pad.ok && !was.ok;
  const side = pad.moveX > 0.5 ? 1 : pad.moveX < -0.5 ? -1 : 0, wasSide = was.moveX > 0.5 ? 1 : was.moveX < -0.5 ? -1 : 0;
  return { any: start || ok || (pad.bomb && !was.bomb) || (pad.fire && !was.fire), start, ok, back: pad.back && !was.back, nav: pad.nav !== was.nav ? pad.nav : 0, side: side !== wasSide ? side : 0 };
}
