import { describe, it, expect, vi, afterEach } from 'vitest';
import { rumble } from '../../src/gamepad';

const calls: { type: string; params: { duration: number; strongMagnitude: number; weakMagnitude: number } }[] = [];
const pad = { connected: true, vibrationActuator: { playEffect: (type: string, params: never) => { calls.push({ type, params }); return Promise.resolve(); } } };

function setPads(pads: unknown[]): void {
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
}

describe('vibration i handkontrollen', () => {
  afterEach(() => { calls.length = 0; vi.useRealTimers(); });
  it('gör inget utan kontroll', () => {
    setPads([]);
    expect(() => rumble(1, 1, 100)).not.toThrow();
    expect(calls.length).toBe(0);
  });
  it('skickar dual-rumble med styrka, längd och reglagets nivå', () => {
    setPads([pad]);
    vi.spyOn(performance, 'now').mockReturnValue(10_000);
    rumble(0.8, 0.4, 130, 0.5);
    expect(calls.length).toBe(1);
    expect(calls[0].type).toBe('dual-rumble');
    expect(calls[0].params.duration).toBe(130);
    expect(calls[0].params.strongMagnitude).toBeCloseTo(0.4);
    expect(calls[0].params.weakMagnitude).toBeCloseTo(0.2);
  });
  it('nivå 0 stänger av vibrationen, och täta korta pulser glesas ut', () => {
    setPads([pad]);
    const now = vi.spyOn(performance, 'now');
    now.mockReturnValue(20_000); rumble(1, 1, 100, 0);
    expect(calls.length).toBe(0);
    now.mockReturnValue(30_000); rumble(0, 0.25, 40);
    now.mockReturnValue(30_010); rumble(0, 0.25, 40); // 10 ms senare: hoppas över
    now.mockReturnValue(30_100); rumble(0, 0.25, 40);
    expect(calls.length).toBe(2);
  });
});
