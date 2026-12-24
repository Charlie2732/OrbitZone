// Bana 1: portvägarna som förbinder Project Phantoms fyra hangarportar med rondellen (cityroads.ts: HQ_GATE, gateDist).
import { describe, it, expect } from 'vitest';
import { ROAD, HQ_GATE, gateDist } from '../../src/cityroads';
import { roadSample } from '../../src/cityroadmask';

// Byggnadens mått i världen (render.ts: HQ_W 30, HQ_D 11,5) och portöppningens läge i modellen (scripts/hqpassage.mjs: x 0,42–0,78 av modellbredden 1,902).
const HQ_W = 30, HQ_D = 11.5, MODEL_W = 1.902, GATE_X0 = 0.42, GATE_X1 = 0.78;
const QUADS: [number, number][] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

describe('portvägarna till Project Phantom', () => {
  const G = HQ_GATE;
  it('rondellen är portvägarnas ring: bågen är inskriven i rondellen och tangerar den', () => {
    expect(G.R).toBe(ROAD.hub);
    expect(Math.hypot(G.cx, G.cz)).toBeCloseTo(G.R - G.rho, 9); // bågens medelpunkt ligger exakt en bågradie innanför rondellen
    const a = G.a0 + 1e-6, tx = G.cx + G.rho * Math.cos(a), tz = G.cz + G.rho * Math.sin(a); // bågens slutpunkt = tangeringspunkten
    expect(Math.hypot(tx, tz)).toBeCloseTo(ROAD.hub, 6);
    for (const [sx, sz] of QUADS) expect(gateDist(tx * sx, tz * sz)).toBeLessThan(1e-6);
  });
  it('vägen går rakt genom portöppningen och ryms i den', () => {
    const k = HQ_W / MODEL_W;
    expect(G.gx - G.half).toBeGreaterThan(GATE_X0 * k); expect(G.gx + G.half).toBeLessThan(GATE_X1 * k);
    for (const [sx, sz] of QUADS) for (let z = HQ_D / 2; z <= G.cz; z += 0.25) expect(gateDist(G.gx * sx, z * sz)).toBeLessThan(1e-9); // från portens mynning till bågens början
  });
  it('raksträckan övergår i bågen utan knyck (gemensam punkt och gemensam riktning)', () => {
    expect(G.cx - G.rho).toBeCloseTo(G.gx, 9); // bågen börjar i raksträckans förlängning, med tangenten längs z
    expect(gateDist(G.gx, G.cz - 1e-4)).toBeLessThan(1e-6); expect(gateDist(G.gx, G.cz + 1e-4)).toBeLessThan(1e-6);
  });
  it('sammanhängande vägbana i masken från varje port till rondellen, i alla fyra hörnen', () => {
    for (const [sx, sz] of QUADS) {
      for (let z = HQ_D / 2 + 0.2; z <= G.cz; z += 0.3) expect(roadSample(G.gx * sx, z * sz, 0.1)[0]).toBeGreaterThan(0.6);
      for (let a = Math.PI; a >= G.a0; a -= 0.05) expect(roadSample((G.cx + G.rho * Math.cos(a)) * sx, (G.cz + G.rho * Math.sin(a)) * sz, 0.1)[0]).toBeGreaterThan(0.6);
      const k = G.R / (G.R - G.rho); expect(roadSample(G.cx * k * sx, G.cz * k * sz, 0.1)[0]).toBeGreaterThan(0.6); // anslutningen i rondellen
    }
  });
  it('ingen portväg utanför sin sträckning: mitt framför byggnaden och inne i byggnaden finns ingen portväg', () => {
    expect(gateDist(0, 8)).toBeGreaterThan(G.half * 2);
    expect(gateDist(G.gx, 2)).toBeGreaterThan(1e6); // inne i byggnaden ritas ingen väg i marken
  });
});
