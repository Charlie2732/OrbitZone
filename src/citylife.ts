// Bana 1: "Living City" — stadens stämning över tid. Rena beräkningar (inga three-objekt): omvandlar spelets befintliga tillstånd (stagens flaggor, bossens entré,
// bossens död) till mjukt utjämnade värden som metropolens shader läser. Ingen spellogik ändras; allt som läses finns redan i spelet.
// Shadern (citymetrorender.ts) gör själva ljuseffekterna per byggnad och fönster, utan ljuskällor och utan nya ritanrop.

/** Det som läses från spelet (Game): bossens tillstånd. */
export interface LifeInput {
  level: number;
  bossActive: boolean;
  /** Bana 1:s filmiska entré: true om den används, och entréns tid i sekunder (0 när den inte pågår). */
  entranceOn: boolean; entrT: number;
  bossDone: boolean;
  /** Bossens riktning runt ringen (radianer, samma vinkel som byggnadernas theta). */
  bossTheta: number;
}

/** Stämningen som skickas till shadern. */
export interface CityMood {
  /** 0–1: bossen drar energi: stadens ljus dämpas (olika mycket per byggnad). */
  draw: number;
  /** 0–1: bossen är i staden: neonet drar mot magenta. */
  bossMood: number;
  /** Energivågens front (radianer från bossens riktning), eller -1 när ingen våg pågår. */
  waveFront: number;
  /** Vågens styrka 0–1. */
  waveAmp: number;
  /** Riktningen vågen utgår från. */
  bossAz: number;
}

/** Entréns vågtid (s) i boss1entrance.ts (WAVE_START). Samma värde hålls här så att den här modulen inte beror på bossens filer. */
export const ENTRANCE_WAVE_AT = 3.55;
/** Utan filmisk entré släpps vågen så här många sekunder efter att bossen blivit aktiv. */
export const PLAIN_WAVE_AT = 1.5;
/** Vågens hastighet (radianer per sekund) och hur länge den hålls aktiv (s efter att den släppts): fronten hinner runt halva ringen (π) och efterglöden klingar av. */
export const WAVE_SPEED = 1.7;
export const WAVE_HOLD = 5.0;

const ease = (cur: number, target: number, dt: number, up: number, down: number) => cur + (target - cur) * (1 - Math.exp(-dt / (target > cur ? up : down)));
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class CityLife {
  draw = 0; bossMood = 0;
  private sinceBoss = 0; private lastActive = false; private bossAz = 0;

  reset(): void { this.draw = this.bossMood = 0; this.sinceBoss = 0; this.lastActive = false; }

  update(dt: number, i: LifeInput, out: CityMood): CityMood {
    dt = Math.min(dt, 0.1);
    const active = i.level === 1 && i.bossActive && !i.bossDone;
    if (active && !this.lastActive) this.sinceBoss = 0;
    if (active) { this.sinceBoss += dt; this.bossAz = i.bossTheta; }
    this.lastActive = active;
    // klockan för entréns våg: filmiska entrén använder sin egen tid, annars en egen klocka från att bossen blev aktiv
    const waveT = active ? (i.entranceOn ? i.entrT - ENTRANCE_WAVE_AT : this.sinceBoss - PLAIN_WAVE_AT) : -1;
    const clock = i.entranceOn ? i.entrT : this.sinceBoss;
    // energi som dras: byggs upp före vågen, släpper vid vågen till ett lägre bestående värde, och klingar långsamt av efter bossens död (staden tänds om byggnad för byggnad)
    const drawTarget = !active ? 0 : waveT >= 0 ? 0.35 : smooth(0.6, ENTRANCE_WAVE_AT, clock);
    this.draw = ease(this.draw, drawTarget, dt, 0.8, i.bossDone ? 6.0 : 1.2);
    this.bossMood = ease(this.bossMood, active && waveT >= 0 ? 1 : 0, dt, 1.5, i.bossDone ? 5.0 : 2.0);
    const waving = active && waveT >= 0 && waveT <= WAVE_HOLD;
    out.draw = this.draw; out.bossMood = this.bossMood;
    out.waveFront = waving ? waveT * WAVE_SPEED : -1;
    out.waveAmp = waving ? Math.min(1, waveT * 8) : 0;
    out.bossAz = this.bossAz;
    return out;
  }
}

export const newMood = (): CityMood => ({ draw: 0, bossMood: 0, waveFront: -1, waveAmp: 0, bossAz: 0 });
