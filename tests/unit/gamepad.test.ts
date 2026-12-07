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
    expect(mapPad(pad(undefined, [7, 1, 9]))).toMatchObject({ fire: true, bomb: true, start: true, ok: false });
    expect(mapPad(pad(undefined, [0, 4]))).toMatchObject({ fire: true, bomb: true, ok: true });
  });
});
