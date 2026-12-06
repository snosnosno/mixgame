import type { EvalRule, ShowdownResult, Side } from "../showdown";

/**
 * Splitting the pot after a showdown (06-house-rules §2, board games):
 * - Hi-lo: the pot is cut in half; when it does not cut evenly the odd chip goes to the high half.
 *   No qualifying low → the high takes everything.
 * - Inside a half, equal parts to the tied winners; odd chips one each to the winners closest to the
 *   button's left (the worst position), in `order`.
 * - Quartering: a half shared by two, so a player who ties for one half gets a quarter of the pot.
 * - Split games without a high half (06 §2): badeucey gives the odd chip between halves to the 2-7
 *   side, badacey to the A-5 side (the APT page says "2-7" there, read as a slip; see ADR-0003).
 *   Pass `oddChipTo` with that side's rule (oddChipSideFor works it out from the sides).
 */
export interface Fraction {
  num: number;
  den: number;
}

export interface SidePayout {
  half: Side["half"];
  rule?: EvalRule;
  /** Chips this half is worth. */
  amount: number;
  winners: number[];
  /** Chips to each winner, in the order of `winners`. */
  each: number[];
  /** Winners who got an odd chip in this half. */
  oddChips: number[];
}

export interface PotSplit {
  /** Chips to each player. */
  amounts: number[];
  sides: SidePayout[];
  /** Each player's exact part of the pot, before odd chips (0 = nothing). */
  shares: Fraction[];
  /** Somebody gets a quarter of the pot (or less) from a shared half. */
  quartered: boolean;
}

/** What splitting needs from a showdown side: which half and who won it. */
export interface PayoutSide {
  half: Side["half"];
  /** The side's ranking rule (names the side that takes the odd chip between halves). */
  rule?: EvalRule;
  winners: readonly number[];
}

export interface SplitOptions {
  /** Rule of the side that takes the odd chip between halves; default the first paying side (the high). */
  oddChipTo?: EvalRule;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const reduce = ({ num, den }: Fraction): Fraction => {
  if (num === 0) return { num: 0, den: 1 };
  const g = gcd(num, den);
  return { num: num / g, den: den / g };
};
const add = (a: Fraction, b: Fraction): Fraction => reduce({ num: a.num * b.den + b.num * a.den, den: a.den * b.den });

const BADUGI_RULES: readonly (EvalRule | undefined)[] = ["badugi", "badugiAceHigh"];

/**
 * Which side takes the odd chip between halves (06 §2). A high half: the high (undefined = default).
 * Badeucey (2-7 + badugi): the 2-7 side. Badacey (A-5 + badugi): the A-5 side (our reading of the
 * APT page's "2-7", which badacey does not have).
 */
export function oddChipSideFor(sides: readonly PayoutSide[]): EvalRule | undefined {
  if (sides.some((s) => s.half === "high")) return undefined;
  if (!sides.some((s) => BADUGI_RULES.includes(s.rule))) return undefined;
  return sides.find((s) => s.rule === "27" || s.rule === "a5" || s.rule === "a5-8")?.rule;
}

/**
 * @param players how many players were dealt in
 * @param pot chips in the pot (a multiple of unit)
 * @param unit the smallest chip in play
 * @param order who gets an odd chip first: board and draw games, seats from the button's left
 *   (default 0, 1, 2 …); stud passes a function, since its order depends on each half's winning hands.
 */
export function splitPot(
  result: ShowdownResult,
  players: number,
  pot: number,
  unit = 1,
  order?: readonly number[] | ((side: Side) => readonly number[]),
  opts: SplitOptions = {},
): PotSplit {
  return splitSides(result.sides, players, pot, unit, order, opts);
}

/** splitPot from the winners of each side alone (the payout drill needs no hands). */
export function splitSides<S extends PayoutSide>(
  sides: readonly S[],
  players: number,
  pot: number,
  unit = 1,
  order?: readonly number[] | ((side: S) => readonly number[]),
  { oddChipTo }: SplitOptions = {},
): PotSplit {
  if (!(unit > 0) || pot < 0 || pot % unit !== 0) throw new Error(`Pot ${pot} is not a whole number of ${unit} chips`);
  const seats = Array.from({ length: players }, (_, i) => i);
  const orderFor = (s: S) => (typeof order === "function" ? order(s) : (order ?? seats));
  const paying = sides.filter((s) => s.winners.length > 0);
  if (paying.length === 0) throw new Error("Nobody wins the pot");
  if (paying.length > 2) throw new Error("A pot splits into at most two halves");
  const units = pot / unit;
  // The odd chip between halves goes to the high half (listed first), unless the game names another side.
  const oddSide = Math.max(0, oddChipTo ? paying.findIndex((s) => s.rule === oddChipTo) : 0);
  const halves = paying.length === 1 ? [units] : paying.map((_, k) => (k === oddSide ? Math.ceil(units / 2) : Math.floor(units / 2)));
  const amounts = Array(players).fill(0);
  const shares: Fraction[] = Array.from({ length: players }, () => ({ num: 0, den: 1 }));
  const out = paying.map((s, k): SidePayout => {
    const seatOrder = orderFor(s);
    const rank = (p: number) => {
      const i = seatOrder.indexOf(p);
      if (i < 0) throw new Error(`Player ${p} has no place in the odd-chip order`);
      return i;
    };
    const winners = [...s.winners].sort((a, b) => rank(a) - rank(b));
    const base = Math.floor(halves[k] / winners.length);
    const left = halves[k] - base * winners.length;
    const each = winners.map((_, i) => (base + (i < left ? 1 : 0)) * unit);
    winners.forEach((w, i) => {
      amounts[w] += each[i];
      shares[w] = add(shares[w], { num: 1, den: paying.length * winners.length });
    });
    return { half: s.half, rule: s.rule, amount: halves[k] * unit, winners, each, oddChips: winners.slice(0, left) };
  });
  return { amounts, sides: out, shares, quartered: shares.some((f) => f.num > 0 && f.den >= 4) };
}
