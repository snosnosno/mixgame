import type { Rng } from "@/poker/core/rng";
import { ACE, RANK_LABELS, rankLabel, shuffle, SUIT_ORDER } from "@/poker/core/cards";
import { oddChipSideFor, splitSides, type PotSplit } from "@/poker/betting/payout";
import { oddChipByCard } from "@/poker/stud";
import { showdown, type EvalRule } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import { CHIP_DENOMINATIONS } from "@/poker/core/chips";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Payout drill (06-house-rules §2): the showdown is decided; the dealer pushes the pot. The pot is a
 * mix of chip colours (the smallest of them is the odd chip); given who won each half, pay every winner,
 * by cutting the pot into stacks (and a stack again, half by half) and pushing them (breaking a big chip into smaller ones first), or by typing the amount.
 * - Hi-lo: half each; an odd chip between halves goes to the high. No qualifying low → high scoops.
 * - Split draw games: half to the low (2-7 / A-5), half to the badugi; the odd chip between halves goes
 *   to the badeucey 2-7 half / the badacey A-5 half (oddChipSideFor). Both halves always have a winner.
 * - Double board: half to each board, then each board as above; the odd chip between boards goes to
 *   the board whose high winner sits closest to the button's left (SB first).
 * - Ties inside a half: equal parts in whole chips; odd chips one each, in order:
 *   board and draw games, the winners closest to the button's left;
 *   stud, by the suit of the top card of the winning five (♣ < ♦ < ♥ < ♠): the higher suit in a high
 *   half, the lower suit in a low half (razz, the stud8 low; A is the lowest card).
 *
 * Scoring (partial): one point per winner whose amount is exactly right.
 */
export type PayoutKind = "button" | "stud";

export interface PayoutSideQ {
  half: "high" | "low" | "badugi";
  /** Double board games: the board this half belongs to. */
  board?: 1 | 2;
  rule: EvalRule;
  /** Empty: nobody qualifies for this half (no low). */
  winners: number[];
  /** Stud: each winner's winning five by seat, highest card first (null for non-winners). */
  cards?: (string[] | null)[];
}

export interface PayoutQuestion {
  variant: string;
  kind: PayoutKind;
  players: number;
  pot: number;
  /** The smallest chip in the pot: nothing is split finer (the odd chip). */
  unit: number;
  /** The chips in the pot, largest first (the colours in play). */
  stacks: ChipStack[];
  /** Button games: the seat with the button. */
  button?: number;
  /** Who gets an odd chip first (button games: from the button's left), per side in `sides` order. */
  orders: number[][];
  sides: PayoutSideQ[];
  split: PotSplit;
  /** Seats that get chips, ascending: one answer row each. */
  winners: number[];
}

export interface ChipStack {
  denomination: number;
  count: number;
}

export interface PayoutAnswer {
  /** Each winner's amount (pushed or typed), in `winners` order; "" = nothing yet. */
  values: string[];
  submitted: boolean;
}

/** The smallest chip in the pot (100 most often) and how many colours sit above it. */
const UNIT_WEIGHTS = [0.5, 0.3, 0.2];
const COLOUR_WEIGHTS = [0.3, 0.45, 0.25];
/** The largest chip a pot holds: 25,000. */
const TOP_CHIP = CHIP_DENOMINATIONS.indexOf(25000);
/** Share of questions where some odd chip has to be placed. */
export const ODD_SHARE = 0.75;
const TRIES = 200;
/** Share of questions where the pot, as dealt, cannot be cut half by half and paid without breaking a chip first. */
export const BREAK_SHARE = 0.3;

export const payoutDrill: DrillDefinition<PayoutQuestion> = {
  id: "payout",
  supports: (spec) => spec.drills.includes("payout") && (spec.high !== null || spec.low !== null),
  playerRange: (spec) => [3, spec.maxPlayers],
  generate: (spec, rng, opts) => generatePayout(spec, rng, opts),
};

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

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
function highestRanks(half: PayoutSideQ["half"], rule: EvalRule): [number, number] {
  if (half === "high") return [4, 12];
  return rule === "a5-8" ? [3, 6] : [4, 8];
}

