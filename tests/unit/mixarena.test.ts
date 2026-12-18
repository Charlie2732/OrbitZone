import { describe, it, expect, beforeEach } from 'vitest';
import { Game, type Hooks } from '../../src/entities';
import { resetTuning } from '../../src/tuning';
import { parseMix, MIX_MAX } from '../../src/devtools';
import type { EnemyKind } from '../../src/enemies';

beforeEach(resetTuning);
const hooks: Hooks = { shot() {}, enemyKilled() {}, shipKilled() {}, enemyShot() {} } as unknown as Hooks;
const idle = { moveX: 0, moveY: 0, fire: false };
const count = (l: EnemyKind[] | readonly { alive: boolean; kind: EnemyKind }[], k: EnemyKind) => l.filter((x) => (typeof x === 'string' ? x === k : (x as { alive: boolean; kind: EnemyKind }).alive && (x as { kind: EnemyKind }).kind === k)).length;

describe('Mixed Enemy Test Arena (fas A)', () => {
  it('sex scenarier ger rätt antal av varje typ', () => {
    const sc: [string, number[]][] = [['Grundtest', [1, 1, 1, 1]], ['Medelstrid', [2, 2, 1, 1]], ['Intensiv strid', [3, 3, 2, 2]], ['Full belastning', [3, 3, 2, 3]], ['Kontrolltest', [1, 2, 3, 1]], ['Jaktstyrka', [1, 3, 1, 3]]];
    for (const [name, [e, i, g, h]] of sc) {
      const list = parseMix(`?enforcer=${e}&interceptor=${i}&gemini=${g}&hunter=${h}&enemydebug&ododlig&stad=medel`)!;
      expect(list.length, name).toBe(e + i + g + h);
      const game = new Game(11, true); game.setMix(list);
      for (let k = 0; k < 5; k++) game.update(1 / 60, idle, hooks);
      expect([count(game.enemies, 'skold'), count(game.enemies, 'spets'), count(game.enemies, 'tvilling'), count(game.enemies, 'fat')], name).toEqual([e, i, g, h]);
      expect(game.enemies.filter((x) => x.alive).length, name).toBe(e + i + g + h);
    }
  });
  it('antal från 0, högst 11 totalt, ogiltiga värden ignoreras', () => {
    expect(parseMix('?enforcer=0&interceptor=0&gemini=0&hunter=0')).toBeNull();
    expect(parseMix('')).toBeNull();
    expect(parseMix('?hunter=2')!.length).toBe(2); expect(count(parseMix('?hunter=2')!, 'fat')).toBe(2);
    expect(parseMix('?enforcer=11&interceptor=11&gemini=11&hunter=11')!.length).toBe(MIX_MAX);
    expect(parseMix('?hunter=2048')).toBeNull(); // texturstorleken ?hunter=2048 är inget antal
    expect(parseMix('?hunter=x&enforcer=-1')).toBeNull();
    expect(parseMix('?hunter=2048&enforcer=1')).toEqual(['skold']);
  });
  it('bakåtkompatibelt: ?fiendetyp= ger ingen blandning, och den gamla isolerade arenan fungerar som förut', () => {
    expect(parseMix('?fiendetyp=hunter&fiender=3&enemydebug&ododlig')).toBeNull();
    const g = new Game(3, true); g.setIsolated('fat'); for (let k = 0; k < 5; k++) g.update(1 / 60, idle, hooks);
    expect(count(g.enemies, 'fat')).toBe(3); expect(count(g.enemies, 'skold') + count(g.enemies, 'spets') + count(g.enemies, 'tvilling')).toBe(0);
  });
  it('förstörda fiender återkommer som samma typ (antalen bevaras), ingen boss, ingen vågmanus', () => {
    const g = new Game(11, true); g.setMix(parseMix('?enforcer=2&interceptor=2&gemini=1&hunter=1')!);
    for (let k = 0; k < 5; k++) g.update(1 / 60, idle, hooks);
    for (const e of g.enemies.filter((x) => x.alive)) (g as unknown as { killEnemy(e: unknown, h: Hooks): void }).killEnemy(e, hooks);
    for (let k = 0; k < 5; k++) g.update(1 / 60, idle, hooks);
    expect([count(g.enemies, 'skold'), count(g.enemies, 'spets'), count(g.enemies, 'tvilling'), count(g.enemies, 'fat')]).toEqual([2, 2, 1, 1]);
    expect(g.boss.active).toBe(false);
  });
});
