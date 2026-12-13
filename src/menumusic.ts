// Menymusik: public/musik/meny.mp3 spelas på startsidan och i skeppsvalet. Filen är klippt för att loopa, så den spelas med Web Audio
// (AudioBufferSourceNode med loop = true), vilket ger ingen paus i skarven (en <audio>-tagg har ofta ett litet glapp). Tonas ut på en sekund när banan startar.
// Webbläsare kräver en tangent eller ett tryck innan ljud får spela: musiken startar då vid första trycket.
import { TUNING } from './tuning';

const FADE_IN = 1.0, FADE_OUT = 1.0; // sekunder
let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
let src: AudioBufferSourceNode | null = null;
let buffer: AudioBuffer | null = null;
let loading = false;
let wantPlay = false; // startMenuMusic har anropats (eller ska startas så fort filen är klar)
let stopped = false; // banan har startat: menymusiken ska aldrig starta igen

function context(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  document.addEventListener('visibilitychange', () => {
    if (!ctx || stopped) return;
    if (document.hidden) void ctx.suspend(); else void ctx.resume();
  });
  return ctx;
}

/** Börjar hämta och avkoda filen (3,3 MB), men spelar inte än. Anropas direkt vid start. */
export function preloadMenuMusic(): void {
  if (loading || buffer || stopped) return;
  const c = context();
  if (!c) return;
  loading = true;
  fetch(`${import.meta.env.BASE_URL}musik/meny.mp3`)
    .then((r) => r.arrayBuffer())
    .then((data) => c.decodeAudioData(data))
    .then((b) => { buffer = b; loading = false; if (wantPlay) begin(); })
    .catch(() => { loading = false; /* filen saknas eller går inte att avkoda: ingen menymusik */ });
}

function begin(): void {
  if (!ctx || !gain || !buffer || src || stopped) return;
  void ctx.resume();
  src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true; // sömlös loop: ingen glapp i skarven
  src.connect(gain);
  src.start();
  const t = ctx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(TUNING.musicVolume, t + FADE_IN);
}

/** Tangent eller tryck (även under studiobilden): låser upp ljudet, så att musiken kan börja själv när startsidan kommer. Spelar inget. */
export function unlockMenuMusic(): void {
  if (ctx && !stopped) void ctx.resume();
}

/** Startar menymusiken (när startsidan kommer, eller vid första tangent eller tryck om webbläsaren väntar på det). Gör inget om den redan spelar eller om banan har startat. */
export function startMenuMusic(): void {
  if (stopped) return;
  wantPlay = true;
  preloadMenuMusic();
  if (ctx) void ctx.resume();
  begin();
}

/** Tonar ut på en sekund och stoppar. Anropas när banan startar, så att banmusiken tar över. Går att anropa varje bildruta. */
export function stopMenuMusic(): void {
  if (stopped) return;
  stopped = true;
  wantPlay = false;
  if (!ctx || !gain || !src) { void ctx?.close(); ctx = null; return; }
  const c = ctx, s = src, t = c.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setValueAtTime(gain.gain.value, t);
  gain.gain.linearRampToValueAtTime(0, t + FADE_OUT);
  s.stop(t + FADE_OUT + 0.05);
  s.onended = () => { void c.close(); };
  src = null; ctx = null; gain = null;
}
