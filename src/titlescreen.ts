// Startsidan efter studiointrot, i två steg:
// 1. Bara spelets namn, PHANTOM STRIKE. Valfri tangent, klick eller handkontrollsknapp går vidare till skeppsvalet.
// 2. Skeppsvalet: det valda skeppet stort med namnet under. Vänster/höger byter, Enter eller Start/A på handkontrollen bekräftar och startar spelet.
// Spelet syns inte förrän skeppet är bekräftat.
import { pixelText, pixelWidth } from './studiointro';
import { makeTitlePlane, planeInsets } from './titleplane';
import { buildShipCards } from './shipinfo';
import { buildMainMenu, type MainMenu } from './mainmenu';

let el: HTMLDivElement | null = null;
let done = false;
let stage: 'menu' | 'select' = 'menu';
let leaveSelect: (() => void) | null = null; // städar skeppsvalet (lyssnare, animationer, element) när man går tillbaka till menyn
let menu: MainMenu | null = null;
const GRADIENT = 'radial-gradient(ellipse at 50% 42%, #10204a 0%, #070b1e 45%, #02030a 100%)';
let planeSetShip: ((id: string) => void) | null = null; // byter skeppet som visas i skeppsvalet
let headerSet: ((id: string) => void) | null = null; // byter rubriken (namn, linje, undertext) i skeppsvalet

/** Skeppsvalet (satt av main.ts innan startsidan byggs). */
let picker: { options: { id: string; label: string }[]; current: string; onPick: (id: string) => void } | null = null;

export function setShipPicker(options: { id: string; label: string }[], current: string, onPick: (id: string) => void): void { picker = { options, current, onPick }; }

function choose(id: string): void {
  if (!picker || done || stage !== 'select' || picker.current === id) return;
  picker.current = id;
  planeSetShip?.(id);
  headerSet?.(id);
  picker.onPick(id);
}

/** Pil vänster/höger (eller handkontrollens vänster/höger): nästa skepp i listan. Bara i skeppsvalet. */
export function cycleShip(dir: 1 | -1): void {
  if (!picker || done || stage !== 'select') return;
  const i = picker.options.findIndex((o) => o.id === picker!.current);
  choose(picker.options[(i + dir + picker.options.length) % picker.options.length].id);
}

/** Namn, undertext och färger per skepp i skeppsvalet. */
const SHIP_STYLE: Record<string, { sub: string; colour: string; glow: string; subColour: string }> = {
  klinga: { sub: 'ALIEN INTERCEPTOR', colour: '#f6dcff', glow: '#d94dff', subColour: '#e6b8ff' }, // PHANTOM: lila/rosa
  jakt: { sub: 'STEALTH FIGHTER', colour: '#dcefff', glow: '#3a9bff', subColour: '#a9d4ff' }, // RAPTOR: blå
};

