// Phantom: den militära dossiern under SHIP SELECT → SHIP DETAILS (fyra flikar). Ren DOM och CSS, ingen rendering. Siffrorna läses ur spelets egna värden (TUNING och konstanterna i entities.ts).
import { TUNING } from './tuning';
import { LIVES, BOMBS, MAX_BOMBS, BOMB_BOSS, SWERVE_REST, CLOAK_TIME } from './entities';

export const PHANTOM_TAGLINE = 'An experimental strike fighter combining advanced human military engineering with extraterrestrial technology.';

/** Den officiella bakgrundshistorien, ord för ord (ändra inte). */
export const PROJECT_PHANTOM_TITLE = 'PROJECT PHANTOM';
export const PROJECT_PHANTOM_MOTTO = 'BUILT BY HUMANITY. POWERED BY THE ENEMY.';
export const PROJECT_PHANTOM_STORY: string[] = [
  "When an unknown alien fleet invaded Earth, humanity's conventional military forces were overwhelmed by technology that defied the known laws of physics.",
  'By studying recovered alien spacecraft and reverse engineering their technology, military scientists launched Project Phantom, a classified development program dedicated to creating a new generation of combat aircraft.',
  'The result was Phantom, an experimental strike fighter combining advanced human military engineering with extraterrestrial technology.',
  'Powered by twin gravity cores, Phantom possesses exceptional maneuverability, allowing it to perform movements impossible for conventional aircraft.',
  "Its advanced plasma weaponry delivers concentrated energy projectiles, while its Cloak system allows the fighter to temporarily evade enemy detection. The Overdrive system pushes its energy output beyond normal operational limits, dramatically increasing firepower. Phantom is also equipped with Shock Wave bombs designed to destroy surrounding enemies and neutralize incoming projectiles.",
  "With Earth's defenses facing collapse, Phantom was deployed into active combat before its technology was fully understood.",
  "Humanity would fight the invasion with the enemy's own technology.",
];

const num = (v: number, d = 1): string => String(Number(v.toFixed(d)));
type Section = { title: string; text: string[]; key?: string; span?: number };

export function technologySections(): Section[] {
  const accX = num(Math.log(20) / TUNING.alnAccX, 2), accY = num(Math.log(20) / TUNING.alnAccY, 2), glide = num(TUNING.shipSpeedAngular / TUNING.alnBrakeX);
  return [
    { title: 'TWIN GRAVITY CORES', span: 2, text: [
      'Two gravity cores sit side by side behind the cockpit. Together they supply all of the fighter\'s energy, powering its movement, its weapons and its abilities.',
      'Each core is visible through the hull as a turquoise ring. The glow is dim while Phantom is at rest, brightens in flight, surges under acceleration and reaches its peak during Overdrive.'] },
    { title: 'GRAVITY PROPULSION', span: 2, text: [
      'Phantom has no conventional engines and no exhaust flame. The cores shape the gravitational field around the hull, so the fighter is pulled through the air instead of pushed.',
      `Response is immediate: Phantom reaches 95% of its top speed in ${accX} s sideways and ${accY} s up and down, and reverses at once. Nothing brakes the hull physically, so it glides about ${glide} units when the pilot lets go.`] },
    { title: 'GRAVITY PIVOT', span: 2, text: [
      'Phantom turns without banking through a wide arc. The hull rotates around its own centre while the gravity field redirects the fighter immediately.',
      `The heading changes the instant the pilot steers the other way. The hull itself completes its rotation in ${num(TUNING.alrTime, 2)} s, which is what gives Phantom its distinctive, fluid movement.`] },
    { title: 'ENERGY DISTRIBUTION', span: 4, text: [
      'Turquoise energy channels run along the nose and across the wings, with bright markings on the crescent shaped outer wings. They carry power from the twin cores to the whole airframe.',
      'The channels show the state of the energy system at a glance: subdued at rest, intense in flight, stronger under acceleration and at maximum power during Overdrive.',
      'During Overdrive activation, a surge of turquoise energy travels across the airframe as the twin gravity cores increase their energy output beyond normal operational limits.'] },
    { title: 'PHANTOM TACTICAL AI', span: 2, text: [
      'An integrated artificial intelligence system designed to support the pilot during combat. Phantom Tactical AI provides real-time voice notifications regarding weapon status, stealth systems, incoming threats and mission progress, allowing the pilot to remain focused on combat.'] },
  ];
}

