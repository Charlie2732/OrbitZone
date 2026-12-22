// Text över spelet: liv uppe till vänster, kristallmätaren (eller bossens liv) uppe i mitten, och slutskärmen.
import { CRYO_TIME, FILL_GOAL, LIVES, CLOAK_TIME, SWERVE_REST, SWERVE_TIME, type Game, type Reward } from './entities';
import { TUNING } from './tuning';
import { alarmFade, hpFill, T_BRAKE } from './boss1entrance';
import { COMBO_MAX, gradeFor, getRecord, saveRecord, type Grade } from './score';

const css = (el: HTMLElement, s: Partial<CSSStyleDeclaration>) => Object.assign(el.style, s);
// Premium HUD (D3.9): alla mått i enheten --hu (en procent av bredden på en 16:9-yta, begränsad av höjden), så ramen följer skärmstorleken utan att skymma stridsområdet.
const HUD_K = 0.9; // hela gameplay-HUD:en i 90 % av den ursprungliga storleken; ramarna står kvar vid skärmens kanter (P) och anslutningarna förlängs till kraftmätaren (frameSvg)
document.documentElement.style.setProperty('--hu', `calc(min(1vw, 1.7778vh) * ${HUD_K})`);
const H = (n: number): string => `calc(var(--hu) * ${n})`;
const P = (n: number): string => H(n / HUD_K); // lägen mot skärmens kanter: oskalade, så ramarna står kvar vid kanterna
// Exo 2 (SIL OFL, lokala WOFF2-filer i public/fonts/, ingen extern hämtning): SemiBold 600 för etiketter och mätare, Bold 700 för poäng och stora siffror.
const FONT_BASE = import.meta.env.BASE_URL;
const fontStyle = document.createElement('style');
fontStyle.textContent = `@font-face{font-family:'Exo 2';font-weight:600;font-style:normal;font-display:swap;src:url(${FONT_BASE}fonts/exo-2-latin-600-normal.woff2) format('woff2')}@font-face{font-family:'Exo 2';font-weight:700;font-style:normal;font-display:swap;src:url(${FONT_BASE}fonts/exo-2-latin-700-normal.woff2) format('woff2')}`;
document.head.append(fontStyle);
const FAM = "'Exo 2', 'Segoe UI', Arial, sans-serif";
const HF = `600 ${H(1)} ${FAM}`;
const SVGNS = 'http://www.w3.org/2000/svg';
/** Ramarna som i referensen (öppna, tunna, utan bakgrundslåda): vänster och höger har sina egna vinklar, den nedre linjen tonar bort mot mitten och en kort anslutning leder till kraftmätaren. Måtten är avmätta ur Godkänd HUD.png.png (px / 16,72 = enheter). */
let frameId = 0;
function frameSvg(right: boolean, extra = 0, narrow = 0): SVGSVGElement { // provläget (vänster ram): extra sänker nederkanten, narrow flyttar den sneda högerkanten åt vänster (anslutningen till POWER-mätaren blir lika mycket längre); narrow > 0 ger också den mörka bottnen
  const W = 33.3, Hh = 6.6 + extra, id = 'hf' + frameId++;
  const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`); svg.setAttribute('preserveAspectRatio', 'none');
  css(svg as unknown as HTMLElement, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible' });
  const defs = document.createElementNS(SVGNS, 'defs'), g = document.createElementNS(SVGNS, 'linearGradient');
  const [fx, tx] = right ? [31.5, 13] : [1.8, 19];
  const linkL = (49.1 / HUD_K - 16.93).toFixed(2), linkR = (50.2 - 49.1 / HUD_K).toFixed(2); // anslutningens ände mot kraftmätaren: samma avstånd till mätaren som i full storlek (32,17 respektive 1,1 när HUD_K = 1)
  for (const [k, v] of [['id', id], ['gradientUnits', 'userSpaceOnUse'], ['x1', String(fx)], ['y1', '0'], ['x2', String(tx)], ['y2', '0']]) g.setAttribute(k, v);
  for (const [o, op] of [['0', '0.9'], ['1', '0']]) { const st = document.createElementNS(SVGNS, 'stop'); st.setAttribute('offset', o); st.setAttribute('stop-color', '#35d6e8'); st.setAttribute('stop-opacity', op); g.append(st); }
  defs.append(g); svg.append(defs);
  const mk = (tag: string, a: Record<string, string>): void => { const el = document.createElementNS(SVGNS, tag); for (const k in a) el.setAttribute(k, a[k]); svg.append(el); };
  const line = { fill: 'none', 'stroke-width': '1', 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' };
  const tx1 = 27.03 - narrow, tx2 = 29.78 - narrow; // övre kantens slut och den sneda kantens nedre ände
  if (!right && narrow > 0) { // provläget: mörk botten innanför ramen som tonar ut åt höger, så bakgrunden (energiringen) inte stör texten
    const bg = document.createElementNS(SVGNS, 'linearGradient');
    for (const [k, v] of [['id', id + 'b'], ['gradientUnits', 'userSpaceOnUse'], ['x1', '0'], ['y1', '0'], ['x2', String(tx2 + 2)], ['y2', '0']]) bg.setAttribute(k, v);
    for (const [o, op] of [['0', '0.8'], ['0.8', '0.8'], ['1', '0']]) { const st = document.createElementNS(SVGNS, 'stop'); st.setAttribute('offset', o); st.setAttribute('stop-color', '#040612'); st.setAttribute('stop-opacity', op); bg.append(st); }
    defs.append(bg);
    mk('polygon', { fill: `url(#${id}b)`, stroke: 'none', points: `1.8,${6.46 + extra} 0.06,${4.49 + extra} 0.06,2.21 1.8,0.54 ${tx1},0.54 ${tx2},3.35 ${tx2 + 2},3.35 ${tx2 + 2},${6.46 + extra}` });
  }
  if (!right) { // vänster: snedkantad övre vänster/nedre vänster, övre kant som viker ned mot anslutningen vid POWER-mätaren
    mk('polyline', { ...line, stroke: '#35d6e8', points: `1.8,${6.46 + extra} 0.06,${4.49 + extra} 0.06,2.21 1.8,0.54 ${tx1},0.54 ${tx2},3.35 ` + linkL + ',3.35' });
    mk('line', { ...line, stroke: `url(#${id})`, x1: '1.8', y1: String(6.46 + extra), x2: '19', y2: String(6.46 + extra) });
  } else { // höger: spegelvänd anslutning, avfasade högra hörn, nedre linjen tonar bort åt vänster
    mk('polyline', { ...line, stroke: '#35d6e8', points: linkR + ',3.35 3.5,3.35 6.3,0.54 31.5,0.54 33.2,2.21 33.2,4.49 31.5,6.46' });
    mk('line', { ...line, stroke: `url(#${id})`, x1: '31.5', y1: '6.46', x2: '13', y2: '6.46' });
  }
  return svg;
}
const topShade = document.createElement('div');
css(topShade, { position: 'fixed', top: '0', left: '0', right: '0', height: H(7.4), zIndex: '4', pointerEvents: 'none', background: 'linear-gradient(to bottom, rgba(4,6,18,0.82), rgba(4,6,18,0.5) 60%, rgba(4,6,18,0))' });
const leftPanel = document.createElement('div'), rightPanel = document.createElement('div'), extras = document.createElement('div');
css(leftPanel, { position: 'fixed', top: '0', left: `calc(50% - ${P(49.1)})`, // HUD-lagret är ett 16:9-block centrerat i vyn: ramarna och anslutningarna ligger då alltid exakt mot kraftmätaren, även i en bredare vy (till exempel 1920 × 921)
  width: H(33.3), height: H(6.6), zIndex: '5', pointerEvents: 'none' });
