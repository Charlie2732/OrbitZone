/**
 * Skeppsvalet (Ship Select, fas A: Hangar Design). Ren DOM/CSS ovanpå statiska WebP-hangarer: ingen 3D-scen, inga shaders, inga rAF-loopar, intervall eller lyssnare på fönstret.
 * Skeppen är spelets egna bilder (titleplane.ts). Allt mäts i --u (1 u = 1 % av bredden på en 16:9-yta), så gränssnittet följer upplösningen.
 * Valet i den här vyn är bara en förhandsvisning: det bekräftade skeppet ändras först med SELECT SHIP (onConfirm). BACK ändrar inget.
 * destroy() avbryter alla animationer och tar bort element, stil och timer.
 */
import { playMenuMove, playMenuSelect, playMenuBack } from './audio';
import { makeTitlePlane } from './titleplane';
import { buildShipCards, shipSummary, shipFacts } from './shipinfo';
import { buildPhantomDossier, DOSSIER_CSS, type Dossier } from './phantomdossier';

export interface ShipSelectActions { onConfirm(id: string): void; onBack(confirmed: boolean): void }
export interface ShipSelect { move(dir: -1 | 1): void; focus(dir: -1 | 1): void; activate(): void; back(): void; destroy(): void }
type Id = 'klinga' | 'jakt';
const IDS: Id[] = ['klinga']; // Raptor är tillfälligt dold ur skeppsvalet (modell, kod, bilder och rekord finns kvar: lägg tillbaka 'jakt' här och i PICKABLE)
const BASE = import.meta.env.BASE_URL;
const THUMB: Record<Id, string> = { klinga: '', jakt: 'plan-start-jakt.webp' }; // Phantom Mark II: utsnitt ur phantom-menu-background.png (ingen gammal Phantom-bild)
const HANGAR: Record<Id, string> = { klinga: 'menu/phantom-ship-select.png', jakt: 'menu/raptor-hangar.webp' };