/** Rubriken över skeppet: namnet stort i pixelfonten med glöd, en tunn glödande linje och en liten undertext. */
function shipHeader(id: string, label: string): HTMLDivElement {
  const st = SHIP_STYLE[id] ?? SHIP_STYLE.klinga;
  const h = document.createElement('div');
  Object.assign(h.style, { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.6vh' });
  const name = line(label, 0.5, 9, st.colour, st.glow);
  const rule = document.createElement('div');
  Object.assign(rule.style, {
    width: `${Math.round(name.width * 1.1)}px`, maxWidth: '80vw', height: '2px',
    background: `linear-gradient(90deg, transparent, ${st.glow} 20%, ${st.colour} 50%, ${st.glow} 80%, transparent)`, boxShadow: `0 0 8px ${st.glow}, 0 0 18px ${st.glow}`,
  });
  const sub = line(st.sub, 0.3, 3, st.subColour, st.glow);
  h.append(name, rule, sub);
  return h;
}

function line(value: string, widest: number, maxSize: number, colour: string, glow: string): HTMLCanvasElement {
  const size = Math.max(2, Math.min(maxSize, Math.floor((window.innerWidth * widest) / pixelWidth(value))));
  const c = document.createElement('canvas');
  c.width = pixelWidth(value) * size; c.height = 7 * size;
  pixelText(c.getContext('2d')!, value, c.width / 2, 0, size, colour);
  Object.assign(c.style, { width: `${c.width}px`, height: 'auto', maxWidth: '92vw', filter: `drop-shadow(0 0 6px ${glow}) drop-shadow(0 0 18px ${glow})` });
  return c;
}

/** Stilla stjärnhimmel bakom texten. */
function stars(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = window.innerWidth; c.height = window.innerHeight;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(200,225,255,${0.15 + Math.random() ** 3 * 0.8})`;
    g.beginPath(); g.arc(Math.random() * c.width, Math.random() * c.height, 0.4 + Math.random() ** 4 * 1.4, 0, Math.PI * 2); g.fill();
  }
  Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '-1' });
  return c;
}

function build(): HTMLDivElement {
  const d = document.createElement('div');
  Object.assign(d.style, {
    position: 'fixed', inset: '0', zIndex: '25', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    gap: '5vh', background: '#06020f', pointerEvents: 'none',
  });
  const st = stars(); st.style.display = 'none'; // stjärnorna hör till skeppsvalet
  d.append(st);
  document.body.appendChild(d);
  el = d;
  showMenu(0);
  return d;
}

/** Steg 2: skeppsvalet. Byter ut spelets namn mot det valda skeppet (stort) med namnet under. */
function showSelect(): void {
  if (!el) return;
  stage = 'select';
  menu?.destroy(); menu = null;
  const root = el;
  el.style.background = GRADIENT;
  for (const child of [...el.children]) if (child instanceof HTMLCanvasElement && child.style.zIndex === '-1') child.style.display = ''; // stjärnorna tillbaka i skeppsvalet
  for (const child of [...el.children]) if (!(child instanceof HTMLCanvasElement && child.style.zIndex === '-1')) child.remove(); // stjärnorna står kvar
  const cur = picker?.current ?? 'klinga';
  const w = Math.round(Math.min(window.innerWidth * 0.96, window.innerHeight * 2.6, 1700));
  const plane = makeTitlePlane(w, cur, {}, 0); // namnet står i rubriken ovanför, inte i bilden
  planeSetShip = plane.setShip;
  const labelOf = (id: string): string => picker?.options.find((o) => o.id === id)?.label ?? id.toUpperCase();
  const slot = document.createElement('div'); // rubriken byts här: den gamla tonas ut, den nya tonas in och glider in från sidan
  let header = shipHeader(cur, labelOf(cur));
  slot.append(header);
  let swap = 0;
  headerSet = (id: string): void => {
    const mine = ++swap;
    header.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.then(() => {
      if (mine !== swap) return;
      header.remove();
      header = shipHeader(id, labelOf(id));
      slot.append(header);
      header.animate([{ opacity: 0, transform: 'translateX(48px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 380, easing: 'ease-out' });
    });
  };
  slot.style.opacity = '0';
  const arrow = (text: string, dir: 1 | -1): HTMLDivElement => {
    const a = document.createElement('div');
    a.textContent = text;
    Object.assign(a.style, {
      position: 'absolute', top: '50%', [dir === -1 ? 'left' : 'right']: '2vw', transform: 'translateY(-50%)', font: 'bold 40px monospace', color: '#c79bff',
      textShadow: '0 0 10px #9b3dff', cursor: 'pointer', userSelect: 'none', pointerEvents: 'auto', padding: '16px',
    });
    a.addEventListener('pointerup', (e) => { e.stopPropagation(); cycleShip(dir); });
    return a;
  };
  plane.el.style.opacity = '0';
  el.append(slot, plane.el, arrow('\u25C0', -1), arrow('\u25B6', 1));
  const back = document.createElement('div'); back.textContent = '\u25C0 BACK'; // tillbaka till huvudmenyn (\u00E4ven Escape eller B p\u00E5 handkontrollen)
  Object.assign(back.style, { position: 'absolute', top: '2vh', left: '2vw', font: 'bold 18px monospace', letterSpacing: '0.2em', color: '#c79bff', textShadow: '0 0 10px #9b3dff', cursor: 'pointer', userSelect: 'none', pointerEvents: 'auto', padding: '10px' });
  back.addEventListener('pointerup', (e) => { e.stopPropagation(); selectBack(); });
  el.append(back);
  // Planets egna sida under det: tre kort, styrkor och begränsningar. Byts (tonas ut och in) när man bläddrar, tillsammans med rubriken.
  const cardsSlot = document.createElement('div');
  Object.assign(cardsSlot.style, { position: 'absolute', bottom: '2.5vh', left: '50%', transform: 'translateX(-50%)', width: 'min(1280px, calc(100vw - 230px))', pointerEvents: 'none' });
  const cardsFor = (id: string): HTMLDivElement => buildShipCards(id === 'jakt' ? 'jakt' : 'klinga');
  let cards = cardsFor(cur);
  cardsSlot.append(cards);
  cardsSlot.style.opacity = '0';
  el.append(cardsSlot);
  // Planet och rubriken placeras i det som blir över ovanför korten, och planet görs så stort att det ryms där: korten är olika höga på de två skeppen
  // och på olika skärmar, så det kan inte vara fasta mått (annars åker planet in i texten).
  const cardsHeight = (): { h: number; row: number; two: number; story: number } => {
    const probe = document.createElement('div');
    Object.assign(probe.style, { position: 'absolute', bottom: '0', left: '0', visibility: 'hidden', width: 'min(1280px, calc(100vw - 230px))' });
    probe.append(cardsFor('klinga'), cardsFor('jakt'));
    const a = probe.children[0] as HTMLElement, b = probe.children[1] as HTMLElement;
    el!.append(probe);
    const h = Math.max(a.offsetHeight, b.offsetHeight);
    const row = Math.max((a.querySelector('[data-row]') as HTMLElement).offsetHeight, (b.querySelector('[data-row]') as HTMLElement).offsetHeight);
    const two = Math.max((a.querySelector('[data-two]') as HTMLElement).offsetHeight, (b.querySelector('[data-two]') as HTMLElement).offsetHeight);
    const story = Math.max((a.querySelector('[data-story]') as HTMLElement).offsetHeight, (b.querySelector('[data-story]') as HTMLElement).offsetHeight);
    probe.remove();
    return { h, row, two, story };
  };
  const fit = (): void => {
    if (!el) return;
    const ch = cardsHeight();
    cardsSlot.style.setProperty('--rowh', `${ch.row}px`); // exakt samma kortrader och listor på båda skeppen: lika höga rutor, vapenraden på samma plats
    cardsSlot.style.setProperty('--twoh', `${ch.two}px`);
    cardsSlot.style.setProperty('--storyh', `${ch.story}px`); // berättelseraden lika hög på båda (Phantoms är längre), så korten börjar på samma höjd
    cardsSlot.style.height = `${ch.h}px`;
    const pad = ch.h + window.innerHeight * 0.025 + 14; // korten + deras avstånd till kanten + lite luft
    el.style.paddingBottom = `${pad}px`;
    const gap = window.innerHeight * 0.015, avail = window.innerHeight - pad - slot.offsetHeight - gap - 40;
    const ins = planeInsets(), seen = 1 - ins.top - ins.bottom; // den del av planets ruta där planet faktiskt syns
    const wFit = Math.max(320, Math.min(w, avail * 0.86 / (0.4 * seen)));
    const h = Math.round(wFit * 0.4);
    plane.el.style.width = `${Math.round(wFit)}px`;
    plane.el.style.height = `${h}px`;
    plane.el.style.marginTop = `${-Math.round(ins.top * h)}px`; // rutans tomma kanter får gå in över rubriken och texten, planet själv gör det inte
    plane.el.style.marginBottom = `${-Math.round(ins.bottom * h)}px`;
  };
  fit();
  void document.fonts?.ready.then(fit);
  window.addEventListener('resize', fit);
  leaveSelect = (): void => { // tillbaka till menyn: inga kvarglömda lyssnare, animationer eller element, så att upprepade besök inte läcker
    window.removeEventListener('resize', fit);
    for (const a of root.getAnimations({ subtree: true })) a.cancel();
    for (const child of [...root.children]) if (!(child instanceof HTMLCanvasElement && child.style.zIndex === '-1')) child.remove();
    planeSetShip = null; headerSet = null; root.style.paddingBottom = ''; leaveSelect = null;
  };
  const baseHeaderSet = headerSet;
  let cardSwap = 0;
  headerSet = (id: string): void => {
    baseHeaderSet?.(id);
    const mine = ++cardSwap;
    cards.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.then(() => {
      if (mine !== cardSwap) return;
      cards.remove();
      cards = cardsFor(id);
      cardsSlot.append(cards);
      cards.animate([{ opacity: 0, transform: 'translateX(48px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 380, easing: 'ease-out' });
    });
  };
  void plane.ready.then(() => { for (const p of [plane.el, slot, cardsSlot]) { p.style.transition = 'opacity 0.4s'; p.style.opacity = '1'; } });
}

/** Huvudmenyn (direkt efter studiointrot): statisk bild och riktiga knappar, se mainmenu.ts. START GAME startar med det skepp som är valt, SHIP SELECT öppnar skeppsvalet (och BACK därifrån kommer hit). */
function showMenu(initial: number): void {
  if (!el) return;
  stage = 'menu';
  for (const child of [...el.children]) {
    if (child instanceof HTMLCanvasElement && child.style.zIndex === '-1') child.style.display = 'none'; else child.remove();
  }
  el.style.background = '#06020f';
  menu = buildMainMenu(el, {
    start: () => { if (done) return; done = true; menu?.destroy(); menu = null; el?.remove(); }, // allt menyrelaterat (DOM, CSS, timers) tas bort när spelet börjar
    shipSelect: () => showSelect(),
  }, initial, revealed);
}
let revealed = false;
/** Visar menyn (anropas av main.ts när studiointrot är över). Menyn ligger redan byggd under det. */
export function revealMenu(): void { if (revealed) return; revealed = true; menu?.reveal(); }
/** BACK i skeppsvalet (Escape eller B): städar skeppsvalet och visar menyn igen med SHIP SELECT markerat. */
export function selectBack(): void { if (stage !== 'select' || done || !leaveSelect) return; leaveSelect(); showMenu(1); }

/** Menyns tangentbord och handkontroll (bara i menysteget). */
export function menuMove(dir: -1 | 1): void { if (stage === 'menu') menu?.move(dir); }
export function menuActivate(): void { if (stage === 'menu') menu?.activate(); }
export function menuBack(): void { if (stage === 'menu') menu?.back(); }

/** Sant så länge startsidan ligger uppe (då står spelet still). Anropas varje bildruta; sidan ligger under studiobilden från början. */
export function titleVisible(): boolean {
  if (done) return false;
  el ??= build();
  return true;
}

/** Vilket steg startsidan är i: huvudmenyn eller skeppsvalet. */
export function titleStage(): 'menu' | 'select' { return stage; }

/** Bekräftar skeppet i skeppsvalet och tar bort startsidan. Gör inget på namnbilden. */
export function dismissTitle(): void {
  if (!el || done || stage !== 'select') return;
  done = true;
  leaveSelect?.(); el.remove();
}
