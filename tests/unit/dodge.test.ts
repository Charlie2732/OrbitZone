import { describe, expect, it } from 'vitest';
import { SWERVE_TIME, Ship, stepShip, type Input } from '../../src/entities';

const still = (): Input => ({ moveX: 0, moveY: 0, fire: false });
const run = (s: Ship, input: Input, seconds: number) => { for (let t = 0; t < seconds; t += 1 / 120) stepShip(s, input, 1 / 120); };

describe('väjningen', () => {
  it('går ur vägen och kommer tillbaka till samma höjd', () => {
    const s = new Ship();
    s.y = 8;
    run(s, { ...still(), dodge: true }, SWERVE_TIME / 2);
    expect(s.y).toBeGreaterThan(13);
    run(s, still(), SWERVE_TIME);
    expect(s.y).toBeCloseTo(8, 5);
  });
});
