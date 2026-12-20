import { describe, expect, it } from 'vitest';
import { SWERVE_TIME, Ship, stepShip, type Input } from '../../src/entities';

const still = (): Input => ({ moveX: 0, moveY: 0, fire: false });
const run = (s: Ship, input: Input, seconds: number) => { for (let t = 0; t < seconds; t += 1 / 120) stepShip(s, input, 1 / 120); };

describe('väjningen', () => {
  it('flyger du rakt fram lyfter planet lite, aldrig nedåt', () => {
    for (const y of [5, 10, 14]) {
      const s = new Ship();
      s.y = y;
      stepShip(s, { ...still(), moveX: 1, dodge: true }, 1 / 120);
      run(s, { ...still(), moveX: 1 }, SWERVE_TIME / 2);
      expect(s.dodgeLeft).toBeGreaterThan(0);
      expect(s.y).toBeGreaterThan(y + 1.5);
      expect(s.y).toBeLessThan(y + 2.1);
    }
  });

  it('styr du upp går den ur vägen och kommer tillbaka till samma höjd', () => {
    const s = new Ship();
    s.y = 8;
    stepShip(s, { ...still(), moveY: 1, dodge: true }, 1 / 120);
    run(s, still(), SWERVE_TIME / 2);
    expect(s.y).toBeGreaterThan(13);
    run(s, still(), SWERVE_TIME);
    expect(s.y).toBeCloseTo(s.dodgeFrom, 1);
  });
});
