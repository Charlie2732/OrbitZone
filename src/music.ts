// Banans musik: en färdig låt (public/musik/) som spelas i loop.
// Filen (7,7 MB) börjar laddas direkt när sidan öppnas, under studiobilden, så den är klar när spelet börjar.
// Webbläsare kräver ofta en tangent eller ett tryck innan ljud får spela: då startar musiken vid första trycket.
import { TUNING } from './tuning';

const SONGS = ['the-final-frontier.mp3', 'Bana 2.mp3', 'bana3.mp3', 'bana4.mp3']; // bana 1, bana 2, bana 3, bana 4
const url = (level: number): string => `${import.meta.env.BASE_URL}musik/${encodeURIComponent(SONGS[Math.min(level, SONGS.length) - 1])}`;
let song = 1;
let track: HTMLAudioElement | null = null;
let playing = false;
let muted = false;
let wired = false;

/** Skapar ljudet och börjar ladda filen, men spelar inte än. Anropas en gång direkt vid start. */
export function preloadMusic(): void {
  if (track) return;
  track = new Audio(url(song));
  track.loop = true;
  track.preload = 'auto';
  track.volume = 0;
  track.load();
}

/** Startar musiken. Blockerar webbläsaren det anropas den igen vid nästa tangent eller tryck. */
export function startMusic(): void {
  if (playing) return;
  preloadMusic();
  void track!.play().then(() => { playing = true; }).catch(() => { /* blockerad: försök igen vid nästa tryck */ });
  if (wired) return;
  wired = true;
  setInterval(() => {
    if (!track || !playing) return;
    const target = muted ? 0 : TUNING.musicVolume;
    const step = Math.max(0.01, TUNING.musicVolume) / 20; // 20 steg à 50 ms: låten tonas in på en sekund
    track.volume = target > track.volume ? Math.min(target, track.volume + step) : Math.max(target, track.volume - step);
  }, 50);
  document.addEventListener('visibilitychange', () => {
    if (!track || !playing) return;
    if (document.hidden) track.pause(); else void track.play();
  });
}

/** Byter till banans låt. Spelar musiken redan fortsätter den med den nya. */
export function setMusicLevel(level: number): void {
  if (level === song) return;
  song = level;
  if (!track) return;
  track.volume = 0; // den nya låten tonas också in
  track.src = url(song);
  if (playing) void track.play().catch(() => { playing = false; });
}

/** PLAY AGAIN: banans låt börjar om från början och tonas in som vid ordinarie banstart. Samma ljudelement (inga nya instanser), volym och mute styrs som förut. */
export function restartMusic(): void {
  if (!track) { startMusic(); return; }
  track.volume = 0; // tonas in igen av det befintliga intervallet
  track.currentTime = 0;
  if (playing) void track.play().catch(() => { playing = false; });
  else startMusic();
}

/** M: musik av/på. */
export function toggleMusic(): void { muted = !muted; }
