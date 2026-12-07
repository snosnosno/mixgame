import type { Rng } from "@/poker/core/rng";
import { RANK_LABELS, shuffle, SUIT_ORDER } from "@/poker/core/cards";
import { oddChipSideFor, splitSides, type PotSplit } from "@/poker/betting/payout";
import { cardValue } from "@/poker/stud";
import type { EvalRule } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Payout drill (06-house-rules §2): the showdown is decided; the dealer pushes the pot. Given the pot,
 * the smallest chip in play and who won each half, enter every winner's chips.
 * - Hi-lo: half each; an odd chip between halves goes to the high. No qualifying low → high scoops.
 * - Ties inside a half: equal parts in whole chips; odd chips one each, in order:
 *   board and draw games, the winners closest to the button's left;
 *   stud (and razz), the winner whose winning five holds the highest card, suit included
 *   (♣ < ♦ < ♥ < ♠; razz and the stud8 low count A as the lowest card).
 *
 * Scoring (partial): one point per winner whose amount is exactly right.
 */
export type PayoutKind = "button" | "stud";

export interface PayoutSideQ {
  half: "high" | "low";
  rule: EvalRule;
  /** Empty: nobody qualifies for this half (no low). */
  winners: number[];
  /** Stud: each winner's highest card in the winning five, by seat (null for non-winners). */
  cards?: (string | null)[];
}

export interface PayoutQuestion {
  variant: string;
  kind: PayoutKind;
  players: number;
  pot: number;
  unit: number;
  /** Button games: the seat with the button. */
  button?: number;
  /** Who gets an odd chip first (button games: from the button's left), per side in `sides` order. */
  orders: number[][];
  sides: PayoutSideQ[];
  split: PotSplit;
  /** Seats that get chips, ascending: one answer row each. */
  winners: number[];
}

export interface PayoutAnswer {
  /** Digits typed for each winner, in `winners` order. */
  values: string[];
  submitted: boolean;
}

export const PAYOUT_UNITS = [100, 500, 1000, 5000] as const;
export const MIN_POT_CHIPS = 9;
export const MAX_POT_CHIPS = 60;
/** Share of questions where some odd chip has to be placed. */
export const ODD_SHARE = 0.75;
const TRIES = 200;

export const payoutDrill: DrillDefinition<PayoutQuestion> = {
  id: "payout",
  supports: (spec) => spec.drills.includes("payout") && (spec.high !== null || spec.low !== null),
  playerRange: (spec) => [3, spec.maxPlayers],
  generate: (spec, rng, opts) => generatePayout(spec, rng, opts),
};

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];

/** k different seats of n. */
const seats = (rng: Rng, n: number, k: number) =>
  shuffle(
    Array.from({ length: n }, (_, i) => i),
    rng,
  )
    .slice(0, k)
    .sort((a, b) => a - b);

/** Weighted count: weights[i] is the chance of i + 1. */
function count(rng: Rng, weights: readonly number[], max: number): number {
  let r = rng();
  for (let i = 0; i < weights.length; i++) {
    if (r < weights[i]) return Math.min(i + 1, max);
    r -= weights[i];
  }
  return Math.min(weights.length, max);
}

/** Seats from the button's left round to the button. */
export const buttonOrder = (n: number, button: number) => Array.from({ length: n }, (_, i) => (button + 1 + i) % n);

/** Rank index range of the highest card in a winning five: high hands 6…A; A-5 lows 5…8 (8-or-better) or 6…10 (razz). */
function highestRanks(half: "high" | "low", rule: EvalRule): [number, number] {
  if (half === "high") return [4, 12];
  return rule === "a5-8" ? [3, 6] : [4, 8];
}

/**
 * Stud: tied winners hold the same five ranks, so the same highest rank in different suits; the
 * suit decides who gets the odd chip.
 */
function studCards(rng: Rng, n: number, side: PayoutSideQ, used: Set<string>): (string | null)[] {
  const [lo, hi] = highestRanks(side.half, side.rule);
  // One deck: a card already shown for the other half (another winner) cannot turn up again.
  for (;;) {
    const rank = RANK_LABELS[int(rng, lo, hi)];
    const suits = shuffle(SUIT_ORDER, rng).filter((s) => !used.has(`${rank}${s}`));
    if (suits.length < side.winners.length) continue;
    const cards: (string | null)[] = Array(n).fill(null);
    side.winners.forEach((w, i) => (cards[w] = `${rank}${suits[i]}`));
    for (const c of cards) if (c) used.add(c);
    return cards;
  }
}

/** Stud odd-chip order for a side: highest card first (A low in a low half). */
export const studOrder = (side: PayoutSideQ) => [...side.winners].sort((a, b) => cardValue(side.cards![b]!, side.half === "low") - cardValue(side.cards![a]!, side.half === "low"));

