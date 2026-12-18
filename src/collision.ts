/**
 * Prediktivt kollisionsundvikande för de fyra hjärnfienderna på bana 1. Ren funktion (ingen allokering): från fiendens läge och fart RELATIVT den
 * uppfattade spelaren räknas närmaste passage inom horisonten H fram. Är den närmare än säkerhetsavståndet S, ger funktionen en mjuk, kontinuerlig
 * riktning bort från den förutsagda träffpunkten (0..1 i längd). Anroparen skalar med fiendens egen fart och lägger det på sitt mål, så att det går i god tid
 * och aldrig blir ett hårt riktningsbyte. Spelaren kan fortfarande köra in i fienden (begränsad styrka), och inget här ändrar träffytor.
 */
const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export function avoidVector(out: { x: number; y: number }, rx: number, ry: number, vx: number, vy: number, S: number, H: number, sgn: number): void {
  out.x = 0; out.y = 0;
  const dist = Math.hypot(rx, ry), v2 = vx * vx + vy * vy, rv = rx * vx + ry * vy;
  let t = 0;
  if (v2 > 0.04 && rv < 0) t = Math.min(H, -rv / v2); else if (dist >= S) return; // inte på väg mot varandra och utanför säkerhetsavståndet
  const mx = rx + vx * t, my = ry + vy * t, d = Math.hypot(mx, my);
  if (d >= S) return;
  const k = smooth(1 - d / S) * (1 - 0.5 * (t / H)); // närmare miss och närmare i tid ger starkare
  if (d < 0.25) { out.y = sgn * k; return; } // rakt mot varandra: åt det håll som valts stabilt av anroparen (ingen fladdrande riktning)
  out.x = (mx / d) * k; out.y = (my / d) * k;
}