/** Deals of the winning fives tried before the winners are drawn again. */
const FIVE_TRIES = 40;

/** Five ranks, highest first (A low in a low half). shortcut: a high half is always a straight, the usual tie; add other hands if it gets dull. */
function fiveRanks(rng: Rng, side: PayoutSideQ): string[] {
  const top = int(rng, ...highestRanks(side.half, side.rule));
  if (side.half === "high") return [0, 1, 2, 3, 4].map((d) => RANK_LABELS[top - d]);
  const below = shuffle([-1, ...Array.from({ length: top }, (_, r) => r)], rng).slice(0, 4);
  return [top, ...below.sort((a, b) => b - a)].map((r) => RANK_LABELS[r < 0 ? ACE : r]);
}

/**
 * Stud: the winning five of every winner, side by side with `sides`. Tied winners hold the same five
 * ranks in different suits. One deck, at most seven cards a seat (a seat that wins both halves plays
 * some cards twice), and the showdown engine must name the same winners with the same hands.
 */
function studFives(spec: VariantSpec, rng: Rng, n: number, sides: readonly PayoutSideQ[]): (string[] | null)[][] | null {
  for (let i = 0; i < FIVE_TRIES; i++) {
    const held: string[][] = Array.from({ length: n }, () => []);
    const take = (seat: number, rank: string): string | undefined => {
      const own = held[seat].find((c) => rankLabel(c) === rank);
      if (own) return own;
      const card = shuffle(SUIT_ORDER, rng)
        .map((s) => `${rank}${s}`)
        .find((c) => !held.some((h) => h.includes(c)));
      if (card) held[seat].push(card);
      return card;
    };
    const fives = sides.map((side) => {
      const ranks = fiveRanks(rng, side);
      return held.map((_, seat) => (side.winners.includes(seat) ? ranks.map((r) => take(seat, r)) : null));
    });
    if (fives.flat(2).includes(undefined) || held.some((h) => h.length > 7)) continue;
    const dealt = fives as (string[] | null)[][];
    const shown = held.flatMap((h, seat) => (h.length ? [seat] : []));
    const judged = showdown(spec, { hands: shown.map((seat) => held[seat]) }).sides;
    const ranksOf = (cards: readonly string[]) => cards.map(rankLabel).sort().join();
    const same = sides.every((side, k) => {
      const won = judged[k].winners.map((w) => shown[w]);
      return won.join() === side.winners.join() && judged[k].winners.every((w) => ranksOf(judged[k].perPlayer[w]!.cards) === ranksOf(dealt[k][shown[w]]!));
    });
    if (same) return dealt;
  }
  return null;
}

/** Stud odd-chip order for a side (oddChipByCard). */
export const studOrder = (side: PayoutSideQ) => oddChipByCard(side.winners, (seat) => side.cards![seat]!, side.half === "low");

/**
 * A pot as it sits on the felt: 2–4 colours in a row of the chip set (smallest 100, 500 or 1,000), a few
 * of each, at least one of the smallest and of the largest.
 */
export function potStacks(rng: Rng): ChipStack[] {
  const lo = count(rng, UNIT_WEIGHTS, 3) - 1;
  const hi = Math.min(TOP_CHIP, lo + count(rng, COLOUR_WEIGHTS, 3));
  const stacks: ChipStack[] = [];
  for (let i = hi; i >= lo; i--) {
    const n = i === hi ? int(rng, 1, 6) : i === lo ? int(rng, 1, 9) : int(rng, 0, 9);
    if (n) stacks.push({ denomination: CHIP_DENOMINATIONS[i], count: n });
  }
  return stacks;
}

/** Some winner gets more than their exact part of the pot: an odd chip had to be placed. */
const hasOddChip = (s: PotSplit, pot: number) => s.amounts.some((a, w) => a * s.shares[w].den !== s.shares[w].num * pot);

