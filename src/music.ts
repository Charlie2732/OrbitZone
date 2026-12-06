// Banans musik: en färdig låt (public/musik/) som spelas i loop.
// Filen (7,7 MB) börjar laddas direkt när sidan öppnas, under studiobilden, så den är klar när spelet börjar.
// Webbläsare kräver ofta en tangent eller ett tryck innan ljud får spela: då startar musiken vid första trycket.
import { TUNING } from './tuning';

const URL = `${import.meta.env.BASE_URL}musik/the-final-frontier.mp3`;
let track: HTMLAudioElement | null = null;
let playing = false;
let muted = false;
let wired = false;

/** Skapar ljudet och börjar ladda filen, men spelar inte än. Anropas en gång direkt vid start. */
export function preloadMusic(): void {
  if (track) return;
  track = new Audio(URL);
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
    track.volume += (target - track.volume) * 0.15; // mjuk volymändring, inga klick
  }, 50);
  document.addEventListener('visibilitychange', () => {
    if (!track || !playing) return;
    if (document.hidden) track.pause(); else void track.play();
  });
}

/** M: musik av/på. */
export function toggleMusic(): void { muted = !muted; }
