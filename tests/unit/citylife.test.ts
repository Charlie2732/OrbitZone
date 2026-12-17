import { describe, it, expect } from 'vitest';
import { CityLife, newMood, ENTRANCE_WAVE_AT, PLAIN_WAVE_AT, WAVE_SPEED, WAVE_HOLD, type LifeInput } from '../../src/citylife';

const base = (o: Partial<LifeInput> = {}): LifeInput => ({ level: 1, bossActive: false, entranceOn: true, entrT: 0, bossDone: false, bossTheta: 1.2, ...o });
const run = (life: CityLife, secs: number, i: LifeInput | ((t: number) => LifeInput), dt = 1 / 30) => { const m = newMood(); for (let t = 0; t < secs; t += dt) life.update(dt, typeof i === 'function' ? i(t) : i, m); return m; };

describe('Living City: bossens ankomst', () => {
  it('ingen våg före entréns vågtid, sedan en front som växer med fast hastighet', () => {
    const life = new CityLife(), m = newMood();
    life.update(1 / 30, base({ bossActive: true, entrT: 1 }), m); expect(m.waveFront).toBe(-1);
    life.update(1 / 30, base({ bossActive: true, entrT: ENTRANCE_WAVE_AT + 0.5 }), m); expect(m.waveFront).toBeCloseTo(0.5 * WAVE_SPEED);
    expect(m.bossAz).toBeCloseTo(1.2); expect(m.waveAmp).toBeGreaterThan(0.99);
    life.update(1 / 30, base({ bossActive: true, entrT: ENTRANCE_WAVE_AT + WAVE_HOLD + 0.1 }), m); expect(m.waveFront).toBe(-1);
  });
  it('utan filmisk entré släpps vågen på en egen klocka', () => {
    const life = new CityLife(); const m = run(life, PLAIN_WAVE_AT + 0.5, base({ bossActive: true, entranceOn: false }));
    expect(m.waveFront).toBeGreaterThan(0);
  });
  it('energin dras gradvis före vågen och håller sig under 1', () => {
    const life = new CityLife(), m = newMood(); let prev = 0;
    for (let t = 0; t < ENTRANCE_WAVE_AT; t += 1 / 30) { life.update(1 / 30, base({ bossActive: true, entrT: t }), m); expect(m.draw).toBeLessThanOrEqual(1); expect(m.draw).toBeGreaterThanOrEqual(prev - 1e-9); prev = m.draw; }
    expect(prev).toBeGreaterThan(0.3);
  });
  it('stadens ljus återgår helt efter bossens död, långsamt och utan hopp', () => {
    const life = new CityLife(), m = newMood();
    run(life, 12, (t) => base({ bossActive: true, entrT: Math.min(4, t) }));
    let prev = life.draw; for (let t = 0; t < 40; t += 1 / 30) { life.update(1 / 30, base({ bossDone: true }), m); expect(m.draw).toBeLessThanOrEqual(prev + 1e-9); expect(prev - m.draw).toBeLessThan(0.05); prev = m.draw; }
    expect(m.draw).toBeLessThan(0.01); expect(m.bossMood).toBeLessThan(0.01); expect(m.waveFront).toBe(-1);
  });
  it('reset nollställer', () => { const life = new CityLife(); run(life, 5, base({ bossActive: true, entrT: 4 })); life.reset(); expect(life.draw).toBe(0); expect(life.bossMood).toBe(0); });
});
