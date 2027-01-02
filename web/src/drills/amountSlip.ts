import type { FLAnswer, FLQuestion } from "./fixedLimit/fixedLimit";
import type { NLQuestion } from "./noLimit/noLimit";
import type { PayoutAnswer, PayoutQuestion } from "./payout/payout";
import type { PLQuestion } from "./potLimit/potLimit";
import { filledRows, matchRows, type SidePotAnswer, type SidePotQuestion } from "./sidePot/sidePot";

/**
 * Where a wrong amount comes from: the usual slips each give an amount of their own. Only a slip that
 * gives exactly the amount entered is named, and none when two different ones do.
 * Texts: slip_<kind>.
 */
export type Slip =
  // Pot limit
  | "stack" // The full pot, for a stack that is shorter.
  | "behindOnly" // All-in, without the chips already bet.
  | "raiseOnly" // The pot after the call, without the bet it is added to.
  | "noCall" // The call left out of the pot.
  | "ownTwice" // Own chips already bet counted as part of the call again.
  | "potOnly" // The chips in the middle, nothing else.
  | "noDeadPot" // The pot of the earlier streets left out.
  | "addedOnly" // What goes in now, not the total.
  // No limit
  | "shortIncrease" // The increase of a short all-in taken as the raise size.
  | "double" // Twice the bet.
  | "sizeOnly" // The raise size, without the bet it is added to.
  | "bigBlind" // One big blind more, after a bigger raise.
  | "call" // The bet to call.
  // Limit
  | "capped" // An amount, though the betting is capped.
  | "notCapped" // The cap, though there are bets left.
  | "otherUnit" // The small bet for the big one, or the other way round.
  | "onBringIn" // A complete counted on top of the bring-in.
  | "zeros"; // A zero too many or too few.

function match(value: number | null, answer: number, slips: readonly (readonly [Slip, number | false])[]): Slip | null {
  if (!value || value === answer) return null;
  const found = slips.filter(([, amount]) => amount === value).map(([slip]) => slip);
  if (found.length > 0) return found.length === 1 ? found[0] : null;
  return value === answer * 10 || value * 10 === answer || value === answer * 100 || value * 100 === answer ? "zeros" : null;
}

export function potLimitSlip(q: PLQuestion, value: number | null): Slip | null {
  const bet = q.currentBet;
  const call = bet - q.own;
  /** Everything in the middle before the call. */
  const pot = q.potMax - bet - call;
  return match(value, q.answer, [
    ["stack", q.allIn && q.potMax],
    ["behindOnly", q.allIn && q.own > 0 && q.behind[q.target]],
    ["raiseOnly", bet > 0 && pot + call],
    ["noCall", call > 0 && bet + pot],
    ["ownTwice", q.own > 0 && call > 0 && pot + 2 * bet],
    ["potOnly", call > 0 && pot],
    ["noDeadPot", q.deadPot > 0 && q.potMax > q.deadPot && q.potMax - q.deadPot],
    ["addedOnly", q.own > 0 && q.potMax - q.own],
  ]);
}

export function minRaiseSlip(q: NLQuestion, value: number | null): Slip | null {
  const bet = q.currentBet;
  const last = q.actions.findLast((s) => s.increase > 0);
  return match(value, q.minRaiseTo, [
    ["shortIncrease", last?.effect === "short" && bet + last.increase],
    ["double", bet > 0 && 2 * bet],
    ["sizeOnly", bet > 0 && q.lastFull],
    ["bigBlind", bet > 0 && bet + q.blinds.big],
    ["call", bet],
  ]);
}

export function fixedLimitSlip(q: FLQuestion, value: FLAnswer["value"]): Slip | null {
  if (value === null || value === q.answer) return null;
  if (q.answer === "cap") return "capped";
  if (value === "cap") return "notCapped";
  const { small, big, bringIn } = q.stakes;
  const raise = q.ask === "raise";
  const other = q.unit === big ? small : big;
  return match(value, q.answer, [
    ["otherUnit", other !== q.unit && (raise ? q.currentBet + other : other)],
    ["onBringIn", q.ask === "complete" && bringIn !== undefined && bringIn + small],
    ["sizeOnly", raise && q.unit],
    ["call", q.currentBet],
    ["addedOnly", q.own > 0 && q.answer - q.own],
  ]);
}

