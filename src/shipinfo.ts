// Info under planet i skeppsvalet: det valda planets egna kort (special, bomb, väjning), styrkor och begränsningar. Alla siffror läses live ur spelets egna värden (TUNING och konstanterna i entities.ts),
// så texten kan aldrig skilja sig från hur spelet faktiskt beter sig. Ren text och DOM: inga trianglar, ingen kostnad för fps.
import { TUNING } from './tuning';
import { PHANTOM_TAGLINE } from './phantomdossier';
import { LIVES, BOMBS, MAX_BOMBS, BOMB_BOSS, SWERVE_REST, CLOAK_TIME } from './entities';

export interface ShipFacts {
  name: string;
  colour: string;
  weapon: string;
  /** Flygegenskaper (valfri), räknade ur spelets egna värden. */
  flight?: string;
  /** Skeppets historia, en kort rad överst i infotexten (valfri). */
  story?: string;
  rows: [label: string, title: string, detail: string][];
  strengths: string[];
  limits: string[];
}

const num = (v: number, d = 1): string => String(Number(v.toFixed(d)));

/** Det som är lika för båda planen. (Väjningen, Stealth Mode, står på skeppets eget kort.) */
export function sharedFacts(): [string, string][] {
  return [
    ['LIVES', String(LIVES)],
    ['BOMBS', `${BOMBS} at the start of a level, up to ${MAX_BOMBS}`],
    ['SPEED', `${num(TUNING.shipSpeedAngular)} around, ${num(TUNING.shipSpeedVertical)} up and down (units/s)`],
  ];
}

export function shipFacts(): { klinga: ShipFacts } {
  const od = TUNING.burstMul, rate = TUNING.fireRate, range = num(TUNING.bulletSpeed * TUNING.bulletLife, 0);
  return {
    klinga: {
      name: 'PHANTOM',
      colour: '#19e6ff',
      story: PHANTOM_TAGLINE,
      flight: `GRAVITY DRIVE: reaches 95% of top speed in ${num(Math.log(20) / TUNING.alnAccX, 2)} s sideways and ${num(Math.log(20) / TUNING.alnAccY, 2)} s up and down, reverses at once (rate ${num(TUNING.alnRevX, 0)}), but glides ${num(TUNING.shipSpeedAngular / TUNING.alnBrakeX)} units when you let go. GRAVITY PIVOT: the direction change is instant; the hull turns in ${num(TUNING.alrTime)} s (visual only).`,
      weapon: `one shot from the nose, ${num(rate)} shots/s, range ${range} units`,
      rows: [
        ['SPECIAL [V]', 'OVERDRIVE', `fire rate x${num(od)} for ${num(TUNING.burstTime)} s, recharge ${num(TUNING.burstCooldown, 0)} s`],
        ['BOMB [B]', 'SHOCK WAVE', `reaches ${num(TUNING.bombRange, 0)} units around you, destroys enemies and enemy shots inside it, takes ${num(BOMB_BOSS * 100, 0)}% of a boss's health`],
        ['DODGE [SHIFT]', 'STEALTH MODE', `invisible for ${num(CLOAK_TIME, 0)} s like moving glass: enemy fire passes straight through, and you keep flying and shooting. Ready again ${num(SWERVE_REST)} s after you reappear.\nPERFECT STEALTH: activating Stealth Mode at the last possible moment temporarily slows the surrounding battlefield and lets you react to imminent threats, at most once every ${num(TUNING.slowEvery, 0)} s.`],
      ],
      strengths: [
        `Highest fire rate: ${num(rate * od)} shots/s in overdrive, against ${num(rate)} normally.`,
        'The shock wave also wipes enemy shots, so it works as an emergency button.',
        `Stealth Mode makes you untouchable for ${num(CLOAK_TIME, 0)} s, and you can still steer and shoot.`,
        `Gravity drive: quick to accelerate and to reverse (95% of top speed in ${num(Math.log(20) / TUNING.alnAccX, 2)} s).`,
      ],
      limits: [
        `The shock wave only reaches ${num(TUNING.bombRange, 0)} units around you.`,
        `Overdrive lasts ${num(TUNING.burstTime)} s and then needs ${num(TUNING.burstCooldown, 0)} s to recharge.`,
        `Slow motion from Perfect Stealth comes at most once every ${num(TUNING.slowEvery, 0)} s.`,
        `The gravity drive glides: ${num(TUNING.shipSpeedAngular / TUNING.alnBrakeX)} units to a stop at full speed, so stopping precisely takes practice.`,
      ],
    },
  };
}

const MONO = 'ui-monospace, Consolas, "Courier New", monospace';

/** Siffran och enheten hålls ihop (0.7 s bryts aldrig mitt i), så raderna ser rena ut. */
const nb = (t: string): string => t.replace(/(\d) (s|units)(?![a-z])/g, "$1\u00A0$2");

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
    p.append(mark, nb(x));
    Object.assign(p.style, { font: `clamp(11px, 1vw, 13px) ${MONO}`, color: '#d8e4ff', lineHeight: '1.4', paddingLeft: '1.4em', textIndent: '-1.4em' });
    d.append(p);
  }
  return d;
}

