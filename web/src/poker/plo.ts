/**
 * The original PLO / PLO Hi-Lo game API, now backed by the generic showdown.
 * Kept so BoardReadingGame and HiLowGame work unchanged.
 */
import type { HighHand } from "./eval/high";
import type { LowHand } from "./eval/lowA5";
import { bestHandFor, showdown, type Side } from "./showdown";
import { getVariant } from "./variants/registry";

const PLO = getVariant("plo");
const PLO8 = getVariant("plo8");

/** Best high hand a player can make with exactly 2 hole + 3 board cards. */
export function bestHighHand(hole: readonly string[], board: readonly string[]): HighHand {
  return bestHandFor("standard", PLO, hole, board)!;
}

/** Best qualifying low (8-or-better), or null. */
export function bestLowHand(hole: readonly string[], board: readonly string[]): LowHand | null {
  return bestHandFor("a5-8", PLO8, hole, board);
}

export interface HighResult {
  /** Every player index holding the best hand (more than one = split pot). */
  winners: number[];
  best: HighHand;
  perPlayer: HighHand[];
}

export function evaluateHighWinners(hands: readonly string[][], board: readonly string[]): HighResult {
  const high = showdown(PLO, { hands, board }).high!;
  return { winners: high.winners, best: high.best!, perPlayer: high.perPlayer as HighHand[] };
}

export interface LowResult {
  /** Empty when nobody qualifies for low. */
  winners: number[];
  best: LowHand | null;
  perPlayer: (LowHand | null)[];
}

export function evaluateLowWinners(hands: readonly string[][], board: readonly string[]): LowResult {
  const low = showdown(PLO8, { hands, board }).low as Side<LowHand>;
  return { winners: low.winners, best: low.best, perPlayer: low.perPlayer };
}
