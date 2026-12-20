// Vilket skepp spelaren har valt i startmenyn (i dag bara Phantom, klinga). Valet sparas i webbläsaren; ett gammalt sparat val som inte längre finns (till exempel Raptor) faller tillbaka på Phantom. ?skepp=2 i adressen går före det sparade valet.
import type { ShipModelId } from './shipmodel';

const KEY = 'phantomstrike.ship';
/** De skepp man kan välja mellan i menyn. */
export const PICKABLE: { id: ShipModelId; label: string }[] = [{ id: 'klinga', label: 'PHANTOM' }];

export function savedShip(): ShipModelId {
  try { const v = localStorage.getItem(KEY); return PICKABLE.some((p) => p.id === v) ? (v as ShipModelId) : 'klinga'; } catch { return 'klinga'; }
}

export function saveShip(id: ShipModelId): void {
  try { localStorage.setItem(KEY, id); } catch { /* sparas inte: valet gäller bara den här gången */ }
}
