import { describe, it, expect } from 'vitest';
import { TrafficNet, NET, armPoint } from '../../src/citytrafficnet';
import { laneAngles } from '../../src/citytraffic';
import { roadClearance } from '../../src/cityroadmask';

describe('Connected Traffic Network (provläget &stadtrafik=2)', () => {
  it('körbanorna ligger på vägarna och hänger ihop utan hopp', () => {
    const n = new TrafficNet(laneAngles(16, 71));
    for (const p of n.paths) if (p.kind === 1) { for (let i = 0; i < p.pts.length; i += 2) expect(roadClearance(p.pts[i], p.pts[i + 1])).toBeLessThan(-0.1); for (let i = 1; i < p.cum.length; i++) expect(p.cum[i] - p.cum[i - 1]).toBeLessThan(0.45); }
    for (let k = 0; k < 4; k++) { const a = armPoint(k, 30, NET.lane), b = armPoint(k, 30, -NET.lane); expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(2 * NET.lane, 3); }
  });
  it.each([30, 60, 21])('10 minuter vid %i fps: inga överlappningar, inga hopp, mjuk fart, ingen stockning, och alla fyra anslutningar används', (fps) => {
    const n = new TrafficNet(laneAngles(16, 71)), dt = 1 / fps; let minD = 1e9, maxStill = 0, jump = 0, dv = 0, vmax = 0; const px = n.cars.map((c) => c.x), pz = n.cars.map((c) => c.z), pv = n.cars.map((c) => c.v);
    for (let f = 0; f < 600 * fps; f++) { const t = f * dt; n.blockers = [18 * Math.cos(t * 0.23), 18 * Math.sin(t * 0.23), -18 * Math.cos(t * 0.23), 18 * Math.sin(t * 0.23)]; n.step(dt);
      n.cars.forEach((c, i) => { jump = Math.max(jump, Math.hypot(c.x - px[i], c.z - pz[i])); dv = Math.max(dv, Math.abs(c.v - pv[i])); vmax = Math.max(vmax, c.v); px[i] = c.x; pz[i] = c.z; pv[i] = c.v; maxStill = Math.max(maxStill, c.still);
        for (let j = i + 1; j < n.cars.length; j++) minD = Math.min(minD, Math.hypot(c.x - n.cars[j].x, c.z - n.cars[j].z)); }); }
    expect(jump).toBeLessThan(NET.vRing * dt + 0.02); expect(dv).toBeLessThanOrEqual(NET.dec * dt + 1e-6); expect(vmax).toBeLessThanOrEqual(NET.vRing + 1e-6);
    expect(minD).toBeGreaterThan(NET.carLen + 0.1); // 0,84 = två bilar som möts i armens två körfält expect(maxStill).toBeLessThan(15);
    for (const c of n.cars) expect(c.odo).toBeGreaterThan(600 * 1.5); for (const k of n.turns) expect(k).toBeGreaterThan(4);
    }, 30000);
});