/** Det valda planets sida: tre kort (special, bomb, väjning), styrkor och begränsningar, och en liten rad med det som är lika på båda. */
export function buildShipCards(id: 'klinga'): HTMLDivElement {
  const f = shipFacts()[id];
  const root = document.createElement('div');
  Object.assign(root.style, { width: '100%', height: '100%', boxSizing: 'border-box', pointerEvents: 'none', display: 'flex', flexDirection: 'column' }); // fyller sin ruta: kortraden överst och vapenraden längst ner, lika på båda skeppen
  const cards = document.createElement('div');
  cards.dataset.row = '1';
  Object.assign(cards.style, { display: 'flex', gap: 'clamp(8px, 1vw, 16px)', minHeight: 'var(--rowh, 0px)' });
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
    const parts = detail.split('\n');
    dt.textContent = nb(parts[0]);
    if (parts[1]) { // andra stycket: det som händer vid ett nära skott, i skeppets färg så det syns
      const extra = document.createElement('div');
      const key = parts[1].indexOf(':');
      const k = document.createElement('span');
      k.textContent = parts[1].slice(0, key + 1);
      Object.assign(k.style, { color: f.colour, fontWeight: 'bold', textShadow: `0 0 8px ${f.colour}` });
      extra.append(k, nb(parts[1].slice(key + 1)));
      Object.assign(extra.style, { marginTop: '6px', paddingTop: '6px', borderTop: `1px solid ${f.colour}55` });
      dt.append(extra);
    }
    Object.assign(dt.style, { font: `clamp(11px, 1vw, 13px) ${MONO}`, color: '#eef3ff', lineHeight: '1.4' });
    c.append(l, t, dt);
    cards.append(c);
  }
  const two = document.createElement('div');
  two.dataset.two = '1';
  Object.assign(two.style, { minHeight: 'var(--twoh, 0px)', display: 'flex', gap: 'clamp(16px, 2vw, 32px)', marginTop: 'clamp(8px, 1.2vh, 14px)', padding: '0 4px' });
  two.append(list('STRENGTHS', f.strengths, '#6dffb0', '+'), list('LIMITS', f.limits, '#ff8a7a', '−'));
  const wp = document.createElement('div');
  wp.textContent = nb(`WEAPON: ${f.weapon}`);
  const fl = document.createElement('div');
  if (f.flight) { fl.textContent = nb(f.flight); Object.assign(fl.style, { font: `clamp(10px, 0.9vw, 12px) ${MONO}`, color: '#b9c8f5', marginTop: 'clamp(6px, 1vh, 10px)', padding: '0 4px' }); }
  Object.assign(wp.style, { font: `clamp(10px, 0.9vw, 12px) ${MONO}`, color: '#b9c8f5', marginTop: 'clamp(8px, 1.2vh, 14px)', padding: '0 4px' });
  const same = document.createElement('div');
  same.textContent = 'SAME ON BOTH: ' + sharedFacts().map(([k, v]) => `${k.toLowerCase()} ${v}`).join('  \u00B7  ');
  Object.assign(same.style, { font: `clamp(9px, 0.8vw, 11px) ${MONO}`, color: '#6f7fb0', marginTop: 'clamp(6px, 1vh, 10px)', padding: '0 4px' });
  if (f.story) {
    const st = document.createElement('div');
    st.textContent = f.story;
    st.dataset.story = '1';
    Object.assign(st.style, { minHeight: 'var(--storyh, 0px)', font: `italic clamp(11px, 1vw, 13px) ${MONO}`, color: '#e6c8ff', lineHeight: '1.4', marginBottom: 'clamp(6px, 1vh, 10px)', padding: '0 4px' });
    root.append(st);
  }
  root.append(cards, two, wp, ...(f.flight ? [fl] : []), same);
  return root;
}

export interface ShipSummary { name: string; sub: string; tagline: string; colour: string; items: { key: string; title: string; text: string }[] }

/** Den korta sammanfattningen i skeppsvalet (tre förmågor). Siffrorna läses live ur samma värden som de fullständiga korten (SHIP DETAILS), så de kan inte skilja sig åt. */
export function shipSummary(_id: 'klinga'): ShipSummary {
  return {
    name: 'PHANTOM', sub: '', colour: '#19e6ff', tagline: PHANTOM_TAGLINE,
    items: [
      { key: 'V', title: 'OVERDRIVE', text: `${num(TUNING.burstMul)}× fire rate · ${num(TUNING.burstTime)} s · ${num(TUNING.burstCooldown, 0)} s recharge` },
      { key: 'B', title: 'SHOCK WAVE', text: `${num(TUNING.bombRange, 0)}-unit radius · destroys enemies and shots` },
      { key: 'SHIFT', title: 'STEALTH MODE', text: `${num(CLOAK_TIME, 0)} s untouchable · keep flying and shooting` },
    ],
  };
}