/** One thing wrong with a pot that was built. Texts: spSlip_<kind>. */
export type PotSlip =
  | { kind: "folded" | "noChips" | "missing"; seats: number[] }
  | { kind: "dead" | "uncalled"; amount: number }
  | { kind: "whole" | "sum" | "zeros" };

/** What went wrong in each pot entered, against the pot of the same place; empty for the pots that are right. */
export function sidePotSlips(q: SidePotQuestion, a: SidePotAnswer): PotSlip[][] {
  const rows = filledRows(a);
  const right = matchRows(q, { ...a, rows });
  return rows.map((row, k) => {
    const pot = q.result.pots[k];
    if (right[k] !== null || !pot) return [];
    const slips: PotSlip[] = [];
    const extra = row.eligible.filter((s) => !pot.eligible.includes(s)).sort((x, y) => x - y);
    const folded = extra.filter((s) => q.seats[s].role === "fold");
    const noChips = extra.filter((s) => q.seats[s].role !== "fold");
    const missing = pot.eligible.filter((s) => !row.eligible.includes(s));
    if (folded.length) slips.push({ kind: "folded", seats: folded });
    if (noChips.length) slips.push({ kind: "noChips", seats: noChips });
    if (missing.length) slips.push({ kind: "missing", seats: missing });
    const amount = potAmountSlip(q, k, Number(row.amount));
    return amount ? [...slips, amount] : slips;
  });
}

function potAmountSlip(q: SidePotQuestion, k: number, value: number): PotSlip | null {
  const { pots, returned } = q.result;
  const pot = pots[k];
  if (!value || value === pot.amount) return null;
  const isFolded = (s: number) => q.seats[s].role === "fold";
  const dead = pot.full.filter(isFolded).length * (pot.level - pot.from) + pot.partial.reduce((n, p) => n + p.amount, 0);
  const into = [...pot.full, ...pot.partial.map((p) => p.seat)];
  const all: (PotSlip | false)[] = [
    dead > 0 && value === pot.amount - dead && { kind: "dead", amount: dead },
    returned !== null && value === pot.amount + returned.amount && { kind: "uncalled", amount: returned.amount },
    k > 0 && value === into.reduce((n, s) => n + Math.min(q.seats[s].amount, pot.level), 0) && { kind: "whole" },
    k > 0 && value === pots.slice(0, k + 1).reduce((n, p) => n + p.amount, 0) && { kind: "sum" },
  ];
  const found = all.filter((x) => x !== false);
  if (found.length > 0) return found.length === 1 ? found[0] : null;
  return value === pot.amount * 10 || value * 10 === pot.amount ? { kind: "zeros" } : null;
}

/**
 * A pot shared out wrong: only odd chips went to the wrong winners, or every winner got the same
 * although the halves pay differently. Texts: poSlip_<kind>.
 */
export function payoutSlip(q: PayoutQuestion, a: PayoutAnswer): { kind: "oddChip"; over: number[]; under: number[] } | { kind: "even" } | null {
  const got = a.values.map(Number);
  if (got.reduce((n, v) => n + v, 0) !== q.pot) return null;
  const diff = q.winners.map((w, i) => got[i] - q.split.amounts[w]);
  if (diff.every((d) => d === 0)) return null;
  // At most one odd chip for each half a winner has a part in.
  const halves = (w: number) => q.split.sides.filter((s) => s.winners.includes(w)).length;
  if (diff.every((d, i) => Math.abs(d) <= q.unit * halves(q.winners[i]))) return { kind: "oddChip", over: q.winners.filter((_, i) => diff[i] > 0), under: q.winners.filter((_, i) => diff[i] < 0) };
  return Math.max(...got) - Math.min(...got) <= q.unit ? { kind: "even" } : null;
}