/** The winners of each half of one pot (or of one board); null = a deal that teaches nothing. */
function dealSides(spec: VariantSpec, rng: Rng, n: number): PayoutSideQ[] | null {
  const hiLo = spec.high !== null && spec.low !== null;
  const sides: PayoutSideQ[] = [];
  if (spec.badugi && spec.low) {
    sides.push({ half: "low", rule: spec.low, winners: seats(rng, n, count(rng, [0.6, 0.3, 0.1], n)) });
    sides.push({ half: "badugi", rule: spec.badugi, winners: seats(rng, n, count(rng, [0.6, 0.3, 0.1], n)) });
    if (new Set(sides.flatMap((s) => s.winners)).size === 1) return null;
  } else if (hiLo) {
    sides.push({ half: "high", rule: spec.high!, winners: seats(rng, n, count(rng, [0.6, 0.3, 0.1], n)) });
    // No qualifying low one time in five.
    const lows = rng() < 0.2 ? 0 : count(rng, [0.55, 0.4, 0.05], n);
    sides.push({ half: "low", rule: spec.low!, winners: lows ? seats(rng, n, lows) : [] });
    // A lone scoop with nothing to split teaches nothing: deal again.
    const paid = new Set(sides.flatMap((s) => s.winners));
    if (!spec.boards && paid.size === 1 && (sides[1].winners.length === 0 || sides[1].winners[0] === sides[0].winners[0])) return null;
  } else {
    const half = spec.high ? "high" : "low";
    // Double board: one winner per board is common; a whole pot to one winner teaches nothing.
    const weights = spec.boards === 2 ? [0.6, 0.3, 0.1] : [0, 0.55, 0.33, 0.12];
    sides.push({ half, rule: (spec.high ?? spec.low)!, winners: seats(rng, n, count(rng, weights, n)) });
  }
  return sides;
}

/** wantOdd: deal again unless an odd chip has (true) or has not (false) to be placed; null = either. */
function deal(spec: VariantSpec, rng: Rng, n: number, wantOdd: boolean | null): PayoutQuestion | null {
  const kind: PayoutKind = spec.family === "stud" ? "stud" : "button";
  let sides: PayoutSideQ[];
  if (spec.boards === 2) {
    const one = dealSides(spec, rng, n);
    const two = dealSides(spec, rng, n);
    if (!one || !two) return null;
    sides = [...one.map((s) => ({ ...s, board: 1 as const })), ...two.map((s) => ({ ...s, board: 2 as const }))];
    if (new Set(sides.flatMap((s) => s.winners)).size === 1) return null;
  } else {
    const one = dealSides(spec, rng, n);
    if (!one) return null;
    sides = one;
  }
  if (kind === "stud") {
    const fives = studFives(spec, rng, n, sides);
    if (!fives) return null;
    sides = sides.map((s, k) => (s.winners.length ? { ...s, cards: fives[k] } : s));
  }

  const stacks = potStacks(rng);
  const unit = stacks[stacks.length - 1].denomination;
  const pot = stacks.reduce((t, s) => t + s.denomination * s.count, 0);
  const button = kind === "button" ? int(rng, 0, n - 1) : undefined;
  const orders = sides.map((s) => (kind === "stud" ? (s.winners.length ? [...studOrder(s), ...Array.from({ length: n }, (_, i) => i).filter((i) => !s.winners.includes(i))] : []) : buttonOrder(n, button!)));
  const order = (s: PayoutSideQ) => orders[sides.indexOf(s)];
  const split = splitSides(sides, n, pot, unit, order, { oddChipTo: oddChipSideFor(sides) });
  if (wantOdd !== null && hasOddChip(split, pot) !== wantOdd) return null;
  const winners = split.amounts.flatMap((a, i) => (a > 0 ? [i] : []));
  return { variant: spec.id, kind, players: n, pot, unit, stacks, button, orders, sides, split, winners };
}

