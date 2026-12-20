// Ljud, helt egna: syntetiseras med WebAudio, inga ljudfiler.
let ctx: AudioContext | null = null;
let master: GainNode;
let voiceBus: GainNode | undefined; // rösterna går förbi dovningen (muffler) men har samma huvudnivå som övriga ljud
let muffler: BiquadFilterNode | undefined;
const OPEN = 20000;

/** Dovar ljudet i slow motion: 0 = som vanligt, 1 = helt dovt. */
export function muffle(amount: number): void {
  if (muffler) muffler.frequency.value = OPEN * Math.pow(900 / OPEN, amount);
}
let noise: AudioBuffer;
let lastExplosion = 0;

/** Spelets AudioContext och huvudvolym (för röstmeddelanden i voice.ts); null innan ljudet låsts upp. */
export function audioOut(): { ctx: AudioContext; out: GainNode } | null { if (!ctx || !voiceBus) return null; voiceBus.gain.value = master.gain.value; return { ctx, out: voiceBus }; }

/** Måste anropas efter en användarhandling (tangent/tryck) enligt webbläsarens regler. */
export function initAudio(): void {
  if (ctx) { void ctx.resume(); return; }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  muffler = ctx.createBiquadFilter();
  muffler.type = 'lowpass';
  muffler.frequency.value = OPEN;
  master.connect(muffler).connect(ctx.destination);
  voiceBus = ctx.createGain(); voiceBus.gain.value = master.gain.value; voiceBus.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

/** Bossens laser: varning (stigande ton) eller själva strålen (djup och lång). */
/** Revan öppnas: ett djupt muller som stiger. */
export function playRift(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const [type, f0, f1, vol] of [['sawtooth', 32, 95, 0.2], ['sine', 48, 140, 0.25], ['triangle', 220, 900, 0.04]] as const) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + 3.4);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 2.6);
    g.gain.exponentialRampToValueAtTime(0.001, t + 3.6);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + 3.65);
  }
}

export function playBossBeam(fire: boolean): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = fire ? 'sawtooth' : 'square';
  const [f0, f1, len, vol] = fire ? [110, 70, 0.9, 0.16] : [500, 1200, 1.0, 0.05];
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + len + 0.01);
}

/** Kristall upplockad: en kort, ljus klang. */
export function playPickup(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(880, t);
  o.frequency.exponentialRampToValueAtTime(1760, t + 0.08);
  g.gain.setValueAtTime(0.08, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + 0.2);
}

/** Menyljud: ett kort klick vid navigering, ett högre vid val och ett lägre vid tillbaka. */
function menuBlip(f0: number, f1: number, vol: number, len: number): void {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.8);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
}
export function playMenuMove(): void { menuBlip(660, 880, 0.05, 0.07); }
export function playMenuSelect(): void { menuBlip(520, 1180, 0.08, 0.16); }
export function playMenuBack(): void { menuBlip(520, 330, 0.06, 0.12); }

/** Belönings- och kristallljud (fas B): korta, procedurella, med en spärr så att högst ett belöningsljud och en kristallklang klingar samtidigt. */
let lastRewardSfx = -9, lastCrystalSfx = -9;
function sfx(type: OscillatorType, f0: number, f1: number, at: number, len: number, vol: number): void {
  if (!ctx) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.85);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
}
/** Kristall absorberad: en ljus klang vars tonhöjd stiger med hur full POWER-mätaren är (ratio 0–1). */
export function playCrystal(ratio: number): void {
  if (!ctx || ctx.currentTime - lastCrystalSfx < 0.05) return; lastCrystalSfx = ctx.currentTime;
  const k = 1 + Math.max(0, Math.min(1, ratio)) * 0.5;
  sfx('triangle', 880 * k, 1760 * k, 0, 0.16, 0.07); sfx('sine', 1760 * k, 2640 * k, 0.02, 0.12, 0.035);
}
/** Perfect Cloak / Perfect Break Turn gav extra POWER: ett cyan klockspel i två toner. */
export function playPerfectPower(): void { sfx('sine', 1320, 1980, 0, 0.22, 0.06); sfx('sine', 1760, 2640, 0.07, 0.26, 0.05); }
/** Roulettens belöning (en klang per belöning, olika karaktär) eller 'overflow' (maxgräns: poängbonus). */
export function playRewardSfx(kind: 'weapon' | 'shield' | 'bomb' | 'life' | 'overflow'): void {
  if (!ctx || ctx.currentTime - lastRewardSfx < 0.15) return; lastRewardSfx = ctx.currentTime;
  if (kind === 'weapon') { sfx('sawtooth', 330, 400, 0, 0.12, 0.04); sfx('sawtooth', 415, 500, 0.07, 0.12, 0.04); sfx('sawtooth', 495, 990, 0.14, 0.22, 0.045); }
  else if (kind === 'shield') { sfx('sine', 988, 1568, 0, 0.4, 0.06); sfx('sine', 1318, 1976, 0.05, 0.4, 0.045); }
  else if (kind === 'bomb') { sfx('triangle', 150, 55, 0, 0.32, 0.12); sfx('sine', 1100, 900, 0.03, 0.18, 0.05); }
  else if (kind === 'life') { [523, 659, 784, 1047].forEach((f, i) => sfx('sine', f, f * 1.01, i * 0.08, 0.2, 0.06)); }
  else { sfx('sine', 440, 392, 0, 0.14, 0.05); sfx('sine', 330, 294, 0.1, 0.16, 0.045); }
}

