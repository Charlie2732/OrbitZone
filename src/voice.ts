// Phantoms röstmeddelanden (Tactical AI, steg 1). Filerna ligger i public/voice/ och avkodas en gång när ljudet har låsts upp (första tryck/tangent,
// alltså i menyn och inte i strid). Uppspelning återanvänder spelets AudioContext och huvudvolym (audio.ts): ingen ny laddning eller avkodning per uppspelning.
// Regler: ett meddelande åt gången; ett nytt försök medan ett spelas kastas (ingen kö, så inget kommer för sent); stopVoice() rensar vid död, banbyte och PLAY AGAIN.
import { audioOut } from './audio';
import { duckMusic } from './music';
import { TUNING } from './tuning';

export type VoiceId = 'online' | 'overdrive' | 'stealth';
const FILES: Record<VoiceId, string> = { online: 'phantom_online.mp3', overdrive: 'overdrive_activated.mp3', stealth: 'stealth_engaged.mp3' };
const buffers: Partial<Record<VoiceId, AudioBuffer>> = {};
const norm: Partial<Record<VoiceId, number>> = {}; // jämn upplevd nivå: gain per fil, mätt en gång vid avkodning (RMS-mål, topp aldrig över PEAK)
const TARGET_RMS = 0.16, PEAK = 0.9, MAX_GAIN = 4;
let vg: GainNode | null = null; // en enda gain-nod som återanvänds vid varje uppspelning

function loudness(buf: AudioBuffer): number {
  let sum = 0, peak = 0, n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = d[i]; sum += v * v; if (v > peak) peak = v; else if (-v > peak) peak = -v; } n += d.length; }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return rms > 1e-4 && peak > 1e-4 ? Math.min(TARGET_RMS / rms, PEAK / peak, MAX_GAIN) : 1;
}
let started = false;
let current: AudioBufferSourceNode | null = null;

/** Hämtar och avkodar rösterna (en gång). Anropas efter att ljudet låsts upp; blockerar aldrig spelet. */
export function preloadVoice(): void {
  const a = audioOut();
  if (started || !a) return;
  started = true;
  for (const id of Object.keys(FILES) as VoiceId[]) {
    fetch(`${import.meta.env.BASE_URL}voice/${FILES[id]}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => a.ctx.decodeAudioData(b))
      .then((buf) => { buffers[id] = buf; norm[id] = loudness(buf); })
      .catch(() => { /* saknas rösten: spelet fortsätter utan den */ });
  }
}

/** Spelar ett meddelande om inget annat spelas. Returnerar om det startade. */
export function playVoice(id: VoiceId): boolean {
  const a = audioOut(), buf = buffers[id];
  if (!a || !buf || current || TUNING.voiceVolume <= 0) return false; // VOICE av: ingen röst och ingen dämpning
  if (!vg) { vg = a.ctx.createGain(); vg.connect(a.out); }
  vg.gain.value = (norm[id] ?? 1) * TUNING.voiceVolume;
  const src = a.ctx.createBufferSource();
  src.buffer = buf;
  src.connect(vg);
  duckMusic(true);
  src.onended = () => { if (current === src) { current = null; duckMusic(false); } src.disconnect(); };
  current = src;
  src.start();
  return true;
}

/** Avbryter pågående meddelande (död, Game Over, banbyte, PLAY AGAIN). */
export function stopVoice(): void {
  const s = current;
  if (!s) return;
  current = null;
  duckMusic(false); // musiken återgår mjukt även om rösten avbryts
  s.onended = null;
  try { s.stop(); } catch { /* redan slut */ }
  s.disconnect();
}