export function generatePayout(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">): PayoutQuestion {
  const n = Math.max(3, Math.min(players, spec.maxPlayers));
  const wantOdd = rng() < ODD_SHARE;
  const wantBreak = rng() < BREAK_SHARE;
  for (let i = 0; i < TRIES; i++) {
    const q = deal(spec, rng, n, i < TRIES / 2 ? wantOdd : null);
    if (!q) continue;
    const parts = cutParts(q);
    if (!wantBreak) return { ...q, stacks: changedUp(q.stacks, parts) };
    // A pot that needs change: deal again (up to half the tries) until one does.
    if (!payableAsIs(q.stacks, parts) || i >= TRIES / 2) return q;
  }
  throw new Error("Could not deal a payout");
}

/**
 * The parts the pot comes to when it is cut half by half: each winner's part of each half. Chips that make
 * these also make every bigger cut on the way (a half, a board) and each winner's whole amount.
 */
export const cutParts = (q: Pick<PayoutQuestion, "split">) => q.split.sides.flatMap((s) => s.each).filter((n) => n > 0);

/**
 * Whether the chips can be cut into these amounts as they lie, with no chip broken. The largest chips go
 * wherever they fit: every colour divides the next one up, so it does not matter which amount takes one.
 */
export function payableAsIs(stacks: readonly ChipStack[], amounts: readonly number[]): boolean {
  const left = bySize(stacks).reduce<readonly number[]>((need, { denomination: d, count }) => {
    let chips = count;
    return need.map((amount) => {
      const n = Math.min(chips, Math.floor(amount / d));
      chips -= n;
      return amount - n * d;
    });
  }, amounts);
  return left.every((amount) => amount === 0);
}

/**
 * A pot with the change already made: each part in the fewest chips, put together, using
 * every colour from the pot's smallest to its largest (the largest may then be missing). Every colour divides the next one up, so the
 * amounts are exact.
 */
function changedUp(stacks: readonly ChipStack[], amounts: readonly number[]): ChipStack[] {
  const [hi, lo] = [stacks[0].denomination, stacks[stacks.length - 1].denomination];
  const colours = CHIP_DENOMINATIONS.filter((d) => d >= lo && d <= hi);
  let pile = amounts.reduce<ChipStack[]>((p, amount) => chipsFor(amount, colours).stacks.reduce((q, c) => addChips(q, c.denomination, c.count), p), []);
  // The smallest chip stays in the pot (it is the odd chip): break down to it. Breaking keeps it payable.
  while (pile[pile.length - 1].denomination > lo) pile = breakChip(pile, pile[pile.length - 1].denomination, colours)!;
  return pile;
}

export const startPayout = (q: PayoutQuestion): PayoutAnswer => ({ values: q.winners.map(() => ""), submitted: false });

/** For each winner row: right or not. */
export const payoutMarks = (q: PayoutQuestion, a: PayoutAnswer) => q.winners.map((w, i) => a.values[i] !== "" && Number(a.values[i]) === q.split.amounts[w]);
export const payoutPoints = (q: PayoutQuestion, a: PayoutAnswer) => payoutMarks(q, a).filter(Boolean).length;
export const payoutPossible = (q: PayoutQuestion) => q.winners.length;

/** The chip colours in the pot, largest first. */
export const denominations = (q: Pick<PayoutQuestion, "stacks">) => q.stacks.map((s) => s.denomination);

const amountOf = (value: string) => (value === "" ? 0 : Number(value));
/** Money still in the pot after the amounts entered so far (negative: more given than the pot holds). */
export const amountLeft = (q: Pick<PayoutQuestion, "pot">, a: PayoutAnswer) => q.pot - a.values.reduce((t, v) => t + amountOf(v), 0);

/**
 * Fewest chips of the given colours that make `amount` (largest first), as a dealer colours up a
 * pile; `rest` is what no chip can pay (an amount finer than the smallest chip).
 */
export function chipsFor(amount: number, colours: readonly number[]): { stacks: ChipStack[]; rest: number } {
  const stacks: ChipStack[] = [];
  let left = Math.max(0, amount);
  for (const d of [...colours].sort((x, y) => y - x)) {
    const n = Math.floor(left / d);
    if (n) stacks.push({ denomination: d, count: n });
    left -= n * d;
  }
  return { stacks, rest: left };
}