/** Raptor WEAPON UP (testvariant, 9 skott/s): kortare, ljusare sinus-klick så att tätare eld inte blir ett brummande kluster. */
export function playShotUp(): void {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(1500 + Math.random() * 120, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.06);
  g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.08);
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

let lastEnemyShot = 0;
/** Fiendeskott: varje vapen har sin egen klang, så man hör vad som kommer. */
export function playEnemyShot(kind: 'klot' | 'mina' | 'lang' | 'drop' | 'laser' | 'boll' | 'spjut' | 'gift' | 'plasma'): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (t - lastEnemyShot < 0.05) return;
  lastEnemyShot = t;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const [type, f0, f1, len, vol] = {
    klot: ['sine', 700, 380, 0.12, 0.07],
    mina: ['triangle', 220, 90, 0.25, 0.09],
    lang: ['sawtooth', 1400, 260, 0.14, 0.04],
    drop: ['sine', 420, 160, 0.22, 0.07],
    laser: ['sawtooth', 2200, 240, 0.2, 0.05],
    boll: ['square', 520, 140, 0.35, 0.07],
    spjut: ['sawtooth', 3200, 130, 0.35, 0.09],
    gift: ['sawtooth', 380, 70, 0.45, 0.1],
    plasma: ['sine', 1100, 260, 0.5, 0.06], // tefatets plasmaspiral: ett klingande svep
  }[kind] as [OscillatorType, number, number, number, number];
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + len + 0.01);
}

/** Enforcers Heavy Plasma Bolt, laddning (0,8 s): en stigande, ihållande ton med lågt sub och ett öppnande filter, tydlig som varning. */
export function playEnforcerCharge(): void {
  if (!ctx) return;
  const t = ctx.currentTime, len = 0.8;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 6;
  f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(3400, t + len);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + len * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.04);
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(560, t + len);
  const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.setValueAtTime(48, t); sub.frequency.exponentialRampToValueAtTime(130, t + len);
  const sg = ctx.createGain(); sg.gain.value = 0.9;
  o.connect(f); f.connect(g); sub.connect(sg); sg.connect(g); g.connect(master);
  o.start(t); sub.start(t); o.stop(t + len + 0.06); sub.stop(t + len + 0.06);
}

/** Heavy Plasma Bolt, avfyring: en tung låg smäll, ett fallande vinande och ett kort ryck av brus-lik fyrkant. */
export function playEnforcerFire(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const mk = (type: OscillatorType, f0: number, f1: number, len: number, vol: number): void => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.01);
  };
  mk('sine', 170, 38, 0.4, 0.22);
  mk('sawtooth', 1300, 90, 0.32, 0.09);
  mk('square', 640, 120, 0.12, 0.05);
}

/** Interceptors förvarning (0,5 s): en ljus, stigande elektrisk surrning med ett par tickande klick, tydligt skild från Enforcers låga uppladdning. */
export function playInterceptorWarn(): void {
  if (!ctx) return;
  const t = ctx.currentTime, len = 0.5;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 5;
  f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(5200, t + len);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + len * 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.03);
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(2300, t + len);
  const am = ctx.createOscillator(), amg = ctx.createGain(); am.type = 'sine'; am.frequency.setValueAtTime(18, t); am.frequency.exponentialRampToValueAtTime(70, t + len); amg.gain.value = 0.5; // surrande pulsering som snabbas upp
  const mod = ctx.createGain(); mod.gain.value = 0.5; am.connect(amg); amg.connect(mod.gain);
  o.connect(f); f.connect(mod); mod.connect(g); g.connect(master);
  o.start(t); am.start(t); o.stop(t + len + 0.05); am.stop(t + len + 0.05);
}

/** Interceptors projektil (Rapid Plasma Burst): ett kort, ljust elektriskt "pew"; tre i följd blir en salva. */
export function playInterceptorShot(): void {
  if (!ctx) return;
  const t = ctx.currentTime, len = 0.1;
  const mk = (type: OscillatorType, f0: number, f1: number, vol: number): void => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.01);
  };
  mk('square', 2600, 520, 0.05);
  mk('sine', 3900, 1300, 0.07);
}

