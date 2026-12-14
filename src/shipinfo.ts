// Info under planet i skeppsvalet: det valda planets egna kort (special, bomb, väjning), styrkor och begränsningar. Alla siffror läses live ur spelets egna värden (TUNING och konstanterna i entities.ts),
// så texten kan aldrig skilja sig från hur spelet faktiskt beter sig. Ren text och DOM: inga trianglar, ingen kostnad för fps.
import { TUNING } from './tuning';
import { LIVES, BOMBS, MAX_BOMBS, BOMB_BOSS, SWERVE_TIME, SWERVE_REST, CLOAK_TIME } from './entities';

export interface ShipFacts {
  name: string;
  colour: string;
  weapon: string;
  /** Skeppets historia, en kort rad överst i infotexten (valfri). */
  story?: string;
  rows: [label: string, title: string, detail: string][];
  strengths: string[];
  limits: string[];
}

const num = (v: number, d = 1): string => String(Number(v.toFixed(d)));

/** Det som är lika för båda planen. (Väjningen är olika: Phantom är osynlig, Raptor gör en hård sväng. Den står på varje skepps eget kort.) */
export function sharedFacts(): [string, string][] {
  return [
    ['LIVES', String(LIVES)],
    ['BOMBS', `${BOMBS} at the start of a level, up to ${MAX_BOMBS}`],
    ['SPEED', `${num(TUNING.shipSpeedAngular)} around, ${num(TUNING.shipSpeedVertical)} up and down (units/s)`],
  ];
}

export function shipFacts(): { klinga: ShipFacts; jakt: ShipFacts } {
  const od = TUNING.burstMul, rate = TUNING.fireRate, range = num(TUNING.bulletSpeed * TUNING.bulletLife, 0);
  const rRate = rate * TUNING.raptorFireMul, rDmg = 1 / TUNING.raptorFireMul;
  return {
    klinga: {
      name: 'PHANTOM',
      colour: '#d94dff',
      story: 'A crashed alien craft, captured and studied by humans. Now repaired and turned against its own kind.',
      weapon: `one shot from the nose, ${num(rate)} shots/s, range ${range} units`,
      rows: [
        ['SPECIAL [V]', 'OVERDRIVE', `fire rate x${num(od)} for ${num(TUNING.burstTime)} s, recharge ${num(TUNING.burstCooldown, 0)} s`],
        ['BOMB [B]', 'SHOCK WAVE', `reaches ${num(TUNING.bombRange, 0)} units around you, destroys enemies and enemy shots inside it, takes ${num(BOMB_BOSS * 100, 0)}% of a boss's health`],
        ['DODGE [SHIFT]', 'CLOAK', `invisible for ${num(CLOAK_TIME, 0)} s like moving glass, enemy fire passes straight through, then ${num(SWERVE_REST)} s before the next. A shot that passes close while you are invisible gives slow motion and a close-up of the ship`],
      ],
      strengths: [
        `Highest fire rate: ${num(rate * od)} shots/s in overdrive, against ${num(rate)} normally.`,
        'The shock wave also wipes enemy shots, so it works as an emergency button.',
      ],
      limits: [
        `The shock wave only reaches ${num(TUNING.bombRange, 0)} units around you.`,
        `Overdrive lasts ${num(TUNING.burstTime)} s and then needs ${num(TUNING.burstCooldown, 0)} s to recharge.`,
      ],
    },
    jakt: {
      name: 'RAPTOR',
      colour: '#3a9bff',
      story: "Humanity's most advanced stealth fighter. Battle-proven, built for one mission: take back our skies.",
      weapon: `two guns, ${num(rRate)} volleys/s, ${num(rDmg * 100, 0)}% damage per shot (same total), range ${range} units`,
      rows: [
        ['SPECIAL [V]', 'PIERCE', `longer shots go through enemies, x${num(TUNING.pierceDamage, 0)} damage to half-moons, heavy drones and bosses, ${num(TUNING.pierceTime)} s, recharge ${num(TUNING.pierceCooldown, 0)} s`],
        ['BOMB [B]', 'HOMING MISSILES', `${num(TUNING.missileCount, 0)} per volley, they pick their own targets, blast radius ${num(TUNING.missileBlast)} units, fly up to ${num(TUNING.missileLife)} s`],
        ['DODGE [SHIFT]', 'BREAK TURN', `a hard banked turn, the nose pulls into the move, ${num(SWERVE_TIME)} s untouchable, then ${num(SWERVE_REST)} s before the next`],
      ],
      strengths: [
        'Pierce hits every enemy lined up in the path of a shot, and each shot keeps going.',
        'The missiles pick targets for you, so you do not have to aim them.',
      ],
      limits: [
        `Only ${num(TUNING.missileCount, 0)} missiles per bomb, and each one goes for a single target.`,
        `Pierce lasts ${num(TUNING.pierceTime)} s and then needs ${num(TUNING.pierceCooldown, 0)} s to recharge.`,
      ],
    },
  };
}