/** Where money lies for the answer: the pot, or a winner's pile (its place in `winners`). */
export type MoneyPlace = number | "pot";
/** One of the dealer's stacks, cut out of the pot to be compared with the others and then pushed: s0, s1 … */
export type StackPlace = `s${number}`;
/** Where chips lie on the felt: the pot, a winner's pile, or one of the dealer's stacks. */
export type ChipPlace = MoneyPlace | StackPlace;
export const isStack = (p: ChipPlace): p is StackPlace => typeof p === "string" && p !== "pot";
export const stackAt = (i: number): StackPlace => `s${i}`;

/** Money lying in a place. */
export const heldAt = (q: Pick<PayoutQuestion, "pot">, a: PayoutAnswer, place: MoneyPlace) => (place === "pot" ? amountLeft(q, a) : amountOf(a.values[place]));

/** Moves chips worth `amount` from one place to another; the same answer when `from` does not hold that much. */
export function moveChips(q: Pick<PayoutQuestion, "pot">, a: PayoutAnswer, from: MoneyPlace, to: MoneyPlace, amount: number): PayoutAnswer {
  if (from === to || amount <= 0 || amount > heldAt(q, a, from)) return a;
  const values = a.values.map((v, i) => {
    if (i !== from && i !== to) return v;
    const next = amountOf(v) + (i === to ? amount : -amount);
    return next ? String(next) : "";
  });
  return { ...a, values };
}

const bySize = (stacks: readonly ChipStack[]) => stacks.filter((s) => s.count > 0).sort((x, y) => y.denomination - x.denomination);
export const worth = (stacks: readonly ChipStack[]) => stacks.reduce((t, s) => t + s.denomination * s.count, 0);
const countOf = (stacks: readonly ChipStack[], d: number) => stacks.find((s) => s.denomination === d)?.count ?? 0;

/** Adds `n` chips of `d` (negative: takes them away) to a pile. */
const addChips = (stacks: readonly ChipStack[], d: number, n: number): ChipStack[] => bySize([...stacks.filter((s) => s.denomination !== d), { denomination: d, count: countOf(stacks, d) + n }]);

/**
 * Breaks one chip of `d` into the next smaller colour in play (25,000 → five 5,000s), as a dealer makes
 * change before cutting chips out. Null with no such chip or no smaller colour. Every colour divides the
 * next one up, so the change is exact.
 */
export function breakChip(stacks: readonly ChipStack[], d: number, colours: readonly number[]): ChipStack[] | null {
  const smaller = Math.max(0, ...colours.filter((c) => c < d));
  if (!smaller || countOf(stacks, d) < 1) return null;
  return addChips(addChips(stacks, d, -1), smaller, d / smaller);
}

/** The chips lying in the pot and in front of each winner: [pot, winner 0, winner 1 …]. */
export type ChipPiles = readonly (readonly ChipStack[])[];

/** The stacks the chips in the middle are being cut into: `n` of them, from place `at` in the row. */
export interface Cut {
  at: number;
  n: number;
}

/** Everything on the felt: the amounts, the pot and winners' piles, the dealer's stacks (still the pot's money) and the cut under way. */
export interface Felt {
  a: PayoutAnswer;
  piles: ChipPiles;
  stacks: ChipPiles;
  cut: Cut;
}

const pileAt = (f: Felt, place: ChipPlace) => (isStack(place) ? f.stacks[Number(place.slice(1))] : f.piles[place === "pot" ? 0 : place + 1]);
/** Money in the dealer's stacks. */
export const stacked = (f: Pick<Felt, "stacks">) => f.stacks.reduce((t, s) => t + worth(s), 0);

/**
 * Moves `n` chips of `d` as they lie: a colour that is short is not made up from other chips (break a
 * bigger chip first). Null when `from` does not hold them, or a place is not on the felt.
 */
