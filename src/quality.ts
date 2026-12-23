// Adaptiv kvalitet: mäter bildhastigheten och sänker kvaliteten (1 = full, 0.25 = golv) om den är för låg.
// Kvaliteten skalar partikelmängd först; render.ts sänker sedan upplösning och glow.

export const MIN_LEVEL = 0.25;
const LOW_FPS = 55;
const HIGH_FPS = 58;
const STEP_DOWN = 0.15;
const STEP_UP = 0.05;
const WARMUP = 2; // s, ignorera starten (laddning)
const DOWN_COOLDOWN = 0.6; // s mellan sänkningar så att mätvärdet hinner följa med
const UP_AFTER = 15; // s utan sänkning innan vi höjer: långsamt, så kvaliteten inte pendlar upp och ner och bilden ändras hela tiden

export class Quality {
  level = 1;
  /** FPS-mål (sätts från grafikprofilen, graphics.ts): sänker under lowFps, höjer över highFps. */
  lowFps = LOW_FPS; highFps = HIGH_FPS;
  avgMs = 16.7;
  private time = 0;
  private sinceChange = 0;

  /** Anropas en gång per bildruta med bildtiden i sekunder. */
  update(frameSec: number): void {
    frameSec = Math.min(frameSec, 0.1);
    this.time += frameSec;
    this.sinceChange += frameSec;
    this.avgMs += (frameSec * 1000 - this.avgMs) * Math.min(1, frameSec / 0.5);
    if (this.time < WARMUP) return;

    const fps = 1000 / this.avgMs;
    if (fps < this.lowFps && this.sinceChange >= DOWN_COOLDOWN && this.level > MIN_LEVEL) {
      this.level = Math.max(MIN_LEVEL, this.level - STEP_DOWN);
      this.sinceChange = 0;
    } else if (fps > this.highFps && this.sinceChange >= UP_AFTER && this.level < 1) {
      this.level = Math.min(1, this.level + STEP_UP);
      this.sinceChange = 0;
    }
  }

  get fps(): number { return 1000 / this.avgMs; }
}
