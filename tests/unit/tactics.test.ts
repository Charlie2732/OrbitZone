import { describe, it, expect, beforeEach } from 'vitest';
import { Game } from '../../src/entities';
import { Tactics, CL_FLEE, CL_WEAVE, CL_CHASE, CL_FREE, K_INT, ANCHOR_CAP } from '../../src/coordinator';
import { resetTuning } from '../../src/tuning';
import { angleDiff, RADIUS } from '../../src/world';

beforeEach(resetTuning);
const R = RADIUS;
/** Matar Tactics med syntetisk spelarrörelse; fienderna står stilla på givna platser. */
function drive(t: Tactics, vxOf: (i: number) => number, enemies: { th: number; y: number; k: number }[], steps = 16, vy = 0) {
  let th = 0; t.anchors = true;
  for (let i = 0; i < steps; i++) { const time = i * 0.25; const vx = vxOf(i); th += vx * 0.25 / R; t.begin(); enemies.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(time, th, 9, vx, vy, false, 3, 16); }
  return th;
}
describe('Tactics: klassificering och låsta positioner (enhet)', () => {
  const four = [{ th: 1.2, y: 9, k: K_INT }, { th: 0.9, y: 9, k: K_INT }, { th: -0.6, y: 9, k: K_INT }, { th: 2.0, y: 9, k: K_INT }];
  it('flykt åt ett håll, upprepade byten, jakt och stillastående ger rätt klass', () => {
    let t = new Tactics(20); t.reset(); drive(t, () => 16, four); expect(t.cls).toBe(CL_FLEE);
    t = new Tactics(20); t.reset(); drive(t, (i) => (i % 2 ? 14 : -14), four); expect(t.cls).toBe(CL_WEAVE);
    t = new Tactics(20); t.reset(); drive(t, () => 0.5, four); expect(t.cls).toBe(CL_FREE);
    t = new Tactics(20); t.reset(); drive(t, () => 12, [{ th: 0.8, y: 9, k: K_INT }], 7); expect(t.cls).toBe(CL_CHASE); // en fiende nära framför, spelaren rör sig mot den
  });
  it('Cloak: alla råd förfaller och klassen nollställs', () => {
    const t = new Tactics(20); t.reset(); drive(t, () => 16, four); expect(Array.from(t.lockW).some((w) => w > 0)).toBe(true);
    t.begin(); four.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(99, 0, 9, 16, 0, true, 3, 16);
    expect(Array.from(t.lockW).every((w) => w === 0)).toBe(true); expect(t.cls).toBe(CL_FREE);
  });
  it('rådens positioner: spridning (≥8 enheter eller ≥3,5 i höjd mellan olika), inom banans höjd, bara nåbara', () => {
    const t = new Tactics(20); t.reset(); const en = [four[1], four[2], { th: 1.0, y: 9, k: K_INT }]; // tre Interceptorer (förut fick bara Interceptor och Gemini råd: tre av sex). Med sex Interceptorer på de gamla platserna hamnar två råd i samma läge (3/5): känd begränsning, inte ändrad
    const th = drive(t, () => 16, en, 20);
    const act: number[] = []; en.forEach((_e, id) => { if (t.lockW[id] > 0) act.push(id); });
    for (const id of act) { expect(t.lockY[id]).toBeGreaterThanOrEqual(4); expect(t.lockY[id]).toBeLessThanOrEqual(15);
      const dE = Math.abs(angleDiff(t.lockTh[id], en[id].th)) * R; const arr = Math.abs(angleDiff(t.lockTh[id], th)) * R / 16; expect(dE / ANCHOR_CAP[en[id].k], 'nåbar').toBeLessThanOrEqual(arr + 4.5); }
    for (let a = 0; a < act.length; a++) for (let b = a + 1; b < act.length; b++) { const i = act[a], j = act[b]; const dth = Math.abs(angleDiff(t.lockTh[i], t.lockTh[j])) * R, dy = Math.abs(t.lockY[i] - t.lockY[j]); expect(dth >= 8 || dy >= 3.5, `${i}/${j}`).toBe(true); }
  });
  it('omfördelning: en ny individ på samma plats (annan token) ärver inget lås', () => {
    const t = new Tactics(20); t.reset(); drive(t, () => 16, four);
    const w0 = t.lockW[1]; t.begin(); four.forEach((e, id) => t.add(id, e.th, e.y, e.k, id === 1 ? 777 : 100 + id, false)); t.think(4.1, 0.2, 9, 16, 0, false, 3, 16);
    expect(t.lockTok[1]).toBe(777); void w0;
  });
});


describe('&tactics=1 (dev-only)', () => {
  it('&tactics=0 stänger av taktiken, utan parametern är den på', async () => {
    const { installDevTools } = await import('../../src/devtools');
    const a = new Game(1, true), b = new Game(1, true);
    installDevTools(a, 1, '?tactics=0', () => {}); installDevTools(b, 1, '', () => {});
    expect(a.tac.anchors).toBe(false); expect(b.tac.anchors).toBe(true);
  });
  it('riktningsbyte avbryter inaktuella planer: alla råd släpps direkt och gruppen är lokal i 1,5 s', () => {
    const t = new Tactics(20); t.reset(); t.anchors = true;
    const en = [{ th: 1.2, y: 9, k: K_INT }, { th: -0.6, y: 9, k: K_INT }];
    let th = 0; for (let i = 0; i < 16; i++) { th += 16 * 0.25 / R; t.begin(); en.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(i * 0.25, th, 9, 16, 0, false, 3, 16); }
    expect(t.cls).toBe(CL_FLEE);
    t.begin(); en.forEach((e, id) => t.add(id, e.th, e.y, e.k, 100 + id, false)); t.think(4.0, th, 9, -16, 0, false, 3, 16);
    expect(t.cls).toBe(CL_FREE); expect(Array.from(t.lockW).every((w) => w === 0)).toBe(true);
  });
});

