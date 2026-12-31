import { chipBreakdown, MIN_CHIP } from "@/poker/core/chips";
import { randomInt, type Rng } from "@/poker/core/rng";

/** Chips of one kind on the desk. */
export interface Stack {
  value: number;
  count: number;
}
/** A stack being cut: what is still in it, and the piles cut from it. */
export interface Row {
  value: number;
  left: number;
  piles: readonly number[];
}

/** Chips are cut five at a time, 25,000 chips four at a time so that a pile is 100,000 (user decision 2026-12-26). */
export const groupOf = (value: number) => (value === 25000 ? 4 : 5);
/** Piles that fit beside a stack; what is cut after that joins the last one. */
export const MAX_PILES = 5;

export const sum = (stacks: readonly Stack[]) => stacks.reduce((n, s) => n + s.value * s.count, 0);
export const fewest = (amount: number): Stack[] => chipBreakdown(amount).map(({ denomination, count }) => ({ value: denomination, count }));

const TABLE = [5000, 1000, 500, 100] as const;
/** `amount` as a player would have it, biggest first: one chip of each kind is changed into smaller ones, so there is something to count. */
export function handful(amount: number): Stack[] {
  const counts = TABLE.map((v, i) => Math.floor((i === 0 ? amount : amount % TABLE[i - 1]) / v));
  for (let i = 0; i < TABLE.length - 1; i++)
    if (counts[i] > 0) {
      counts[i] -= 1;
      counts[i + 1] += TABLE[i] / TABLE[i + 1];
    }
  return TABLE.flatMap((value, i) => (counts[i] > 0 ? [{ value, count: counts[i] }] : []));
}

/** The chips a bet lies there in: an all-in is a handful, any other bet as few as the players' four kinds allow. */
export const chipsOf = (amount: number, allIn: boolean): Stack[] =>
  allIn
    ? handful(amount)
    : TABLE.flatMap((value, i) => {
        const count = Math.floor((i === 0 ? amount : amount % TABLE[i - 1]) / value);
        return count > 0 ? [{ value, count }] : [];
      });

/** Chips the dealer can make any change for one `chip` from. */
export const float = (chip: number): Stack[] => [{ value: 1000, count: 6 }, { value: 500, count: 6 }, { value: 100, count: 12 }].filter((s) => s.value < chip);

/** A pot already broken down so that every winner's share can be made up; odd chips are left over. */
const BIGGEST = 25000;
/** The fewest chips, without those the table has not got. */
function onTable(amount: number): Stack[] {
  const big = Math.floor(amount / BIGGEST);
  return [...(big > 0 ? [{ value: BIGGEST, count: big }] : []), ...fewest(amount).filter((s) => s.value < BIGGEST)];
}

export function splitStacks(amount: number, winners: number): Stack[] {
  const share = Math.floor(amount / winners / MIN_CHIP) * MIN_CHIP;
  const one = winners === 2 ? handful(share) : onTable(share);
  const odd = (amount - share * winners) / MIN_CHIP;
  const all = one.map((s) => ({ ...s, count: s.count * winners + (s.value === MIN_CHIP ? odd : 0) }));
  return odd > 0 && all.every((s) => s.value !== MIN_CHIP) ? [...all, { value: MIN_CHIP, count: odd }] : all;
}

/** `winners`: a pile for each of them from the start. */
export const rowsOf = (stacks: readonly Stack[], winners = 0): Row[] => stacks.map(({ value, count }) => ({ value, left: count, piles: Array.from({ length: winners }, () => 0) }));

/** The pile the next chips go to: a new one while there is room. */
export const nextPile = (row: Row) => Math.min(row.piles.length, MAX_PILES - 1);

export function pull(row: Row, n: number): Row {
  const take = Math.min(n, row.left);
  if (take <= 0) return row;
  const at = nextPile(row);
  const piles = at < row.piles.length ? row.piles.map((p, i) => (i === at ? p + take : p)) : [...row.piles, take];
  return { ...row, left: row.left - take, piles };
}

/** How many chips each winner can still get from a stack. */
export const rounds = (row: Row) => Math.floor(row.left / row.piles.length);
/** Chips that cannot be shared evenly are left in the stack: each is given to one winner. */
export const oddLeft = (row: Row) => row.left > 0 && rounds(row) === 0;
/** A pull of `n` chips that holds on to each whole one, then lets go to the next. */
export const notch = (n: number) => Math.floor(n) + (n % 1) ** 3;
const level = (row: Row) => Math.min(...row.piles);
/** An odd chip for winner `k`, one each. */
export const giveOdd = (row: Row, k: number): Row => (oddLeft(row) && row.piles[k] === level(row) ? { ...row, left: row.left - 1, piles: row.piles.map((p, i) => (i === k ? p + 1 : p)) } : row);

/** `n` chips more for every winner, so their piles are level (user decision 2026-12-27). Below 0 they go back, odd chips first. */
export function share(row: Row, n: number): Row {
  const even = level(row);
  const odd = row.piles.reduce((sum, p) => sum + p - even, 0);
  if (odd > 0) return n < 0 ? { ...row, left: row.left + odd, piles: row.piles.map(() => even) } : row;
  const each = Math.max(Math.min(n, rounds(row)), -row.piles[0]);
  return { ...row, left: row.left - each * row.piles.length, piles: row.piles.map((p) => p + each) };
}

/** `n` chips laid out beside the stack in proper piles; the last one may still be short. */
export function lay(row: Row, n: number): Row {
  const next = pull(row, Math.min(n, groupOf(row.value)));
  return next === row ? row : lay(next, n - groupOf(row.value));
}
/** Pile `i` and those cut after it go back onto the stack, so only the last pile can be short. */
export const undoFrom = (row: Row, i: number): Row => ({ ...row, left: row.left + row.piles.slice(i).reduce((a, b) => a + b, 0), piles: row.piles.slice(0, i) });

/** The whole stack in even piles, only the last one smaller. */
export const cutRight = ({ value, left, piles }: Row) => left === 0 && piles.every((p, i) => p === groupOf(value) || (i === piles.length - 1 && p < groupOf(value)));

/** What has been cut from the stacks. */
export const cutOff = (rows: readonly Row[]) => rows.reduce((n, r) => n + r.value * r.piles.reduce((a, b) => a + b, 0), 0);
export const leftOver = (rows: readonly Row[]) => rows.reduce((n, r) => n + r.value * r.left, 0);
/** What each winner has. */
export const shares = (rows: readonly Row[]): number[] => (rows[0]?.piles ?? []).map((_, k) => rows.reduce((n, r) => n + r.value * r.piles[k], 0));

export const ROUND = 10;
const KINDS = [25000, 5000, 1000, 500, 100] as const;
/** Stack `n` (0 to 9) of a counting round: more kinds and more chips as it goes on. */
export function countTask(n: number, rng: Rng): Stack[] {
  const kinds = n < 2 ? 1 : n < 5 ? 2 : n < 8 ? 3 : 4;
  let pool: number[] = [...KINDS];
  while (pool.length > kinds) {
    const out = randomInt(rng, pool.length);
    pool = pool.filter((_, i) => i !== out);
  }
  return pool.map((value) => ({ value, count: 6 + randomInt(rng, 5 + n) }));
}

export interface CountNote {
  right: boolean;
  cut: boolean;
  ms: number;
}
export const countReport = (notes: readonly CountNote[]) => ({
  right: notes.filter((n) => n.right).length,
  cut: notes.filter((n) => n.cut).length,
  all: notes.length,
  each: notes.length === 0 ? 0 : notes.reduce((n, x) => n + x.ms, 0) / notes.length,
});
