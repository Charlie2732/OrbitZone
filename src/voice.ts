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
  | 'squelch' | 'command' | 'ack' | 'command0' | 'ack0' // uppdragsintrot (bana 1, första starten)
  | 'hostiles' | 'heavy' | 'threat' | 'lastLife' | 'neutralized' | 'complete' | 'failed'
  | 'secured' | 'nextOp'
  | 'hypershift' | 'hypershiftOff' | 'hypershiftReady'; // Mission Debrief (bana 1): Phantoms alternativa segerreplik och Commands svar

// pri: 0 introduktion, 1 vanligt statusmeddelande, 2 lyckad förmågeaktivering, 3 Perfect Cloak, 4 kritiskt. gap = minsta tid (s) mellan två uppspelningar av samma meddelande.
const DEF: Record<VoiceId, { file: string; pri: number; gap: number; wait?: boolean }> = {
  online: { file: 'phantom_online.mp3', pri: 0, gap: 0 },
  squelch: { file: 'radio_squelch.mp3', pri: 5, gap: 0 },
  command: { file: 'command_engage.mp3', pri: 5, gap: 0 }, // paret byts av setDialogFiles (missiondialog.ts)
  ack: { file: 'phantom_combat_ready.mp3', pri: 5, gap: 0 },
  command0: { file: 'command_engage.mp3', pri: 5, gap: 0 }, // originalparet: reserv om det valda paret inte kan laddas
  ack0: { file: 'phantom_combat_ready.mp3', pri: 5, gap: 0 },
  overdrive: { file: 'overdrive_activated.mp3', pri: 2, gap: 0 },
  stealth: { file: 'stealth_going_dark.mp3', pri: 2, gap: 0 }, // "Stealth engaged. Going dark." (3,2 s; originalet stealth_engaged.mp3 ligger kvar som reserv)
  perfect: { file: 'perfect_stealth.mp3', pri: 3, gap: 0 },
  shockwave: { file: 'shock_wave_deployed.mp3', pri: 2, gap: 2 },
  overdriveReady: { file: 'overdrive_ready.mp3', pri: 1, gap: 6 },
  stealthOff: { file: 'stealth_deactivated.mp3', pri: 1, gap: 6 }, // 1,7 s; originalet stealth_disengaged.mp3 ligger kvar som reserv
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
  secured: { file: 'phantom_sector_secured.mp3', pri: 4, gap: 10 },
  nextOp: { file: 'command_next_operation_sahara_storm.mp3', pri: 4, gap: 10 },
  hypershift: { file: 'hypershift_activated.mp3', pri: 2, gap: 0 }, // HYPERSHIFT (steg 1: bara presentationsprovet &hypershift=1 spelar dem)
  hypershiftOff: { file: 'hypershift_deactivated.mp3', pri: 1, gap: 6 },
  hypershiftReady: { file: 'hypershift_ready.mp3', pri: 1, gap: 6, wait: true },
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

// Skeppets ankomstljud (uppdragsintrot). Filen är 10 s med en lång, nästan tyst inledning (under -30 dB de första 4 s); effekten och inbromsningen ligger vid 5,0-8,5 s. Den klipps vid uppspelning (start vid ENGINE_FROM, originalfilen orörd) och tonas ut efter skeppets verkliga rörelse (Ship.arrive).
const ENGINE_FILE = 'phantom_engine_arrival.mp3', ENGINE_FROM = 5.1, ENGINE_LEVEL = 0.9, ENGINE_FADE_IN = 0.12;
let engineBuf: AudioBuffer | null = null;
export interface ArrivalSound { fade(seconds: number): void; stop(): void }
/** Startar ankomstljudet (klippt inledning, snabb inton mot klick). Returnerar null om det saknas, är avstängt eller blockerat: spelet går vidare utan det. */
export function startArrivalSound(): ArrivalSound | null {
  const a = audioOut();
  if (!a || !engineBuf || TUNING.voiceVolume <= 0) return null;
  const g = a.ctx.createGain(), s = a.ctx.createBufferSource(), t = a.ctx.currentTime, lvl = ENGINE_LEVEL * Math.min(1, TUNING.voiceVolume);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + ENGINE_FADE_IN);
  s.buffer = engineBuf; s.connect(g); g.connect(a.out);
  let done = false;
  const end = (): void => { if (done) return; done = true; try { s.stop(); } catch { /* redan slut */ } s.disconnect(); g.disconnect(); };
  s.onended = end;
  s.start(t, ENGINE_FROM);
  return {
    fade(seconds: number): void { if (done) return; const n = a.ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + Math.max(0.03, seconds)); setTimeout(end, Math.max(0.03, seconds) * 1000 + 60); },
    stop: end,
  };
}

/** Väljer dialogparets filer före förladdningen. Är det originalparet laddas inga extra kopior (reserven är då samma ljud). */
export function setDialogFiles(command: string, ack: string): void { DEF.command.file = command; DEF.ack.file = ack; skipReserve = command === DEF.command0.file && ack === DEF.ack0.file; }
let skipReserve = false;
export const hasVoice = (id: VoiceId): boolean => !!buffers[id];
export const voiceDuration = (id: VoiceId): number => buffers[id]?.duration ?? 0;

/** Hämtar och avkodar rösterna (en gång). Anropas efter att ljudet låsts upp; blockerar aldrig spelet. */
export function preloadVoice(): void {
  const a = audioOut();
  if (started || !a) return;
  started = true;
  fetch(`${import.meta.env.BASE_URL}voice/${ENGINE_FILE}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((b) => a.ctx.decodeAudioData(b)).then((buf) => { engineBuf = buf; }).catch(() => { /* saknas ljudet: spelet fortsätter utan det */ });
  for (const id of IDS) {
    if (skipReserve && (id === 'command0' || id === 'ack0')) continue;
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

/** Spelar ett uppdragsintro-klipp och anropar done EN gång när det faktiskt har spelat klart (ljudets egen slut-händelse). Saknas filen, är ljudet av eller blockerat, eller uteblir slutet, anropas done ändå (kort väntan resp. filens längd + 1,5 s), så spelet aldrig fastnar. */
export function playClip(id: VoiceId, done: () => void): void {
  let fired = false;
  const fin = (): void => { if (fired) return; fired = true; done(); };
  const buf = buffers[id];
  if (!playVoice(id) || !current || !buf) { setTimeout(fin, 250); return; }
  const s = current, prev = s.onended;
  s.onended = (e) => { prev?.call(s, e); fin(); };
  setTimeout(fin, (buf.duration + 1.5) * 1000);
}

/** Avbryter pågående och väntande meddelande (död, Game Over, banbyte, PLAY AGAIN). */
export function stopVoice(): void {
  pending = null;
  if (!current) return;
  cut();
  duckMusic(false); // musiken återgår mjukt även om rösten avbryts
}