css(rightPanel, { position: 'fixed', top: '0', right: `calc(50% - ${P(49.1)})`, width: H(33.3), height: H(6.6), zIndex: '5', pointerEvents: 'none' });
css(extras, { position: 'fixed', top: H(7.2), left: `calc(50% - ${P(49.1)} + ${H(1.1)})`, zIndex: '5', pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: H(0.5) });
const hudLabel = (t: string, w?: string): HTMLSpanElement => { const e = document.createElement('span'); e.textContent = t; css(e, { color: '#fff', font: HF, letterSpacing: '0.1em', whiteSpace: 'nowrap', ...(w ? { display: 'inline-block', width: w } : {}) }); return e; };
const hudRow = (top: number): HTMLDivElement => { const r = document.createElement('div'); css(r, { position: 'absolute', left: H(2.7), top: H(top), height: H(1.2), display: 'flex', alignItems: 'center', gap: H(0.9) }); return r; };
const lives = document.createElement('span');
const bar = document.createElement('div');
const label = document.createElement('div');
const track = document.createElement('div');
const fill = document.createElement('div');
const end = document.createElement('div');
// Poäng uppe till höger: poängen, multiplikatorn och en liten mätare som töms medan kombot håller på att ta slut
const scoreEl = document.createElement('div'), scoreText = document.createElement('div'), comboRow = document.createElement('div'), comboText = document.createElement('span'), comboTrack = document.createElement('div'), comboFill = document.createElement('div');
css(scoreEl, { position: 'absolute', top: '0', right: '0', width: H(33.3), height: H(6.6), pointerEvents: 'none', textAlign: 'right', font: HF, letterSpacing: '0.08em', color: '#fff' });
css(scoreText, { position: 'absolute', right: H(2.6), top: H(1.0), font: `700 ${H(1.85)} ${FAM}`, letterSpacing: '0.09em', color: '#ffffff' });
css(comboRow, { position: 'absolute', right: H(2.6), top: H(3.95), display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: H(0.6), font: `600 ${H(1)} ${FAM}`, letterSpacing: '0.08em' });
css(comboTrack, { width: H(8.3), height: H(0.8), border: '1px solid #4de1ff', borderRadius: H(0.15), background: 'rgba(4,14,24,0.7)', boxSizing: 'border-box', marginLeft: H(0.5) });
css(comboFill, { height: '100%', width: '0%', background: 'linear-gradient(90deg,#1aa8ff,#7dfcff)' });
const comboLabel = document.createElement('span'); comboLabel.textContent = 'COMBO'; comboLabel.style.color = '#fff';
comboTrack.append(comboFill); comboRow.append(comboLabel, comboText, comboTrack); scoreEl.append(frameSvg(true), scoreText, comboRow);

