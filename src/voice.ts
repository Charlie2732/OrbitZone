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

// Aktiveringsljud för Phantoms tre förmågor (bara dev, &abilitysfx=1). Egna källor och egna gain-noder bredvid rösterna: de avbryter inte rösten och avbryts inte av den.
// Filerna avkodas tillsammans med rösterna (när ljudet låses upp i menyn), aldrig vid aktiveringen. Gain per fil är satt efter uppmätt upplevd nivå (starkaste 0,4 s):
// råfilerna ligger på RMS 0,36 (Hypershift), 0,26 (Stealth) och 0,44 (Overdrive) mot rösternas ca 0,17 efter normalisering. Originalfilerna är orörda.
export type AbilitySfx = 'hypershift' | 'stealth' | 'overdrive';
let sfxOn = false;
const sfxBuf: Partial<Record<AbilitySfx, AudioBuffer>> = {}, sfxGain: Partial<Record<AbilitySfx, GainNode>> = {}, sfxSrc: Partial<Record<AbilitySfx, AudioBufferSourceNode>> = {};
const sfxDef = (id: AbilitySfx): { file: string; gain: number } => id === 'hypershift' ? { file: 'hypershift_activation_sfx.mp3', gain: 1 } : id === 'stealth' ? { file: 'stealth_activation_sfx.mp3', gain: 0.48 } : { file: 'overdrive_activation_sfx.mp3', gain: 1 };
// Hypershift och Overdrive är bastunga (48 % resp. 36 % av nivån över 300 Hz) och hördes inte på små högtalare. De bearbetas EN gång vid förladdningen (aldrig under spel):
// basen sänks något, mellanregistret lyfts, en mjuk begränsare håller toppen under taket, och sist sänks ljudet lokalt där den egna aktiveringsrösten har sina toppar,
// så att röst + ljud inte klipper. Originalfilerna och rösterna är orörda; vid uppspelning är det en vanlig buffert genom en gain-nod.
const SFX_EQ: Record<'hypershift' | 'overdrive', { low: number; f: number; mid: number; pre: number; cap: number }> = { hypershift: { low: -4, f: 1200, mid: 10, pre: 1.2, cap: 0.35 }, overdrive: { low: -8, f: 900, mid: 15, pre: 1.5, cap: 0.3 } };
const SFX_HEADROOM = 0.95, SFX_BLOCK = 256;
/** Bearbetar ett aktiveringsljud (förladdning). voice/voiceGain = den röst som startar samtidigt och dess uppspelningsnivå. */
export async function processAbilitySfx(id: 'hypershift' | 'overdrive', raw: AudioBuffer, voice?: AudioBuffer, voiceGain = 1): Promise<AudioBuffer> {
  const p = SFX_EQ[id], ctx = new OfflineAudioContext(raw.numberOfChannels, raw.length, raw.sampleRate);
  const src = ctx.createBufferSource(); src.buffer = raw;
  const lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 120; lo.gain.value = p.low;
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = p.f; mid.Q.value = 0.8; mid.gain.value = p.mid;
  const g = ctx.createGain(); g.gain.value = p.pre * 0.25; // kurvan nedan täcker ±4
  const w = ctx.createWaveShaper(), c = new Float32Array(2049); for (let i = 0; i < 2049; i++) c[i] = p.cap * Math.tanh(((i - 1024) / 1024 * 4) / p.cap); w.curve = c; w.oversample = '2x';
  src.connect(lo); lo.connect(mid); mid.connect(g); g.connect(w); w.connect(ctx.destination); src.start(0);
  const out = await ctx.startRendering();
  if (!voice) return out;
  const n = out.length, nb = Math.ceil(n / SFX_BLOCK), vMax = new Float32Array(nb), sMax = new Float32Array(nb), gain = new Float32Array(nb);
  for (let ch = 0; ch < voice.numberOfChannels; ch++) { const d = voice.getChannelData(ch), m = Math.min(n, d.length); for (let i = 0; i < m; i++) { const v = Math.abs(d[i]) * voiceGain, b = (i / SFX_BLOCK) | 0; if (v > vMax[b]) vMax[b] = v; } }
  for (let ch = 0; ch < out.numberOfChannels; ch++) { const d = out.getChannelData(ch); for (let i = 0; i < n; i++) { const v = Math.abs(d[i]), b = (i / SFX_BLOCK) | 0; if (v > sMax[b]) sMax[b] = v; } }
  for (let b = 0; b < nb; b++) { let v = 0, x = 1e-6; for (let k = Math.max(0, b - 1); k <= Math.min(nb - 1, b + 1); k++) { if (vMax[k] > v) v = vMax[k]; if (sMax[k] > x) x = sMax[k]; } gain[b] = Math.min(1, Math.max(0, SFX_HEADROOM - v) / x); }
  for (let ch = 0; ch < out.numberOfChannels; ch++) { const d = out.getChannelData(ch); for (let i = 0; i < n; i++) { const t = i / SFX_BLOCK - 0.5, b0 = Math.max(0, Math.min(nb - 1, Math.floor(t))), b1 = Math.min(nb - 1, b0 + 1), f = Math.max(0, Math.min(1, t - b0)); d[i] *= Math.min(gain[b0], gain[b1], gain[b0] + (gain[b1] - gain[b0]) * f); } }
  return out;
}
/** Slår på aktiveringsljuden (anropas före förladdningen). */
export function enableAbilitySfx(): void { if (import.meta.env.DEV) sfxOn = true; }
/** Spelar en förmågas aktiveringsljud direkt (ljudklockans nu). Ett ljud per förmåga åt gången: en ny aktivering ersätter det som ev. klingar ut. */
export function playAbilitySfx(id: AbilitySfx): void {
  if (!import.meta.env.DEV || !sfxOn) return;
  const a = audioOut(), buf = sfxBuf[id];
  if (!a || !buf) return;
  let g = sfxGain[id];
  if (!g) { g = a.ctx.createGain(); g.gain.value = sfxDef(id).gain; g.connect(a.out); sfxGain[id] = g; }
  const old = sfxSrc[id];
  if (old) { old.onended = null; try { old.stop(); } catch { /* redan slut */ } old.disconnect(); }
  const src = a.ctx.createBufferSource();
  src.buffer = buf; src.connect(g);
  src.onended = () => { src.disconnect(); if (sfxSrc[id] === src) sfxSrc[id] = undefined; };
  sfxSrc[id] = src;
  src.start();
}
function stopAbilitySfx(): void { for (const id of ['hypershift', 'stealth', 'overdrive'] as const) { const s = sfxSrc[id]; if (s) { s.onended = null; try { s.stop(); } catch { /* redan slut */ } s.disconnect(); sfxSrc[id] = undefined; } } }

