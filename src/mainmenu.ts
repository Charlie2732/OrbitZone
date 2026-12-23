/**
 * Huvudmenyn (fas A). Ren DOM/CSS ovanpå en statisk bild: ingen 3D-scen, inga shaders, inga rAF-loopar eller intervall. Animationerna är CSS (opacity/transform)
 * och försvinner när menyn tas bort (destroy), som sker när spelet startar. Gränssnittet är upplösningsoberoende: allt mäts i --u (1 u = 1 % av bredden på en 16:9-yta).
 */
import { playMenuMove, playMenuSelect, playMenuBack } from './audio';
import { buildCredits } from './credits';
import { getRecord } from './score';
import { GFX, GFX_CHOICES, GFX_INFO, saveGfx, storedGfx } from './graphics';

export interface MenuActions { start(): void; shipSelect(): void }
type Id = 'start' | 'ship' | 'leaders' | 'archives' | 'options' | 'credits' | 'quit';
const ITEMS: { id: Id; label: string }[] = [
  { id: 'start', label: 'START GAME' }, { id: 'ship', label: 'SHIP SELECT' }, { id: 'leaders', label: 'LEADERBOARDS' }, { id: 'archives', label: 'ALIEN ARCHIVES' },
  { id: 'options', label: 'OPTIONS' }, { id: 'credits', label: 'CREDITS' }, { id: 'quit', label: 'QUIT GAME' },
];