css(lives, { display: 'inline-flex', alignItems: 'center', justifyContent: 'space-between', width: H(4.08), lineHeight: '1' }); // samma bredd som de tre hjärtana tog, så att avdelaren och SHOCK WAVE står kvar
// Livsikoner: en liten statisk bild (stiliserad Phantom-silhuett, public/hud/phantom-life.png) som återanvänds för alla liv. Skapas en gång; bara opaciteten ändras när antalet liv ändras.
const lifeIcons: HTMLImageElement[] = [];
const addLifeIcon = (): void => { const im = document.createElement('img'); im.src = `${import.meta.env.BASE_URL}hud/phantom-life.png`; im.alt = ''; im.draggable = false; css(im, { width: H(1.2), height: 'auto', display: 'block', minWidth: '0', flexShrink: '1' }); lifeIcons.push(im); lives.append(im); };
for (let i = 0; i < LIVES; i++) addLifeIcon();
/** Visar n liv av minst LIVES platser. Fler än tre liv (EXTRA LIFE, upp till TUNING.maxLives) får egna ikoner med samma avstånd, så raden växer åt höger som hjärtana gjorde; över fem liv hålls bredden kvar och ikonerna krymper så att alla ryms i panelen. Körs bara när antalet liv ändras. */
function showLives(n: number): void {
  const slots = Math.max(LIVES, n);
  while (lifeIcons.length < slots) addLifeIcon();
  for (let i = 0; i < lifeIcons.length; i++) { lifeIcons[i].style.display = i < slots ? 'block' : 'none'; lifeIcons[i].style.opacity = i < n ? '1' : '0.22'; }
  lives.style.width = H(Math.min(6.96, 1.2 + 1.44 * (slots - 1))); // 3 liv = 4,08 (godkänt läge), 5 liv = 6,96
}
css(bar, { position: 'fixed', top: H(0.84), left: '50%', transform: 'translateX(-50%)', width: H(31.7), zIndex: '5', pointerEvents: 'none', font: `600 ${H(1.25)} ${FAM}`, letterSpacing: '0.16em', textAlign: 'center' });
css(label, { marginBottom: H(0.53), lineHeight: H(1.2) + '' });
css(track, { height: H(1.14), border: '1.5px solid #4de1ff', boxSizing: 'border-box', background: 'rgba(4,14,24,0.7)', boxShadow: '0 0 10px rgba(77,225,255,0.5)' });
css(fill, { height: '100%', width: '100%', transformOrigin: 'left center', background: 'linear-gradient(90deg,#1aa8ff,#7dfcff)' });
track.appendChild(fill);
bar.append(label, track);
css(end, { position: 'fixed', inset: '0', zIndex: '20', display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '18px', background: 'rgba(2,4,10,0.72)', color: '#fff', font: 'bold 40px monospace', letterSpacing: '6px', textAlign: 'center', textShadow: '0 0 14px #4de1ff' });

