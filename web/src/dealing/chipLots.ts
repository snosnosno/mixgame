import type { Row } from "./chipWork";

/** Which chips of a row lie where, each list from the bottom up: a chip stays the same one wherever it is put. */
export interface Lots {
  stack: readonly number[];
  piles: readonly (readonly number[])[];
}
/** A pile, or `null` for the stack. */
export type Spot = number | null;

export function lotsOf(row: Row): Lots {
  let next = 0;
  const some = (n: number) => Array.from({ length: n }, () => next++);
  return { stack: some(row.left), piles: row.piles.map(some) };
}

export const rowOf = (value: number, lots: Lots): Row => ({ value, left: lots.stack.length, piles: lots.piles.map((p) => p.length) });
export const at = (lots: Lots, spot: Spot) => (spot === null ? lots.stack : lots.piles[spot]);
const put = (lots: Lots, spot: Spot, ids: readonly number[]): Lots => (spot === null ? { ...lots, stack: ids } : { ...lots, piles: lots.piles.map((p, k) => (k === spot ? ids : p)) });

/**
 * How many of `n` chips in the hand stay on `to`. A dealer sizes them against the pile beside it: what stands
 * over the highest one stays in the hand, and between two piles they stop where both are level. Odd chips go one by one.
 */
export function fits(row: Row, from: Spot, to: Spot, n: number): number {
  if (to === null || to === from) return n;
  const gap = from === null ? Math.max(...row.piles.map((p, k) => (k === to ? 0 : p))) - row.piles[to] : Math.floor((row.piles[from] - row.piles[to]) / 2);
  if (from === null ? gap <= 0 && row.left < row.piles.length : row.piles[from] - row.piles[to] === 1) return Math.min(n, 1);
  return gap > 0 ? Math.min(n, gap) : n;
}

/** The top `n` chips of `from` are put on `to`; those that do not fit go back. */
export function carry(value: number, lots: Lots, from: Spot, to: Spot, n: number): Lots {
  const old = at(lots, from);
  if (from === to || n <= 0) return lots;
  const hand = old.slice(-n);
  const stay = fits(rowOf(value, lots), from, to, hand.length);
  return put(put(lots, from, [...old.slice(0, old.length - hand.length), ...hand.slice(stay)]), to, [...at(lots, to), ...hand.slice(0, stay)]);
}

/** The same chips laid out as `row` has them: too many on a pile go back to the stack, then the others are filled from it. */
export function settle(lots: Lots, row: Row): Lots {
  const back = lots.piles.flatMap((p, k) => p.slice(row.piles[k]));
  let stack = [...lots.stack, ...back];
  const piles = lots.piles.map((p, k) => {
    const more = row.piles[k] - p.length;
    if (more <= 0) return p.slice(0, row.piles[k]);
    const taken = stack.slice(-more);
    stack = stack.slice(0, -more);
    return [...p, ...taken];
  });
  return { stack, piles };
}