const BASE = import.meta.env.BASE_URL;
const CSS = `
.pm-root{pointer-events:auto;--u:min(1vw,1.7778vh);--t:#19e6ff;position:fixed;inset:0;z-index:25;background:#050b1c url(${BASE}menu/phantom-menu-background.png) center/cover no-repeat;color:#e8f4ff;font-family:Orbitron,'Eurostile','Bank Gothic',Bahnschrift,'Segoe UI',system-ui,sans-serif;user-select:none;opacity:0;transition:opacity .45s ease;overflow:hidden}
.pm-root.pm-in{opacity:1}.pm-root.pm-out{opacity:0;transition-duration:.25s}
.pm-logo{position:absolute;left:calc(var(--u)*1.8);top:calc(var(--u)*.8);width:calc(var(--u)*28);pointer-events:none}
.pm-logo img{display:block;width:100%;height:auto;mix-blend-mode:screen} /* D1.3: logotypen har svart bakgrund (ingen alfa); screen gör svart genomskinligt utan att filen ändras */


.pm-menu{position:absolute;left:calc(var(--u)*4.5);top:calc(var(--u)*13.6);display:flex;flex-direction:column;gap:0;margin:0;padding:0}
.pm-btn{all:unset;box-sizing:border-box;position:relative;display:block;cursor:pointer;font-size:calc(var(--u)*1.72);letter-spacing:.235em;line-height:1.2;color:#fff;padding:calc(var(--u)*.55) calc(var(--u)*5) calc(var(--u)*.65) 0;text-shadow:0 0 calc(var(--u)*.5) rgba(0,0,0,.8);transition:color .18s ease,transform .18s ease,text-shadow .18s ease;opacity:0;transform:translateX(calc(var(--u)*-2))}
.pm-in .pm-btn{animation:pm-slide .5s ease forwards;animation-delay:calc(var(--i)*60ms + 150ms)}
.pm-btn::after{content:"";position:absolute;left:calc(var(--u)*-.9);bottom:calc(var(--u)*.05);width:calc(var(--u)*22.7);height:2px;background:linear-gradient(90deg,var(--t),rgba(25,230,255,.45) 55%,transparent);box-shadow:0 0 calc(var(--u)*.8) var(--t);opacity:0;transition:opacity .18s ease}
.pm-btn.pm-on{color:#fff;text-shadow:0 0 calc(var(--u)*.7) rgba(25,230,255,.9),0 0 calc(var(--u)*1.8) rgba(25,230,255,.45);transform:translateX(calc(var(--u)*.3))}
.pm-btn::before{content:"";position:absolute;left:calc(var(--u)*-1.7);right:calc(var(--u)*4.4);top:0;bottom:0;border:1px solid var(--t);background:rgba(25,230,255,.08);transform:skewX(-20deg);box-shadow:0 0 calc(var(--u)*.8) rgba(25,230,255,.3);opacity:0;transition:opacity .18s ease;pointer-events:none;z-index:-1}
.pm-btn.pm-on::before{opacity:1}
.pm-btn.pm-on::after{opacity:0;animation:none}
.pm-sub{position:absolute;left:calc(var(--u)*4.5);top:calc(var(--u)*24.3);display:flex;flex-direction:column;gap:calc(var(--u)*1.2);opacity:0;transition:opacity .25s ease;max-width:calc(var(--u)*40)}
.pm-sub.pm-show{opacity:1}
.pm-sub h2{margin:0;font-size:calc(var(--u)*1.9);letter-spacing:.2em;color:#fff;text-shadow:0 0 calc(var(--u)*.8) rgba(25,230,255,.8);font-weight:700}
.pm-sub p{margin:0;font-size:calc(var(--u)*1.1);line-height:1.6;letter-spacing:.06em;color:#cfe8f5;text-shadow:0 0 calc(var(--u)*.4) #000}
.pm-sub table{border-collapse:collapse;font-size:calc(var(--u)*1.15);letter-spacing:.08em}
.pm-sub th{font-weight:600;color:var(--t);text-align:left;padding:calc(var(--u)*.3) calc(var(--u)*2) calc(var(--u)*.3) 0;text-shadow:0 0 calc(var(--u)*.4) rgba(25,230,255,.6)}
.pm-sub td{padding:calc(var(--u)*.3) calc(var(--u)*2) calc(var(--u)*.3) 0;color:#eef6ff}
.pm-sub .pm-btn{opacity:1;transform:none;animation:none}
.pm-menu.pm-hide{display:none}
.pm-cr .pm-logo{display:none}
.pm-cred{position:absolute;inset:0;opacity:0;transition:opacity .25s ease;pointer-events:none}
.pm-cred.pm-show{opacity:1}
.pm-cred::before{content:"";position:absolute;left:calc(var(--u)*22);width:calc(var(--u)*56);top:calc(var(--u)*21);height:calc(var(--u)*33);background:radial-gradient(ellipse closest-side at center,rgba(4,10,24,.9) 0%,rgba(4,10,24,.8) 60%,transparent 100%);pointer-events:none}
.pm-cview{position:absolute;left:calc(var(--u)*30);width:calc(var(--u)*40);top:calc(var(--u)*24);height:calc(var(--u)*27);overflow:hidden;-webkit-mask-image:linear-gradient(transparent,#000 14%,#000 86%,transparent);mask-image:linear-gradient(transparent,#000 14%,#000 86%,transparent)}
.pm-roll{text-align:center;transform:translateY(calc(var(--u)*9));animation:pm-roll 50s linear .3s forwards}
.pm-ct{font-size:calc(var(--u)*3.2);font-weight:800;letter-spacing:.2em;color:#fff;text-shadow:0 0 calc(var(--u)*.4) rgba(25,230,255,.7);margin-bottom:calc(var(--u)*5)}
.pm-cg{margin-bottom:calc(var(--u)*4)}
.pm-ch{font-size:calc(var(--u)*1.05);letter-spacing:.34em;color:var(--t);text-shadow:0 0 calc(var(--u)*.4) rgba(25,230,255,.6);margin-bottom:calc(var(--u)*.9)}
.pm-cn{font-size:calc(var(--u)*1.75);letter-spacing:.12em;line-height:1.55;color:#f2f9ff}
.pm-cl{font-size:calc(var(--u)*1);line-height:1.6;color:#cfe3ee}
.pm-cx{font-size:calc(var(--u)*1.5);letter-spacing:.1em;color:var(--t);text-shadow:0 0 calc(var(--u)*.6) rgba(25,230,255,.6);margin:calc(var(--u)*6) 0 calc(var(--u)*2.5)}
.pm-cc{font-size:calc(var(--u)*1.1);letter-spacing:.18em;color:#a9c4d4}
.pm-cred .pm-btn{opacity:1;transform:none;animation:none}
.pm-cback{position:absolute;left:calc(var(--u)*4.5);bottom:calc(var(--u)*3.4);pointer-events:auto}
@media (max-aspect-ratio:1/1){.pm-root{--u:min(2.6vw,1.7778vh);background-position:64% center}.pm-logo{width:calc(var(--u)*36)}.pm-root::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(4,10,24,.88) 0%,rgba(4,10,24,.6) 65%,rgba(4,10,24,.2) 100%);pointer-events:none}}
@keyframes pm-roll{to{transform:translateY(calc(-100% + var(--u)*16))}}
@keyframes pm-slide{to{opacity:1;transform:translateX(0)}}
@keyframes pm-line{0%,100%{opacity:1}50%{opacity:.7}}
@media (prefers-reduced-motion:reduce){.pm-roll{animation:none;transform:none}.pm-cview{overflow-y:auto;-webkit-mask-image:none;mask-image:none}.pm-btn.pm-on::after{animation:none}.pm-in .pm-btn{animation-duration:.01s;animation-delay:0s}}
`;