/** Ett energiskott som slår i pansar (Enforcer, Hunter) utan att bryta igenom: kort metallisk smäll med ring. */
export function playArmorHit(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.11, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.16); g.connect(master);
  for (const [f0, f1, type, len] of [[2100, 650, 'square', 0.06], [940, 880, 'triangle', 0.16], [310, 120, 'sine', 0.1]] as const) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); o.connect(g); o.start(t); o.stop(t + len + 0.02);
  }
}

/** Geminis förvarning (0,9 s): ett glasartat, stigande skimmer med ljusa övertoner och kristallklick. */
export function playGeminiCharge(): void {
  if (!ctx) return;
  const t = ctx.currentTime, len = 0.9;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + len * 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.04); g.connect(master);
  for (const [f0, f1, type] of [[1200, 3400, 'sine'], [1810, 5100, 'sine'], [2450, 6800, 'triangle']] as const) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); o.connect(g); o.start(t); o.stop(t + len + 0.05);
  }
  for (let i = 0; i < 4; i++) { // kristallklick som tätnar
    const tt = t + 0.25 + i * (0.2 - i * 0.035), o = ctx.createOscillator(), cg = ctx.createGain();
    o.type = 'square'; o.frequency.setValueAtTime(4200 + i * 500, tt); cg.gain.setValueAtTime(0.03, tt); cg.gain.exponentialRampToValueAtTime(0.0005, tt + 0.03);
    o.connect(cg).connect(master); o.start(tt); o.stop(tt + 0.04);
  }
}

/** Cryo Pulse, avfyring: ett kort, isigt "shing": två fallande toner och en ljus brusstöt. */
export function playCryoFire(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const mk = (type: OscillatorType, f0: number, f1: number, len: number, vol: number): void => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.01);
  };
  mk('sine', 5200, 1500, 0.28, 0.07); mk('triangle', 3100, 700, 0.3, 0.06); mk('square', 6400, 2400, 0.08, 0.03);
}

/** Cryo Pulse träffar skeppet: en glasartad knäpp och en kort fallande, kall svepning. */
export function playCryoHit(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const mk = (type: OscillatorType, f0: number, f1: number, len: number, vol: number): void => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.01);
  };
  mk('square', 3800, 900, 0.07, 0.07); mk('sine', 2200, 260, 0.45, 0.1); mk('sine', 90, 45, 0.3, 0.14);
}

/** Sandstormen drar in: ett vinande brus som stiger, ligger kvar och dör ut. */
export function playWind(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise; src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(250, t);
  f.frequency.linearRampToValueAtTime(800, t + 4);
  f.frequency.linearRampToValueAtTime(450, t + 9);
  f.frequency.linearRampToValueAtTime(200, t + 13);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 3);
  g.gain.setValueAtTime(0.3, t + 10);
  g.gain.exponentialRampToValueAtTime(0.001, t + 13);
  src.connect(f).connect(g).connect(master);
  src.start(t); src.stop(t + 13.1);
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

/** Hunters Predator Lance, laddning: en spänd, stigande vinande ton med darrande knaster (0,8 s). Annorlunda än Enforcers såg med sub och Geminis kristallklang. */
export function playHunterCharge(): void {
  if (!ctx) return;
  const t = ctx.currentTime, len = 0.8;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.075, t + len * 0.92); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.05);
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 7; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(3600, t + len);
  f.connect(g).connect(master);
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(1500, t + len);
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 17; lg.gain.value = 40; lfo.connect(lg).connect(o.frequency); // darrning
  o.connect(f); o.start(t); o.stop(t + len + 0.06); lfo.start(t); lfo.stop(t + len + 0.06);
  for (let i = 0; i < 6; i++) { // oregelbundna elektriska knaster som tätnar
    const tt = t + 0.12 + i * 0.1 - i * i * 0.006, c = ctx.createOscillator(), cg = ctx.createGain();
    c.type = 'square'; c.frequency.setValueAtTime(2600 + ((i * 937) % 1900), tt); cg.gain.setValueAtTime(0.022, tt); cg.gain.exponentialRampToValueAtTime(0.0005, tt + 0.022);
    c.connect(cg).connect(master); c.start(tt); c.stop(tt + 0.03);
  }
}

/** Hunters Predator Lance, avfyring: ett skarpt, torrt knäpp med ett kort fallande piskslag (inget dovt dunk som Enforcers, inget isigt som Geminis). */
export function playHunterFire(): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  const mk = (type: OscillatorType, f0: number, f1: number, len: number, vol: number): void => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.01);
  };
  mk('square', 3400, 420, 0.07, 0.05); mk('sawtooth', 1500, 160, 0.2, 0.05); mk('sine', 2300, 700, 0.3, 0.04);
}
