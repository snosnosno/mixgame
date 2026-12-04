import { ACE, parseCard } from "./cards";

/**
 * 8-or-better low hand. `ranks` holds low values (A = 1 ... 8) sorted
 * high to low, e.g. [7, 5, 4, 3, 1] for 7-5-4-3-A.
 */
export interface LowHand {
  ranks: number[];
  cards: string[];
}

function lowValue(rank: number): number {
  return rank === ACE ? 1 : rank + 2;
}

/** Evaluates exactly 5 cards. Returns null when they do not make a qualifying low. */
export function evaluateLow(codes: string[]): LowHand | null {
  if (codes.length !== 5) throw new Error("A hand must have exactly 5 cards");
  const values = codes.map((c) => lowValue(parseCard(c).rank));
  if (values.some((v) => v > 8)) return null;
  if (new Set(values).size !== 5) return null; // a pair means no low
  return { ranks: values.sort((a, b) => b - a), cards: [...codes] };
}

/** Negative when a is the better (lower) low, positive when b is better, 0 for a tie. null = no low. */
export function compareLow(a: LowHand | null, b: LowHand | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  for (let i = 0; i < 5; i++) {
    if (a.ranks[i] !== b.ranks[i]) return a.ranks[i] - b.ranks[i];
  }
  return 0;
}

/** "8-6-4-2-A" */
export function describeLow(low: LowHand): string {
  return low.ranks.map((r) => (r === 1 ? "A" : String(r))).join("-");
}
