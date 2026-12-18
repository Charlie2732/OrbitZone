// Handkontroll (Xbox och liknande) via webbläsarens Gamepad API. Knappnumren följer webbläsarens standarduppställning.
//   vänster spak / styrkors: flyga      höger spak åt sidan: skjuta åt det hållet
//   RT: skjuta framåt      A: bomb      LT: väja (snurr med slow motion)      Start: musik av/på

const DEADZONE = 0.2;    // spakar vilar sällan exakt i mitten
const AIM = 0.45;        // så långt måste höger spak föras åt sidan för att skjuta
const FULL = 0.85;       // full fart lite före spakens ytterläge

export interface PadState {
  moveX: number; moveY: number;
  left: boolean; right: boolean; fire: boolean;
  bomb: boolean; dodge: boolean; start: boolean;
  power: boolean; // X-knappen: Phantoms överdrift
  ok: boolean; nav: -1 | 0 | 1; back: boolean; // menyer: välj, upp/ner, och B (tillbaka)
}

export const NO_PAD: PadState = { moveX: 0, moveY: 0, left: false, right: false, fire: false, bomb: false, dodge: false, power: false, start: false, ok: false, nav: 0, back: false };

export function mapPad(pad: { axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }): PadState {
  const b = (i: number) => !!pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.3);
  const axis = (i: number) => {
    const v = pad.axes[i] ?? 0;
    return Math.abs(v) < DEADZONE ? 0 : Math.max(-1, Math.min(1, v / FULL));
  };
  const x = (b(15) ? 1 : 0) - (b(14) ? 1 : 0) || axis(0);
  const y = (b(12) ? 1 : 0) - (b(13) ? 1 : 0) || -axis(1) || 0; // spakens y är positiv nedåt
  const aim = pad.axes[2] ?? 0;
  return {
    moveX: x, moveY: y,
    left: aim < -AIM, right: aim > AIM, fire: b(7),
    bomb: b(0), dodge: b(6), power: b(2), start: b(9),
    ok: b(0), back: b(1), nav: y > 0.5 ? -1 : y < -0.5 ? 1 : 0,
  };
}

let lastRumble = 0;
/** Vibration i handkontrollen (Xbox): strong = den tunga motorn, weak = den lätta, båda 0–1, ms = längd. Gör inget utan kontroll eller stöd. */
export function rumble(strong: number, weak: number, ms: number, level = 1): void {
  if (typeof navigator === 'undefined' || !navigator.getGamepads || level <= 0) return;
  const now = performance.now();
  if (now - lastRumble < 45 && ms < 200) return; // täta skott ger inte en ny vibration varje gång
  for (const p of navigator.getGamepads()) {
    if (!p || !p.connected) continue;
    const act = (p as unknown as { vibrationActuator?: { playEffect?: (type: string, params: object) => Promise<unknown> } }).vibrationActuator;
    if (!act?.playEffect) return;
    lastRumble = now;
    act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong * level), weakMagnitude: Math.min(1, weak * level) }).catch(() => { /* stöds inte just nu */ });
    return;
  }
}

/** Den första anslutna kontrollen, eller NO_PAD. */
export function readPad(): PadState {
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return mapPad(p);
  return NO_PAD;
}
