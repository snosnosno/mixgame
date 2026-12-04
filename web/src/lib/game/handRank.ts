import { ACE, FIVE, parseCard, RANK_LABELS } from "./cards";

/**
 * High-hand categories, same numbering as the Flutter HandRank.value.
 */
export enum HandCategory {
  HighCard = 1,
  OnePair = 2,
  TwoPair = 3,
  ThreeOfAKind = 4,
  Straight = 5,
  Flush = 6,
  FullHouse = 7,
  FourOfAKind = 8,
  StraightFlush = 9,
  RoyalFlush = 10,
}

export interface HighHand {
  category: HandCategory;
  /** Tie-breaker inside the category; higher wins. */
  tiebreak: number;
  /** Top card of a straight / straight flush (rank index), else -1. */
  straightHigh: number;
  cards: string[];
}

const BASE = 13;

function weighted(ranks: number[]): number {
  return ranks.reduce((acc, r) => acc * BASE + r, 0);
}

/** Returns the straight's top rank index, or -1 when the ranks are not a straight. */
function straightTop(sortedDesc: number[]): number {
  const unique = new Set(sortedDesc);
  if (unique.size !== 5) return -1;
  if (sortedDesc[0] - sortedDesc[4] === 4) return sortedDesc[0];
  // Wheel: A-5-4-3-2, the five is the top card.
  if (sortedDesc[0] === ACE && sortedDesc[1] === FIVE && sortedDesc[4] === 0) return FIVE;
  return -1;
}

/** Evaluates exactly 5 cards. */
export function evaluateHigh(codes: string[]): HighHand {
  if (codes.length !== 5) throw new Error("A hand must have exactly 5 cards");
  const cards = codes.map(parseCard);
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);
  const top = straightTop(ranks);

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  // Groups ordered by size, then by rank (both descending).
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const groupRanks = groups.map(([r]) => r);
  const shape = groups.map(([, n]) => n).join("");

  const result = (category: HandCategory, tiebreak: number, straightHigh = -1): HighHand => ({
    category,
    tiebreak,
    straightHigh,
    cards: [...codes],
  });

  if (isFlush && top >= 0) {
    // A wheel straight flush (5-high) is NOT a royal flush.
    return top === ACE ? result(HandCategory.RoyalFlush, 0, top) : result(HandCategory.StraightFlush, top, top);
  }
  if (shape === "41") return result(HandCategory.FourOfAKind, weighted(groupRanks));
  if (shape === "32") return result(HandCategory.FullHouse, weighted(groupRanks));
  if (isFlush) return result(HandCategory.Flush, weighted(ranks));
  if (top >= 0) return result(HandCategory.Straight, top, top);
  if (shape === "311") return result(HandCategory.ThreeOfAKind, weighted(groupRanks));
  if (shape === "221") return result(HandCategory.TwoPair, weighted(groupRanks));
  if (shape === "2111") return result(HandCategory.OnePair, weighted(groupRanks));
  return result(HandCategory.HighCard, weighted(ranks));
}

/** Positive when a beats b, negative when b beats a, 0 for a tie. */
export function compareHigh(a: HighHand, b: HighHand): number {
  return a.category - b.category || a.tiebreak - b.tiebreak;
}

/** Display label of a straight's top card ("A", "K", ... "5"). */
export function straightHighLabel(hand: HighHand): string {
  return hand.straightHigh >= 0 ? RANK_LABELS[hand.straightHigh] : "";
}
