// Banans musik: en färdig låt (public/musik/) som spelas i loop. Startas efter första tangent/tryck, som webbläsare kräver.
import { TUNING } from './tuning';

const URL = `${import.meta.env.BASE_URL}musik/the-final-frontier.mp3`;
let track: HTMLAudioElement | null = null;
let muted = false;

export function startMusic(): void {
  if (track) return;
  track = new Audio(URL);
  track.loop = true;
  track.volume = 0;
  void track.play().catch(() => { track = null; }); // blockerad: försök igen vid nästa tryck
  setInterval(() => {
    if (!track) return;
    const target = muted ? 0 : TUNING.musicVolume;
    track.volume += (target - track.volume) * 0.15; // mjuk volymändring, inga klick
  }, 50);
  document.addEventListener('visibilitychange', () => {
    if (!track) return;
    if (document.hidden) track.pause(); else void track.play();
  });
}

/** M: musik av/på. */
export function toggleMusic(): void { muted = !muted; }
