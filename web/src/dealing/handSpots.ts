import { live } from "./betting";
import type { DealState } from "./deal";
import { CARD, type TableLayout } from "./layout";
import type { Vec } from "./pitch";

/** How a player's cards lie. */
export interface HandLook {
  /** Cards in a full hand of this game. */
  cards: number;
  /** Turned up: where the middle of the hand lies. */
  shown: Vec | null;
  folded: boolean;
}

/** Room for a shown hand, and how far its rows are apart: the player's name goes in between. */
const READ = { w: 18, row: 12.5, board: 10.2 };

/** Shown hands lie over the board, big enough to read there: two in a row on a narrow table, four on a wide one. */
export function readSpot(l: TableLayout, s: DealState, seat: number): Vec {
  const seats = live(s.table);
  const [i, per] = [seats.indexOf(seat), l.rz > l.rx ? 2 : 4];
  const [row, last] = [Math.floor(i / per), Math.ceil(seats.length / per) - 1];
  const inRow = row === last ? seats.length - row * per : per;
  return { x: ((i % per) - (inRow - 1) / 2) * READ.w, z: l.board[2].z - READ.board - (last - row) * READ.row };
}

/**
 * Where card `k` of a seat's hand lies, how high (its middle above the cloth) and how it is turned.
 * More cards lie closer together, so every shown hand fits its room.
 */
export function handSpot(l: TableLayout, seat: number, k: number, { cards, shown, folded }: HandLook): Vec & { y: number; yaw: number } {
  const [at, out] = [l.seats[seat], l.out[seat]];
  // Folded cards are pushed forward, unless the button is in the way.
  const pushed = seat !== l.button && folded ? 2.2 : 0;
  const [x, z] = [at.x - out.x * pushed, at.z - out.z * pushed];
  const level = CARD.t * (0.7 + k * 1.3);
  if (shown) return { x: shown.x + (k - (cards - 1) / 2) * Math.min(CARD.w + 0.3, (READ.w - 0.8 - CARD.w) / (cards - 1)), z: shown.z, y: level, yaw: 0 };
  const step = Math.min(2.4, 4.8 / (cards - 1));
  const side = 1.2 + (k - (cards - 1) / 2) * step;
  return { x: x - out.z * side, z: z + out.x * side, y: level, yaw: Math.atan2(-out.x, -out.z) + (folded ? 0.5 - (k * 0.5) / cards : 0) };
}
