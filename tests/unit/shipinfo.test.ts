import { describe, it, expect } from 'vitest';
import { shipFacts, sharedFacts } from '../../src/shipinfo';
import { TUNING } from '../../src/tuning';
import { LIVES, BOMBS } from '../../src/entities';

const text = (rows: string[][]): string => rows.map((r) => r.join(' ')).join(' | ');

describe('skeppsinfo', () => {
  it('siffrorna kommer ur spelets egna värden', () => {
    const f = shipFacts();
    expect(text(f.klinga.rows)).toContain(`x${Number(TUNING.burstMul.toFixed(1))}`);
    expect(text(f.klinga.rows)).toContain(`${TUNING.bombRange} units`);
    expect(text(sharedFacts())).toContain(String(LIVES));
    expect(text(sharedFacts())).toContain(`${BOMBS} at the start`);
  });
  it('följer med när ett värde ändras', () => {
    const old = TUNING.burstMul;
    TUNING.burstMul = 4;
    expect(text(shipFacts().klinga.rows)).toContain('x4');
    TUNING.burstMul = old;
  });
});

describe('skeppsinfo: vapen', () => {
  it('Phantom skjuter ett skott, ur spelets värden', () => {
    const f = shipFacts();
    expect(f.klinga.weapon).toContain('one shot');
    expect(text(sharedFacts())).not.toContain('WEAPON');
  });
});
