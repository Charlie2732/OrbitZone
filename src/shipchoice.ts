// Vilket skepp spelaren har valt i startmenyn (klinga eller jakt). Valet sparas i webbläsaren. ?skepp=2 och ?skepp=3 i adressen går före det sparade valet.
import type { ShipModelId } from './shipmodel';

const KEY = 'phantomstrike.ship';
/** De skepp man kan välja mellan i menyn. */
export const PICKABLE: { id: ShipModelId; label: string }[] = [{ id: 'klinga', label: 'PHANTOM' }]; // Raptor tillfälligt dold (lägg tillbaka { id: 'jakt', label: 'RAPTOR' } för att återaktivera); sparat val 'jakt' ger Phantom

export function savedShip(): ShipModelId {
  try { const v = localStorage.getItem(KEY); return PICKABLE.some((p) => p.id === v) ? (v as ShipModelId) : 'klinga'; } catch { return 'klinga'; }
}

export function saveShip(id: ShipModelId): void {
  try { localStorage.setItem(KEY, id); } catch { /* sparas inte: valet gäller bara den här gången */ }
}