export function moveOnFelt(q: Pick<PayoutQuestion, "pot">, f: Felt, from: ChipPlace, to: ChipPlace, d: number, n: number): Felt | null {
  if (from === to || n <= 0 || !pileAt(f, to) || countOf(pileAt(f, from) ?? [], d) < n) return null;
  const money = (p: ChipPlace): MoneyPlace => (isStack(p) ? "pot" : p);
  const after = (p: ChipPlace) => (p === from ? addChips(pileAt(f, p), d, -n) : p === to ? addChips(pileAt(f, p), d, n) : pileAt(f, p));
  return { ...f, a: moveChips(q, f.a, money(from), money(to), d * n), piles: f.piles.map((_, i) => after(i === 0 ? "pot" : i - 1)), stacks: f.stacks.map((_, i) => after(stackAt(i))) };
}

/** Every chip lying in `from` moved to `to`. */
export const moveAll = (q: Pick<PayoutQuestion, "pot">, f: Felt, from: ChipPlace, to: ChipPlace): Felt => pileAt(f, from).reduce((g, s) => moveOnFelt(q, g, from, to, s.denomination, s.count) ?? g, f);

/** The most stacks the row holds. */
export const MAX_STACKS = 8;
const lying = (stacks: ChipPiles) => stacks.filter((s) => s.length > 0);
/** Chips still lie in the middle: the cut under way is not done. */
export const cutting = (f: Pick<Felt, "piles">) => f.piles[0].length > 0;

/**
 * Cuts what lies in the middle into `n` stacks, as a dealer does: the pot first, then a stack again
 * (boards, halves, ties). While chips are left in the middle, `n` changes the cut under way: its new
 * stacks start empty, and the chips of stacks taken away go back. Once the middle is empty, stack `i`
 * goes back there and `n` new stacks take its place; stacks already pushed leave the row.
 * Null when there is nothing to cut or the row is full.
 */
export function cutInto(q: Pick<PayoutQuestion, "pot">, f: Felt, i: number, n: number): Felt | null {
  const more = cutting(f);
  if (!more && !f.stacks[i]?.length) return null;
  const gone = more ? Array.from({ length: Math.max(0, f.cut.n - n) }, (_, k) => f.cut.at + n + k) : [i];
  const back = gone.reduce((g, k) => moveAll(q, g, stackAt(k), "pot"), f);
  const before = lying(f.stacks.slice(0, more ? f.cut.at : i));
  const after = lying(f.stacks.slice(more ? f.cut.at + f.cut.n : i + 1));
  if (before.length + n + after.length > MAX_STACKS) return null;
  const made = Array.from({ length: n }, (_, k) => (more && k < f.cut.n ? back.stacks[f.cut.at + k] : []));
  return { ...back, stacks: [...before, ...made, ...after], cut: { at: before.length, n } };
}

/**
 * The stack to pick after a push, a cut or an undo, `cur` if it still fits: while chips lie in the middle,
 * one of the stacks they are being cut into (never one that waits); then one still to push.
 */
export function stackToPick(f: Felt, cur: number): number {
  if (cutting(f)) return Math.max(f.cut.at, Math.min(cur, f.cut.at + f.cut.n - 1));
  return f.stacks[cur]?.length ? cur : Math.max(0, f.stacks.findIndex((s) => s.length > 0));
}

/**
 * Piles that match the amounts: one whose money was typed instead of pushed is coloured up again.
 * `held`: money in the dealer's stack, out of the pot pile. An amount typed past the pot shows no more
 * chips than the pot had.
 */
export function pilesFor(q: PayoutQuestion, a: PayoutAnswer, piles: ChipPiles, held = 0): ChipPiles {
  const amounts = [amountLeft(q, a) - held, ...a.values.map(amountOf)];
  return amounts.map((amount, i) => (piles[i] && worth(piles[i]) === amount ? piles[i] : chipsFor(Math.min(amount, q.pot), denominations(q)).stacks));
}

/** Typed digits for winner k (the keypad keeps them to digits). */
export const typeAmount = (a: PayoutAnswer, k: number, digits: string): PayoutAnswer => ({ ...a, values: a.values.map((v, i) => (i === k ? digits : v)) });
