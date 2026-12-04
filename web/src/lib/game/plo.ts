import { ploHands } from "./cards";
import { compareHigh, evaluateHigh, type HighHand } from "./handRank";
import { compareLow, evaluateLow, type LowHand } from "./lowHand";

/** Best high hand a player can make with exactly 2 hole + 3 board cards. */
export function bestHighHand(hole: readonly string[], board: readonly string[]): HighHand {
  let best: HighHand | null = null;
  for (const hand of ploHands(hole, board)) {
    const rank = evaluateHigh(hand);
    if (!best || compareHigh(rank, best) > 0) best = rank;
  }
  if (!best) throw new Error("No PLO hand could be formed");
  return best;
}

/** Best qualifying low (8-or-better), or null. */
export function bestLowHand(hole: readonly string[], board: readonly string[]): LowHand | null {
  let best: LowHand | null = null;
  for (const hand of ploHands(hole, board)) {
    const low = evaluateLow(hand);
    if (low && compareLow(low, best) < 0) best = low;
  }
  return best;
}

export interface HighResult {
  /** Every player index holding the best hand (more than one = split pot). */
  winners: number[];
  best: HighHand;
  perPlayer: HighHand[];
}

export function evaluateHighWinners(hands: readonly string[][], board: readonly string[]): HighResult {
  const perPlayer = hands.map((h) => bestHighHand(h, board));
  let best = perPlayer[0];
  for (const h of perPlayer) if (compareHigh(h, best) > 0) best = h;
  const winners = perPlayer.flatMap((h, i) => (compareHigh(h, best) === 0 ? [i] : []));
  return { winners, best, perPlayer };
}

export interface LowResult {
  /** Empty when nobody qualifies for low. */
  winners: number[];
  best: LowHand | null;
  perPlayer: (LowHand | null)[];
}

export function evaluateLowWinners(hands: readonly string[][], board: readonly string[]): LowResult {
  const perPlayer = hands.map((h) => bestLowHand(h, board));
  let best: LowHand | null = null;
  for (const l of perPlayer) if (l && compareLow(l, best) < 0) best = l;
  const winners = best ? perPlayer.flatMap((l, i) => (l && compareLow(l, best) === 0 ? [i] : [])) : [];
  return { winners, best, perPlayer };
}
