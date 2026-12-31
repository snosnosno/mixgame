import { live } from "./betting";
import type { DealState } from "./deal";
import { betSpot, BUTTON_R, CARD, CHIP, JUMBO, type TableLayout } from "./layout";
import { cardsOut } from "./boards";
import { distance, type Vec } from "./pitch";
import { isStud, isUp } from "./stud";

/** How a player's cards lie. */
export interface HandLook {
  /** Cards in a full hand of this game. */
  cards: number;
  /** Turned up: where the middle of the hand lies. */
  shown: Vec | null;
  folded: boolean;
  /** Stud: opened before all cards are out, so that it stays at its seat. */
  open?: boolean;
}

/** A shown hand lies in the middle, to be compared. Stud hands stay at their seats until the last of them is open: the cards showing decide who opens first. */
const wentThere = (s: DealState, seat: number) => s.shown[seat] && (!isStud(s.spec) || (cardsOut(s) && live(s.table).every((i) => s.shown[i])));

/** It lies there until it is mucked. */
export const inMiddle = (s: DealState, seat: number) => wentThere(s, seat) && !s.killed.includes(seat);

/** Room for a shown hand, and how far its rows are apart: the player's name goes in between. */
const READ = { w: 18, row: 12.5, board: 10.2 };
/** Seven cards need more room; with no board they lie further down. */
const STUD_W = { tall: 20.5, wide: 24 };
const room = (l: TableLayout) => (!l.stud ? READ.w : l.tall ? STUD_W.tall : STUD_W.wide);

/** Shown hands lie over the board, big enough to read there: two in a row on a narrow table, four on a wide one. */
export function readSpot(l: TableLayout, s: DealState, seat: number): Vec {
  const seats = live(s.table);
  const [i, per] = [seats.indexOf(seat), l.tall ? 2 : 4];
  const [row, last] = [Math.floor(i / per), Math.ceil(seats.length / per) - 1];
  const inRow = row === last ? seats.length - row * per : per;
  return { x: ((i % per) - (inRow - 1) / 2) * room(l), z: l.board[2].z - (l.bare ? 0 : READ.board) - (last - row) * READ.row };
}

/** A shown hand leaves its seat: a bet still out moves back there as far as it has to, off the cards over the board. */
export function betPlace(l: TableLayout, s: DealState, seat: number): Vec {
  const bet = betSpot(l, seat);
  if (!wentThere(s, seat)) return bet;
  const hands = live(s.table).map((i) => readSpot(l, s, i));
  const covers = (p: Vec) => hands.some((h) => Math.abs(p.x - h.x) < room(l) / 2 + CHIP.r && Math.abs(p.z - h.z) < CARD.h / 2 + CHIP.r);
  // The button lies in the middle of its seat then.
  // On the small table two rows of hands reach the far seats: their bets go where their cards were.
  const most = l.tall ? l.reach + 3 : seat === l.button ? distance(bet, l.seats[seat]) - BUTTON_R - CHIP.r - 0.3 : l.reach;
  let back = 0;
  const at = () => ({ x: bet.x + l.out[seat].x * back, z: bet.z + l.out[seat].z * back });
  while (covers(at()) && back < most) back += 0.5;
  return at();
}

/** A stud hand at its seat: two cards down, tucked under the four up ones, whose left edges stay in sight, and the last one down again. */
const TUCK = 0.9;
const UP_STEP = 2.55;
const inRow = (k: number) => Array.from({ length: k }, (_, i) => (isUp(i) ? UP_STEP : TUCK)).reduce((a, b) => a + b, 0);
/** From the middle of its first card to that of its last. */
const STUD_ROW = inRow(6);
/** Laid open, every card shows its index. */
const OPEN_ROW = 6 * JUMBO;

/**
 * Where card `k` of a seat's hand lies, how high (its middle above the cloth) and how it is turned.
 * More cards lie closer together, so every shown hand fits its room.
 */
export function handSpot(l: TableLayout, seat: number, k: number, { cards, shown, folded, open }: HandLook): Vec & { y: number; yaw: number } {
  const [at, out] = [l.seats[seat], l.out[seat]];
  // Folded cards are pushed forward, unless the button is in the way.
  const pushed = seat !== l.button && folded ? 2.2 : 0;
  const [x, z] = [at.x - out.x * pushed, at.z - out.z * pushed];
  const level = CARD.t * (0.7 + k * 1.3);
  if (shown) return { x: shown.x + (k - (cards - 1) / 2) * Math.min(CARD.w + 0.3, (room(l) - 0.8 - CARD.w) / (cards - 1)), z: shown.z, y: level, yaw: 0 };
  if (l.stud) return { x: at.x + (folded ? -1.5 + k * 0.5 : open ? k * JUMBO - OPEN_ROW / 2 : inRow(k) - STUD_ROW / 2), z: at.z, y: level, yaw: 0 };
  const step = Math.min(2.4, 4.8 / (cards - 1));
  const side = 1.2 + (k - (cards - 1) / 2) * step;
  return { x: x - out.z * side, z: z + out.x * side, y: level, yaw: Math.atan2(-out.x, -out.z) + (folded ? 0.5 - (k * 0.5) / cards : 0) };
}
