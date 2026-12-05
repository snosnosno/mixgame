import { ACE, FIVE, NINE, parseCard, RANK_LABELS } from "../core/cards";
import type { Score } from "./score";
import { compareScore } from "./score";

/**
 * High-hand categories, same numbering as the Flutter HandRank.value.
 * The numbers name the hand; the ranking between categories comes from
 * categoryStrength(), which short-deck rules can reorder.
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

/** Short-deck ranking switches (APT: both true). */
export interface ShortDeckRanking {
  flushBeatsFullHouse: boolean;
  tripsBeatStraight: boolean;
}

export interface HighOptions {
  /**
   * Which ace-low straight exists:
   * "standard" A-2-3-4-5 (5-high), "short" A-6-7-8-9 (9-high, 36-card deck),
   * "none" (deuce-to-seven: the ace is only high).
   */
  wheel?: "standard" | "short" | "none";
  /** Short-deck category order; omit for the normal order. */
  shortDeck?: ShortDeckRanking;
}

export interface HighHand {
  category: HandCategory;
  /** Tie-breaker inside the category; higher wins. */
  tiebreak: number;
  /** Top card of a straight / straight flush (rank index), else -1. */
  straightHigh: number;
  cards: string[];
  /** [category strength, tiebreak] — compare with compareScore / compareHigh. */
  score: Score;
}

const BASE = 13;

function weighted(ranks: number[]): number {
  return ranks.reduce((acc, r) => acc * BASE + r, 0);
}

/** Ranking position of a category (bigger = better), honouring short-deck swaps. */
export function categoryStrength(category: HandCategory, shortDeck?: ShortDeckRanking): number {
  if (shortDeck?.flushBeatsFullHouse) {
    if (category === HandCategory.Flush) return HandCategory.FullHouse;
    if (category === HandCategory.FullHouse) return HandCategory.Flush;
  }
  if (shortDeck?.tripsBeatStraight) {
    if (category === HandCategory.ThreeOfAKind) return HandCategory.Straight;
    if (category === HandCategory.Straight) return HandCategory.ThreeOfAKind;
  }
  return category;
}

/** Returns the straight's top rank index, or -1 when the ranks are not a straight. */
function straightTop(sortedDesc: number[], wheel: HighOptions["wheel"]): number {
  if (new Set(sortedDesc).size !== 5) return -1;
  if (sortedDesc[0] - sortedDesc[4] === 4) return sortedDesc[0];
  if (sortedDesc[0] !== ACE) return -1;
  const rest = sortedDesc.slice(1);
  // Wheel A-5-4-3-2: the five is the top card.
  if (wheel === "standard" && rest[0] === FIVE && rest[3] === 0) return FIVE;
  // Short deck A-9-8-7-6: the nine is the top card.
  if (wheel === "short" && rest[0] === NINE && rest[0] - rest[3] === 3) return NINE;
  return -1;
}

/** Evaluates exactly 5 cards. */
export function evaluateHigh(codes: readonly string[], options: HighOptions = {}): HighHand {
  if (codes.length !== 5) throw new Error("A hand must have exactly 5 cards");
  const wheel = options.wheel ?? (options.shortDeck ? "short" : "standard");
  const cards = codes.map(parseCard);
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);
  const top = straightTop(ranks, wheel);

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
    score: [categoryStrength(category, options.shortDeck), tiebreak],
  });

  if (isFlush && top >= 0) {
    // Only A-K-Q-J-10 is royal; a wheel straight flush is a 5-high (or 9-high) straight flush.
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
  return compareScore(a.score, b.score);
}

/** Display label of a straight's top card ("A", "K", ... "5"). */
export function straightHighLabel(hand: HighHand): string {
  return hand.straightHigh >= 0 ? RANK_LABELS[hand.straightHigh] : "";
}
