// Poängsiffror: där en fiende dör poppar poängen upp, flyger lite uppåt och tonar bort. Samma typsnitt som HUD:en.
// Högst MAX_POPS på skärmen samtidigt (äldsta återanvänds). DOM-element i en färdig pool, inga nya skapas under spelet.
const MAX_POPS = 8;
const LIFE = 0.6; // sekunder
const RISE = 38; // pixlar uppåt under livet

export type PopKind = 'enemy' | 'boss' | 'sum';
interface Pop { el: HTMLDivElement; theta: number; y: number; age: number; active: boolean }

export function makePops(project: (theta: number, y: number, out: { x: number; y: number; ok: boolean }) => void): { add(points: number, combo: number, theta: number, y: number, kind: PopKind): void; update(dt: number): void } {
  const pops: Pop[] = [];
  const spot = { x: 0, y: 0, ok: false };
  for (let i = 0; i < MAX_POPS; i++) {
    const el = document.createElement('div');
    Object.assign(el.style, { position: 'fixed', left: '0', top: '0', zIndex: '6', pointerEvents: 'none', display: 'none', whiteSpace: 'nowrap', font: 'bold 15px monospace', letterSpacing: '2px', willChange: 'transform, opacity' });
    document.body.append(el);
    pops.push({ el, theta: 0, y: 0, age: 0, active: false });
  }
  const add = (points: number, combo: number, theta: number, y: number, kind: PopKind): void => {
    let p = pops.find((q) => !q.active);
    if (!p) p = pops.reduce((a, b) => (b.age > a.age ? b : a)); // alla används: den äldsta får ge plats
    p.active = true; p.age = 0; p.theta = theta; p.y = y;
    const s = p.el.style;
    p.el.textContent = `+${points}` + (kind === 'enemy' && combo > 1 ? ` x${combo}` : '');
    s.fontSize = kind === 'boss' ? '30px' : kind === 'sum' ? '20px' : '15px';
    s.color = kind === 'boss' ? '#ffb020' : kind === 'sum' ? '#7dfcff' : combo > 1 ? '#ffe27a' : '#ffffff';
    s.textShadow = kind === 'boss' ? '0 0 12px #ff7a20' : kind === 'sum' ? '0 0 10px #30b8ff' : combo > 1 ? '0 0 8px #ffb020' : '0 0 6px #30b8ff';
    s.display = 'block';
  };
  const update = (dt: number): void => {
    for (const p of pops) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= LIFE) { p.active = false; p.el.style.display = 'none'; continue; }
      project(p.theta, p.y, spot);
      if (!spot.ok) { p.el.style.display = 'none'; continue; }
      const k = p.age / LIFE, rise = RISE * (1 - (1 - k) * (1 - k)); // snabbt först, sedan lugnare
      p.el.style.display = 'block';
      p.el.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y - rise)}px) translate(-50%, -50%)`;
      p.el.style.opacity = String(Math.min(1, (1 - k) * 1.6));
    }
  };
  return { add, update };
}
