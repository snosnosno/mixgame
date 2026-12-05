import { ACE, parseCard } from "../core/cards";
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
  /** 0 = no pair, 1 = one pair, 2 = two pair, 3 = trips, 4 = full house, 5 = quads. */
  pattern: number;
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

const PATTERNS: Record<string, number> = { "11111": 0, "2111": 1, "221": 2, "311": 3, "32": 4, "41": 5 };

/** Evaluates exactly 5 cards. Returns null only when a qualifier is set and not met. */
export function evaluateLowA5(codes: readonly string[], { qualifier }: LowA5Options): LowHand | null {
  if (codes.length !== 5) throw new Error("A hand must have exactly 5 cards");
  const values = codes.map((c) => lowValue(parseCard(c).rank)).sort((a, b) => b - a);
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const pattern = PATTERNS[groups.map(([, n]) => n).join("")];
  if (qualifier !== null && (pattern !== 0 || values[0] > qualifier)) return null;
  return {
    ranks: values,
    cards: [...codes],
    pattern,
    score: [-pattern, ...groups.map(([v]) => -v)],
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

/** "8-6-4-2-A" */
export function describeLow(low: LowHand): string {
  return low.ranks.map((r) => (r === 1 ? "A" : r === 11 ? "J" : r === 12 ? "Q" : r === 13 ? "K" : String(r))).join("-");
}