const MONO = 'ui-monospace, Consolas, "Courier New", monospace';

function list(title: string, items: string[], colour: string, sign: string): HTMLDivElement {
  const d = document.createElement('div');
  Object.assign(d.style, { flex: '1 1 0', minWidth: '0' });
  const t = document.createElement('div');
  t.textContent = title;
  Object.assign(t.style, { font: `bold clamp(10px, 0.9vw, 12px) ${MONO}`, letterSpacing: '0.18em', color: colour, marginBottom: '3px' });
  d.append(t);
  for (const x of items) {
    const p = document.createElement('div');
    const mark = document.createElement('span');
    mark.textContent = sign;
    Object.assign(mark.style, { color: colour, fontWeight: 'bold', marginRight: '8px', textShadow: `0 0 8px ${colour}` });
    p.append(mark, x);
    Object.assign(p.style, { font: `clamp(11px, 1vw, 13px) ${MONO}`, color: '#d8e4ff', lineHeight: '1.4', paddingLeft: '1.4em', textIndent: '-1.4em' });
    d.append(p);
  }
  return d;
}

/** Det valda planets sida: tre kort (special, bomb, väjning), styrkor och begränsningar, och en liten rad med det som är lika på båda. */
export function buildShipCards(id: 'klinga' | 'jakt'): HTMLDivElement {
  const f = shipFacts()[id];
  const root = document.createElement('div');
  Object.assign(root.style, { width: '100%', boxSizing: 'border-box', pointerEvents: 'none' });
  const cards = document.createElement('div');
  Object.assign(cards.style, { display: 'flex', gap: 'clamp(8px, 1vw, 16px)' });
  for (const [label, title, detail] of f.rows) {
    const c = document.createElement('div');
    Object.assign(c.style, {
      flex: '1 1 0', minWidth: '0', padding: 'clamp(8px, 1vh, 12px) clamp(10px, 1.1vw, 16px)', background: 'rgba(6,10,28,0.78)',
      borderTop: `2px solid ${f.colour}`, boxShadow: `0 0 18px ${f.colour}33, inset 0 18px 24px -18px ${f.colour}40`, borderRadius: '0 0 6px 6px',
    });
    const l = document.createElement('div');
    l.textContent = label;
    Object.assign(l.style, { font: `bold clamp(10px, 0.9vw, 12px) ${MONO}`, letterSpacing: '0.16em', color: '#9fb4ff' });
    const t = document.createElement('div');
    t.textContent = title;
    Object.assign(t.style, { font: `bold clamp(14px, 1.5vw, 20px) ${MONO}`, letterSpacing: '0.14em', color: f.colour, textShadow: `0 0 10px ${f.colour}`, margin: '3px 0 4px' });
    const dt = document.createElement('div');
    dt.textContent = detail;
    Object.assign(dt.style, { font: `clamp(11px, 1vw, 13px) ${MONO}`, color: '#eef3ff', lineHeight: '1.4' });
    c.append(l, t, dt);
    cards.append(c);
  }
  const two = document.createElement('div');
  Object.assign(two.style, { display: 'flex', gap: 'clamp(16px, 2vw, 32px)', marginTop: 'clamp(8px, 1.2vh, 14px)', padding: '0 4px' });
  two.append(list('STRENGTHS', f.strengths, '#6dffb0', '+'), list('LIMITS', f.limits, '#ff8a7a', '−'));
  const wp = document.createElement('div');
  wp.textContent = `WEAPON: ${f.weapon}`;
  Object.assign(wp.style, { font: `clamp(10px, 0.9vw, 12px) ${MONO}`, color: '#b9c8f5', marginTop: 'clamp(8px, 1.2vh, 14px)', padding: '0 4px' });
  const same = document.createElement('div');
  same.textContent = 'SAME ON BOTH: ' + sharedFacts().map(([k, v]) => `${k.toLowerCase()} ${v}`).join('  \u00B7  ');
  Object.assign(same.style, { font: `clamp(9px, 0.8vw, 11px) ${MONO}`, color: '#6f7fb0', marginTop: 'clamp(6px, 1vh, 10px)', padding: '0 4px' });
  if (f.story) {
    const st = document.createElement('div');
    st.textContent = f.story;
    Object.assign(st.style, { font: `italic clamp(11px, 1vw, 13px) ${MONO}`, color: '#e6c8ff', lineHeight: '1.4', marginBottom: 'clamp(6px, 1vh, 10px)', padding: '0 4px' });
    root.append(st);
  }
  root.append(cards, two, wp, same);
  return root;
}
