/**
 * Every evaluator returns a Score: numbers compared left to right, bigger = better.
 * Lowball evaluators negate their values so "better low" is still "bigger score",
 * which lets the showdown code pick winners the same way for every game.
 */
export type Score = readonly number[];

/** Positive when a is better, negative when b is better, 0 for a tie. */
export function compareScore(a: Score, b: Score): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] ?? -Infinity) - (b[i] ?? -Infinity);
    if (d !== 0) return d;
  }
  return 0;
}

/** Anything with a score and the cards that make it. */
export interface Ranked {
  score: Score;
  /** The cards the hand actually plays (5 for poker hands, 1-4 for badugi). */
  cards: string[];
}

/** The best entry by score (first one wins ties), or null for an empty list. */
export function best<T extends Ranked>(items: Iterable<T | null>): T | null {
  let top: T | null = null;
  for (const item of items) if (item && (!top || compareScore(item.score, top.score) > 0)) top = item;
  return top;
}
