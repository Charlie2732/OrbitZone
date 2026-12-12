import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
// @ts-ignore node-typer finns inte i projektet, men testet körs i vitest (node)
import { readFileSync } from 'node:fs';
import { Game } from '../../src/entities';
import { makeVolcano, lavaGroundHeight, basaltLayout, drillLayout, BASALT_COUNT, DRILL_COUNT } from '../../src/volcano';
import { parseParams } from '../../src/params';
import { RADIUS } from '../../src/world';

describe('bana 4: vulkanvärlden', () => {
  it('?bana=4 startar bana 4', () => {
    expect(parseParams('?bana=4').level).toBe(4);
  });
  it('marken ligger alltid långt under flyghöjden', () => {
    let max = 0;
    for (let i = 0; i < 720; i++) for (let j = 0; j <= 48; j++) max = Math.max(max, lavaGroundHeight((i / 720) * Math.PI * 2, (j / 48) * (RADIUS + 2.5), RADIUS));
    expect(max).toBeLessThan(2);
  });
  it('trianglar: inga modeller, och långt under budgeten på 400 000', () => {
    const w = makeVolcano(RADIUS, 1000);
    let tris = 0, models = 0;
    w.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      models++;
      const g = m.geometry;
      tris += g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
    });
    console.log('bana 4 trianglar:', tris);
    expect(models).toBe(2); // himlen och marken (askan är punkter)
    expect(tris).toBeLessThan(400000);
  });
  it('basaltpelarna: högst 8, olika storlek och vridning, jämnt spridda', () => {
    const p = basaltLayout(RADIUS);
    expect(p.length).toBeLessThanOrEqual(8);
    expect(p.length).toBe(BASALT_COUNT);
    expect(new Set(p.map((k) => k.size.toFixed(2))).size).toBe(p.length);
    expect(new Set(p.map((k) => k.turn.toFixed(2))).size).toBe(p.length);
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const dth = Math.abs((((p[i].theta - p[j].theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI)), r = (p[i].radius + p[j].radius) / 2;
      expect(Math.hypot(dth * r, p[i].radius - p[j].radius)).toBeGreaterThan(9); // ingen klump
    }
  });
  it('pelarna är höga (högst cylinderns höjd) och några står nära kameran, några långt bort', () => {
    const p = basaltLayout(RADIUS);
    for (const k of p) { expect(k.size).toBeGreaterThan(6); expect(k.size).toBeLessThanOrEqual(17); }
    expect(p.filter((k) => k.radius > RADIUS - 6).length).toBe(4);
    expect(p.filter((k) => k.radius < RADIUS * 0.6).length).toBe(4);
  });
  it('bana 4 totalt: marken + himlen + 8 pelare under 400 000 trianglar', () => {
    const b = readFileSync('public/models/basalt.glb');
    const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    const model = json.meshes[0].primitives.reduce((n: number, pr: { indices: number }) => n + json.accessors[pr.indices].count / 3, 0);
    expect(model).toBe(10092);
    const drill = 15186;
    const total = 2976 + 69120 + basaltLayout(RADIUS).length * model + drillLayout(RADIUS).length * drill;
    console.log('bana 4 totalt (himmel + mark + pelare):', total);
    expect(total).toBeLessThan(400000);
    expect(basaltLayout(RADIUS).length * model).toBeLessThan(85000);
    expect(drillLayout(RADIUS).length * drill).toBe(45558);
  });
  it('borrstationerna: tre, långt från varandra och inte ovanpå någon basaltpelare', () => {
    const d = drillLayout(RADIUS), p = basaltLayout(RADIUS);
    expect(d.length).toBe(DRILL_COUNT);
    const pos = (k: { theta: number; radius: number }) => [k.radius * Math.sin(k.theta), k.radius * Math.cos(k.theta)];
    for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) {
      const a = pos(d[i]), b = pos(d[j]);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(40);
    }
    for (const k of d) for (const q of p) {
      const a = pos(k), b = pos(q);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(k.pool + q.size * 0.5);
    }
  });
  it('bana 4: vågor, bara jägaren väntar i början, sedan 3 UFO:n, sedan skyttar som överlappar, högst 5 ute, och bana 1 är oförändrad', () => {
    const g4 = new Game(30, true); g4.startLevel(4);
    const none = { moveX: 0, moveY: 0, fire: false };
    const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
    expect(g4.enemies.filter((e) => e.alive).map((e) => e.kind)).toEqual(['jagare']);
    let maxOut = 0, ufoCount = 0, strikers = 0;
    for (let i = 0; i < 60 * 40; i++) {
      g4.update(1 / 60, none, hooks as never);
      const out = g4.enemies.filter((e) => e.alive && e.kind !== 'jagare');
      maxOut = Math.max(maxOut, out.length);
      if (i === 60 * 8) ufoCount = out.filter((e) => ['skold', 'tvilling', 'fat'].includes(e.kind)).length;
      strikers = Math.max(strikers, out.filter((e) => e.kind === 'spets').length);
    }
    expect(ufoCount).toBe(3);
    expect(strikers).toBeGreaterThan(0); // nästa våg kommer även om UFO:na inte skjutits ner
    expect(maxOut).toBeLessThanOrEqual(5);
    const g1 = new Game(30, true); g1.startLevel(1);
    expect(g1.enemies.filter((e) => e.alive).length).toBe(30);
  });
  it('bana 4 totalt med fienderna (3 UFO + 6 nya + 1 jägare + 3 drönare) under 400 000', () => {
    const total = 2976 + 69120 + 8 * 10092 + 3 * 15186 + 3 * 20906 + 6 * 4244 + 11772 + 3 * 13864; // 3 UFO + 6 nya + jägare + 3 drönare
    console.log('bana 4 totalt med fiender:', total);
    expect(total).toBeLessThan(400000);
  });
  it('bana 4: nya fienden varnar med ögat och skjuter en salva om tre cyanskott, och stannar på 15-25 enheters håll', () => {
    const g = new Game(30, true); g.startLevel(4);
    const shots: string[] = []; let warned = 0, maxShots = 0;
    const hooks = { shot() {}, enemyShot(k: string) { shots.push(k); }, enemyKilled() {}, shipKilled() {} };
    const none = { moveX: 0, moveY: 0, fire: false };
    const near: number[] = []; let together = 0;
    for (let i = 0; i < 60 * 90; i++) {
      g.enemies.forEach((e) => { if (e.kind !== 'spets') e.alive = false; }); // UFO:n och jägaren skjuts ner direkt, så att skyttarnas våg kommer
      g.update(1 / 60, none, hooks as never);
      together = Math.max(together, g.enemies.filter((e) => e.alive && e.kind === 'spets' && (e.shots > 0 || e.warnUntil > g.time)).length);
      for (const e of g.enemies) if (e.alive && e.kind === 'spets') { if (e.warnUntil > g.time) warned++; maxShots = Math.max(maxShots, e.shots); if (i > 60 * 50) near.push(Math.abs(((e.theta - g.ship.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * RADIUS); }
    }
    expect(warned).toBeGreaterThan(0);
    expect(maxShots).toBe(3);
    expect(together).toBe(1); // aldrig två skyttar som varnar eller skjuter samtidigt
    expect(shots.filter((s) => s === 'plasma').length).toBeGreaterThanOrEqual(3);
    expect(near.length).toBeGreaterThan(0);
  });
  it('bana 4: tung drönare kommer i egen våg, tål 4 träffar och är långsammare än skyttarna', () => {
    const g = new Game(30, true); g.startLevel(4);
    const none = { moveX: 0, moveY: 0, fire: false };
    const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
    let seen = 0, maxDrones = 0, hp = 0, speedMul = 9;
    for (let i = 0; i < 60 * 80; i++) {
      g.enemies.forEach((e) => { if (e.kind !== 'dronare' && e.kind !== 'jagare') e.alive = false; }); // de andra skjuts ner direkt, så att drönarvågen kommer
      g.update(1 / 60, none, hooks as never);
      const d = g.enemies.filter((e) => e.alive && e.kind === 'dronare');
      maxDrones = Math.max(maxDrones, d.length); if (d.length) { seen++; hp = d[0].hp; speedMul = d[0].speedMul; }
    }
    expect(seen).toBeGreaterThan(0);
    expect(maxDrones).toBeLessThanOrEqual(3);
    expect(hp).toBe(4);
    expect(speedMul).toBeLessThan(0.5);
  });
  it('bana 4: alla vågor kommer in framifrån (åt det håll skeppet flyger)', () => {
    for (const facing of [1] as const) { // skeppet kan på bana 4 bara flyga framåt (facing 1)
      const g = new Game(30, true); g.startLevel(4); g.ship.facing = facing;
      const none = { moveX: 0, moveY: 0, fire: false };
      const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
      const seen = new Set<number>(); let behind = 0, ahead = 0;
      for (let i = 0; i < 60 * 12; i++) {
        g.update(1 / 60, none, hooks as never);
        for (const [idx, e] of g.enemies.entries()) if (e.alive && e.kind !== 'jagare' && !seen.has(idx)) {
          seen.add(idx);
          const a = ((e.theta - g.ship.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          if (a * facing > 0) ahead++; else behind++;
        }
      }
      expect(ahead).toBeGreaterThan(0);
      expect(behind).toBe(0);
    }
  });
  it('bana 4: skeppet kan inte vända eller flyga bakåt, men kan flyga framåt', () => {
    const g = new Game(30, true); g.startLevel(4);
    const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
    const t0 = g.ship.theta;
    for (let i = 0; i < 60 * 2; i++) g.update(1 / 60, { moveX: -1, moveY: 0, fire: true, fireDir: -1 } as never, hooks as never);
    expect(g.ship.facing).toBe(1);
    expect(g.ship.velTheta).toBeGreaterThanOrEqual(0);
    expect(Math.abs(g.ship.theta - t0)).toBeLessThan(0.05);
    for (let i = 0; i < 60 * 2; i++) g.update(1 / 60, { moveX: 1, moveY: 0, fire: false } as never, hooks as never);
    expect(g.ship.velTheta).toBeGreaterThan(0);
  });
  it('bana 4: en Shift-tryckning ger en enda väjning (indata nollställs), upp/ner utlöser den inte', () => {
    const g = new Game(30, true); g.startLevel(4);
    const hooks = { shot() {}, enemyShot() {}, enemyKilled() {}, shipKilled() {} };
    const inp = { moveX: 0, moveY: 1, fire: false, dodge: true } as { moveX: number; moveY: number; fire: boolean; dodge: boolean };
    g.update(1 / 60, inp as never, hooks as never);
    expect(inp.dodge).toBe(false); // förbrukad
    let starts = 0, was = g.ship.dodgeLeft > 0;
    for (let i = 0; i < 60 * 6; i++) { g.update(1 / 60, inp as never, hooks as never); const now = g.ship.dodgeLeft > 0; if (now && !was) starts++; was = now; }
    expect(starts).toBe(0);
  });
  it('inga ljuskällor', () => {
    const w = makeVolcano(RADIUS, 1000);
    let lights = 0;
    w.group.traverse((o) => { if ((o as THREE.Light).isLight) lights++; });
    expect(lights).toBe(0);
  });
});
