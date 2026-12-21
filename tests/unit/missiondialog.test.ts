import { describe, it, expect, beforeEach } from 'vitest';
import { PAIRS, newBag, chooseDialog, commitDialog } from '../../src/missiondialog';

const store: Record<string, string> = {};
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

describe('uppdragsintrots dialogpar', () => {
  beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });
  it('nio kompletta par, originalet först, och varje par har både Command och Phantom', () => {
    expect(PAIRS.length).toBe(9);
    expect(PAIRS[0].command).toBe('command_engage.mp3'); expect(PAIRS[0].ack).toBe('phantom_combat_ready.mp3');
    for (const p of PAIRS) { expect(p.command.startsWith('command_')).toBe(true); expect(p.ack.startsWith('phantom_')).toBe(true); }
    expect(new Set(PAIRS.map((p) => p.command)).size).toBe(9); expect(new Set(PAIRS.map((p) => p.ack)).size).toBe(9);
  });
  it('en omgång innehåller alla nio exakt en gång och börjar aldrig med det senast spelade', () => {
    for (let seed = 1; seed <= 200; seed++) for (let last = -1; last < 9; last++) { const b = newBag(last, seeded(seed)); expect([...b].sort((a, c) => a - c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]); expect(b[0]).not.toBe(last); }
  });
  it('27 spelstarter i följd (sidladdningar emellan): alla nio per omgång, aldrig samma två gånger i rad, historiken överlever', () => {
    const played: number[] = [];
    for (let i = 0; i < 27; i++) { played.push(chooseDialog()); commitDialog(); }
    for (let r = 0; r < 3; r++) expect(new Set(played.slice(r * 9, r * 9 + 9)).size).toBe(9);
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
  });
  it('en vald men aldrig startad sekvens förbrukar inget; manuellt val rör aldrig historiken', () => {
    chooseDialog(); chooseDialog(); expect(store['phantomstrike.dialogHistory']).toBeUndefined(); // inget sparas utan commit
    expect(chooseDialog(5)).toBe(4); commitDialog(); expect(store['phantomstrike.dialogHistory']).toBeUndefined();
    const c = chooseDialog(); commitDialog(); const h = JSON.parse(store['phantomstrike.dialogHistory']); expect(h.last).toBe(c); expect(h.bag.length).toBe(8);
  });
  it('trasig historik ger en ny omgång i stället för ett fel', () => {
    store['phantomstrike.dialogHistory'] = '{"bag":[99],"last":"x"}';
    expect(() => chooseDialog()).not.toThrow();
  });
});
