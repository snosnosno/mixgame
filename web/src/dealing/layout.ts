import type { Place } from "./firstBoard";
import type { Target, Vec } from "./pitch";

/** Real sizes in cm (poker card 63 × 88 mm, casino chip 39 mm). */
export const CARD = { w: 6.35, h: 8.89, t: 0.03 };
export const CHIP = { r: 1.95, h: 0.33 };
/** Board cards side by side, with a finger-wide gap. */
export const BOARD_STEP = CARD.w + 0.75;

/** A bet stands this far in front of the seat's cards. */
export const BET_REACH = 8.5;

export interface TableLayout {
  rx: number;
  rz: number;
  deck: Vec;
  burn: Vec;
  /** Five board places, left to right. */
  board: Vec[];
  /** Where each seat's cards stop, seat 0 at the dealer's left, going round clockwise. */
  seats: Vec[];
  /** Unit vector from the middle of the table towards each seat. */
  out: Vec[];
}

/** A long table on a wide screen; a deeper, narrower one on a phone held upright. */
export function tableLayout(players: number, tall: boolean): TableLayout {
  const rx = tall ? 37 : 84;
  const rz = tall ? 56 : 47;
  const from = tall ? 198 : 192;
  const seats: Vec[] = [];
  const out: Vec[] = [];
  for (let i = 0; i < players; i++) {
    const a = ((from - ((from - 90) * 2 * (i + 0.5)) / players) * Math.PI) / 180;
    const p = { x: Math.cos(a) * rx * 0.7, z: -Math.sin(a) * rz * 0.68 };
    const len = Math.hypot(p.x, p.z) || 1;
    seats.push(p);
    out.push({ x: p.x / len, z: p.z / len });
  }
  // The narrow table has bets level with its middle: the board lies nearer the dealer there.
  const boardZ = tall ? 8 : -2;
  return {
    rx,
    rz,
    deck: { x: 0, z: rz * (tall ? 0.6 : 0.58) },
    burn: { x: tall ? 13 : 17, z: rz * (tall ? 0.4 : 0.42) },
    board: Array.from({ length: 5 }, (_, i) => ({ x: (i - 2) * BOARD_STEP, z: boardZ })),
    seats,
    out,
  };
}

export const betSpot = (l: TableLayout, seat: number): Vec => ({ x: l.seats[seat].x - l.out[seat].x * BET_REACH, z: l.seats[seat].z - l.out[seat].z * BET_REACH });

export const seatTargets = (l: TableLayout): Target<Place>[] => l.seats.map((s, place) => ({ ...s, place, radius: 10 }));
export const burnTarget = (l: TableLayout): Target<Place> => ({ ...l.burn, place: "burn", radius: 8 });
/** The flop is stacked on the first board place; letting go anywhere on the board counts. */
export const boardTarget = (l: TableLayout): Target<Place> => ({ ...l.board[1], place: "board", radius: 13 });
