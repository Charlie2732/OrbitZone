// Text över spelet: liv uppe till vänster, kristallmätaren (eller bossens liv) uppe i mitten, och slutskärmen.
import { CRYO_TIME, FILL_GOAL, LIVES, CLOAK_TIME, SWERVE_REST, SWERVE_TIME, type Game, type Reward } from './entities';
import { TUNING } from './tuning';
import { alarmFade, hpFill, T_BRAKE } from './boss1entrance';
import { COMBO_MAX, gradeFor, getRecord, saveRecord, type Grade } from './score';

const css = (el: HTMLElement, s: Partial<CSSStyleDeclaration>) => Object.assign(el.style, s);
const lives = document.createElement('div');
const bar = document.createElement('div');
const label = document.createElement('div');
const track = document.createElement('div');
const fill = document.createElement('div');
const end = document.createElement('div');
// Poäng uppe till höger: poängen, multiplikatorn och en liten mätare som töms medan kombot håller på att ta slut
const scoreEl = document.createElement('div'), scoreText = document.createElement('div'), comboRow = document.createElement('div'), comboText = document.createElement('span'), comboTrack = document.createElement('div'), comboFill = document.createElement('div');
css(scoreEl, { position: 'fixed', top: '12px', right: '14px', zIndex: '5', pointerEvents: 'none', textAlign: 'right', font: 'bold 13px monospace', letterSpacing: '2px', color: '#9fefff', textShadow: '0 0 8px #30b8ff' });
css(scoreText, { font: 'bold 22px monospace', letterSpacing: '3px', color: '#ffffff' });
css(comboRow, { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' });
css(comboTrack, { width: '90px', height: '8px', border: '1px solid #4de1ff', background: 'rgba(4,14,24,0.7)', boxShadow: '0 0 8px rgba(77,225,255,0.5)' });
css(comboFill, { height: '100%', width: '0%', background: 'linear-gradient(90deg,#1aa8ff,#7dfcff)' });
comboTrack.append(comboFill); comboRow.append(comboText, comboTrack); scoreEl.append(scoreText, comboRow);

css(lives, { position: 'fixed', top: '12px', left: '14px', zIndex: '5', pointerEvents: 'none', font: 'bold 22px monospace', letterSpacing: '4px', textShadow: '0 0 8px #ff2a5a' });
css(bar, { position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)', width: 'min(52vw, 520px)', zIndex: '5', pointerEvents: 'none', font: 'bold 13px monospace', letterSpacing: '2px', textAlign: 'center' });
css(label, { marginBottom: '4px' });
css(track, { height: '14px', border: '2px solid #4de1ff', background: 'rgba(4,14,24,0.7)', boxShadow: '0 0 10px rgba(77,225,255,0.5)' });
css(fill, { height: '100%', width: '100%', transformOrigin: 'left center', background: 'linear-gradient(90deg,#1aa8ff,#7dfcff)' });
track.appendChild(fill);
bar.append(label, track);
css(end, { position: 'fixed', inset: '0', zIndex: '20', display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '18px', background: 'rgba(2,4,10,0.72)', color: '#fff', font: 'bold 40px monospace', letterSpacing: '6px', textAlign: 'center', textShadow: '0 0 14px #4de1ff' });

const news = document.createElement('div');
css(news, { position: 'fixed', top: '76px', left: '0', right: '0', zIndex: '6', pointerEvents: 'none', display: 'none', textAlign: 'center', font: 'bold 20px monospace', letterSpacing: '3px', color: '#fff', textShadow: '0 0 12px #4de1ff' });
let newsTimer = 0;

/** En kort rubrik under mätaren, till exempel när du får ett nytt vapen. */
export function announce(text: string): void {
  if (!news.isConnected) document.body.append(news);
  news.textContent = text;
  news.style.display = 'block';
  window.clearTimeout(newsTimer);
  newsTimer = window.setTimeout(() => { news.style.display = 'none'; }, 3000);
}


const memo: Record<string, string | number> = {};
const bombs = document.createElement('div');
css(bombs, { position: 'fixed', top: '42px', left: '14px', zIndex: '5', pointerEvents: 'none', font: 'bold 13px monospace', letterSpacing: '3px', color: '#ffd27a', textShadow: '0 0 8px #ff8a20' });

// Cryo Pulse: liten isblå statusrad (snöflinga och en mätare som töms) medan effekten är aktiv
const cryoEl = document.createElement('div'), cryoTrack = document.createElement('div'), cryoFill = document.createElement('div');
css(cryoEl, { position: 'fixed', top: '92px', left: '14px', zIndex: '5', pointerEvents: 'none', display: 'none', alignItems: 'center', gap: '10px', font: 'bold 13px monospace', letterSpacing: '2px', color: '#bff3ff', textShadow: '0 0 8px #4fc8ff' });
cryoEl.textContent = '\u2744 CRYO';
css(cryoTrack, { width: '70px', height: '6px', border: '1px solid currentColor', borderRadius: '2px', overflow: 'hidden', boxSizing: 'border-box' });
css(cryoFill, { height: '100%', background: 'currentColor', width: '100%' });
cryoTrack.append(cryoFill); cryoEl.append(cryoTrack);

const burstEl = document.createElement('div');
css(burstEl, { position: 'fixed', top: '66px', left: '14px', zIndex: '5', pointerEvents: 'none', display: 'none', alignItems: 'center', gap: '10px', font: 'bold 13px monospace', letterSpacing: '2px' });
const burstLabel = document.createElement('span');
css(burstLabel, { display: 'inline-block', width: 'calc(18ch + 26px)', whiteSpace: 'nowrap' }); // lika bred som den längsta texten, så båda staplarna börjar och slutar på samma ställe
const burstTrack = document.createElement('div');
css(burstTrack, { width: '110px', height: '8px', border: '1px solid currentColor', borderRadius: '2px', overflow: 'hidden', boxSizing: 'border-box' });
const burstFill = document.createElement('div');
css(burstFill, { height: '100%', background: 'currentColor', width: '0%' });
burstTrack.append(burstFill);
burstEl.append(burstLabel, burstTrack);

// Laddningen till slow motion vid en perfekt väjning (en gång per slowEvery sekunder): samma stapel som kraftmätaren.
const slowEl = document.createElement('div');
css(slowEl, { position: 'fixed', top: '88px', left: '14px', zIndex: '5', pointerEvents: 'none', display: 'none', alignItems: 'center', gap: '10px', font: 'bold 13px monospace', letterSpacing: '2px' });
const slowLabel = document.createElement('span');
css(slowLabel, { display: 'inline-block', width: 'calc(18ch + 26px)', whiteSpace: 'nowrap' });
const slowTrack = document.createElement('div');
css(slowTrack, { width: '110px', height: '8px', border: '1px solid currentColor', borderRadius: '2px', overflow: 'hidden', boxSizing: 'border-box' });
const slowFill = document.createElement('div');
css(slowFill, { height: '100%', background: 'currentColor', width: '0%' });
slowTrack.append(slowFill);
slowEl.append(slowLabel, slowTrack);

// Rouletten när POWER-mätaren blivit full (bana 1–2): en liten ruta under mätaren som snurrar och stannar, och en stor text mitt på skärmen när den stannat.
/** Belöningen gick inte att få (maxgräns): visas som en poängbonus, till exempel BOMB FULL — SCORE BONUS. */
const overflowText = (r: Reward): string => `${r === 'bomb' ? 'BOMB FULL' : r === 'shield' ? 'SHIELD ACTIVE' : r === 'life' ? 'LIVES FULL' : 'WEAPON UP'} — SCORE BONUS`;
const REWARD_TEXT: Record<Reward, { name: string; color: string }> = {
  bomb: { name: 'EXTRA BOMB', color: '#ffb21a' }, shield: { name: 'SHIELD', color: '#4de1ff' }, weapon: { name: 'WEAPON UP', color: '#c45cff' }, life: { name: 'EXTRA LIFE', color: '#3dff8e' },
};
const svg = (inner: string): string => `<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" style="vertical-align:-3px;margin-right:8px">${inner}</svg>`;
/** Ikoner per belöning (fasta SVG-strängar, sätts bara när belöningen byts, aldrig varje bildruta). */
const REWARD_ICON: Record<Reward, string> = {
  weapon: svg('<path d="M2 14 8 6l6 8M2 9l6-8 6 8"/>'),
  shield: svg('<path d="M8 1l6 2.5V8c0 3.5-2.5 6-6 7-3.5-1-6-3.5-6-7V3.5z"/>'),
  bomb: svg('<circle cx="7" cy="10" r="5"/><path d="M10 6l3-3"/>'),
  life: svg('<path d="M8 14C2 10 1 6 3.5 4 5.5 2.5 7.5 3.5 8 5c.5-1.5 2.5-2.5 4.5-1C15 6 14 10 8 14z"/>'),
};
// POWER-mätarens återkoppling (fas B): ett kort ljuspuls per kristall, ökande neon när mätaren närmar sig full, och +25 POWER vid Perfect. En animation åt gången.
let lastP = -1, lastFills = -1, pulseAnim: Animation | null = null, perfectSeen = 0, perfectAnim: Animation | null = null;
const perfectEl = document.createElement('div');
css(perfectEl, { position: 'fixed', top: '24px', left: 'calc(50% + 280px)', zIndex: '5', pointerEvents: 'none', opacity: '0', font: 'bold 14px monospace', letterSpacing: '2px', color: '#7dfcff', textShadow: '0 0 8px #30b8ff', whiteSpace: 'nowrap' });
const REWARD_ORDER: Reward[] = ['bomb', 'shield', 'weapon', 'life'];
const rouletteEl = document.createElement('div');
css(rouletteEl, { position: 'fixed', top: '56px', left: '50%', transform: 'translateX(-50%)', zIndex: '5', pointerEvents: 'none', display: 'none', minWidth: '150px', padding: '3px 14px', boxSizing: 'border-box', textAlign: 'center', font: 'bold 15px monospace', letterSpacing: '3px', border: '2px solid currentColor', background: 'rgba(4,14,24,0.75)' });
const rewardBig = document.createElement('div');
css(rewardBig, { position: 'fixed', top: '92px', left: '0', right: '0', zIndex: '6', pointerEvents: 'none', textAlign: 'center', font: 'bold 22px monospace', letterSpacing: '5px', opacity: '0' }); // liten rad under mätaren: skymmer inga fiender eller skott
let rewardTimer = 0;
// WEAPON UP: nedräkning (samma stil som de andra staplarna)
const weaponEl = document.createElement('div');
css(weaponEl, { position: 'fixed', top: '110px', left: '14px', zIndex: '5', pointerEvents: 'none', display: 'none', alignItems: 'center', gap: '10px', font: 'bold 13px monospace', letterSpacing: '2px', color: '#ff8a5a', textShadow: '0 0 8px #ff5a20' });
const weaponLabel = document.createElement('span');
css(weaponLabel, { display: 'inline-block', width: 'calc(18ch + 26px)', whiteSpace: 'nowrap' });
const weaponTrack = document.createElement('div');
css(weaponTrack, { width: '110px', height: '8px', border: '1px solid currentColor', borderRadius: '2px', overflow: 'hidden', boxSizing: 'border-box' });
const weaponFill = document.createElement('div');
css(weaponFill, { height: '100%', background: 'currentColor', width: '100%' });
weaponTrack.append(weaponFill);
weaponEl.append(weaponLabel, weaponTrack);

// Rött pulserande sken i kanterna medan bossen är på väg.
const alarm = document.createElement('div');
css(alarm, { position: 'fixed', inset: '0', zIndex: '4', pointerEvents: 'none', opacity: '0', background: 'radial-gradient(ellipse at center, transparent 45%, rgba(255,20,20,0.5) 100%)' });

const set = (k: string, v: string | number, f: () => void) => { if (memo[k] !== v) { memo[k] = v; f(); } };



function button(text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button'); b.textContent = text;
  css(b, { font: 'bold 18px monospace', letterSpacing: '3px', padding: '10px 22px', background: 'transparent', color: '#7dfcff', border: '2px solid #4de1ff', cursor: 'pointer', pointerEvents: 'auto' });
  b.addEventListener('click', onClick);
  return b;
}

const COMBO_COLORS = ['#6f8aa8', '#4de1ff', '#4dff8a', '#c6ff4d', '#ffe27a', '#ffb020', '#ff6a3a', '#ff3ab8']; // kombomätarens färg per multiplikator (x1–x8)
let endShownAt = 0;

/** Handkontrollen i slutmenyn: upp/ner byter knapp, A trycker. Kort spärr så att man inte råkar trycka mitt i skjutandet. */
export function padMenu(nav: -1 | 0 | 1, ok: boolean): void {
  if (end.style.display !== 'flex') return;
  const buttons = [...end.querySelectorAll('button')];
  let i = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (nav || (ok && i < 0)) {
    i = i < 0 ? 0 : (i + nav + buttons.length) % buttons.length;
    buttons[i]?.focus({ focusVisible: true } as FocusOptions);
    if (nav) return;
  }
  if (ok && performance.now() - endShownAt > 900) buttons[i]?.click();
}

/** Tangentbordet i slutmenyn: Enter eller mellanslag trycker på den markerade knappen (första knappen om ingen är markerad), Pil upp/ner byter. Samma spärr på 0,9 s som handkontrollen, och inget händer innan panelen visas (Game Over väntar 1,5 s). */
window.addEventListener('keydown', (ev) => {
  if (end.style.display !== 'flex') return;
  if (ev.code === 'Enter' || ev.code === 'Space' || ev.code === 'NumpadEnter') { ev.preventDefault(); padMenu(0, true); }
  else if (ev.code === 'ArrowDown' || ev.code === 'ArrowUp') { ev.preventDefault(); padMenu(ev.code === 'ArrowDown' ? 1 : -1, false); }
});

interface EndStats { score: number; record: number; isNew: boolean; grade: Grade | null; time: number; kills: number; bestCombo: number }
const GRADE_COLOR: Record<Grade, string> = { S: '#ffe27a', A: '#7dfcff', B: '#4dff8a', C: '#c9c2e8' };
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const GAME_OVER_DELAY = 1500; // ms
function showEnd(title: string, sub: string, color: string, level: number, next?: () => void, stats?: EndStats): void {
  end.innerHTML = '';
  const h = document.createElement('div'); h.textContent = title; h.style.color = color;
  const s = document.createElement('div'); s.textContent = sub; css(s, { font: '16px monospace', letterSpacing: '2px', color: '#c9c2e8', maxWidth: '80vw' });
  // Ny omgång utan testparametrar; efter game over på bana 2 börjar du om på bana 2.
  const again = button('PLAY AGAIN', () => { try { sessionStorage.setItem('ps.restart', '1'); } catch { /* utan lagring visas menyn som förut */ } window.location.href = window.location.pathname + (level >= 2 && !next && title === 'GAME OVER' ? '?bana=' + level : ''); });
  end.append(h, s);
  if (stats) {
    if (stats.grade) { const g = document.createElement('div'); g.textContent = stats.grade; css(g, { font: 'bold 88px monospace', lineHeight: '1', color: GRADE_COLOR[stats.grade], textShadow: `0 0 24px ${GRADE_COLOR[stats.grade]}` }); end.append(g); }
    const box = document.createElement('div');
    css(box, { display: 'grid', gridTemplateColumns: 'auto auto', columnGap: '36px', rowGap: '6px', font: 'bold 16px monospace', letterSpacing: '2px', color: '#c9c2e8', textAlign: 'left' });
    const rows: [string, string][] = [['SCORE', stats.score.toLocaleString('en-US')], ['RECORD', stats.record.toLocaleString('en-US')], ['TIME', fmtTime(stats.time)], ['ENEMIES SHOT DOWN', String(stats.kills)], ['HIGHEST COMBO', 'x' + stats.bestCombo]];
    for (const [k, v] of rows) { const a = document.createElement('div'); a.textContent = k; const b = document.createElement('div'); b.textContent = v; css(b, { textAlign: 'right', color: '#ffffff' }); box.append(a, b); }
    end.append(box);
    if (stats.isNew) { const n = document.createElement('div'); n.textContent = 'NEW RECORD'; css(n, { font: 'bold 24px monospace', letterSpacing: '5px', color: '#ffe27a', textShadow: '0 0 14px #ffb020' }); end.append(n); }
  }
  if (next) end.append(button('NEXT LEVEL', () => { end.style.display = 'none'; next(); }));
  end.append(again);
  end.style.display = 'flex';
  endShownAt = performance.now();
}

/** Anropas varje bildruta. Rör bara DOM när något ändrats. */
export function updateHud(game: Game, nextLevel: () => void): void {
  if (!bar.isConnected) document.body.append(alarm, scoreEl, lives, bombs, burstEl, cryoEl, slowEl, weaponEl, rouletteEl, rewardBig, perfectEl, bar, end);
  // banintrot: kristallmätaren är dold medan STAGE-texten visas och tonar in när den är borta (hjärtan och BOMB står kvar)
  const hideBar = game.introHold > 0 && !(game.boss.active && game.boss.enter > 0 && game.entranceOn); // bana 1:s boss-entré visar sin mätare även om banintrots text ligger kvar (testlänken ?boss)
  set('introbar', hideBar ? 1 : 0, () => { bar.style.transition = hideBar ? 'none' : 'opacity 0.8s ease'; bar.style.opacity = hideBar ? '0' : '1'; });
  set('introscore', hideBar ? 1 : 0, () => { scoreEl.style.opacity = hideBar ? '0' : '1'; });
  set('score', game.score, () => { scoreText.textContent = game.score.toLocaleString('en-US'); });
  set('combo', game.combo, () => { // ju högre kombo, desto färgstarkare: från svagt blått (x1) via grönt och gult till orange och rosa (x8), med starkare sken
    const c = COMBO_COLORS[Math.min(COMBO_MAX, game.combo) - 1];
    comboText.textContent = 'x' + game.combo + (game.combo >= COMBO_MAX ? ' MAX' : '');
    comboText.style.color = c; comboText.style.textShadow = game.combo > 1 ? `0 0 ${3 + game.combo * 2}px ${c}` : 'none';
    comboTrack.style.borderColor = c; comboTrack.style.boxShadow = game.combo > 1 ? `0 0 ${2 + game.combo * 2}px ${c}` : '0 0 8px rgba(77,225,255,0.5)';
    comboFill.style.background = game.combo > 1 ? c : 'linear-gradient(90deg,#1aa8ff,#7dfcff)';
  });
  set('combobar', Math.round(Math.min(1, game.comboT / TUNING.comboWindow) * 25), () => { comboFill.style.width = `${Math.round(Math.min(1, game.comboT / TUNING.comboWindow) * 25) * 4}%`; });
  set('lives', game.lives, () => { lives.textContent = '♥'.repeat(game.lives) + '♡'.repeat(Math.max(0, LIVES - game.lives)); lives.style.color = '#ff4d7a'; });
  set('bombs', game.bombs, () => { bombs.textContent = `BOMB ${'●'.repeat(game.bombs)}`; });
  // Phantoms överdrift: en jämn stapel som töms medan den är på och fylls medan den laddar; full och blå när den är redo
  const active = game.burstT > 0, ready = game.burstCool <= 0;
  const has = game.burst || game.pierce, name = game.pierce ? 'PIERCE' : 'OVERDRIVE';
  const pct = !has ? 0 : active ? Math.ceil((game.burstT / game.powerTime) * 50) * 2 : ready ? 100 : Math.floor((1 - game.burstCool / (game.powerCooldown + game.powerTime)) * 50) * 2;
  const bstate = !has ? 'off' : `${name}${active ? 'a' : ready ? 'r' : 'c'}${pct}`;
  set('burst', bstate, () => {
    const cT = game.ship.cryoT; cryoEl.style.display = cT > 0 ? 'flex' : 'none'; if (cT > 0) cryoFill.style.width = `${Math.max(0, Math.min(100, (cT / CRYO_TIME) * 100))}%`;
    burstEl.style.display = has ? 'flex' : 'none';
    burstLabel.textContent = name;
    burstFill.style.width = `${pct}%`;
    burstEl.style.color = active ? '#ffe27a' : ready ? '#7fe8ff' : '#9a8ab8';
    burstEl.style.textShadow = active ? '0 0 10px #ffb020' : ready ? '0 0 8px #30b8ff' : 'none';
  });
  // roulett: snurrar (byter ruta ca 14 gånger i sekunden) och stannar på belöningen; stor text mitt på skärmen när den stannat
  const rl = game.roulette, spinning = rl.t >= 0 && !rl.stopped;
  const shown: Reward = spinning ? REWARD_ORDER[Math.floor(rl.t * 14) % 4] : rl.reward;
  set('roulette', rl.t < 0 ? 'off' : `${shown}${spinning ? 's' : 'k'}${rl.bonus}`, () => {
    rouletteEl.style.display = rl.t < 0 ? 'none' : 'block';
    rouletteEl.innerHTML = REWARD_ICON[shown] + (!spinning && rl.bonus > 0 ? overflowText(rl.reward) : REWARD_TEXT[shown].name);
    rouletteEl.style.color = REWARD_TEXT[shown].color;
    rouletteEl.style.boxShadow = spinning ? 'none' : `0 0 14px ${REWARD_TEXT[shown].color}`;
  });
  set('rewardbig', rl.t >= 0 && rl.stopped ? `${game.fills}:${rl.reward}:${rl.bonus}` : 'off', () => {
    window.clearTimeout(rewardTimer);
    if (!(rl.t >= 0 && rl.stopped)) return;
    const r = REWARD_TEXT[rl.reward];
    rewardBig.innerHTML = REWARD_ICON[rl.reward] + (rl.bonus > 0 ? overflowText(rl.reward) : r.name); rewardBig.style.color = r.color; rewardBig.style.textShadow = `0 0 10px ${r.color}`;
    rewardBig.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' }); // en liten pop när belöningen landar
    rewardBig.style.transition = 'none'; rewardBig.style.opacity = '1';
    rewardTimer = window.setTimeout(() => { rewardBig.style.transition = 'opacity 0.8s ease'; rewardBig.style.opacity = '0'; }, 1100);
  });
  // WEAPON UP: nedräkning medan det varar
  const wl = game.weaponT, wPct = Math.ceil((wl / Math.max(0.1, TUNING.weaponUpTime)) * 50) * 2;
  set('weaponup', wl > 0 ? `${Math.ceil(wl * 10)}:${wPct}` : 'off', () => {
    weaponEl.style.display = wl > 0 ? 'flex' : 'none';
    weaponLabel.textContent = `WEAPON UP ${wl.toFixed(1)}`;
    weaponFill.style.width = `${Math.min(100, wPct)}%`;
  });
  // slow motion-laddningen: fylls medan den väntar, full och ljus när nästa perfekta väjning ger slow motion
  const sr = game.ship.slowRest, sReady = sr <= 0, sPct = sReady ? 100 : Math.floor((1 - sr / Math.max(1, TUNING.slowEvery)) * 50) * 2;
  const sShow = !game.skepp2; // skepp 2 har ingen väjning
  // Phantom: samma plats och stil, men mätaren visar osynligheten: CLOAK READY (full), CLOAKED (töms medan skeppet är osynligt), CLOAK (fylls medan den laddar om)
  // Raptor: samma sak för BREAK TURN: BREAK TURN READY (full), BREAK TURN (töms under svängen, och fylls sedan medan den laddar om)
  const ship = game.ship, phantom = game.burst, raptor = game.raptor && !phantom, own = phantom || raptor;
  const activeFor = phantom ? CLOAK_TIME : SWERVE_TIME, restFor = phantom ? SWERVE_REST : SWERVE_REST - SWERVE_TIME; // vilan som återstår när själva förmågan är slut
  const abilOn = own && ship.dodgeLeft > 0, abilReady = own && !abilOn && ship.dodgeRest <= 0;
  const aPct = abilOn ? Math.round((ship.dodgeLeft / activeFor) * 50) * 2 : abilReady ? 100 : Math.round((1 - ship.dodgeRest / restFor) * 50) * 2;
  const mode = own ? (abilOn ? 'k' : abilReady ? 'r' : 'c') : sReady ? 'r' : 'c';
  const mPct = own ? Math.max(0, Math.min(100, aPct)) : sPct;
  set('slowbar', sShow ? `${phantom ? 'p' : raptor ? 'j' : ''}${mode}${mPct}` : 'off', () => {
    slowEl.style.display = sShow ? 'flex' : 'none';
    slowLabel.textContent = phantom ? (abilOn ? 'CLOAKED' : abilReady ? 'CLOAK READY' : 'CLOAK') : raptor ? (abilReady ? 'BREAK TURN READY' : 'BREAK TURN') : sReady ? 'SLOW-MO READY' : 'SLOW-MO';
    slowFill.style.width = `${mPct}%`;
    const lit = own ? abilReady : sReady;
    slowEl.style.color = abilOn ? (phantom ? '#e9b8ff' : '#a8d4ff') : lit ? '#bdf3ff' : '#9a8ab8';
    slowEl.style.textShadow = abilOn ? (phantom ? '0 0 10px #d94dff' : '0 0 10px #3a9bff') : lit ? '0 0 8px #60d8ff' : 'none';
  });

  const boss = game.boss;
  const ent = boss.active && boss.enter > 0 && game.entranceOn ? game.entr.t : -1; // bana 1:s filmiska entré (-1 = ingen): varningsramen tonar ut före vågen, mätaren fylls under aktiveringen
  const pulse = boss.active && boss.enter > 0 ? Math.round((0.35 + 0.65 * Math.abs(Math.sin(boss.enter * 4))) * (ent >= 0 ? alarmFade(ent) : 1) * 20) / 20 : 0;
  set('alarm', pulse, () => { alarm.style.opacity = String(pulse); });
  if (boss.active) {
    set('mode', 'boss', () => { track.style.borderColor = '#ff5a46'; track.style.boxShadow = '0 0 10px rgba(255,60,40,0.55)'; fill.style.background = 'linear-gradient(90deg,#ff2a1a,#ff7a3a)'; label.style.color = '#ffb0a0'; label.textContent = 'BOSS'; bar.style.display = 'block'; });
    const shown = ent >= 0 ? hpFill(ent) : 1; // bara utseende: riktiga hp ändras inte
    set('fill', `${ent >= 0 ? 'e' : 'n'}${Math.round((boss.hp / boss.maxHp) * shown * 500)}`, () => { fill.style.transform = `scaleX(${Math.max(0, (boss.hp / boss.maxHp) * shown)})`; });
    set('barvis', ent >= 0 && ent < T_BRAKE ? 'h' : 'v', () => { bar.style.visibility = ent >= 0 && ent < T_BRAKE ? 'hidden' : 'visible'; });
  } else if (game.bossDone || (game.level > 2 && game.fills >= 2)) { // bana 1–2: POWER göms aldrig; bana 3–4: mätaren försvinner efter andra rundan
    set('mode', 'none', () => { bar.style.display = 'none'; });
  } else if (game.level <= 2) {
    set('mode', 'power', () => { track.style.borderColor = '#4de1ff'; track.style.boxShadow = '0 0 10px rgba(77,225,255,0.5)'; fill.style.background = 'linear-gradient(90deg,#1aa8ff,#7dfcff)'; label.style.color = '#9fefff'; bar.style.display = 'block'; });
    const goal = game.fillGoal(), p = Math.min(goal, Math.round(game.crystalPoints)), ratio = p / goal;
    set('fill', `${game.fills}:${p}:${goal}`, () => {
      fill.style.transform = `scaleX(${ratio})`; label.textContent = `POWER ${p} / ${goal}`;
      track.style.boxShadow = `0 0 ${Math.round(8 + ratio * 16)}px rgba(77,225,255,${(0.4 + ratio * 0.5).toFixed(2)})`; // neonen växer mjukt när mätaren närmar sig full
      if (game.fills === lastFills && p > lastP) { pulseAnim?.cancel(); pulseAnim = track.animate([{ filter: 'brightness(1.9)' }, { filter: 'brightness(1)' }], { duration: 260, easing: 'ease-out' }); } // kort puls när en kristall absorberas
      lastP = p; lastFills = game.fills;
    });
    set('perfect', String(game.perfectCount), () => {
      if (game.perfectCount > perfectSeen) { perfectEl.textContent = '+25 POWER'; perfectAnim?.cancel(); perfectAnim = perfectEl.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 1, transform: 'translateY(-4px)', offset: 0.6 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 1100, fill: 'forwards' }); }
      perfectSeen = game.perfectCount;
    });
  } else {
    // Första fyllningen är blå, den andra grön (efter den kommer bossen).
    const green = game.fills >= 1;
    set('mode', green ? 'green' : 'blue', () => {
      const c = green ? ['#4dff8a', 'rgba(77,255,138,0.5)', 'linear-gradient(90deg,#12b85a,#8dffb0)', '#b6ffcd'] : ['#4de1ff', 'rgba(77,225,255,0.5)', 'linear-gradient(90deg,#1aa8ff,#7dfcff)', '#9fefff'];
      track.style.borderColor = c[0]; track.style.boxShadow = `0 0 10px ${c[1]}`; fill.style.background = c[2]; label.style.color = c[3]; bar.style.display = 'block';
    });
    const p = Math.min(FILL_GOAL, Math.round(game.crystalPoints));
    set('fill', `${game.fills}:${p}`, () => { fill.style.transform = `scaleX(${p / FILL_GOAL})`; label.textContent = `CRYSTALS ${p} / ${FILL_GOAL}   (${game.fills + 1} of 2)`; });
  }
  const shipKey = game.skepp2 ? 'skepp2' : game.raptor ? 'jakt' : 'klinga';
  const results = (won: boolean): EndStats => { // rekordet jämförs och sparas en gång när slutskärmen visas
    const record = getRecord(shipKey, game.level), isNew = game.score > record;
    if (isNew) saveRecord(shipKey, game.level, game.score);
    return { score: game.score, record: Math.max(record, game.score), isNew, grade: won ? gradeFor(game.score) : null, time: game.runTime, kills: game.kills, bestCombo: game.bestCombo };
  };
  if (game.state === 'over') set('end', 'over', () => { const st = results(false); window.setTimeout(() => { if (game.state === 'over') showEnd('GAME OVER', 'All lives lost.', '#ff4d7a', game.level, undefined, st); }, GAME_OVER_DELAY); }); // poäng och rekord registreras direkt; bara panelen väntar så att dödsexplosionen syns (inget att trycka på under tiden)
  else if (game.state === 'won') {
    set('end', 'won', () => (game.level === 1
      ? showEnd('YOU WIN!', 'The boss is defeated. Level 2: the desert.', '#7dfcff', 1, nextLevel, results(true))
      : showEnd('YOU WIN!', 'You have cleared both levels.', '#7dfcff', 2, undefined, results(true))));
  } else set('end', 'play', () => { end.style.display = 'none'; });
}
