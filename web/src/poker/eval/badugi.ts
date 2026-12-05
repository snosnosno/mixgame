import { ACE, parseCard } from "../core/cards";
import { combinations } from "../core/combos";
import { best, type Score } from "./score";

/**
 * Badugi (APT): four cards, aces low. Cards that pair a rank or repeat a suit do not play.
 * A 4-card badugi beats any 3-card hand, a 3-card hand beats any 2-card hand, and so on.
 * Same number of cards: compare the highest card first, then the next; lower wins.
 * Best hand A-2-3-4 of four suits. Badeucey plays the badugi half with aces HIGH (best 2-3-4-5).
 * Five cards (super badugi) are allowed: the best playable subset is used.
 */
export interface BadugiHand {
  /** The playing cards (1-4), highest first. */
  cards: string[];
  /** Playing values high to low (A = 1, or 14 with aceHigh). */
  values: number[];
  /** Bigger = better: [card count, -highest, -next, ...]. */
  score: Score;
}

export interface BadugiOptions {
  aceHigh?: boolean;
}

export function evaluateBadugi(codes: readonly string[], { aceHigh = false }: BadugiOptions = {}): BadugiHand {
  if (codes.length < 1 || codes.length > 5) throw new Error("A badugi hand has 1-5 cards");
  const value = (code: string) => {
    const r = parseCard(code).rank;
    return r === ACE ? (aceHigh ? 14 : 1) : r + 2;
  };
  const candidates = function* () {
    for (let size = Math.min(4, codes.length); size >= 1; size--) {
      for (const subset of combinations(codes, size)) {
        const parsed = subset.map(parseCard);
        if (new Set(parsed.map((c) => c.rank)).size !== size) continue;
        if (new Set(parsed.map((c) => c.suit)).size !== size) continue;
        const sorted = [...subset].sort((a, b) => value(b) - value(a));
        const values = sorted.map(value);
        yield { cards: sorted, values, score: [size, ...values.map((v) => -v)] };
      }
    }
  };
  // A single card is always playable, so there is always a hand.
  return best(candidates())!;
}
