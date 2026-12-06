import type { ShowdownResult, Side } from "../showdown";

/**
 * Splitting the pot after a showdown (06-house-rules §2, board games):
 * - Hi-lo: the pot is cut in half; when it does not cut evenly the odd chip goes to the high half.
 *   No qualifying low → the high takes everything.
 * - Inside a half, equal parts to the tied winners; odd chips one each to the winners closest to the
 *   button's left (the worst position), in `order`.
 * - Quartering: a half shared by two, so a player who ties for one half gets a quarter of the pot.
 */
export interface Fraction {
  num: number;
  den: number;
}

export interface SidePayout {
  half: Side["half"];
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

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const reduce = ({ num, den }: Fraction): Fraction => {
  if (num === 0) return { num: 0, den: 1 };
  const g = gcd(num, den);
  return { num: num / g, den: den / g };
};
const add = (a: Fraction, b: Fraction): Fraction => reduce({ num: a.num * b.den + b.num * a.den, den: a.den * b.den });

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
): PotSplit {
  if (!(unit > 0) || pot < 0 || pot % unit !== 0) throw new Error(`Pot ${pot} is not a whole number of ${unit} chips`);
  const seats = Array.from({ length: players }, (_, i) => i);
  const orderFor = (s: Side) => (typeof order === "function" ? order(s) : (order ?? seats));
  const paying = result.sides.filter((s) => s.winners.length > 0);
  if (paying.length === 0) throw new Error("Nobody wins the pot");
  const units = pot / unit;
  // High first: with two halves the high half gets the odd chip.
  const halves = paying.length === 1 ? [units] : [Math.ceil(units / 2), Math.floor(units / 2)];
  const amounts = Array(players).fill(0);
  const shares: Fraction[] = Array.from({ length: players }, () => ({ num: 0, den: 1 }));
  const sides = paying.map((s, k): SidePayout => {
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
    return { half: s.half, amount: halves[k] * unit, winners, each, oddChips: winners.slice(0, left) };
  });
  return { amounts, sides, shares, quartered: shares.some((f) => f.num > 0 && f.den >= 4) };
}
