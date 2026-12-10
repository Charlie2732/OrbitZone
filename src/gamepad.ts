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
  ok: boolean; nav: -1 | 0 | 1; // menyer: välj, och upp/ner
}

export const NO_PAD: PadState = { moveX: 0, moveY: 0, left: false, right: false, fire: false, bomb: false, dodge: false, start: false, ok: false, nav: 0 };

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
    bomb: b(0), dodge: b(6), start: b(9),
    ok: b(0), nav: y > 0.5 ? -1 : y < -0.5 ? 1 : 0,
  };
}

/** Den första anslutna kontrollen, eller NO_PAD. */
export function readPad(): PadState {
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) if (p && p.connected) return mapPad(p);
  return NO_PAD;
}
