/**
 * Huvudmenyn (fas A). Ren DOM/CSS ovanpå en statisk bild: ingen 3D-scen, inga shaders, inga rAF-loopar eller intervall. Animationerna är CSS (opacity/transform)
 * och försvinner när menyn tas bort (destroy), som sker när spelet startar. Gränssnittet är upplösningsoberoende: allt mäts i --u (1 u = 1 % av bredden på en 16:9-yta).
 */
import { playMenuMove, playMenuSelect, playMenuBack } from './audio';
import { buildCredits } from './credits';

export interface MenuActions { start(): void; shipSelect(): void }
type Id = 'start' | 'ship' | 'leaders' | 'archives' | 'options' | 'credits' | 'quit';
const ITEMS: { id: Id; label: string }[] = [
  { id: 'start', label: 'START GAME' }, { id: 'ship', label: 'SHIP SELECT' }, { id: 'leaders', label: 'LEADERBOARDS' }, { id: 'archives', label: 'ALIEN ARCHIVES' },
  { id: 'options', label: 'OPTIONS' }, { id: 'credits', label: 'CREDITS' }, { id: 'quit', label: 'QUIT GAME' },
];

const BASE = import.meta.env.BASE_URL;
const CSS = `
.pm-root{pointer-events:auto;--u:min(1vw,1.7778vh);position:fixed;inset:0;z-index:25;background:#06020f url(${BASE}menu/menu-background.webp) right center/cover no-repeat;color:#d9b8ff;font-family:Orbitron,'Eurostile','Bank Gothic','Segoe UI',system-ui,sans-serif;user-select:none;opacity:0;transition:opacity .45s ease;overflow:hidden}
.pm-root.pm-in{opacity:1}.pm-root.pm-out{opacity:0;transition-duration:.25s}
.pm-logo{position:absolute;left:calc(var(--u)*3.2);top:calc(var(--u)*5.2);width:calc(var(--u)*37);height:auto;pointer-events:none;animation:pm-glow 5s ease-in-out infinite}
.pm-menu{position:absolute;left:calc(var(--u)*5.3);top:calc(var(--u)*20.4);display:flex;flex-direction:column;gap:calc(var(--u)*.25);margin:0;padding:0}
.pm-btn{all:unset;box-sizing:border-box;position:relative;display:block;cursor:pointer;font-size:calc(var(--u)*1.72);letter-spacing:.17em;line-height:1.2;color:#d6b5ff;padding:calc(var(--u)*.45) calc(var(--u)*5) calc(var(--u)*.55) 0;text-shadow:0 0 calc(var(--u)*.7) rgba(155,61,255,.75),0 0 calc(var(--u)*1.8) rgba(155,61,255,.35);transition:color .18s ease,transform .18s ease;opacity:0;transform:translateX(calc(var(--u)*-2))}
.pm-in .pm-btn{animation:pm-slide .5s ease forwards;animation-delay:calc(var(--i)*60ms + 150ms)}
.pm-btn::after{content:"";position:absolute;left:calc(var(--u)*-3.2);bottom:0;width:calc(var(--u)*26);height:2px;background:linear-gradient(90deg,#ffb347,rgba(255,179,71,.45) 55%,transparent);box-shadow:0 0 calc(var(--u)*.8) #ff9a1f;opacity:0;transition:opacity .18s ease}
.pm-btn.pm-on{color:#ffc766;text-shadow:0 0 calc(var(--u)*.7) rgba(255,160,40,.85),0 0 calc(var(--u)*1.8) rgba(255,140,20,.4);transform:translateX(calc(var(--u)*.5))}
.pm-btn.pm-on::after{opacity:1;animation:pm-line 2.6s ease-in-out infinite}
.pm-foot{position:absolute;left:calc(var(--u)*3.4);bottom:calc(var(--u)*3.4);font-size:calc(var(--u)*.85);letter-spacing:.2em;color:#b9a0e6;opacity:.8}
.pm-sub{position:absolute;left:calc(var(--u)*5.3);top:calc(var(--u)*20.4);display:flex;flex-direction:column;gap:calc(var(--u)*2.4);opacity:0;transition:opacity .25s ease}
.pm-sub.pm-show{opacity:1}
.pm-sub h2{margin:0;font-size:calc(var(--u)*1.9);letter-spacing:.2em;color:#ffc766;text-shadow:0 0 calc(var(--u)*.8) rgba(255,160,40,.7);font-weight:700}
.pm-sub .pm-btn{opacity:1;transform:none;animation:none}
.pm-menu.pm-hide{display:none}
.pm-cr .pm-foot{display:none}
.pm-cred{position:absolute;inset:0;opacity:0;transition:opacity .25s ease;pointer-events:none}
.pm-cred.pm-show{opacity:1}
.pm-cred::before{content:"";position:absolute;left:calc(var(--u)*22);width:calc(var(--u)*56);top:calc(var(--u)*21);height:calc(var(--u)*33);background:radial-gradient(ellipse closest-side at center,rgba(6,2,15,.88) 0%,rgba(6,2,15,.78) 60%,transparent 100%);pointer-events:none}
.pm-cview{position:absolute;left:calc(var(--u)*30);width:calc(var(--u)*40);top:calc(var(--u)*24);height:calc(var(--u)*27);overflow:hidden;-webkit-mask-image:linear-gradient(transparent,#000 14%,#000 86%,transparent);mask-image:linear-gradient(transparent,#000 14%,#000 86%,transparent)}
.pm-roll{text-align:center;transform:translateY(calc(var(--u)*9));animation:pm-roll 50s linear .3s forwards}
.pm-ct{font-size:calc(var(--u)*3.2);font-weight:800;letter-spacing:.2em;color:#f1e8ff;text-shadow:0 0 calc(var(--u)*.4) rgba(155,61,255,.7);margin-bottom:calc(var(--u)*5)}
.pm-cg{margin-bottom:calc(var(--u)*4)}
.pm-ch{font-size:calc(var(--u)*1.05);letter-spacing:.34em;color:#b78cff;text-shadow:0 0 calc(var(--u)*.4) rgba(155,61,255,.6);margin-bottom:calc(var(--u)*.9)}
.pm-cn{font-size:calc(var(--u)*1.75);letter-spacing:.12em;line-height:1.55;color:#f4eeff}
.pm-cl{font-size:calc(var(--u)*1);line-height:1.6;color:#d9ccf5}
.pm-cx{font-size:calc(var(--u)*1.5);letter-spacing:.1em;color:#ffc766;text-shadow:0 0 calc(var(--u)*.6) rgba(255,160,40,.6);margin:calc(var(--u)*6) 0 calc(var(--u)*2.5)}
.pm-cc{font-size:calc(var(--u)*1.1);letter-spacing:.18em;color:#b9a0e6}
.pm-cred .pm-btn{opacity:1;transform:none;animation:none}
.pm-cback{position:absolute;left:calc(var(--u)*5.3);bottom:calc(var(--u)*3.4);pointer-events:auto}
@keyframes pm-roll{to{transform:translateY(calc(-100% + var(--u)*16))}}
@keyframes pm-slide{to{opacity:1;transform:translateX(0)}}
@keyframes pm-glow{0%,100%{opacity:.93}50%{opacity:1}}
@keyframes pm-line{0%,100%{opacity:1}50%{opacity:.7}}
@media (prefers-reduced-motion:reduce){.pm-roll{animation:none;transform:none}.pm-cview{overflow-y:auto;-webkit-mask-image:none;mask-image:none}.pm-logo,.pm-btn.pm-on::after{animation:none}.pm-in .pm-btn{animation-duration:.01s;animation-delay:0s}}
`;

