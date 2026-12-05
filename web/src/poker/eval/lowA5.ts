import { ACE, parseCard } from "../core/cards";
import { HandCategory } from "./high";
import { compareScore, type Score } from "./score";

/**
 * Ace-to-five lowball (O8 / Stud8 low, razz, A-5 triple draw).
 * Aces are low (1). Straights and flushes do not count.
 * - With qualifier 8 (8-or-better): five different ranks, all 8 or lower; anything else is "no low".
 * - Without a qualifier (razz): pairs are allowed but rank worse — any unpaired hand beats any pair,
 *   a pair beats two pair, and so on. Inside the same shape the grouped ranks are compared, highest first.
 */
export interface LowHand {
  /** Low values (A = 1 ... K = 13) high to low, e.g. [7, 5, 4, 3, 1] for 7-5-4-3-A. */
  ranks: number[];
  cards: string[];
  /** HighCard for an unpaired low; OnePair, TwoPair, ... for razz hands with pairs. */
  category: HandCategory;
  /** Bigger = better low. */
  score: Score;
}

export interface LowA5Options {
  /** 8 for 8-or-better games; null for razz / A-5 draw (no qualifier). */
  qualifier: 8 | null;
}

export function lowValue(rank: number): number {
  return rank === ACE ? 1 : rank + 2;
}

/** Pair shapes in A-5 order, best first (the HandCategory numbers grow in the same order). */
const SHAPES: Record<string, HandCategory> = {
  "11111": HandCategory.HighCard,
  "2111": HandCategory.OnePair,
  "221": HandCategory.TwoPair,
  "311": HandCategory.ThreeOfAKind,
  "32": HandCategory.FullHouse,
  "41": HandCategory.FourOfAKind,
};

/** Evaluates exactly 5 cards. Returns null only when a qualifier is set and not met. */
export function evaluateLowA5(codes: readonly string[], { qualifier }: LowA5Options): LowHand | null {
  if (codes.length !== 5) throw new Error("A hand must have exactly 5 cards");
  const values = codes.map((c) => lowValue(parseCard(c).rank)).sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const category = SHAPES[groups.map(([, n]) => n).join("")];
  if (qualifier !== null && (category !== HandCategory.HighCard || values[0] > qualifier)) return null;
  return {
    ranks: values,
    cards: [...codes],
    category,
    score: [-category, ...groups.map(([v]) => -v)],
  };
}

/** 8-or-better low of exactly 5 cards, or null. (Original O8 helper.) */
export function evaluateLow(codes: readonly string[]): LowHand | null {
  return evaluateLowA5(codes, { qualifier: 8 });
}

/** Negative when a is the better (lower) low, positive when b is better, 0 for a tie. null = no low. */
export function compareLow(a: LowHand | null, b: LowHand | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return compareScore(b.score, a.score);
}

/** Label of a low value: 1 → "A", 11 → "J", 14 (ace-high badugi) → "A". */
export function lowLabel(value: number): string {
  return value === 1 || value === 14 ? "A" : value <= 10 ? String(value) : (["J", "Q", "K"] as const)[value - 11];
}

/** "8-6-4-2-A" */
export function describeLow(low: LowHand): string {
  return low.ranks.map(lowLabel).join("-");
}
