/**
 * ?enemydebug: visar varje levande fiendes typ och aktuella AI-tillstånd som text vid fienden. Skapas bara när parametern finns
 * (main.ts), så vanligt spel har varken DOM-element, projiceringar eller kostnad per bildruta.
 */
import type { Game } from './entities';
import { ENF_NAMES } from './enforcerai';
import { INT_NAMES } from './interceptorai';
import { GEM_NAMES } from './geminiai';
import { HUN_NAMES } from './hunterai';
import { CL_NAMES } from './coordinator';


const KIND_NAME: Record<string, string> = { skold: 'ENFORCER', spets: 'INTERCEPTOR', tvilling: 'GEMINI', fat: 'HUNTER' };

export function makeEnemyDebug(project: (theta: number, y: number, out: { x: number; y: number; ok: boolean }) => void): (game: Game) => void {
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:50;overflow:hidden';
  document.body.appendChild(root);
  const stat = document.createElement('div');
  stat.style.cssText = 'position:absolute;left:8px;top:8px;font:12px/1.3 monospace;color:#9fe;background:rgba(0,0,0,0.6);padding:2px 6px;border-radius:2px';
  root.appendChild(stat);
  const labels: HTMLDivElement[] = [], last: string[] = [];
  const p = { x: 0, y: 0, ok: false };
  return (game: Game): void => {
    { const c = game.coord; const t = `COORD attacker ${c.used}/${c.cap}  luftlast ${c.air.toFixed(1)}/${c.airCap}  levande ${c.alive}  nekade ${c.denied}  lage ${CL_NAMES[game.tac.cls]}`; if (stat.textContent !== t) stat.textContent = t; }
    let n = 0;
    for (const e of game.enemies) {
      if (!e.alive) continue;
      project(e.theta, e.y, p);
      if (!p.ok) continue;
      let el = labels[n];
      if (!el) {
        el = document.createElement('div');
        el.style.cssText = 'position:absolute;font:11px/1.2 monospace;color:#ffe9a8;background:rgba(0,0,0,0.55);padding:1px 4px;border-radius:2px;white-space:nowrap;transform:translate(-50%,-170%)';
        root.appendChild(el); labels.push(el); last.push('');
      }
      const st = e.kind === 'skold' && e.eb ? ENF_NAMES[e.eb.state] + (e.dodgeTime > 0 ? ' +dodge' : '') : e.kind === 'spets' && e.ib ? INT_NAMES[e.ib.state] + (e.dodgeTime > 0 ? ' +dodge' : '') : e.kind === 'fat' && e.hb ? HUN_NAMES[e.hb.state] + (e.hb.lState === 1 ? ' +lans' : '') + (e.dodgeTime > 0 ? ' +dodge' : '') : e.kind === 'tvilling' && e.gb ? GEM_NAMES[e.gb.state] + (e.gb.cState === 1 ? ' +cryo' : '') + (e.dodgeTime > 0 ? ' +dodge' : '') : (e.dodgeTime > 0 ? 'dodge' : 'standard AI');
      const txt = (KIND_NAME[e.kind] ?? e.kind) + ': ' + st;
      if (last[n] !== txt) { el.textContent = txt; last[n] = txt; }
      el.style.left = p.x.toFixed(0) + 'px'; el.style.top = p.y.toFixed(0) + 'px'; el.style.display = 'block';
      n++;
    }
    for (let i = n; i < labels.length; i++) labels[i].style.display = 'none';
  };
}
