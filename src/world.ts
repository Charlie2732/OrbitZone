// Cylinderbanan. Allt i spelet har en vinkel (theta) runt cylindern och en höjd (y).
// Eftersom vinkeln bara är ett tal som "går runt" finns det ingen söm att hoppa över.

export const RADIUS = 20;
export const HEIGHT = 14;
export const VOXEL = 0.22; // kubstorlek i världsenheter
const TWO_PI = Math.PI * 2;

/** Håller en vinkel i intervallet -π..π. */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
}

/** Kortaste signerade vinkelskillnad a - b, i -π..π. Positiv = a ligger åt höger om b. */
export function angleDiff(a: number, b: number): number {
  return wrapAngle(a - b);
}

/**
 * Placerar en kub som ligger (dx,dy,dz) voxlar från ett objekt vid (theta,y).
 * dx = längs banan (vänds av facing), dy = upp, dz = utåt från cylindern.
 * Skriver x,y,z till out[o..o+2].
 */
export function localToWorld(
  theta: number, y: number, facing: number,
  dx: number, dy: number, dz: number,
  out: { [i: number]: number }, o = 0,
): void {
  const s = Math.sin(theta);
  const c = Math.cos(theta);
  const r = RADIUS + dz * VOXEL;
  const lx = dx * facing * VOXEL;
  out[o] = r * s + lx * c;
  out[o + 1] = y + dy * VOXEL;
  out[o + 2] = r * c - lx * s;
}

export function toWorld(theta: number, y: number, out: { [i: number]: number }, o = 0): void {
  localToWorld(theta, y, 1, 0, 0, 0, out, o);
}