const news = document.createElement('div');
css(news, { position: 'fixed', top: H(4.45), left: '0', right: '0', zIndex: '6', pointerEvents: 'none', display: 'none', textAlign: 'center', alignItems: 'center', justifyContent: 'center', gap: H(1.8), font: `600 ${H(1.4)} ${FAM}`, letterSpacing: '0.2em', color: '#fff', textShadow: '0 0 12px #4de1ff' });
const newsText = document.createElement('span'), newsL = document.createElement('span'), newsR = document.createElement('span');
for (const [e, d] of [[newsL, 'to left'], [newsR, 'to right']] as const) css(e, { width: H(3), height: '1px', background: `linear-gradient(${d}, rgba(120,230,255,0.6), rgba(120,230,255,0))`, flex: 'none' });
news.append(newsL, newsText, newsR);
let newsTimer = 0;

/** En kort rubrik under mätaren, till exempel när du får ett nytt vapen. */
export function announce(text: string): void {
  if (!news.isConnected) document.body.append(news);
  newsText.textContent = text;
  news.style.display = 'flex';
  window.clearTimeout(newsTimer);
  newsTimer = window.setTimeout(() => { news.style.display = 'none'; }, 3000);
}


const memo: Record<string, string | number> = {};
const bombs = document.createElement('span'), bombLabel = hudLabel('SHOCK WAVE');
css(bombs, { font: `700 ${H(1.1)} ${FAM}`, letterSpacing: '0.3em', color: '#ffb21a', textShadow: '0 0 6px rgba(255,138,32,0.6)' });

// Cryo Pulse: liten isblå statusrad (snöflinga och en mätare som töms) medan effekten är aktiv
const cryoEl = document.createElement('div'), cryoTrack = document.createElement('div'), cryoFill = document.createElement('div');
css(cryoEl, { display: 'none', alignItems: 'center', gap: H(0.8), font: HF, letterSpacing: '0.1em', color: '#bff3ff', textShadow: '0 0 8px #4fc8ff' });
cryoEl.textContent = '\u2744 CRYO';
css(cryoTrack, { width: H(5), height: H(0.5), border: '1px solid currentColor', borderRadius: '2px', overflow: 'hidden', boxSizing: 'border-box' });
css(cryoFill, { height: '100%', background: 'currentColor', width: '100%' });
cryoTrack.append(cryoFill); cryoEl.append(cryoTrack);

const burstEl = document.createElement('div');
css(burstEl, { display: 'none', alignItems: 'center', gap: H(0.45), font: HF, letterSpacing: '0.1em' });
const burstLabel = document.createElement('span');
css(burstLabel, { display: 'inline-block', width: H(6.6), whiteSpace: 'nowrap', color: '#fff' });
const burstTrack = document.createElement('div');
css(burstTrack, { width: H(7.3), height: H(0.62), border: '1px solid currentColor', borderRadius: H(0.15), overflow: 'hidden', boxSizing: 'border-box' });
const burstFill = document.createElement('div');
css(burstFill, { height: '100%', background: 'currentColor', width: '0%' });
burstTrack.append(burstFill);
const burstStatus = document.createElement('span'); // samma stil och läge som Stealth-statusen; färg och glöd ärvs från Overdrive-raden (gul aktiv, blå redo)
css(burstStatus, { font: `600 ${H(1)} ${FAM}`, letterSpacing: '0.12em', whiteSpace: 'nowrap', marginLeft: H(1.1) });
burstEl.append(burstLabel, burstTrack, burstStatus);

