/**
 * Silent chips on top of an earlier bet: call or raise (TDA 2026 Rules 45-48)?
 *
 * - 48-C1: prior chips short of the call and left alone or fully pulled back → one overchip is a call,
 *   several new chips are a multiple-chip bet (47).
 * - 48-C2: prior chips partly pulled back, or covering the call → everything out counts together.
 * - 47-A: a call if taking away one of the smallest new chips leaves less than the call.
 * - 45-A: otherwise a raise from 50% of the last full raise up, made up to the minimum raise.
 *
 * The player has chips behind: a bet of the last chips is an all-in whatever its size (47-B2).
 */
export interface ChipMove {
  /** Chips already out before the raise. */
  prior: readonly number[];
  /** Those of them the player took back. */
  pulled: readonly number[];
  /** New chips put out without a word. */
  added: readonly number[];
}

export interface FacedBet {
  /** Round total to call. */
  call: number;
  /** The largest full bet or raise of the round. */
  full: number;
}

export interface ChipRuling {
  action: "call" | "raise";
  /** Round total the player is held to. */
  to: number;
  /** Chips out at the end. */
  total: number;
  covers: boolean;
  handling: "left" | "all" | "part";
  /** What settled it: one overchip, every chip needed, or the 50% standard. */
  reason: "overchip" | "needed" | "half";
}

export const sumChips = (chips: readonly number[]) => chips.reduce((a, c) => a + c, 0);

/** `chips` without `taken` (each taken chip once). */
export function withoutChips(chips: readonly number[], taken: readonly number[]): number[] {
  return taken.reduce<number[]>((left, c) => {
    const i = left.indexOf(c);
    if (i < 0) throw new Error(`No ${c} chip to take back`);
    return left.filter((_, k) => k !== i);
  }, [...chips]);
}

/** The ruling, or null when the chips do not reach the call or the rules leave it to the floor. */
export function chipRuling({ call, full }: FacedBet, { prior, pulled, added }: ChipMove): ChipRuling | null {
  const stayed = withoutChips(prior, pulled);
  const total = sumChips(stayed) + sumChips(added);
  if (added.length === 0 || total < call) return null;
  const covers = sumChips(prior) >= call;
  const handling = pulled.length === 0 ? "left" : stayed.length === 0 ? "all" : "part";
  const base = { total, covers, handling } as const;
  const reachesHalf = 2 * (total - call) >= full;

  if (!covers && handling !== "part") {
    // One chip that is exactly the call is no overchip, but it is needed all the same.
    if (added.length === 1) return { ...base, action: "call", to: call, reason: total > call ? "overchip" : "needed" };
    if (total - Math.min(...added) < call) return { ...base, action: "call", to: call, reason: "needed" };
  } else if (reachesHalf && total - Math.min(...stayed, ...added) < call) return null;

  return reachesHalf ? { ...base, action: "raise", to: Math.max(total, call + full), reason: "half" } : { ...base, action: "call", to: call, reason: "half" };
}
