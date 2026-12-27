import { CARD, type TableLayout } from "./layout";
import type { Vec } from "./pitch";

/** How a player's cards lie. */
export interface HandLook {
  /** Cards in a full hand of this game. */
  cards: number;
  shown: boolean;
  folded: boolean;
}

/**
 * Where card `k` of a seat's hand lies, how high (its middle above the cloth) and how it is turned.
 * More cards lie closer together, so a shown hand is as wide as two cards of hold'em.
 */
export function handSpot(l: TableLayout, seat: number, k: number, { cards, shown, folded }: HandLook): Vec & { y: number; yaw: number } {
  const [at, out] = [l.seats[seat], l.out[seat]];
  // Shown hands lie side by side for the dealer to read; folded ones are pushed forward, unless the button is in the way.
  const pushed = seat === l.button ? 0 : shown ? 1.5 : folded ? 2.2 : 0;
  const [x, z] = [at.x - out.x * pushed, at.z - out.z * pushed];
  const level = CARD.t * (0.7 + k * 1.3);
  if (shown) return { x: x + (k / (cards - 1) - 0.5) * 6.8, z, y: cards > 2 ? level : CARD.t * 0.7, yaw: 0 };
  const step = Math.min(2.4, 4.8 / (cards - 1));
  const side = 1.2 + (k - (cards - 1) / 2) * step;
  return { x: x - out.z * side, z: z + out.x * side, y: level, yaw: Math.atan2(-out.x, -out.z) + (folded ? 0.5 - (k * 0.5) / cards : 0) };
}