/** Hämtar och avkodar rösterna (en gång). Anropas efter att ljudet låsts upp; blockerar aldrig spelet. */
export function preloadVoice(): void {
  const a = audioOut();
  if (started || !a) return;
  started = true;
  fetch(`${import.meta.env.BASE_URL}voice/${ENGINE_FILE}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((b) => a.ctx.decodeAudioData(b)).then((buf) => { engineBuf = buf; }).catch(() => { /* saknas ljudet: spelet fortsätter utan det */ });
  if (import.meta.env.DEV && sfxOn) for (const id of ['hypershift', 'stealth', 'overdrive'] as const) fetch(`${import.meta.env.BASE_URL}voice/${sfxDef(id).file}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((b) => a.ctx.decodeAudioData(b)).then(async (buf) => { if (id === 'stealth') { sfxBuf[id] = buf; return; } const vb = await fetch(`${import.meta.env.BASE_URL}voice/${DEF[id].file}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((b) => a.ctx.decodeAudioData(b)).catch(() => undefined); sfxBuf[id] = await processAbilitySfx(id, buf, vb, vb ? loudness(vb) * Math.max(1, TUNING.voiceVolume) : 1); }).catch(() => { /* saknas ljudet: spelet fortsätter utan det */ });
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
  if (import.meta.env.DEV && sfxOn) stopAbilitySfx();
  pending = null;
  if (!current) return;
  cut();
  duckMusic(false); // musiken återgår mjukt även om rösten avbryts
}