const CSS = `
.ss-root{--u:min(1vw,1.7778vh);position:fixed;inset:0;z-index:26;background:#050b1c;color:#e9dcff;font-family:Orbitron,'Eurostile','Bank Gothic','Segoe UI',system-ui,sans-serif;user-select:none;opacity:0;transition:opacity .45s ease,background-color .45s ease;overflow:hidden;pointer-events:auto}
.ss-root.ss-r{background:#040a14}
.ss-root.ss-in{opacity:1}.ss-root.ss-out{opacity:0;transition-duration:.25s}
.ss-stage{position:absolute;left:50%;top:50%;width:calc(var(--u)*100);height:calc(var(--u)*56.25);transform:translate(-50%,-50%)}
.ss-bg{position:absolute;left:50%;top:50%;width:100vw;height:100vh;transform:translate(-50%,-50%);background-size:cover;background-position:center;background-repeat:no-repeat;opacity:0;transition:opacity .5s ease}
.ss-bg.ss-act{opacity:1}
/* porträtt: som förut (bilden följer rutan, så den inte täcker texten) */
.ss-title{position:absolute;left:calc(var(--u)*4.7);top:calc(var(--u)*3.1);font-size:calc(var(--u)*2.05);letter-spacing:.26em;font-weight:500;color:#f3ecff;text-shadow:0 0 calc(var(--u)*.7) var(--c)}
.ss-title::after{content:"";position:absolute;left:calc(var(--u)*-.2);top:calc(var(--u)*3.3);width:calc(var(--u)*25.5);height:2px;background:linear-gradient(90deg,var(--c),transparent);box-shadow:0 0 calc(var(--u)*.7) var(--c)}
.ss-left{position:absolute;left:calc(var(--u)*4.4);top:calc(var(--u)*11.6);width:calc(var(--u)*36);opacity:0;pointer-events:none;transform:translateX(calc(var(--u)*-1.5));transition:opacity .35s ease,transform .35s ease}
.ss-left.ss-act{opacity:1;transform:none;pointer-events:auto}
.ss-name{font-size:calc(var(--u)*5);font-weight:800;font-style:italic;letter-spacing:.03em;line-height:1;color:#fff;background:linear-gradient(180deg,#fff 0%,var(--c2) 40%,var(--c) 52%,var(--c2) 68%,#e9e9f2 100%);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 0 calc(var(--u)*.22) var(--c))}
.ss-sub:empty{display:none}
.ss-sub{margin-top:calc(var(--u)*.6);margin-left:calc(var(--u)*.3);font-size:calc(var(--u)*1.55);font-style:italic;letter-spacing:.4em;color:#f1e8ff;text-shadow:0 0 calc(var(--u)*.6) var(--c)}
.ss-tag{margin-top:calc(var(--u)*.9);font-size:calc(var(--u)*1.05);font-style:italic;letter-spacing:.02em;color:#efe6ff;opacity:.92}
.ss-abs{margin-top:calc(var(--u)*1.5)}
.ss-ab{position:relative;padding:calc(var(--u)*.85) 0 calc(var(--u)*.85) calc(var(--u)*1.1)}
.ss-ab+.ss-ab::before{content:"";position:absolute;left:calc(var(--u)*-1);top:0;width:calc(var(--u)*32);height:1px;background:linear-gradient(90deg,var(--c),transparent);opacity:.55}
.ss-ab h3{margin:0;font-size:calc(var(--u)*1.55);font-style:italic;font-weight:600;letter-spacing:.17em;color:#f6efff;text-shadow:0 0 calc(var(--u)*.5) var(--c)}
.ss-ab h3 i{font-style:normal;font-weight:400;font-size:.82em;letter-spacing:.1em;opacity:.85}
.ss-ab p{margin:calc(var(--u)*.4) 0 0;font-size:calc(var(--u)*1.2);letter-spacing:.015em;color:#f1eaff}
.ss-act-btn{all:unset;box-sizing:border-box;position:absolute;cursor:pointer;letter-spacing:.26em;color:#f3ecff;text-shadow:0 0 calc(var(--u)*.6) var(--c);transition:color .18s ease,transform .18s ease}
.ss-act-btn::after{content:"";position:absolute;left:0;right:0;bottom:calc(var(--u)*-.55);height:2px;background:linear-gradient(90deg,var(--c),transparent);box-shadow:0 0 calc(var(--u)*.6) var(--c);opacity:.5;transition:opacity .18s ease,background .18s ease}
.ss-act-btn.ss-f{color:#ffc766;text-shadow:0 0 calc(var(--u)*.7) rgba(255,160,40,.85);transform:translateX(calc(var(--u)*.4))}
.ss-act-btn.ss-f::after{opacity:1;background:linear-gradient(90deg,#ffb347,rgba(255,179,71,.4) 70%,transparent);box-shadow:0 0 calc(var(--u)*.8) #ff9a1f}
.ss-detbtn{left:calc(var(--u)*5.7);top:calc(var(--u)*43.4);font-size:calc(var(--u)*1.3);padding-right:calc(var(--u)*5);padding-bottom:calc(var(--u)*.2)}
.ss-back{left:calc(var(--u)*4);bottom:calc(var(--u)*3.4);font-size:calc(var(--u)*1.9);padding-bottom:calc(var(--u)*.2)}
.ss-sel{right:calc(var(--u)*3.2);bottom:calc(var(--u)*3.4);font-size:calc(var(--u)*2);color:#ffc766;text-shadow:0 0 calc(var(--u)*.7) rgba(255,160,40,.85),0 0 calc(var(--u)*1.8) rgba(255,140,20,.4);padding:0 calc(var(--u)*.4) calc(var(--u)*.2) 0}
.ss-sel::after{opacity:1;left:calc(var(--u)*-.5);background:linear-gradient(90deg,transparent,#ffb347 40%,#ffb347);box-shadow:0 0 calc(var(--u)*.8) #ff9a1f}
.ss-sel.ss-f{transform:translateX(calc(var(--u)*-.4));text-shadow:0 0 calc(var(--u)*1) rgba(255,190,80,1),0 0 calc(var(--u)*2.4) rgba(255,140,20,.7)}
.ss-picks{display:none}
.ss-pick{all:unset;box-sizing:border-box;position:relative;cursor:pointer;width:calc(var(--u)*12.4);height:calc(var(--u)*8.2);display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:calc(var(--u)*.2);font-size:calc(var(--u)*1.05);letter-spacing:.22em;color:#d9ccf5;text-shadow:0 0 calc(var(--u)*.5) #000,0 0 calc(var(--u)*.2) #000;padding-bottom:calc(var(--u)*.55)}
.ss-pick img{width:calc(var(--u)*9.2);height:calc(var(--u)*4.9);object-fit:contain;transform:scale(1.7);opacity:.75;transition:opacity .2s ease,transform .2s ease;pointer-events:none}
.ss-pick::after{content:"";position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.18),transparent);transition:background .2s ease}
.ss-pick.ss-cur{color:#fff}.ss-pick.ss-cur img{opacity:1}
.ss-pick.ss-cur::after{background:linear-gradient(90deg,transparent,#ffb347 30%,#ffb347 70%,transparent);box-shadow:0 0 calc(var(--u)*.7) #ff9a1f}
.ss-pick:hover img{opacity:1;transform:scale(1.8)}
.ss-k .ss-act-btn.ss-f{color:#fff;text-shadow:0 0 calc(var(--u)*.7) rgba(25,230,255,.9)}
.ss-k .ss-act-btn.ss-f::after{background:linear-gradient(90deg,#19e6ff,rgba(25,230,255,.4) 70%,transparent);box-shadow:0 0 calc(var(--u)*.8) #19e6ff}
.ss-k .ss-sel{color:#fff;text-shadow:0 0 calc(var(--u)*.7) rgba(25,230,255,.9),0 0 calc(var(--u)*1.8) rgba(25,230,255,.45)}
.ss-k .ss-sel::after{background:linear-gradient(90deg,transparent,#19e6ff 40%,#19e6ff);box-shadow:0 0 calc(var(--u)*.8) #19e6ff}
.ss-k .ss-sel.ss-f{text-shadow:0 0 calc(var(--u)*1) #19e6ff,0 0 calc(var(--u)*2.4) rgba(25,230,255,.7)}
.ss-pick.ss-cur.ss-pk::after{background:linear-gradient(90deg,transparent,#19e6ff 30%,#19e6ff 70%,transparent);box-shadow:0 0 calc(var(--u)*.7) #19e6ff}
.ss-thumb{width:calc(var(--u)*9.2);height:calc(var(--u)*4.9);background:url(${BASE}menu/phantom-menu-background.png) calc(var(--u)*-2.65) calc(var(--u)*-.34)/calc(var(--u)*11.2) auto no-repeat;opacity:.75;transition:opacity .2s ease;pointer-events:none}
.ss-pick.ss-cur .ss-thumb,.ss-pick:hover .ss-thumb{opacity:1}
.ss-shipbox{position:absolute;left:calc(var(--u)*12);top:calc(var(--u)*.6);pointer-events:none;transition:transform .5s ease}
.ss-r .ss-shipbox{transform:translate(calc(var(--u)*4.4),calc(var(--u)*7)) scale(.85)} /* Raptors bild är högre (planet uppifrån): mindre och lägre så att det står över plattformen */
.ss-det{position:absolute;left:calc(var(--u)*5);top:calc(var(--u)*9);width:calc(var(--u)*90);max-height:calc(var(--u)*40);overflow:hidden;box-sizing:border-box;padding:calc(var(--u)*1.6) calc(var(--u)*2.2);background:rgba(5,3,14,.88);border:1px solid var(--c);box-shadow:0 0 calc(var(--u)*2.4) var(--c);opacity:0;pointer-events:none;transition:opacity .3s ease}
.ss-det h2{margin:0 0 calc(var(--u)*1.1);font-size:calc(var(--u)*1.7);letter-spacing:.24em;font-weight:600;color:#f6efff;text-shadow:0 0 calc(var(--u)*.6) var(--c)}
.ss-det.ss-act{opacity:1;pointer-events:auto}
.ss-dethide .ss-left,.ss-dethide .ss-shipbox,.ss-dethide .ss-detbtn{opacity:0!important;pointer-events:none}
.ss-dethide .ss-picks,.ss-dethide .ss-sel{pointer-events:none;opacity:.35}
@media (max-aspect-ratio:1/1){
.ss-root{--u:min(2.4vw,1.7778vh)}
.ss-stage{left:0;top:0;width:100%;height:100%;transform:none}
.ss-bg{left:0;top:0;width:100%;height:50%;transform:none;background-size:cover;background-position:66% 55%;-webkit-mask-image:linear-gradient(180deg,#000 80%,transparent);mask-image:linear-gradient(180deg,#000 80%,transparent)}
.ss-title{top:calc(var(--u)*2.6)}
.ss-left{top:52%;width:calc(100% - var(--u)*8)}
.ss-name{font-size:calc(var(--u)*5.2)}
.ss-detbtn{top:auto;bottom:calc(var(--u)*9.5)}
.ss-back{bottom:calc(var(--u)*3)}.ss-sel{bottom:calc(var(--u)*3)}
.ss-det{left:3%;width:94%;top:calc(var(--u)*8);max-height:calc(100% - var(--u)*18);overflow:auto}
}
@media (prefers-reduced-motion:reduce){.ss-root,.ss-left,.ss-bg{transition-duration:.01s}}
`;

