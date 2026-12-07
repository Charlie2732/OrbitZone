// Bossen: läge och mått. Än så länge gör den bara en sak: svävar långsamt fram och tillbaka, och förstör skeppet om du flyger in i den.
import { HEIGHT, modelUnit } from './world';
import { ENEMY_SIZE } from './enemies';

export class Boss {
  active = false; // sätts av ?boss
  theta = 0;
  y = HEIGHT * 0.58;
  hp = 1; maxHp = 1;
  flash = 0; // sekunder kvar av träffblinkningen
}

/** Bossens mått i världsenheter (ungefär 2,5 UFO:n bred). Träffytan är en ellips som följer kroppen, inte de spretiga piggarna. */
export function bossShape(): { size: number; rx: number; ry: number; eyeDx: number; eyeDy: number; eyeR: number } {
  const size = 13 * modelUnit() * ENEMY_SIZE * 0.55 * 2.5;
  // Ögat sitter på sidan mot skeppet (bossen är vriden mot dig), lite över mitten. Måtten är uppskattade från bilden.
  return { size, rx: size * 0.38, ry: size * 0.3, eyeDx: size * 0.18, eyeDy: size * 0.04, eyeR: size * 0.09 };
}

/** Långsamt fram och tillbaka. */
export function updateBossPosition(b: Boss, time: number): void {
  b.theta = 0.12 + 0.1 * Math.sin(time * 0.35);
  b.y = HEIGHT * 0.58 + Math.sin(time * 0.55);
}