export interface MainMenu { reveal(): void; move(dir: -1 | 1): void; activate(): void; back(): boolean; destroy(): void; overlayOpen(): boolean }

export function buildMainMenu(parent: HTMLElement, actions: MenuActions, initial = 0, revealNow = false): MainMenu {
  const style = document.createElement('style'); style.textContent = CSS;
  const root = document.createElement('div'); root.className = 'pm-root'; root.setAttribute('role', 'menu');
  const logo = document.createElement('div'); logo.className = 'pm-logo'; logo.setAttribute('aria-label', 'Phantom Strike'); { const im = document.createElement('img'); im.src = BASE + 'menu/phantom-strike-logo.png'; im.alt = ''; im.draggable = false; logo.append(im); }
  const list = document.createElement('div'); list.className = 'pm-menu';
  const btns: HTMLButtonElement[] = [];
  let cur = 0, panel: HTMLDivElement | null = null, timer = 0, dead = false;
  const mark = (i: number, sound: boolean): void => {
    if (i === cur && btns[cur].classList.contains('pm-on')) return;
    btns[cur]?.classList.remove('pm-on'); cur = i; btns[cur].classList.add('pm-on'); if (sound) playMenuMove();
  };
  ITEMS.forEach((it, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.className = 'pm-btn'; b.textContent = it.label; b.style.setProperty('--i', String(i)); b.setAttribute('role', 'menuitem');
    b.addEventListener('pointerenter', () => { if (!panel) mark(i, true); });
    b.addEventListener('click', () => { if (!panel) { mark(i, false); activate(); } });
    btns.push(b); list.append(b);
  });
  cur = initial; btns[cur].classList.add('pm-on');
  root.append(logo, list); parent.append(style, root);
  const reveal = (): void => { if (!dead) requestAnimationFrame(() => root.classList.add('pm-in')); };
  if (revealNow) reveal();

  let panelMove: ((d: number) => void) | null = null; // upp/ner på en undersida med ett val (OPTIONS)
  let panelAct: (() => void) | null = null; // Enter/A på en undersida med en huvudåtgärd (QUIT NOW)
  const closePanel = (): boolean => { if (!panel) return false; const p = panel; panel = null; panelAct = null; panelMove = null; scroller = null; p.remove(); list.classList.remove('pm-hide', 'pm-cr'); playMenuBack(); return true; };
  let scroller: HTMLElement | null = null;
  const openCredits = (): void => { // eftertexter: långsam CSS-rullning (stängs av vid prefers-reduced-motion, då går listan att skrolla med upp/ner), BACK nere till vänster
    list.classList.add('pm-hide'); root.classList.add('pm-cr');
    const p = document.createElement('div'); p.className = 'pm-cred';
    const view = document.createElement('div'); view.className = 'pm-cview'; view.append(buildCredits()); scroller = view;
    const back = document.createElement('button'); back.type = 'button'; back.tabIndex = -1; back.className = 'pm-btn pm-on pm-cback'; back.textContent = 'BACK'; back.addEventListener('click', () => { closePanel(); });
    p.append(view, back); root.append(p); panel = p; requestAnimationFrame(() => p.classList.add('pm-show'));
  };
  const mkPage = (title: string, body: (p: HTMLDivElement) => void, backLabel = 'BACK'): void => {
    list.classList.add('pm-hide');
    const p = document.createElement('div'); p.className = 'pm-sub'; const h = document.createElement('h2'); h.textContent = title; p.append(h); body(p);
    const back = document.createElement('button'); back.type = 'button'; back.tabIndex = -1; back.className = 'pm-btn pm-on'; back.textContent = backLabel; back.addEventListener('click', () => { closePanel(); });
    p.append(back); root.append(p); panel = p; requestAnimationFrame(() => p.classList.add('pm-show'));
  };
  const openLeaders = (): void => mkPage('LEADERBOARDS', (p) => { // lokala rekord ur webbläsarens lagring (samma data som slutskärmen sparar), per skepp och bana
    const t = document.createElement('table'), hr = t.insertRow();
    for (const h of ['LEVEL', 'PHANTOM']) { const c = document.createElement('th'); c.textContent = h; hr.append(c); }
    for (let lv = 1; lv <= 4; lv++) { const r = t.insertRow(); r.insertCell().textContent = String(lv); for (const id of ['klinga']) r.insertCell().textContent = getRecord(id, lv) ? getRecord(id, lv).toLocaleString('en-US') : '—'; }
    const note = document.createElement('p'); note.textContent = 'Best scores on this device.'; p.append(t, note);
  });
  const openOptions = (): void => { // grafikval: sparas direkt och gäller från nästa laddning (bildkedjan skapas vid start). Upp/ner byter, Enter verkställer, Escape/B går tillbaka
    let sel = Math.max(0, GFX_CHOICES.indexOf(storedGfx()));
    mkPage('OPTIONS', (p) => {
      const pick = document.createElement('button'); pick.type = 'button'; pick.tabIndex = -1; pick.className = 'pm-btn'; const info = document.createElement('p'), note = document.createElement('p');
      const show = (): void => { const c = GFX_CHOICES[sel]; pick.textContent = 'GRAPHICS: ' + c.toUpperCase(); info.textContent = GFX_INFO[c]; note.textContent = c === GFX.preset ? 'Active now.' : 'Saved. Press Enter or click APPLY to reload the game with this setting.'; };
      const step = (d: number): void => { sel = (sel + d + GFX_CHOICES.length) % GFX_CHOICES.length; saveGfx(GFX_CHOICES[sel]); playMenuMove(); show(); };
      const apply = (): void => { if (GFX_CHOICES[sel] !== GFX.preset) window.location.reload(); else closePanel(); };
      pick.addEventListener('click', () => step(1)); panelMove = step; panelAct = apply;
      const ap = document.createElement('button'); ap.type = 'button'; ap.tabIndex = -1; ap.className = 'pm-btn'; ap.textContent = 'APPLY'; ap.addEventListener('click', apply);
      show(); p.append(pick, info, note, ap);
    });
    panel?.querySelectorAll('.pm-btn').forEach((b, i) => b.classList.toggle('pm-on', i === 0));
  };
  const openQuit = (): void => { // en webbsida får inte stänga en flik som användaren öppnat själv: försök, och visa annars ett tydligt besked
    let quitBtn: HTMLButtonElement | null = null, msg: HTMLParagraphElement | null = null;
    mkPage('QUIT GAME', (p) => {
      msg = document.createElement('p'); msg.textContent = 'Leave Phantom Strike?';
      quitBtn = document.createElement('button'); quitBtn.type = 'button'; quitBtn.tabIndex = -1; quitBtn.className = 'pm-btn'; quitBtn.textContent = 'QUIT NOW';
      const doQuit = (): void => {
        window.close(); // fungerar bara om fliken öppnades av skript eller i en app-miljö
        timer = window.setTimeout(() => { if (!dead && msg) msg.textContent = 'Your browser does not allow a game to close its own tab. You can close this tab or window yourself to exit (Ctrl+W, or Cmd+W on Mac).'; }, 250);
      };
      quitBtn.addEventListener('click', doQuit); panelAct = doQuit;
      p.append(msg, quitBtn);
    }, 'CANCEL');
    panel?.querySelectorAll('.pm-btn').forEach((b) => b.classList.toggle('pm-on', b === quitBtn)); // Enter = QUIT NOW, Escape/B/CANCEL = tillbaka
  };
  const openPage = (title: string): void => { // tom undersida: samma bakgrund, logotyp och stil, och en väg tillbaka (inget innehåll än)
    list.classList.add('pm-hide');
    const p = document.createElement('div'); p.className = 'pm-sub'; const h = document.createElement('h2'); h.textContent = title;
    const back = document.createElement('button'); back.type = 'button'; back.tabIndex = -1; back.className = 'pm-btn pm-on'; back.textContent = 'BACK'; back.addEventListener('click', () => { closePanel(); });
    p.append(h, back); root.append(p); panel = p as HTMLDivElement; requestAnimationFrame(() => p.classList.add('pm-show'));
  };
  const go = (fn: () => void): void => { // mjuk utton innan nästa steg; en enda timer som destroy() rensar
    root.classList.add('pm-out'); timer = window.setTimeout(() => { if (!dead) fn(); }, 260);
  };
  function activate(): void {
    if (dead) return;
    if (panel) { if (panelAct) panelAct(); else closePanel(); return; }
    const id = ITEMS[cur].id; playMenuSelect();
    switch (id) {
      case 'start': go(actions.start); break;
      case 'ship': go(actions.shipSelect); break;
      case 'leaders': openLeaders(); break;
      case 'archives': openPage('ALIEN ARCHIVES'); break;
      case 'options': openOptions(); break;
      case 'credits': openCredits(); break;
      case 'quit': openQuit(); break;
    }
  }
  return {
    reveal,
    move(dir) { if (panelMove) { panelMove(dir); return; } if (scroller) { scroller.scrollTop += dir * 60; return; } if (dead || panel) return; mark((cur + dir + ITEMS.length) % ITEMS.length, true); },
    activate,
    back() { return closePanel(); },
    overlayOpen() { return panel !== null; },
    destroy() { dead = true; clearTimeout(timer); root.remove(); style.remove(); },
  };
}
