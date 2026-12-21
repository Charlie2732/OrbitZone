import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Game, type Hooks, type Input } from '../../src/entities';
import { resetTuning } from '../../src/tuning';
import { ENF_PASS } from '../../src/enforcerai';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
afterEach(() => { ENF_PASS.on = true; });
const ENF: EnemyKind[] = ['skold', 'skold', 'skold'];
/** Tre Enforcer mot ett stillastående, odödligt skepp (kontakt förstör fienden): räknar kontakter och laddningar. */
function run(seed: number, on: boolean, secs = 90) {
  const old = Math.random; let s = (seed * 7919) >>> 0; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  try {
    ENF_PASS.on = on;
    const g = new Game(ENF.length, true); g.setMix(ENF); g.ship.arrive = 0; g.introHold = 0;
    let contacts = 0, charges = 0;
    const h = { shot() {}, enemyShot() {}, shipKilled() {}, enemyKilled() { contacts++; }, enforcerCharge() { charges++; } } as unknown as Hooks;
    const still: Input = { moveX: 0, moveY: 0, fire: false };
    for (let i = 0; i < secs * 60; i++) g.update(1 / 60, still, h);
    return { contacts, charges };
  } finally { Math.random = old; }
}

describe('Enforcer: säker passage i Flank och Reposition (på som standard)', () => {
  it('är på som standard', () => { expect(ENF_PASS.on).toBe(true); });
  it('stillastående spelare: inga kontakter med passagen på, och anfallsfrekvensen är bevarad (frön 1–3)', () => {
    let cA = 0, cB = 0, sA = 0, sB = 0;
    for (const seed of [1, 2, 3]) { const a = run(seed, false), b = run(seed, true); cA += a.contacts; cB += b.contacts; sA += a.charges; sB += b.charges; }
    expect(cA).toBeGreaterThan(0); // utan passagen flyger den in i skeppet
    expect(cB).toBe(0);
    expect(sB).toBeGreaterThanOrEqual(sA * 0.9);
  }, 20000);
});
