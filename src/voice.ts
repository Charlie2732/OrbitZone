// Phantoms röstmeddelanden (Tactical AI). Filerna ligger i public/voice/ och avkodas en gång när ljudet har låsts upp (första tryck/tangent,
// alltså i menyn och inte i strid). Uppspelning återanvänder spelets AudioContext (audio.ts): ingen ny laddning eller avkodning per uppspelning.
// Regler: ett meddelande åt gången. Ett nytt meddelande avbryter det som spelas bara om det har högre prioritet; annars kastas det (ingen kö, så inget
// kommer för sent). Undantag: `wait` (bara mission complete) väntar på att ett meddelande av samma nivå (Target neutralized) ska ta slut, högst 4 s.
// Samma meddelande får inte upprepas inom sin spärrtid. stopVoice() rensar allt vid död, banbyte och PLAY AGAIN.
import { audioOut } from './audio';
import { duckMusic } from './music';
import { TUNING } from './tuning';

export type VoiceId =
  | 'online' | 'overdrive' | 'stealth' // steg 1
  | 'perfect' | 'overdriveReady' | 'stealthOff' | 'stealthReady' | 'shockwave' | 'firepower' | 'shieldOn' | 'shieldDown'
  | 'hostiles' | 'heavy' | 'threat' | 'lastLife' | 'neutralized' | 'complete' | 'failed';

// pri: 0 introduktion, 1 vanligt statusmeddelande, 2 lyckad förmågeaktivering, 3 Perfect Cloak, 4 kritiskt. gap = minsta tid (s) mellan två uppspelningar av samma meddelande.
const DEF: Record<VoiceId, { file: string; pri: number; gap: number; wait?: boolean }> = {
  online: { file: 'phantom_online.mp3', pri: 0, gap: 0 },
  overdrive: { file: 'overdrive_activated.mp3', pri: 2, gap: 0 },
  stealth: { file: 'stealth_engaged.mp3', pri: 2, gap: 0 },
  perfect: { file: 'perfect_stealth.mp3', pri: 3, gap: 0 },
  shockwave: { file: 'shock_wave_deployed.mp3', pri: 2, gap: 2 },
  overdriveReady: { file: 'overdrive_ready.mp3', pri: 1, gap: 6 },
  stealthOff: { file: 'stealth_disengaged.mp3', pri: 1, gap: 6 },
  stealthReady: { file: 'stealth_ready.mp3', pri: 1, gap: 6, wait: true }, // kommer ofta medan Stealth disengaged ännu talar: väntar på den
  firepower: { file: 'firepower_enhanced.mp3', pri: 1, gap: 6 },
  shieldOn: { file: 'shield_online.mp3', pri: 1, gap: 6 },
  hostiles: { file: 'hostiles_incoming.mp3', pri: 1, gap: 20 },
  shieldDown: { file: 'shield_down.mp3', pri: 4, gap: 3 },
  heavy: { file: 'heavy_wave_incoming.mp3', pri: 4, gap: 20 },
  threat: { file: 'high_threat_detected.mp3', pri: 4, gap: 20 },
  lastLife: { file: 'final_life.mp3', pri: 4, gap: 10 },
  neutralized: { file: 'target_neutralized.mp3', pri: 4, gap: 10 },
  complete: { file: 'mission_complete.mp3', pri: 4, gap: 10, wait: true },
  failed: { file: 'mission_failed.mp3', pri: 4, gap: 10 },
};
const IDS = Object.keys(DEF) as VoiceId[];
const buffers: Partial<Record<VoiceId, AudioBuffer>> = {};
const norm: Partial<Record<VoiceId, number>> = {}; // jämn upplevd nivå: gain per fil, mätt en gång vid avkodning (RMS-mål, topp aldrig över PEAK)
const lastAt: Partial<Record<VoiceId, number>> = {};
const TARGET_RMS = 0.16, PEAK = 0.9, MAX_GAIN = 4, WAIT_MAX = 4;
let vg: GainNode | null = null; // en enda gain-nod som återanvänds vid varje uppspelning

function loudness(buf: AudioBuffer): number {
  let sum = 0, peak = 0, n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = d[i]; sum += v * v; if (v > peak) peak = v; else if (-v > peak) peak = -v; } n += d.length; }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return rms > 1e-4 && peak > 1e-4 ? Math.min(TARGET_RMS / rms, PEAK / peak, MAX_GAIN) : 1;
}
let started = false;
let current: AudioBufferSourceNode | null = null;
let curPri = 0;
let pending: { id: VoiceId; until: number } | null = null;

/** Hämtar och avkodar rösterna (en gång). Anropas efter att ljudet låsts upp; blockerar aldrig spelet. */
export function preloadVoice(): void {
  const a = audioOut();
  if (started || !a) return;
  started = true;
  for (const id of IDS) {
    fetch(`${import.meta.env.BASE_URL}voice/${DEF[id].file}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => a.ctx.decodeAudioData(b))
      .then((buf) => { buffers[id] = buf; norm[id] = loudness(buf); })
      .catch(() => { /* saknas rösten: spelet fortsätter utan den */ });
  }
}

function cut(): void { // avbryter utan att släppa musikdämpningen (nästa meddelande tar över direkt)
  const s = current;
  if (!s) return;
  current = null;
  s.onended = null;
  try { s.stop(); } catch { /* redan slut */ }
  s.disconnect();
}

/** Spelar ett meddelande enligt prioritetsreglerna. Returnerar om det startade. */
export function playVoice(id: VoiceId): boolean {
  const a = audioOut(), buf = buffers[id], d = DEF[id];
  if (!a || !buf || TUNING.voiceVolume <= 0) return false; // VOICE av: ingen röst och ingen dämpning
  const now = a.ctx.currentTime;
  if (now - (lastAt[id] ?? -999) < d.gap) return false; // inget tjat
  if (current) {
    if (d.pri > curPri) cut();
    else { if (d.wait && d.pri === curPri) pending = { id, until: now + WAIT_MAX }; return false; }
  }
  if (!vg) { vg = a.ctx.createGain(); vg.connect(a.out); }
  vg.gain.value = (norm[id] ?? 1) * TUNING.voiceVolume;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  src.connect(vg);
  duckMusic(true);
  src.onended = () => {
    src.disconnect();
    if (current !== src) return;
    current = null;
    const p = pending; pending = null;
    if (p && audioOut()!.ctx.currentTime <= p.until && playVoice(p.id)) return; // väntande mission complete: direkt efter Target neutralized
    duckMusic(false);
  };
  current = src; curPri = d.pri; lastAt[id] = now;
  src.start();
  return true;
}

/** Avbryter pågående och väntande meddelande (död, Game Over, banbyte, PLAY AGAIN). */
export function stopVoice(): void {
  pending = null;
  if (!current) return;
  cut();
  duckMusic(false); // musiken återgår mjukt även om rösten avbryts
}
