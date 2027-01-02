import { ACE, parseCard } from "@/poker/core/cards";
import { compareShowing, showing, ShowingKind } from "@/poker/stud";
import type { BringInQuestion } from "./bringIn/bringIn";
import { judgeDrawShortage, type DrawShortageAction, type DrawShortageQuestion } from "./drawShortage/drawShortage";
import { ALL_FACE_UP, type ShowdownOrderQuestion } from "./showdownOrder/showdownOrder";

/**
 * What is wrong with the choice made, for the drills answered by picking one thing (a way to deal,
 * a seat). Each says only what the question itself shows, so it holds whatever the player had in
 * mind; null when the explanation below it has nothing to add to.
 */

export interface ShortageSlip {
  /** early: there was enough before this scramble · noBurn: enough only without the burn · short: too few cards. */
  kind: "early" | "noBurn" | "short";
  /** Cards to deal from: what was enough without the extra pile, or what the choice gives. */
  pool: number;
}

export function shortageSlip(q: DrawShortageQuestion, pick: DrawShortageAction | null): ShortageSlip | null {
  const right = judgeDrawShortage(q);
  if (pick === null || pick === right) return null;
  const pool = { normal: q.stub, burns: q.stub + q.burns, muck: q.stub + q.burns + q.muck };
  const order: DrawShortageAction[] = ["normal", "burns", "muck"];
  if (order.indexOf(pick) > order.indexOf(right)) return { kind: "early", pool: pool[right] };
  return { kind: pool[pick] === q.need ? "noBurn" : "short", pool: pool[pick] };
}

export type BringInSlip = "suit" | "aceHigh" | "aceLow" | "drawing" | "pair" | "highest" | "lowest" | "worst" | "razzWorst";

/** Three or more cards of one suit, or in a row (A high or low): it looks strong, but is not counted. */
function looksLikeDraw(up: readonly string[]): boolean {
  if (up.length < 3) return false;
  const cards = up.map(parseCard);
  if (cards.every((c) => c.suit === cards[0].suit)) return true;
  const inRow = (ranks: number[]) => [...ranks].sort((a, b) => a - b).every((r, i, all) => i === 0 || r === all[i - 1] + 1);
  const ranks = cards.map((c) => c.rank);
  return inRow(ranks) || inRow(ranks.map((r) => (r === ACE ? -1 : r)));
}

export function bringInSlip(q: BringInQuestion, pick: number | null): BringInSlip | null {
  const mine = pick === null ? null : q.up[pick];
  if (pick === null || pick === q.result.seat || !mine) return null;
  if (q.result.tied.includes(pick)) return "suit";
  const low = q.dir === "low";
  const live = q.up.filter((c): c is string[] => c !== null);
  if (q.street === 3) {
    if (parseCard(mine[0]).rank === ACE) return low ? "aceLow" : "aceHigh";
    const rank = (c: string[]) => showing(c, low).ranks[0];
    const all = live.map(rank);
    if (low) return rank(mine) === Math.min(...all) ? "lowest" : null;
    return rank(mine) === Math.max(...all) ? "highest" : null;
  }
  const s = showing(mine, low);
  if (low && s.kind >= ShowingKind.Pair) return "pair";
  if (!low && s.kind === ShowingKind.HighCard && looksLikeDraw(mine)) return "drawing";
  if (live.every((c) => compareShowing(s, showing(c, low), q.dir) <= 0)) return low ? "razzWorst" : "worst";
  return null;
}

export type OrderSlip = "allIn" | "allInAggressor" | "nobodyAllIn" | "raised" | "earlier" | "hadBet" | "caller" | "button" | "farther" | "suit";

export function orderSlip(q: ShowdownOrderQuestion, pick: number | null): OrderSlip | null {
  const r = q.result;
  if (pick === null || pick === r.seat) return null;
  if (pick === ALL_FACE_UP) return "nobodyAllIn";
  const bets = q.actions.filter((s) => s.kind === "bet" || s.kind === "raise");
  if (r.reason === "allIn") return bets.at(-1)?.seat === pick ? "allInAggressor" : "allIn";
  if (bets.some((s) => s.seat === pick)) return "raised";
  if (q.earlier?.seat === pick) return "earlier";
  if (r.reason === "lastAggressor") return q.actions[0].seat === pick ? "hadBet" : "caller";
  if (r.reason === "leftOfButton") return pick === q.button ? "button" : "farther";
  return r.tied.includes(pick) ? "suit" : null;
}
