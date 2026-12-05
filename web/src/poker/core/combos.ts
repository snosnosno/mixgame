/** Card-combination helpers shared by every evaluator. */

/** All r-element combinations of items, in input order. */
export function combinations<T>(items: readonly T[], r: number): T[][] {
  if (r === 0) return [[]];
  const out: T[][] = [];
  for (let i = 0; i <= items.length - r; i++) {
    for (const tail of combinations(items.slice(i + 1), r - 1)) {
      out.push([items[i], ...tail]);
    }
  }
  return out;
}

/** n choose k. */
export function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let out = 1;
  for (let i = 1; i <= k; i++) out = (out * (n - k + i)) / i;
  return Math.round(out);
}

/**
 * Every legal Omaha hand: exactly `holeUse` hole cards + exactly `boardUse` board cards
 * (2 + 3 for every Omaha game, whatever the number of hole cards).
 * 4 hole cards and 5 board cards give 6 x 10 = 60 hands; 5 give 100; 6 give 150.
 */
export function omahaHands(hole: readonly string[], board: readonly string[], holeUse = 2, boardUse = 3): string[][] {
  const out: string[][] = [];
  for (const h of combinations(hole, holeUse)) for (const b of combinations(board, boardUse)) out.push([...h, ...b]);
  return out;
}

/** @deprecated Kept for the original PLO games; same as omahaHands(hole, board). */
export const ploHands = (hole: readonly string[], board: readonly string[]) => omahaHands(hole, board);

/**
 * Every 5-card hand from the given cards (any 5 of n): hold'em 7 → 21, stud 7 → 21.
 * With 5 or fewer cards the only "hand" is all of them.
 */
export function anyFive(cards: readonly string[]): string[][] {
  return cards.length <= 5 ? [[...cards]] : combinations(cards, 5);
}