export interface MainMenu { reveal(): void; move(dir: -1 | 1): void; activate(): void; back(): boolean; destroy(): void; overlayOpen(): boolean }

export function buildMainMenu(parent: HTMLElement, actions: MenuActions, initial = 0, revealNow = false): MainMenu {
  const style = document.createElement('style'); style.textContent = CSS;
  const root = document.createElement('div'); root.className = 'pm-root'; root.setAttribute('role', 'menu');
  const logo = document.createElement('img'); logo.className = 'pm-logo'; logo.src = BASE + 'menu/menu-logo.png'; logo.alt = 'Phantom Strike'; logo.draggable = false;
  const list = document.createElement('div'); list.className = 'pm-menu';
  const foot = document.createElement('div'); foot.className = 'pm-foot'; foot.textContent = 'DUTCH GAME STUDIOS';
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
  root.append(logo, list, foot); parent.append(style, root);
  const reveal = (): void => { if (!dead) requestAnimationFrame(() => root.classList.add('pm-in')); };
  if (revealNow) reveal();

  const closePanel = (): boolean => { if (!panel) return false; const p = panel; panel = null; scroller = null; p.remove(); list.classList.remove('pm-hide', 'pm-cr'); playMenuBack(); return true; };
  let scroller: HTMLElement | null = null;
  const openCredits = (): void => { // eftertexter: långsam CSS-rullning (stängs av vid prefers-reduced-motion, då går listan att skrolla med upp/ner), BACK nere till vänster
    list.classList.add('pm-hide'); root.classList.add('pm-cr');
    const p = document.createElement('div'); p.className = 'pm-cred';
    const view = document.createElement('div'); view.className = 'pm-cview'; view.append(buildCredits()); scroller = view;
    const back = document.createElement('button'); back.type = 'button'; back.tabIndex = -1; back.className = 'pm-btn pm-on pm-cback'; back.textContent = 'BACK'; back.addEventListener('click', () => { closePanel(); });
    p.append(view, back); root.append(p); panel = p; requestAnimationFrame(() => p.classList.add('pm-show'));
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
    if (panel) { closePanel(); return; }
    const id = ITEMS[cur].id; playMenuSelect();
    switch (id) {
      case 'start': go(actions.start); break;
      case 'ship': go(actions.shipSelect); break;
      case 'leaders': openPage('LEADERBOARDS'); break;
      case 'archives': openPage('ALIEN ARCHIVES'); break;
      case 'options': openPage('OPTIONS'); break;
      case 'credits': openCredits(); break;
      case 'quit': openPage('QUIT GAME'); break; // webbversionen kan inte stänga fliken: en tom undersida som övriga
    }
  }
  return {
    reveal,
    move(dir) { if (scroller) { scroller.scrollTop += dir * 60; return; } if (dead || panel) return; mark((cur + dir + ITEMS.length) % ITEMS.length, true); },
    activate,
    back() { return closePanel(); },
    overlayOpen() { return panel !== null; },
    destroy() { dead = true; clearTimeout(timer); root.remove(); style.remove(); },
  };
}
