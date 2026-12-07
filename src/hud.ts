// Text över spelet: liv uppe till vänster, kristallmätaren (eller bossens liv) uppe i mitten, och slutskärmen.
import { BOSS_GOAL, LIVES, type Game } from './entities';

const css = (el: HTMLElement, s: Partial<CSSStyleDeclaration>) => Object.assign(el.style, s);
const lives = document.createElement('div');
const bar = document.createElement('div');
const label = document.createElement('div');
const track = document.createElement('div');
const fill = document.createElement('div');
const end = document.createElement('div');

css(lives, { position: 'fixed', top: '12px', left: '14px', zIndex: '5', pointerEvents: 'none', font: 'bold 22px monospace', letterSpacing: '4px', textShadow: '0 0 8px #ff2a5a' });
css(bar, { position: 'fixed', top: '12px', left: '50%', transform: 'translateX(-50%)', width: 'min(52vw, 520px)', zIndex: '5', pointerEvents: 'none', font: 'bold 13px monospace', letterSpacing: '2px', textAlign: 'center' });
css(label, { marginBottom: '4px' });
css(track, { height: '14px', border: '2px solid #4de1ff', background: 'rgba(4,14,24,0.7)', boxShadow: '0 0 10px rgba(77,225,255,0.5)' });
css(fill, { height: '100%', width: '100%', transformOrigin: 'left center', background: 'linear-gradient(90deg,#1aa8ff,#7dfcff)' });
track.appendChild(fill);
bar.append(label, track);
css(end, { position: 'fixed', inset: '0', zIndex: '20', display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '18px', background: 'rgba(2,4,10,0.72)', color: '#fff', font: 'bold 40px monospace', letterSpacing: '6px', textAlign: 'center', textShadow: '0 0 14px #4de1ff' });

const memo: Record<string, string | number> = {};
const set = (k: string, v: string | number, f: () => void) => { if (memo[k] !== v) { memo[k] = v; f(); } };

function showEnd(title: string, sub: string, color: string): void {
  end.innerHTML = '';
  const h = document.createElement('div'); h.textContent = title; h.style.color = color;
  const s = document.createElement('div'); s.textContent = sub; css(s, { font: '16px monospace', letterSpacing: '2px', color: '#c9c2e8', maxWidth: '80vw' });
  const b = document.createElement('button'); b.textContent = 'SPELA IGEN';
  css(b, { font: 'bold 18px monospace', letterSpacing: '3px', padding: '10px 22px', background: 'transparent', color: '#7dfcff', border: '2px solid #4de1ff', cursor: 'pointer', pointerEvents: 'auto' });
  b.addEventListener('click', () => { window.location.href = window.location.pathname; }); // ny omgång utan testparametrar
  end.append(h, s, b);
  end.style.display = 'flex';
}

/** Anropas varje bildruta. Rör bara DOM när något ändrats. */
export function updateHud(game: Game): void {
  if (!bar.isConnected) document.body.append(lives, bar, end);
  set('lives', game.lives, () => { lives.textContent = '♥'.repeat(game.lives) + '♡'.repeat(Math.max(0, LIVES - game.lives)); lives.style.color = '#ff4d7a'; });
  const boss = game.boss;
  if (boss.active) {
    set('mode', 'boss', () => { track.style.borderColor = '#ff5a46'; track.style.boxShadow = '0 0 10px rgba(255,60,40,0.55)'; fill.style.background = 'linear-gradient(90deg,#ff2a1a,#ff7a3a)'; label.style.color = '#ffb0a0'; label.textContent = 'BOSS'; bar.style.display = 'block'; });
    set('fill', Math.round((boss.hp / boss.maxHp) * 500), () => { fill.style.transform = `scaleX(${Math.max(0, boss.hp / boss.maxHp)})`; });
  } else if (game.bossDone) {
    set('mode', 'none', () => { bar.style.display = 'none'; });
  } else {
    set('mode', 'crystal', () => { track.style.borderColor = '#4de1ff'; track.style.boxShadow = '0 0 10px rgba(77,225,255,0.5)'; fill.style.background = 'linear-gradient(90deg,#1aa8ff,#7dfcff)'; label.style.color = '#9fefff'; bar.style.display = 'block'; });
    const p = Math.min(BOSS_GOAL, Math.round(game.crystalPoints));
    set('fill', p, () => { fill.style.transform = `scaleX(${p / BOSS_GOAL})`; label.textContent = `KRISTALLER ${p} / ${BOSS_GOAL}`; });
  }
  if (game.state === 'over') set('end', 'over', () => showEnd('GAME OVER', 'Alla liv är slut.', '#ff4d7a'));
  else if (game.state === 'won') set('end', 'won', () => showEnd('DU VANN!', 'Bossen är besegrad. Bana 2 kommer snart.', '#7dfcff'));
}
