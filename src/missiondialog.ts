// Uppdragsintrots dialogpar (bana 1): tolv kompletta par (Command + Phantom hör ihop och blandas aldrig). Slumpningen går i omgångar: alla tolv spelas innan en ny omgång börjar, samma par kommer aldrig två gånger i rad,
// och historiken sparas mellan spelstarter (localStorage). Valet görs vid laddning (så rätt par kan förladdas) men historiken uppdateras först när sekvensen faktiskt startar (commitDialog).
// Dev: &dialog=1..12 väljer ett par manuellt och rör aldrig historiken.
export interface DialogPair { name: string; command: string; ack: string }
export const PAIRS: readonly DialogPair[] = [
  { name: 'Original', command: 'command_engage.mp3', ack: 'phantom_combat_ready.mp3' },
  { name: 'Full Combat', command: 'command_full_combat.mp3', ack: 'phantom_ready_to_unleash.mp3' },
  { name: 'Termination Protocol', command: 'command_eliminate_hostiles.mp3', ack: 'phantom_termination_protocol.mp3' },
  { name: 'Multiple Hostiles', command: 'command_multiple_hostile_contacts.mp3', ack: 'phantom_lets_rock.mp3' },
  { name: 'Mission Protocol', command: 'command_mission_protocol.mp3', ack: 'phantom_protocol_activated.mp3' },
  { name: 'Hostile Sector', command: 'command_hostile_sector.mp3', ack: 'phantom_not_for_long.mp3' },
  { name: 'Hostile Signatures', command: 'command_hostile_signatures.mp3', ack: 'phantom_switching_combat_mode.mp3' },
  { name: 'Proceed Mission', command: 'command_proceed_mission.mp3', ack: 'phantom_initiating_combat.mp3' },
  { name: 'Permission to Engage', command: 'command_permission_to_engage.mp3', ack: 'phantom_weapons_ready.mp3' },
  { name: 'Unusual Movement', command: 'command_unusual_movement.mp3', ack: 'phantom_moving_to_investigate.mp3' },
  { name: 'Unknown Contact', command: 'command_unknown_contact.mp3', ack: 'phantom_approaching_contact.mp3' },
  { name: 'Higher Altitude', command: 'command_higher_altitude.mp3', ack: 'phantom_heading_up.mp3' },
];
const KEY = 'phantomstrike.dialogHistory';
interface History { bag: number[]; last: number; n?: number } // n = antal par när omgången sparades (saknas i historik från tiden med nio par)
const OLD_N = 9;

function load(): History {
  try {
    const h = JSON.parse(localStorage.getItem(KEY) ?? 'null') as History | null;
    if (h && Array.isArray(h.bag) && h.bag.every((i) => Number.isInteger(i) && i >= 0 && i < PAIRS.length) && Number.isInteger(h.last)) {
      // Historik sparad med färre par: de nya paren läggs in på slumpade platser i den pågående omgången (finns något kvar av den), så att de kommer med direkt och ingenting upprepas.
      const n = Number.isInteger(h.n) ? (h.n as number) : OLD_N, bag = [...new Set(h.bag)];
      if (n < PAIRS.length && bag.length > 0) for (let i = n; i < PAIRS.length; i++) if (!bag.includes(i)) bag.splice(Math.floor(Math.random() * (bag.length + 1)), 0, i);
      return { bag, last: h.last };
    }
  } catch { /* ingen eller trasig historik: börja om */ }
  return { bag: [], last: -1 };
}
function save(h: History): void { try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { /* sparas inte: slumpen fungerar ändå */ } }

/** Ny omgång: alla par i slumpad ordning, och aldrig samma som det senast spelade först. */
export function newBag(last: number, rnd: () => number = Math.random): number[] {
  const b = PAIRS.map((_, i) => i);
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  if (b[0] === last) { const j = 1 + Math.floor(rnd() * (b.length - 1)); [b[0], b[j]] = [b[j], b[0]]; }
  return b;
}

let pending: { hist: History; index: number } | null = null; // vald men ännu inte spelad
let manual = false;

/** Väljer paret för den här sidladdningen (rör inte historiken). manualIndex 1..12 = dev-val. */
export function chooseDialog(manualIndex = 0): number {
  if (manualIndex >= 1 && manualIndex <= PAIRS.length) { manual = true; pending = null; return manualIndex - 1; }
  manual = false;
  const h = load();
  if (h.bag.length === 0) h.bag = newBag(h.last);
  pending = { hist: h, index: h.bag[0] };
  return pending.index;
}
/** Sekvensen startar: paret räknas som spelat (bara för slumpade par). */
export function commitDialog(): void {
  if (manual || !pending) return;
  save({ bag: pending.hist.bag.slice(1), last: pending.index, n: PAIRS.length });
  pending = null;
}
