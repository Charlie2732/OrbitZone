import { describe, it, expect, beforeEach } from 'vitest';

const FILES = new Set(Object.keys(import.meta.glob('../../public/voice/*.mp3')).map((k) => k.split('/').pop())); // filnamnen som faktiskt ligger i public/voice
import { PAIRS, newBag, chooseDialog, commitDialog } from '../../src/missiondialog';

const store: Record<string, string> = {};
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

describe('uppdragsintrots dialogpar', () => {
  beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });
  it('tolv kompletta par, originalet först, och varje par har både Command och Phantom', () => {
    expect(PAIRS.length).toBe(12);
    expect(PAIRS[0].command).toBe('command_engage.mp3'); expect(PAIRS[0].ack).toBe('phantom_combat_ready.mp3');
    for (const p of PAIRS) { expect(p.command.startsWith('command_')).toBe(true); expect(p.ack.startsWith('phantom_')).toBe(true); }
    expect(new Set(PAIRS.map((p) => p.command)).size).toBe(12); expect(new Set(PAIRS.map((p) => p.ack)).size).toBe(12);
    expect(PAIRS.slice(9).map((p) => [p.command, p.ack])).toEqual([['command_unusual_movement.mp3', 'phantom_moving_to_investigate.mp3'], ['command_unknown_contact.mp3', 'phantom_approaching_contact.mp3'], ['command_higher_altitude.mp3', 'phantom_heading_up.mp3']]);
  });
  it('alla ljudfiler finns i public/voice', () => {
    expect(FILES.size).toBeGreaterThan(0);
    for (const p of PAIRS) { expect(FILES.has(p.command), p.command).toBe(true); expect(FILES.has(p.ack), p.ack).toBe(true); }
  });
  it('en omgång innehåller alla tolv exakt en gång och börjar aldrig med det senast spelade', () => {
    for (let seed = 1; seed <= 200; seed++) for (let last = -1; last < 12; last++) { const b = newBag(last, seeded(seed)); expect([...b].sort((a, c) => a - c)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]); expect(b[0]).not.toBe(last); }
  });
  it('36 spelstarter i följd (sidladdningar emellan): alla tolv per omgång, aldrig samma två gånger i rad, historiken överlever', () => {
    const played: number[] = [];
    for (let i = 0; i < 36; i++) { played.push(chooseDialog()); commitDialog(); }
    for (let r = 0; r < 3; r++) expect(new Set(played.slice(r * 12, r * 12 + 12)).size).toBe(12);
    for (let i = 1; i < played.length; i++) expect(played[i]).not.toBe(played[i - 1]);
  });
  it('en vald men aldrig startad sekvens förbrukar inget; manuellt val rör aldrig historiken', () => {
    chooseDialog(); chooseDialog(); expect(store['phantomstrike.dialogHistory']).toBeUndefined(); // inget sparas utan commit
    expect(chooseDialog(5)).toBe(4); commitDialog(); expect(store['phantomstrike.dialogHistory']).toBeUndefined();
    const c = chooseDialog(); commitDialog(); const h = JSON.parse(store['phantomstrike.dialogHistory']); expect(h.last).toBe(c); expect(h.bag.length).toBe(11); expect(h.n).toBe(12);
  });
  it('trasig historik ger en ny omgång i stället för ett fel', () => {
    store['phantomstrike.dialogHistory'] = '{"bag":[99],"last":"x"}';
    expect(() => chooseDialog()).not.toThrow();
  });
  it('historik från tiden med nio par: de tre nya läggs in i den pågående omgången, inget upprepas och nästa omgång har alla tolv', () => {
    store['phantomstrike.dialogHistory'] = '{"bag":[3,7,1],"last":5}'; // tre kvar av en gammal omgång
    const played: number[] = [];
    for (let i = 0; i < 6; i++) { played.push(chooseDialog()); commitDialog(); }
    expect([...played].sort((a, c) => a - c)).toEqual([1, 3, 7, 9, 10, 11]); expect(played[0]).not.toBe(5);
    const next: number[] = []; for (let i = 0; i < 12; i++) { next.push(chooseDialog()); commitDialog(); }
    expect(new Set(next).size).toBe(12); expect(next[0]).not.toBe(played[5]);
    store['phantomstrike.dialogHistory'] = '{"bag":[],"last":5}'; // gammal historik med avslutad omgång: en vanlig ny omgång med tolv
    const fresh: number[] = []; for (let i = 0; i < 12; i++) { fresh.push(chooseDialog()); commitDialog(); }
    expect(new Set(fresh).size).toBe(12); expect(fresh[0]).not.toBe(5);
  });
});