// Laddningen till slow motion vid en perfekt väjning (en gång per slowEvery sekunder): samma stapel som kraftmätaren.
const slowEl = document.createElement('div');
css(slowEl, { display: 'none', alignItems: 'center', gap: H(0.45), font: HF, letterSpacing: '0.1em' });
const slowLabel = document.createElement('span');
css(slowLabel, { display: 'inline-block', width: H(6.6), whiteSpace: 'nowrap', color: '#fff' });
const slowTrack = document.createElement('div');
css(slowTrack, { width: H(7.3), height: H(0.62), border: '1px solid currentColor', borderRadius: H(0.15), overflow: 'hidden', boxSizing: 'border-box' });
const slowFill = document.createElement('div');
css(slowFill, { height: '100%', background: 'currentColor', width: '0%' });
slowTrack.append(slowFill);
const slowStatus = document.createElement('span');
css(slowStatus, { color: '#35e0f0', font: `600 ${H(1)} ${FAM}`, letterSpacing: '0.12em', whiteSpace: 'nowrap', marginLeft: H(1.1) });
slowEl.append(slowLabel, slowTrack, slowStatus);

// HYPERSHIFT (steg 1: bara presentation): en rad under STEALTH med samma mått som den. Visas bara när hyperHud.enabled satts före första bildrutan (dev-provet &hypershift=1); annars skapas raden aldrig och HUD:en är oförändrad.
export const hyperHud: { enabled: boolean; mode: 'r' | 'a' | 'c'; pct: number } = { enabled: false, mode: 'r', pct: 100 }; // r = redo, a = aktiv, c = laddar
const HYPER_EXTRA = 0.15, HYPER_NARROW = 4.5, HYPER_TOP = 1.1, HYPER_ROWS = [2.5, 3.7, 4.9], HYPER_LABEL = 7.1, HYPER_STATUS = 0.6; // provläget: raderna HYPERSHIFT, STEALTH, OVERDRIVE (1,2 emellan i stället för 1,5), LIVES-raden något högre, ramen 4,5 enheter smalare (statustexten är bara READY/ACTIVE) och en bredare gemensam etikettkolumn (HYPERSHIFT är ca 6,7 enheter brett: ca 0,85 enheter luft till mätaren, 15 px vid 1920×1080)
const ABIL = { hyper: ['#ff536d', '#8f3443'], stealth: ['#adb4be', '#62676e'], over: ['#59e5cd', '#357f73'] } as const; // slutligt färgval (rubinröd, metallsilver, turkos): [färg, nedtonad under nedkylning]
const abilPaint = (el: HTMLElement, track: HTMLElement, c: readonly [string, string], mode: 'a' | 'r' | 'c'): void => { // samma färg redo och aktiv; aktiv har starkare glöd, nedkylning är nedtonad utan glöd
  el.style.color = mode === 'c' ? c[1] : c[0];
  el.style.textShadow = mode === 'a' ? `0 0 10px ${c[0]}, 0 0 4px ${c[0]}` : mode === 'r' ? `0 0 6px ${c[0]}66` : 'none';
  track.style.boxShadow = mode === 'a' ? `0 0 9px ${c[0]}cc` : mode === 'r' ? `0 0 4px ${c[0]}44` : 'none';
};
const hyperEl = document.createElement('div');
css(hyperEl, { display: 'flex', alignItems: 'center', gap: H(0.45), font: HF, letterSpacing: '0.1em' });
const hyperLabel = document.createElement('span'); hyperLabel.textContent = 'HYPERSHIFT';
css(hyperLabel, { display: 'inline-block', width: H(6.6), whiteSpace: 'nowrap', color: '#fff' });
const hyperTrack = document.createElement('div');
css(hyperTrack, { width: H(7.3), height: H(0.62), border: '1px solid currentColor', borderRadius: H(0.15), overflow: 'hidden', boxSizing: 'border-box' });
const hyperFill = document.createElement('div');
css(hyperFill, { height: '100%', background: 'currentColor', width: '100%' });
hyperTrack.append(hyperFill);
const hyperStatus = document.createElement('span');
css(hyperStatus, { font: `600 ${H(1)} ${FAM}`, letterSpacing: '0.12em', whiteSpace: 'nowrap', marginLeft: H(1.1) });
hyperEl.append(hyperLabel, hyperTrack, hyperStatus);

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
css(perfectEl, { position: 'fixed', top: H(1.2), left: `calc(50% + ${H(17.5)})`, zIndex: '5', pointerEvents: 'none', opacity: '0', font: `600 ${H(0.85)} ${FAM}`, letterSpacing: '0.12em', color: '#7dfcff', textShadow: '0 0 8px #30b8ff', whiteSpace: 'nowrap' });
const REWARD_ORDER: Reward[] = ['bomb', 'shield', 'weapon', 'life'];
const rouletteEl = document.createElement('div');
css(rouletteEl, { position: 'fixed', top: H(6.7), left: '50%', transform: 'translateX(-50%)', zIndex: '5', pointerEvents: 'none', display: 'none', minWidth: H(9), padding: `${H(0.2)} ${H(0.9)}`, boxSizing: 'border-box', textAlign: 'center', font: `600 ${H(0.95)} ${FAM}`, letterSpacing: '0.15em', border: '2px solid currentColor', background: 'rgba(4,14,24,0.75)' });
const rewardBig = document.createElement('div');
css(rewardBig, { position: 'fixed', top: H(8.8), left: '0', right: '0', zIndex: '6', pointerEvents: 'none', textAlign: 'center', font: `600 ${H(1.3)} ${FAM}`, letterSpacing: '0.25em', opacity: '0' }); // liten rad under mätaren: skymmer inga fiender eller skott
let rewardTimer = 0;
// WEAPON UP: nedräkning (samma stil som de andra staplarna)
const weaponEl = document.createElement('div');
css(weaponEl, { display: 'none', alignItems: 'center', gap: H(0.8), font: HF, letterSpacing: '0.1em', color: '#ff8a5a', textShadow: '0 0 8px #ff5a20' });
const weaponLabel = document.createElement('span');
css(weaponLabel, { display: 'inline-block', width: H(9), whiteSpace: 'nowrap' });
const weaponTrack = document.createElement('div');
css(weaponTrack, { width: H(7.3), height: H(0.62), border: '1px solid currentColor', borderRadius: H(0.15), overflow: 'hidden', boxSizing: 'border-box' });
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
let restartHandler: (() => void) | null = null;
/** PLAY AGAIN: main.ts registrerar en omstart på plats (utan sidomladdning, så modeller, texturer och världen redan finns). Utan den laddas sidan om som förut. */
export function setRestartHandler(fn: () => void): void { restartHandler = fn; }
/** NEXT LEVEL på slutskärmen: knappen och om den är tillgänglig. Otillgänglig (Command talar): nedtonad, utan klickmarkör; utseendet ändras bara när läget byts. */
let nextBtn: HTMLButtonElement | null = null, nextOn = true;
function setNextReady(on: boolean): void {
  if (on === nextOn && (!nextBtn || nextBtn.dataset.rdy === String(on))) return;
  nextOn = on;
  if (nextBtn) { nextBtn.dataset.rdy = String(on); nextBtn.style.opacity = on ? '' : '0.35'; nextBtn.style.cursor = on ? '' : 'default'; nextBtn.style.filter = on ? '' : 'grayscale(1)'; }
}
function showEnd(title: string, sub: string, color: string, level: number, next?: () => boolean | void, stats?: EndStats): void {
  end.innerHTML = '';
  const h = document.createElement('div'); h.textContent = title; h.style.color = color;
  const s = document.createElement('div'); s.textContent = sub; css(s, { font: '16px monospace', letterSpacing: '2px', color: '#c9c2e8', maxWidth: '80vw' });
  // Ny omgång utan testparametrar; efter game over på bana 2 börjar du om på bana 2.
  const again = button('PLAY AGAIN', () => { if (restartHandler) { end.style.display = 'none'; restartHandler(); return; } try { sessionStorage.setItem('ps.restart', '1'); } catch { /* utan lagring visas menyn som förut */ } window.location.href = window.location.pathname + (level >= 2 && !next && title === 'GAME OVER' ? '?bana=' + level : ''); });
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
  nextBtn = null;
  if (next) { nextBtn = button('NEXT LEVEL', () => { if (next() === false) return; end.style.display = 'none'; }); end.append(nextBtn); const on = nextOn; nextOn = !on; setNextReady(on); } // false = inte ännu (Command talar): slutskärmen står kvar
  end.append(again);
  end.style.display = 'flex';
  endShownAt = performance.now();
}

