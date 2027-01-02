import type { NLQuestion } from "./noLimit/noLimit";
import type { PLQuestion } from "./potLimit/potLimit";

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
