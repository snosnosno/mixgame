import { parseCard, RANK_LABELS } from "@/poker/core/cards";
import { cardsInOrder, describeRuleHand, HAND_NAMES, highName, type Lang } from "@/poker/eval/describe";
import type { HighHand } from "@/poker/eval/high";
import { compareScore } from "@/poker/eval/score";
import { lowDecider, lowHandNotes, type LowAnyHand, type LowDecider, type LowHandNote } from "@/poker/lowNotes";
import { bestHandFor, type Side } from "@/poker/showdown";
import { getVariant } from "@/poker/variants/registry";
import type { LowRule } from "@/poker/variants/spec";
import type { ShowdownAttempt, ShowdownQuestion } from "./showdown";

/** Why a seat that was picked did not win. */
export type WrongWhy =
  /** Omaha: this hand would have won (or made a low), but it is not two hole cards and three from the board. */
  | { kind: "notTwoHole"; hand: string; hole: number; board: number }
  /** No 8-or-better low. */
  | { kind: "noLow" }
  /** Another kind of hand: "투페어" beats "원페어". */
  | { kind: "category"; winner: string; loser: string }
  /** The same kind of hand, decided by the first rank that differs. */
  | { kind: "rank"; name: string; winner: string; loser: string }
  | { kind: "low"; why: LowDecider };

export interface WrongPick {
  seat: number;
  /** Its best hand for this half; null when it has none. */
  hand: string | null;
  cards: string[];
  why: WrongWhy;
  /** Lowball-only games: what is easily misread in this hand. */
  notes: LowHandNote[];
}

/** The seats wrongly picked for a half, each with its real hand and why it did not win. */
export function wrongPicks(q: ShowdownQuestion, a: ShowdownAttempt, half: number, lang: Lang): WrongPick[] {
  const side = q.result.sides[half];
  const ans = a.answers[half];
  if (!side || ans?.status !== "wrong") return [];
  const lowball = !getVariant(q.variant).high;
  return ans.picks
    .filter((seat) => !side.winners.includes(seat))
    .sort((x, y) => x - y)
    .map((seat) => {
      const h = side.perPlayer[seat];
      return { seat, hand: h && describeRuleHand(side.rule, h, lang), cards: h ? cardsInOrder(side.rule, h) : [], why: whyNot(q, side, seat, lang), notes: lowball ? lowHandNotes(side.rule as LowRule, q.hands[seat], h as LowAnyHand | null) : [] };
    });
}

/** Winners of a split left out while another one was picked. */
export function missedWinners(q: ShowdownQuestion, a: ShowdownAttempt, half: number): number[] {
  const side = q.result.sides[half];
  const picks = a.answers[half]?.picks ?? [];
  return side && a.answers[half]?.status === "wrong" && picks.some((s) => side.winners.includes(s)) ? side.winners.filter((s) => !picks.includes(s)) : [];
}

function whyNot(q: ShowdownQuestion, side: Side, seat: number, lang: Lang): WrongWhy {
  const spec = getVariant(q.variant);
  const mine = side.perPlayer[seat];
  if (spec.use === "omaha") {
    const hole = q.hands[seat];
    const any = bestHandFor(side.rule, { ...spec, use: "any" }, hole, side.board === 2 ? q.board2 : q.board, q.rules);
    if (any && (!mine || !side.best || (compareScore(any.score, mine.score) > 0 && compareScore(any.score, side.best.score) >= 0))) {
      const used = any.cards.filter((c) => hole.includes(c)).length;
      return { kind: "notTwoHole", hand: describeRuleHand(side.rule, any, lang), hole: used, board: any.cards.length - used };
    }
  }
  if (!mine || !side.best) return { kind: "noLow" };
  if (side.half !== "high") return { kind: "low", why: lowDecider(side.rule as LowRule, side.best as LowAnyHand, mine as LowAnyHand) };
  const [w, l] = [side.best as HighHand, mine as HighHand];
  if (w.category !== l.category) return { kind: "category", winner: highName(w, lang), loser: highName(l, lang) };
  const ranks = (h: HighHand) => cardsInOrder(side.rule, h).map((c) => parseCard(c).rank);
  const [x, y] = [ranks(w), ranks(l)];
  const i = x.findIndex((r, k) => r !== y[k]);
  return { kind: "rank", name: HAND_NAMES[lang][w.category], winner: RANK_LABELS[x[i]], loser: RANK_LABELS[y[i]] };
}