const HUD_FADE_LEAD = 0.22; // HUD:en tonar in (200 ms) under de sista ca 0,2 s av skeppets entré och är fullt synlig när du får kontroll

/** Anropas varje bildruta. Rör bara DOM när något ändrats. */
export function updateHud(game: Game, nextLevel: () => boolean | void, nextReady = true): void {
  setNextReady(nextReady);
  if (!bar.isConnected) {
    const r1 = hudRow(1.25), r2 = hudRow(3.1), r3 = hudRow(4.6), div = document.createElement('span'), lifeLabel = hudLabel('LIVES');
    css(div, { width: '1px', height: H(1.3), background: 'rgba(120,230,255,0.45)', margin: `0 ${H(0.3)}` });
    r1.append(lifeLabel, lives, div, bombLabel, bombs); r2.append(burstEl); r3.append(slowEl);
    css(burstEl, { position: 'static' }); css(slowEl, { position: 'static' });
    if (hyperHud.enabled) { const r4 = hudRow(HYPER_ROWS[0]); r4.append(hyperEl); r1.style.top = H(HYPER_TOP); r3.style.top = H(HYPER_ROWS[1]); r2.style.top = H(HYPER_ROWS[2]); for (const l of [burstLabel, slowLabel, hyperLabel]) l.style.width = H(HYPER_LABEL); slowStatus.style.color = 'inherit'; for (const st of [burstStatus, slowStatus, hyperStatus]) st.style.marginLeft = H(HYPER_STATUS); leftPanel.style.height = H(6.6 + HYPER_EXTRA); extras.style.top = H(7.2 + HYPER_EXTRA); leftPanel.append(frameSvg(false, HYPER_EXTRA, HYPER_NARROW), r1, r4, r3, r2); } // ramens nederkant och raderna under ramen flyttas ned en rad
    else leftPanel.append(frameSvg(false), r1, r2, r3);
    rightPanel.append(scoreEl); extras.append(cryoEl, weaponEl);
    document.body.append(alarm, topShade, leftPanel, rightPanel, extras, rouletteEl, rewardBig, perfectEl, bar, end);
  }
  // banintrot (Game.introHold): hela gameplay-HUD:en är dold medan STAGE-texten visas och tonar in samtidigt (200 ms) när texten är borta, innan skeppets entré är slut och du får kontroll. Vanlig respawn rör inte introHold.
  const hideBar = (game.introHold > 0 || game.ship.arrive > HUD_FADE_LEAD) && !(game.boss.active && game.boss.enter > 0 && game.entranceOn); // bana 1:s boss-entré visar sin mätare även om banintrots text ligger kvar (testlänken ?boss)
  set('introhud', hideBar ? 1 : 0, () => { for (const el of [leftPanel, rightPanel, extras, topShade, bar]) { el.style.transition = hideBar ? 'none' : 'opacity 0.2s ease'; el.style.opacity = hideBar ? '0' : '1'; } });
  set('score', game.score, () => { scoreText.textContent = game.score.toLocaleString('en-US'); });
  set('combo', game.combo, () => { // ju högre kombo, desto färgstarkare: från svagt blått (x1) via grönt och gult till orange och rosa (x8), med starkare sken
    const c = COMBO_COLORS[Math.min(COMBO_MAX, game.combo) - 1];
    comboText.textContent = '\u00d7' + game.combo + (game.combo >= COMBO_MAX ? ' MAX' : '');
    comboText.style.color = c; comboText.style.textShadow = game.combo > 1 ? `0 0 ${3 + game.combo * 2}px ${c}` : 'none';
    comboTrack.style.borderColor = c; comboTrack.style.boxShadow = game.combo > 1 ? `0 0 ${2 + game.combo * 2}px ${c}` : '0 0 8px rgba(77,225,255,0.5)';
    comboFill.style.background = game.combo > 1 ? c : 'linear-gradient(90deg,#1aa8ff,#7dfcff)';
  });
  set('combobar', Math.round(Math.min(1, game.comboT / TUNING.comboWindow) * 25), () => { comboFill.style.width = `${Math.round(Math.min(1, game.comboT / TUNING.comboWindow) * 25) * 4}%`; });
  set('lives', game.lives, () => { showLives(game.lives); /* förlorade liv: samma ikon, nedtonad (förut ett tomt hjärta) */ });
  set('bombs', `${game.bombs}${game.burst ? 's' : 'b'}`, () => { bombLabel.textContent = game.burst ? 'SHOCK WAVE' : 'BOMB'; bombs.textContent = '●'.repeat(game.bombs); }); // Phantoms bomb är Shock Wave
  // Phantoms överdrift: en jämn stapel som töms medan den är på och fylls medan den laddar; full och blå när den är redo
  const active = game.burstT > 0, ready = game.burstCool <= 0;
  const has = game.burst, name = 'OVERDRIVE';
  const pct = !has ? 0 : active ? Math.ceil((game.burstT / game.powerTime) * 50) * 2 : ready ? 100 : Math.floor((1 - game.burstCool / (game.powerCooldown + game.powerTime)) * 50) * 2;
  const bstate = !has ? 'off' : `${name}${active ? 'a' : ready ? 'r' : 'c'}${pct}`;
  set('burst', bstate, () => {
    const cT = game.ship.cryoT; cryoEl.style.display = cT > 0 ? 'flex' : 'none'; if (cT > 0) cryoFill.style.width = `${Math.max(0, Math.min(100, (cT / CRYO_TIME) * 100))}%`;
    burstEl.style.display = has ? 'flex' : 'none';
    burstLabel.textContent = name;
    burstFill.style.width = `${pct}%`;
    burstStatus.textContent = active ? 'OVERDRIVE ACTIVE' : ready ? 'OVERDRIVE READY' : ''; // under nedkylning: bara mätaren
    burstEl.style.color = active ? '#ffe27a' : ready ? '#7fe8ff' : '#9a8ab8';
    burstEl.style.textShadow = active ? '0 0 10px #ffb020' : ready ? '0 0 8px #30b8ff' : 'none';
    if (hyperHud.enabled) { abilPaint(burstEl, burstTrack, ABIL.over, active ? 'a' : ready ? 'r' : 'c'); burstStatus.textContent = active ? 'ACTIVE' : ready ? 'READY' : ''; }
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
  const ship = game.ship, phantom = game.burst, own = phantom;
  const activeFor = phantom ? CLOAK_TIME : SWERVE_TIME, restFor = phantom ? SWERVE_REST : SWERVE_REST - SWERVE_TIME; // vilan som återstår när själva förmågan är slut
  const abilOn = own && ship.dodgeLeft > 0, abilReady = own && !abilOn && ship.dodgeRest <= 0;
  const aPct = abilOn ? Math.round((ship.dodgeLeft / activeFor) * 50) * 2 : abilReady ? 100 : Math.round((1 - ship.dodgeRest / restFor) * 50) * 2;
  const mode = own ? (abilOn ? 'k' : abilReady ? 'r' : 'c') : sReady ? 'r' : 'c';
  const mPct = own ? Math.max(0, Math.min(100, aPct)) : sPct;
  set('slowbar', sShow ? `${phantom ? 'p' : ''}${mode}${mPct}` : 'off', () => {
    slowEl.style.display = sShow ? 'flex' : 'none';
    slowLabel.textContent = phantom ? 'STEALTH' : 'SLOW-MO';
    slowStatus.textContent = phantom ? (abilOn ? 'STEALTH ACTIVE' : abilReady ? 'STEALTH READY' : '') : sReady ? 'READY' : '';
    slowFill.style.width = `${mPct}%`;
    const lit = own ? abilReady : sReady;
    slowEl.style.color = abilOn ? '#e9b8ff' : lit ? '#bdf3ff' : '#9a8ab8';
    slowEl.style.textShadow = abilOn ? '0 0 10px #d94dff' : lit ? '0 0 8px #60d8ff' : 'none';
    if (hyperHud.enabled) { abilPaint(slowEl, slowTrack, ABIL.stealth, abilOn ? 'a' : lit ? 'r' : 'c'); slowStatus.textContent = abilOn ? 'ACTIVE' : lit ? 'READY' : ''; }
  });

  if (hyperHud.enabled) {
    const hm = hyperHud.mode, hp = Math.max(0, Math.min(100, Math.round(hyperHud.pct / 2) * 2));
    set('hyperbar', hm + hp, () => {
      hyperStatus.textContent = hm === 'a' ? 'ACTIVE' : hm === 'r' ? 'READY' : ''; // under nedkylning: bara mätaren
      hyperFill.style.width = `${hp}%`;
      abilPaint(hyperEl, hyperTrack, ABIL.hyper, hm);
    });
  }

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
    set('mode', 'power', () => { track.style.borderColor = '#4de1ff'; track.style.boxShadow = '0 0 10px rgba(77,225,255,0.5)'; fill.style.background = 'linear-gradient(90deg,#1aa8ff,#7dfcff)'; label.style.color = '#ffffff'; bar.style.display = 'block'; });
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
  const shipKey = game.skepp2 ? 'skepp2' : 'klinga';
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
