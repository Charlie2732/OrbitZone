import { describe, it, expect } from 'vitest';
import { mapPad } from '../../src/gamepad';

const pad = (axes = [0, 0, 0, 0], down: number[] = []) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
});

describe('handkontroll', () => {
  it('ett litet spakfel ger ingen rörelse', () => {
    expect(mapPad(pad([0.12, -0.15, 0.2, 0]))).toMatchObject({ moveX: 0, moveY: 0, left: false, right: false });
  });
  it('spak upp flyger upp, styrkorset går också', () => {
    expect(mapPad(pad([1, -1, 0, 0]))).toMatchObject({ moveX: 1, moveY: 1 });
    expect(mapPad(pad(undefined, [13, 14]))).toMatchObject({ moveX: -1, moveY: -1, nav: 1 });
  });
  it('höger spak och knappar', () => {
    expect(mapPad(pad([0, 0, -0.9, 0]))).toMatchObject({ left: true, right: false, fire: false });
    expect(mapPad(pad(undefined, [7, 9]))).toMatchObject({ fire: true, bomb: false, dodge: false, start: true, ok: false });
    expect(mapPad(pad(undefined, [0]))).toMatchObject({ fire: false, bomb: true, ok: true }); // A: bomb
    expect(mapPad(pad(undefined, [6]))).toMatchObject({ dodge: true, bomb: false, fire: false }); // LT: väja
    expect(mapPad(pad(undefined, [1]))).toMatchObject({ bomb: false, dodge: false, fire: false }); // B gör inget
  });
});