const hasOddChip = (s: PotSplit, pot: number, unit: number) => (s.sides.length === 2 && (pot / unit) % 2 === 1) || s.sides.some((x) => x.oddChips.length > 0);

/** wantOdd: deal again unless an odd chip has (true) or has not (false) to be placed; null = either. */
function deal(spec: VariantSpec, rng: Rng, n: number, wantOdd: boolean | null): PayoutQuestion | null {
  const kind: PayoutKind = spec.family === "stud" ? "stud" : "button";
  const hiLo = spec.high !== null && spec.low !== null;
  const sides: PayoutSideQ[] = [];
  if (hiLo) {
    sides.push({ half: "high", rule: spec.high!, winners: seats(rng, n, count(rng, [0.6, 0.3, 0.1], n)) });
    // No qualifying low one time in five.
    const lows = rng() < 0.2 ? 0 : count(rng, [0.55, 0.4, 0.05], n);
    sides.push({ half: "low", rule: spec.low!, winners: lows ? seats(rng, n, lows) : [] });
    // A lone scoop with nothing to split teaches nothing: deal again.
    const paid = new Set(sides.flatMap((s) => s.winners));
    if (paid.size === 1 && (sides[1].winners.length === 0 || sides[1].winners[0] === sides[0].winners[0])) return null;
  } else {
    const half = spec.high ? "high" : "low";
    sides.push({ half, rule: (spec.high ?? spec.low)!, winners: seats(rng, n, count(rng, [0, 0.55, 0.33, 0.12], n)) });
  }
  const used = new Set<string>();
  if (kind === "stud") for (const s of sides) if (s.winners.length) s.cards = studCards(rng, n, s, used);

  const unit = pick(rng, PAYOUT_UNITS);
  // Few enough chips to push by hand (the drill is played with chips, not a keypad).
  const chips = int(rng, MIN_POT_CHIPS, MAX_POT_CHIPS);
  const pot = chips * unit;
  const button = kind === "button" ? int(rng, 0, n - 1) : undefined;
  const orders = sides.map((s) => (kind === "stud" ? (s.winners.length ? [...studOrder(s), ...Array.from({ length: n }, (_, i) => i).filter((i) => !s.winners.includes(i))] : []) : buttonOrder(n, button!)));
  const order = (s: PayoutSideQ) => orders[sides.indexOf(s)];
  const split = splitSides(sides, n, pot, unit, order, { oddChipTo: oddChipSideFor(sides) });
  if (wantOdd !== null && hasOddChip(split, pot, unit) !== wantOdd) return null;
  const winners = split.amounts.flatMap((a, i) => (a > 0 ? [i] : []));
  return { variant: spec.id, kind, players: n, pot, unit, button, orders, sides, split, winners };
}

export function generatePayout(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">): PayoutQuestion {
  const n = Math.max(3, Math.min(players, spec.maxPlayers));
  const wantOdd = rng() < ODD_SHARE;
  for (let i = 0; i < TRIES; i++) {
    const q = deal(spec, rng, n, i < TRIES / 2 ? wantOdd : null);
    if (q) return q;
  }
  throw new Error("Could not deal a payout");
}

export const startPayout = (q: PayoutQuestion): PayoutAnswer => ({ values: q.winners.map(() => ""), submitted: false });

/** For each winner row: right or not. */
export const payoutMarks = (q: PayoutQuestion, a: PayoutAnswer) => q.winners.map((w, i) => a.values[i] !== "" && Number(a.values[i]) === q.split.amounts[w]);
export const payoutPoints = (q: PayoutQuestion, a: PayoutAnswer) => payoutMarks(q, a).filter(Boolean).length;
export const payoutPossible = (q: PayoutQuestion) => q.winners.length;

/** Chips in the pot and still unpaid, by the amounts entered so far. */
export const potChips = (q: Pick<PayoutQuestion, "pot" | "unit">) => q.pot / q.unit;
export const chipsOf = (q: Pick<PayoutQuestion, "unit">, value: string) => (value === "" ? 0 : Number(value) / q.unit);
export const chipsLeft = (q: PayoutQuestion, a: PayoutAnswer) => potChips(q) - a.values.reduce((n, v) => n + chipsOf(q, v), 0);

/**
 * Moves `delta` chips between the pot and winner k (never below 0, never more than the pot holds).
 * Returns the new answer; amounts stay in money so marking is unchanged.
 */
export function pushChips(q: PayoutQuestion, a: PayoutAnswer, k: number, delta: number): PayoutAnswer {
  const have = chipsOf(q, a.values[k]);
  const next = Math.max(0, Math.min(have + delta, have + chipsLeft(q, a)));
  return { ...a, values: a.values.map((v, i) => (i === k ? (next === 0 ? "" : String(next * q.unit)) : v)) };
}