export function abilitySections(): Section[] {
  const rate = TUNING.fireRate, range = num(TUNING.bulletSpeed * TUNING.bulletLife, 0);
  return [
    { title: 'PLASMA WEAPONS', key: 'SPACE', text: [
      'The nose cannon fires concentrated plasma projectiles that travel in a straight line around the arena.',
      `${num(rate)} shots per second, projectile speed ${num(TUNING.bulletSpeed, 0)} units per second, range ${range} units. Hold the fire key to shoot continuously.`] },
    { title: 'WEAPON UP', text: [
      'A weapon upgrade awarded by the reward system when the POWER meter fills. Crystals from destroyed enemies fill the meter.',
      `Phantom fires three plasma shots at once in a ${num(TUNING.weaponUpFan, 0)} degree fan for ${num(TUNING.weaponUpTime, 0)} s, covering far more space in front of the nose.`] },
    { title: 'OVERDRIVE', key: 'V', text: [
      'The Overdrive system pushes the gravity cores beyond their normal operating limits and floods the weapons with extra energy.',
      `Fire rate is multiplied by ${num(TUNING.burstMul)} (${num(rate * TUNING.burstMul)} shots per second) for ${num(TUNING.burstTime)} s. Recharge time: ${num(TUNING.burstCooldown, 0)} s.`] },
    { title: 'STEALTH MODE', key: 'SHIFT', span: 2, text: [
      'Stealth Mode bends light around the hull and makes Phantom see through like glass. Enemy fire passes straight through the fighter.',
      `Invisible and untouchable for ${num(CLOAK_TIME, 0)} s, while you keep flying and shooting. Ready again ${num(SWERVE_REST)} s after Phantom reappears. `,
      `Perfect Stealth: activating Stealth Mode at the last possible moment triggers Perfect Stealth, temporarily slowing the surrounding battlefield and allowing the pilot to react to imminent threats (at most once every ${num(TUNING.slowEvery, 0)} s).`] },
    { title: 'SHOCK WAVE', key: 'B', text: [
      'Releases a powerful gravity shock wave that destroys nearby enemies and neutralizes incoming projectiles.',
      `Reaches ${num(TUNING.bombRange, 0)} units around Phantom and destroys the enemies and the enemy shots inside it. Against a boss it removes ${num(BOMB_BOSS * 100, 0)}% of its health. You start each level with ${BOMBS} bombs and can carry up to ${MAX_BOMBS}.`] },
  ];
}

export function specRows(): [string, string][] {
  const rate = TUNING.fireRate;
  return [
    ['MAXIMUM SPEED', `${num(TUNING.shipSpeedAngular, 0)} units/s around the arena, ${num(TUNING.shipSpeedVertical)} units/s up and down`],
    ['ACCELERATION', `95% of top speed in ${num(Math.log(20) / TUNING.alnAccX, 2)} s sideways and ${num(Math.log(20) / TUNING.alnAccY, 2)} s vertically`],
    ['MANEUVERABILITY', `Instant reversal, glide of ${num(TUNING.shipSpeedAngular / TUNING.alnBrakeX)} units at full speed, hull rotation ${num(TUNING.alrTime, 2)} s`],
    ['WEAPON PERFORMANCE', `${num(rate)} shots/s, projectile speed ${num(TUNING.bulletSpeed, 0)} units/s, range ${num(TUNING.bulletSpeed * TUNING.bulletLife, 0)} units. Overdrive ${num(rate * TUNING.burstMul)} shots/s. Weapon Up: three shots in a ${num(TUNING.weaponUpFan, 0)} degree fan`],
    ['ABILITY DURATION', `Overdrive ${num(TUNING.burstTime)} s, Stealth ${num(CLOAK_TIME, 0)} s, Weapon Up ${num(TUNING.weaponUpTime, 0)} s`],
    ['RECHARGE TIME', `Overdrive ${num(TUNING.burstCooldown, 0)} s, Stealth ready ${num(SWERVE_REST)} s after reappearing, slow motion at most every ${num(TUNING.slowEvery, 0)} s`],
    ['LIVES AND BOMBS', `${LIVES} lives, ${BOMBS} bombs at the start of a level, up to ${MAX_BOMBS}`],
  ];
}

export const DOSSIER_TABS = ['PROJECT PHANTOM', 'TECHNOLOGY', 'WEAPONS & ABILITIES', 'SPECIFICATIONS'] as const;

