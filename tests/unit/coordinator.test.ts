import { describe, it, expect, beforeEach } from 'vitest';
import { Coordinator, W_INT } from '../../src/coordinator';
import { resetTuning } from '../../src/tuning';

beforeEach(resetTuning);

describe('Coordinator: reservationer och budget (enhet)', () => {
  it('kapacitet efter antal levande: 1–3 → 1, 4–6 → 2, 7–11 → 3', () => {
    const c = new Coordinator(20);
    for (const [n, cap] of [[1, 1], [3, 1], [4, 2], [6, 2], [7, 3], [11, 3]]) { c.frame(n, 0); expect(c.cap, String(n)).toBe(cap); }
  });
  it('atomiska reservationer i samma bildruta: den andra ser den första', () => {
    const c = new Coordinator(20); c.frame(4, 0); // cap 2
    expect(c.canStart(0, 1, W_INT, false)).toBe(true); c.reserve();
    expect(c.canStart(1, 1, W_INT, false)).toBe(true); c.reserve();
    expect(c.canStart(2, 1, W_INT, false)).toBe(false);
  });
  it('reservation som inte hålls frigörs nästa bildruta (död, respawn, avbrott, Cloak)', () => {
    const c = new Coordinator(20); c.frame(4, 0); c.reserve(); c.reserve();
    c.frame(4, 0); expect(c.used).toBe(2); c.hold(); // en fortsätter ladda, den andra har dött/avbrutits
    c.frame(4, 0); expect(c.used).toBe(1);
    c.frame(4, 0); expect(c.used).toBe(0);
  });
  it('reset nollställer', () => { const c = new Coordinator(20); c.frame(4, 0); c.reserve(); c.reset(); c.frame(4, 0); expect(c.used).toBe(0); });
  it('gemensam Cryo-regel blockerar nya reservationer men inte luftlasten som redan finns', () => {
    const c = new Coordinator(20); c.frame(4, 0); expect(c.canStart(0, 1, W_INT, true)).toBe(false); expect(c.canStart(0, 1, W_INT, false)).toBe(true);
  });
  it('luftlasten är skild från reservationer: för hög last nekar, en låg gör det inte, och reserverad kapacitet dubbelräknas inte', () => {
    const c = new Coordinator(20); c.frame(4, 3.6); expect(c.canStart(0, 1, W_INT, false)).toBe(false); // 3,6 + 1,05 > 4
    c.frame(4, 1.0); expect(c.canStart(0, 1, W_INT, false)).toBe(true); c.reserve(); expect(c.air).toBe(1.0);
  });
  it('rättvisa: sista platsen går till den som väntat längst, men ingen blockerar för alltid', () => {
    const c = new Coordinator(20); c.frame(1, 0); c.reserve(); // cap 1, upptagen
    expect(c.canStart(5, 10, 1, false)).toBe(false); // 5 väntar sedan t=10
    c.frame(1, 0); c.frame(1, 0); // platsen blir ledig
    c.frame(1, 0);
    expect(c.canStart(7, 10.6, 1, false)).toBe(false); // 7 kommer senare men 5 har väntat 0,6 s
    expect(c.canStart(5, 10.6, 1, false)).toBe(true);
    // efter 2,5 s upphör förtur
    const d = new Coordinator(20); d.frame(1, 0); d.reserve(); d.canStart(5, 10, 1, false); d.frame(1, 0); d.frame(1, 0);
    expect(d.canStart(7, 13, 1, false)).toBe(true);
  });
});

