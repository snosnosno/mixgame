import { evaluateHigh, type HighHand } from "./high";
import type { Score } from "./score";

/**
 * Deuce-to-seven lowball (Kansas City). APT: "straights and flushes count against your
 * low hand, and aces are always high" — so A-5-4-3-2 is ace-high, not a straight.
 * A 2-7 hand is exactly an ordinary high hand read upside down: the worse the high
 * hand, the better the low. Best: 7-5-4-3-2 not all one suit.
 */
export interface Low27Hand {
  /** The same 5 cards read as a high hand (category tells "straight", "pair", ...). */
  high: HighHand;
  cards: string[];
  /** Bigger = better low (the negated high score). */
  score: Score;
}

export function evaluateLow27(codes: readonly string[]): Low27Hand {
  const high = evaluateHigh(codes, { wheel: "none" });
  return { high, cards: high.cards, score: high.score.map((v) => -v) };
}