export const DOSSIER_CSS = `
.ss-det:has(.pd){background:rgba(4,8,16,.95)}
.pd{display:flex;flex-direction:column;height:calc(var(--u)*36)}
.pd-tabs{display:flex;gap:calc(var(--u)*.8);margin:0 0 calc(var(--u)*1.2);border-bottom:1px solid rgba(25,230,255,.35)}
.pd-tab{font:inherit;background:transparent;border:0;border-bottom:calc(var(--u)*.25) solid transparent;color:#9fc4cc;padding:calc(var(--u)*.7) calc(var(--u)*1.6);font-size:calc(var(--u)*1.05);letter-spacing:.2em;cursor:pointer}
.pd-tab:hover{color:#fff}
.pd-tab.pd-on{color:#e9fdff;border-bottom-color:var(--c);text-shadow:0 0 calc(var(--u)*.7) var(--c)}
.pd-body{flex:1;overflow:auto;padding-right:calc(var(--u)*.8);color:#dce8ee;font-size:calc(var(--u)*1.1);line-height:1.55;font-family:'Segoe UI',system-ui,sans-serif;letter-spacing:.02em}
.pd-pane{display:none}.pd-pane.pd-on{display:block}
.pd-h{font-size:calc(var(--u)*1.9);letter-spacing:.2em;color:#f2fdff;font-weight:600;text-shadow:0 0 calc(var(--u)*.7) var(--c)}
.pd-m{font-size:calc(var(--u)*1.05);letter-spacing:.28em;color:var(--c);margin:calc(var(--u)*.3) 0 calc(var(--u)*1.1)}
.pd-p{margin:0 0 calc(var(--u)*.9);max-width:calc(var(--u)*80)}
.pd-grid{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*1.1) calc(var(--u)*2.4)}
.pd-sec{border-left:calc(var(--u)*.2) solid var(--c);padding-left:calc(var(--u)*1.1)}
.pd-sec h3{margin:0 0 calc(var(--u)*.4);font-size:calc(var(--u)*1.15);letter-spacing:.2em;color:var(--c);font-weight:600}
.pd-sec h3 span{margin-left:calc(var(--u)*.8);padding:0 calc(var(--u)*.6);border:1px solid var(--c);border-radius:calc(var(--u)*.3);color:#e9fdff;font-size:calc(var(--u)*.85);letter-spacing:.12em}
.pd-sec p{margin:0 0 calc(var(--u)*.5);font-size:calc(var(--u)*1)}
.pd-grid3{grid-template-columns:1fr 1fr 1fr}
.pd-grid6{grid-template-columns:repeat(6,1fr)}
.pd-spec{display:grid;grid-template-columns:calc(var(--u)*20) 1fr;gap:calc(var(--u)*.7) calc(var(--u)*1.6)}
.pd-spec b{color:var(--c);letter-spacing:.16em;font-size:calc(var(--u)*1)}
.pd-spec span{font-size:calc(var(--u)*1.05)}
`;

const mk = (tag: string, cls = '', text = ''): HTMLElement => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = cls === 'pd-p' ? text : text.replace(/(d) (s|units)(?![a-z])/g, '$1 $2'); return e; };

function sectionBlock(s: Section): HTMLElement {
  const d = mk('div', 'pd-sec'), h = mk('h3', '', s.title);
  if (s.key) h.append(mk('span', '', s.key));
  if (s.span) d.style.gridColumn = 'span ' + s.span;
  d.append(h); for (const t of s.text) d.append(mk('p', '', t));
  return d;
}

export interface Dossier { el: HTMLElement; tab(): number; setTab(i: number): void; step(dir: number): void }

export function buildPhantomDossier(): Dossier {
  const el = mk('div', 'pd'), bar = mk('div', 'pd-tabs'), body = mk('div', 'pd-body');
  bar.setAttribute('role', 'tablist');
  const panes: HTMLElement[] = [], tabs: HTMLButtonElement[] = [];
  const p0 = mk('div', 'pd-pane'); p0.append(mk('div', 'pd-h', PROJECT_PHANTOM_TITLE), mk('div', 'pd-m', PROJECT_PHANTOM_MOTTO)); for (const t of PROJECT_PHANTOM_STORY) p0.append(mk('p', 'pd-p', t));
  const p1 = mk('div', 'pd-pane'), g1 = mk('div', 'pd-grid pd-grid6'); for (const s of technologySections()) g1.append(sectionBlock(s)); p1.append(g1);
  const p2 = mk('div', 'pd-pane'), g2 = mk('div', 'pd-grid pd-grid3'); for (const s of abilitySections()) g2.append(sectionBlock(s)); p2.append(g2);
  const p3 = mk('div', 'pd-pane'), g3 = mk('div', 'pd-spec'); for (const [k, v] of specRows()) g3.append(mk('b', '', k), mk('span', '', v)); p3.append(g3);
  panes.push(p0, p1, p2, p3); body.append(...panes);
  let cur = 0;
  const setTab = (i: number): void => { cur = (i + panes.length) % panes.length; panes.forEach((p, k) => p.classList.toggle('pd-on', k === cur)); tabs.forEach((t, k) => { t.classList.toggle('pd-on', k === cur); t.setAttribute('aria-selected', String(k === cur)); }); body.scrollTop = 0; };
  DOSSIER_TABS.forEach((name, i) => { const b = mk('button', 'pd-tab', name) as HTMLButtonElement; b.type = 'button'; b.tabIndex = -1; b.setAttribute('role', 'tab'); b.addEventListener('click', () => setTab(i)); tabs.push(b); bar.append(b); });
  el.append(bar, body); setTab(0);
  return { el, tab: () => cur, setTab, step: (d) => setTab(cur + d) };
}
