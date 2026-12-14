import { chipBreakdown, isChipAmount } from "@/poker/core/chips";
import { formatAmount } from "./NumPad";

/** A box in px, by its centre. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BetSpot extends Box {
  /** The chips stand beside the amount instead of on top of it. */
  row: boolean;
}

/** Up to this height (px) a table has no room for chips on top of their amount: the same limit as table-middle in globals.css. */
const SHORT = 220;
const GAP = 3;
/** Directions tried from a seat, in degrees away from the line to the middle: the nearest to it first. */
const TURNS = [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90];

/** Chips stay on the felt (an oval a little inside the rail): off it only when nothing else is left. */
const OFF_FELT = 2000;
const onFelt = (t: { w: number; h: number }, s: Box) => Math.hypot((s.x - t.w / 2) / (t.w * 0.42), (s.y - t.h / 2) / (t.h * 0.37)) <= 1;

/** How far out: touching the seat, or a little further in. */
const STEPS = [1, 1.2, 1.4];

const overlap = (a: Box, b: Box) => Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y));

/** How big BetChips is for an amount: its pill, with the chips over it or beside it. */
const betSize = (amount: number, row: boolean) => {
  const pill = 14 + formatAmount(amount).length * 6.5;
  // One column per colour, each covering part of the one before.
  const colours = isChipAmount(amount) ? chipBreakdown(amount).length : 1;
  const pile = (chip: number) => chip * (1 + (colours - 1) * 0.78);
  return row ? { w: pile(13) + 2 + pill, h: 18 } : { w: Math.max(pile(17), pill), h: 34 };
};

/** Covering what the question is read from is worse than touching a seat or another bet. */
const AVOID = 5;
/** Later seats find the good spots taken, so everyone chooses again this many times. */
const ROUNDS = 4;

/**
 * Where each seat's bet lies: beside its seat, toward the middle of the table, turned aside as little
 * as it takes to cover nothing (`avoid`: the board, the blinds, the button, the dealer's sign; the
 * seats; the other bets). When there is no free spot, the one that covers least.
 */
export function placeBets(table: { w: number; h: number; seats: readonly Box[] }, amounts: readonly number[], avoid: readonly Box[]): (BetSpot | null)[] {
  let spots: (BetSpot | null)[] = table.seats.map(() => null);
  for (let round = 0; round < ROUNDS; round++) {
    for (const i of table.seats.keys()) {
      if (!amounts[i]) continue;
      const others = spots.filter((s, k): s is BetSpot => s !== null && k !== i);
      const best = bestSpot(table, table.seats[i], amounts[i], avoid, [...table.seats, ...others]);
      spots = spots.map((s, k) => (k === i ? best : s));
    }
  }
  return spots;
}

function bestSpot(table: { w: number; h: number }, seat: Box, amount: number, avoid: readonly Box[], taken: readonly Box[]): BetSpot | null {
  const inward = Math.atan2(table.h / 2 - seat.y, table.w / 2 - seat.x);
  let best: BetSpot | null = null;
  let least = Infinity;
  // Beside the amount where height is short: seats above and below the middle. Only the seat decides, so
  // chips never change shape while the betting is replayed.
  const row = table.h <= SHORT && Math.abs(Math.sin(inward)) * seat.w > Math.abs(Math.cos(inward)) * seat.h;
  const size = betSize(amount, row);
  for (const turn of TURNS) {
    const a = inward + (turn * Math.PI) / 180;
    // Out of the seat's box in this direction, whichever side it leaves by.
    const far = Math.min(((seat.w + size.w) / 2 + GAP) / Math.abs(Math.cos(a)), ((seat.h + size.h) / 2 + GAP) / Math.abs(Math.sin(a)));
    for (const step of STEPS) {
      const spot = { x: seat.x + far * step * Math.cos(a), y: seat.y + far * step * Math.sin(a), ...size, row };
      const covered = (boxes: readonly Box[]) => boxes.reduce((sum, b) => sum + overlap(spot, b), 0);
      const cost = AVOID * covered(avoid) + covered(taken) + Math.abs(turn) / 10 + (step - 1) * 20 + (onFelt(table, spot) ? 0 : OFF_FELT);
      if (cost < least) {
        least = cost;
        best = spot;
      }
    }
  }
  return best;
}
