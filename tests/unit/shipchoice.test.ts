import { describe, it, expect, afterEach } from 'vitest';
import { PICKABLE, savedShip, saveShip } from '../../src/shipchoice';

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };

describe('skeppsval i menyn', () => {
  afterEach(() => store.clear());
  it('klinga är standard och menyn har tillfälligt bara klinga (Raptor dold)', () => {
    expect(savedShip()).toBe('klinga');
    expect(PICKABLE.map((p) => p.id)).toEqual(['klinga']);
  });
  it('ett sparat Raptor-val (eller ogiltigt värde) ger klinga medan Raptor är dold', () => {
    saveShip('jakt');
    expect(savedShip()).toBe('klinga'); // återaktiveras när 'jakt' läggs tillbaka i PICKABLE
    store.set('phantomstrike.ship', 'hammare');
    expect(savedShip()).toBe('klinga');
  });
});
