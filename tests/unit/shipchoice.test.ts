import { describe, it, expect, afterEach } from 'vitest';
import { PICKABLE, savedShip } from '../../src/shipchoice';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };

describe('skeppsval i menyn', () => {
  afterEach(() => store.clear());
  it('klinga är standard och menyn har bara klinga (Phantom är det enda skeppet)', () => {
    expect(savedShip()).toBe('klinga');
    expect(PICKABLE.map((p) => p.id)).toEqual(['klinga']);
  });
  it('ett gammalt sparat Raptor-val (eller ogiltigt värde) ger klinga', () => {
    store.set('phantomstrike.ship', 'jakt');
    expect(savedShip()).toBe('klinga'); // Raptor är borttagen: det gamla värdet faller tillbaka på Phantom
    store.set('phantomstrike.ship', 'hammare');
    expect(savedShip()).toBe('klinga');
  });
});