const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const theme = (id: Id): { c: string; c2: string } => (id === 'klinga' ? { c: '#19e6ff', c2: '#c8f8ff' } : { c: '#4aa8ff', c2: '#a9d8ff' });

export function buildShipSelect(parent: HTMLElement, current: string, actions: ShipSelectActions): ShipSelect {
  const confirmed: Id = current === 'jakt' ? 'jakt' : 'klinga';
  let dossier: Dossier | null = null;
  let sel: Id = confirmed, detail = false, focus = 0, timer = 0, dead = false;
  const style = mk('style'); style.textContent = CSS + DOSSIER_CSS;
  const root = mk('div', 'ss-root'); root.setAttribute('role', 'dialog');
  const stage = mk('div', 'ss-stage');
  const bgs = new Map<Id, HTMLDivElement>();
  for (const id of IDS) { const b = mk('div', 'ss-bg'); b.style.backgroundImage = `url(${BASE}${HANGAR[id]})`; bgs.set(id, b); stage.append(b); }
  stage.append(mk('div', 'ss-title', 'SHIP SELECT'));

  const lefts = new Map<Id, HTMLDivElement>();
  for (const id of IDS) {
    const s = shipSummary(id), t = theme(id), l = mk('div', 'ss-left');
    l.style.setProperty('--c', t.c); l.style.setProperty('--c2', t.c2);
    const abs = mk('div', 'ss-abs');
    for (const it of s.items) {
      const a = mk('div', 'ss-ab'), h = mk('h3', '', it.title + ' '), k = mk('i', '', `[${it.key}]`);
      h.append(k); a.append(h, mk('p', '', it.text)); abs.append(a);
    }
    l.append(mk('div', 'ss-name', s.name), mk('div', 'ss-sub', s.sub), mk('div', 'ss-tag', s.tagline), abs);
    lefts.set(id, l); stage.append(l);
  }

  // Skeppen: spelets egna bilder med svävande rörelse och en övertoning vid byte (titleplane.ts, Web Animations: avbryts i destroy)
  const box = mk('div', 'ss-shipbox');
  const plane = makeTitlePlane(100, 'jakt', {}, 0); // bara Raptors bild laddas; Phantom Mark II visas av hangarbakgrunden
  Object.assign(plane.el.style, { width: 'calc(var(--u)*100)', height: 'calc(var(--u)*40)' });
  box.append(plane.el); stage.append(box);

  const picks = mk('div', 'ss-picks'), pickBtns = new Map<Id, HTMLButtonElement>();
  for (const id of IDS) {
    const b = mk('button', 'ss-pick'); b.type = 'button'; b.tabIndex = -1;
    if (id === 'klinga') b.classList.add('ss-pk');
    let img: HTMLElement;
    if (id === 'klinga') img = mk('div', 'ss-thumb'); else { const im = mk('img'); im.src = BASE + THUMB[id]; im.alt = ''; im.draggable = false; img = im; }
    b.append(img, document.createTextNode(shipSummary(id).name));
    b.addEventListener('click', () => { if (!detail) setShip(id); });
    pickBtns.set(id, b); picks.append(b);
  }
  stage.append(picks);

  const bSel = mk('button', 'ss-act-btn ss-sel', 'SELECT SHIP'), bDet = mk('button', 'ss-act-btn ss-detbtn', 'SHIP DETAILS  ›'), bBack = mk('button', 'ss-act-btn ss-back', 'BACK');
  const acts = [bSel, bDet, bBack]; // ordning för tangentbord och handkontroll (upp/ner)
  acts.forEach((b, i) => { (b as HTMLButtonElement).type = 'button'; b.tabIndex = -1; b.addEventListener('pointerenter', () => mark(i, true)); });
  bSel.addEventListener('click', () => activate(0)); bDet.addEventListener('click', () => activate(1)); bBack.addEventListener('click', () => activate(2));
  stage.append(bDet, bBack, bSel);

  // SHIP DETAILS: allt som skeppsvalet tidigare visade (berättelse, fullständiga förmågor med Perfect Cloak/Perfect Break Turn, styrkor, begränsningar, vapen), från samma källa (shipinfo.ts)
  const dets = new Map<Id, HTMLDivElement>();
  for (const id of IDS) {
    const d = mk('div', 'ss-det'), t = theme(id);
    d.style.setProperty('--c', t.c);
    if (id === 'klinga') { dossier = buildPhantomDossier(); d.append(dossier.el); } // Phantom: militär dossier med fyra flikar
    else d.append(mk('h2', '', `${shipFacts()[id].name} – SHIP DETAILS`), buildShipCards(id));
    dets.set(id, d); stage.append(d);
  }
  const bDetBack = mk('button', 'ss-act-btn ss-back', 'BACK'); bDetBack.type = 'button'; bDetBack.tabIndex = -1;
  bDetBack.addEventListener('click', () => closeDetail()); bDetBack.style.display = 'none';
  stage.append(bDetBack);

  root.append(stage); parent.append(style, root);

  function paint(): void {
    const t = theme(sel);
    root.style.setProperty('--c', t.c); root.style.setProperty('--c2', t.c2);
    stage.style.setProperty('--c', t.c);
    root.classList.toggle('ss-r', sel === 'jakt'); root.classList.toggle('ss-k', sel === 'klinga'); box.style.visibility = sel === 'jakt' ? '' : 'hidden';
    for (const id of IDS) {
      bgs.get(id)!.classList.toggle('ss-act', id === sel);
      lefts.get(id)!.classList.toggle('ss-act', id === sel);
      pickBtns.get(id)!.classList.toggle('ss-cur', id === sel);
      dets.get(id)!.classList.toggle('ss-act', detail && id === sel);
    }
    acts.forEach((b, i) => b.classList.toggle('ss-f', !detail && i === focus));
    bDetBack.classList.toggle('ss-f', detail);
    root.classList.toggle('ss-dethide', detail);
    bDetBack.style.display = detail ? '' : 'none';
    for (const b of [bSel, bDet, bBack]) b.style.visibility = detail ? 'hidden' : '';
    stage.style.setProperty('--c', t.c);
  }
  function setShip(id: Id): void {
    if (dead || id === sel) return;
    sel = id; if (id === 'jakt') plane.setShip(id); playMenuMove(); paint();
  }
  function mark(i: number, sound: boolean): void {
    if (dead || detail || i === focus) return;
    focus = i; if (sound) playMenuMove(); paint();
  }
  const go = (fn: () => void): void => { root.classList.add('ss-out'); timer = window.setTimeout(() => { if (!dead) fn(); }, 260); };
  function closeDetail(): void { if (!detail) return; detail = false; dossier?.setTab(0); playMenuBack(); paint(); }
  function activate(i = focus): void {
    if (dead || timer) return;
    if (detail) { closeDetail(); return; }
    if (i === 0) { playMenuSelect(); go(() => { if (sel !== confirmed) actions.onConfirm(sel); actions.onBack(true); }); } // bekräftar valet och går tillbaka till huvudmenyn
    else if (i === 1) { playMenuSelect(); detail = true; dossier?.setTab(0); paint(); }
    else { playMenuBack(); go(() => actions.onBack(false)); } // BACK ändrar inte det bekräftade skeppet
  }
  paint();
  requestAnimationFrame(() => { if (!dead) root.classList.add('ss-in'); });
  void plane.ready;

  return {
    move(dir) { if (timer) return; if (detail) { if (sel === 'klinga' && dossier) { dossier.step(dir); playMenuMove(); } return; } setShip(IDS[(IDS.indexOf(sel) + dir + IDS.length) % IDS.length]); },
    focus(dir) { if (!detail && !timer) mark((focus + dir + acts.length) % acts.length, true); },
    activate() { activate(); },
    back() { if (timer || dead) return; if (detail) closeDetail(); else activate(2); },
    destroy() {
      dead = true; clearTimeout(timer);
      for (const a of root.getAnimations({ subtree: true })) a.cancel();
      root.remove(); style.remove();
    },
  };
}
