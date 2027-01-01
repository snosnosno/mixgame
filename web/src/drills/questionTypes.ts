import { highNotes } from "@/poker/showdownNotes";
import { getVariant } from "@/poker/variants/registry";
import type { BringInQuestion } from "./bringIn/bringIn";
import type { DrawShortageQuestion } from "./drawShortage/drawShortage";
import type { FLQuestion } from "./fixedLimit/fixedLimit";
import type { NLQuestion } from "./noLimit/noLimit";
import type { PayoutQuestion } from "./payout/payout";
import type { PLQuestion } from "./potLimit/potLimit";
import type { ShowdownQuestion } from "./showdown/showdown";
import type { SidePotQuestion } from "./sidePot/sidePot";

/** The type of a question, for the weakness analysis and for practising one type more (DrillUI.tag). Labels: tag_<drill>_<type>. */

export const potLimitType = (q: PLQuestion) => (q.allIn ? "allIn" : q.kind);

export const fixedLimitType = (q: FLQuestion) => (q.answer === "cap" ? "cap" : q.ask);

export const bringInType = (q: BringInQuestion) => q.result.reason;

export const noLimitType = (q: NLQuestion) => q.kind;

export const sidePotType = (q: SidePotQuestion) => (q.result.pots.length >= 4 ? "pots4" : q.result.pots.length === 3 ? "pots3" : q.result.pots.length === 2 ? "pots2" : "pots1");

export const drawShortageType = (q: DrawShortageQuestion) => q.answer;

/** An odd chip is what gets forgotten, so it names the question whatever else there is. */
export function payoutType(q: PayoutQuestion) {
  const even = q.split.shares.every((s) => Number.isInteger((q.pot * s.num) / s.den / q.unit));
  if (!even) return "oddChip";
  if (q.winners.length === 1) return "scoop";
  if (q.sides.filter((s) => s.winners.length > 0).length < 2) return "tie";
  return q.split.quartered ? "quarter" : "halves";
}

/** Null: the better hand simply wins, in a game where nearly every question is like that. */
export function showdownType(q: ShowdownQuestion): string | null {
  const { sides } = q.result;
  if (sides.some((s) => s.winners.length === 0)) return "noLow";
  if (sides.length > 1) {
    if (sides.some((s) => s.winners.length > 1)) return "sharedHalf";
    return sides.every((s) => s.winners[0] === sides[0].winners[0]) ? "scoop" : "halves";
  }
  const spec = getVariant(q.variant);
  const notes = spec.family === "board" && spec.high ? highNotes(spec, q, q.result, q.rules) : null;
  if (notes?.boardPlays) return "boardPlays";
  if (sides[0].winners.length > 1) return "tie";
  return notes ? (notes.kicker ? "kicker" : "best") : null;
}
