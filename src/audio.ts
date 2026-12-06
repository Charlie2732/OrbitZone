// Ljud, helt egna: syntetiseras med WebAudio, inga ljudfiler.
let ctx: AudioContext | null = null;
let master: GainNode;
let noise: AudioBuffer;
let lastExplosion = 0;

/** Måste anropas efter en användarhandling (tangent/tryck) enligt webbläsarens regler. */
export function initAudio(): void {
  if (ctx) { void ctx.resume(); return; }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

export function playShot(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.setValueAtTime(1100 + Math.random() * 100, t);
  o.frequency.exponentialRampToValueAtTime(180, t + 0.09);
  g.gain.setValueAtTime(0.07, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + 0.11);
}

export function playExplosion(big = false): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (t - lastExplosion < 0.03) return; // kedjor av explosioner ska inte bli ett brus-matta
  lastExplosion = t;
  const len = big ? 0.9 : 0.5;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(big ? 2500 : 1800, t);
  f.frequency.exponentialRampToValueAtTime(120, t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(big ? 0.5 : 0.3, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5, len);
  const o = ctx.createOscillator();
  const og = ctx.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(35, t + len * 0.7);
  og.gain.setValueAtTime(0.35, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + len * 0.7);
  o.connect(og).connect(master);
  o.start(t); o.stop(t + len);
}
