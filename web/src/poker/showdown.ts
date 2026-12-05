import { anyFive, omahaHands } from "./core/combos";
import { evaluateBadugi, type BadugiHand } from "./eval/badugi";
import { evaluateHigh, type HighHand } from "./eval/high";
import { evaluateLow27, type Low27Hand } from "./eval/low27";
import { evaluateLowA5, type LowHand } from "./eval/lowA5";
import { compareScore, type Ranked } from "./eval/score";
import { APT_HOUSE_RULES, type HouseRules } from "./rules/houseRules";
import type { HighRule, LowRule, VariantSpec } from "./variants/spec";

export type EvalRule = HighRule | LowRule;

/** What a rule evaluates to. */
export type RuleHand<R extends EvalRule> = R extends HighRule
  ? HighHand
  : R extends "a5-8" | "a5"
    ? LowHand
    : R extends "27"
      ? Low27Hand
      : BadugiHand;

export type AnyHand = HighHand | LowHand | Low27Hand | BadugiHand;

export interface Deal {
  /** Each player's own cards (hole cards; stud: all 7 up + down; draw: final hand). */
  hands: readonly (readonly string[])[];
  /** Community cards (board games; a stud community 7th card when the deck runs out). */
  board?: readonly string[];
}

/** One half of the pot (or the whole pot in a single-winner game). */
export interface Side<H extends Ranked = AnyHand> {
  rule: EvalRule;
  /** "high" or "low" half; lowball-only games (razz, 2-7, badugi) have one "low" side. */
  half: "high" | "low";
  /** Player indexes holding the best hand. Empty only when nobody qualifies (8-or-better). */
  winners: number[];
  best: H | null;
  perPlayer: (H | null)[];
}

export interface ShowdownResult {
  /** In pot order: high first, then low (APT: an odd chip between halves goes to the high side). */
  sides: Side[];
  high?: Side<HighHand>;
  low?: Side;
  /** Players who take the whole pot (every side's winners are the same set), else null. */
  wholePot: number[] | null;
}

/** The 5-card hands a player may make in this game (Omaha: exactly 2 hole + 3 board). */
export function playableHands(spec: VariantSpec, hole: readonly string[], board: readonly string[] = []): string[][] {
  if (spec.use === "omaha") {
    if (board.length < 3) throw new Error("Omaha needs at least 3 board cards");
    return omahaHands(hole, board);
  }
  const cards = [...hole, ...board];
  if (cards.length < 5) throw new Error("A showdown hand needs at least 5 cards");
  return anyFive(cards);
}

/**
 * Best hand for one rule. Ties between equal scores keep the first combination found
 * (hole pairs outer, board triples inner), the order the original PLO games used.
 */
export function bestHandFor(rule: EvalRule, spec: VariantSpec, hole: readonly string[], board: readonly string[] = [], rules: HouseRules = APT_HOUSE_RULES): AnyHand | null {
  if (rule === "badugi" || rule === "badugiAceHigh") return evaluateBadugi(hole, { aceHigh: rule === "badugiAceHigh" });
  let top: AnyHand | null = null;
  for (const five of playableHands(spec, hole, board)) {
    const hand: AnyHand | null =
      rule === "standard"
        ? evaluateHigh(five)
        : rule === "shortDeck"
          ? evaluateHigh(five, { shortDeck: rules.shortDeck })
          : rule === "27"
            ? evaluateLow27(five)
            : evaluateLowA5(five, { qualifier: rule === "a5-8" ? 8 : null });
    if (hand && (!top || compareScore(hand.score, top.score) > 0)) top = hand;
  }
  return top;
}

function side(rule: EvalRule, half: Side["half"], spec: VariantSpec, deal: Deal, rules: HouseRules): Side {
  const perPlayer = deal.hands.map((h) => bestHandFor(rule, spec, h, deal.board, rules));
  let best: AnyHand | null = null;
  for (const h of perPlayer) if (h && (!best || compareScore(h.score, best.score) > 0)) best = h;
  const winners = best ? perPlayer.flatMap((h, i) => (h && compareScore(h.score, best.score) === 0 ? [i] : [])) : [];
  return { rule, half, winners, best, perPlayer };
}

/** Judges a showdown for any variant: winners of each half, each player's best hand and its cards. */
export function showdown(spec: VariantSpec, deal: Deal, rules: HouseRules = APT_HOUSE_RULES): ShowdownResult {
  if (deal.hands.length < 1) throw new Error("A showdown needs at least one player");
  const sides: Side[] = [];
  const high = spec.high ? (side(spec.high, "high", spec, deal, rules) as Side<HighHand>) : undefined;
  if (high) sides.push(high);
  const low = spec.low ? side(spec.low, "low", spec, deal, rules) : undefined;
  if (low) sides.push(low);

  // A low side with no qualifier goes to the high hand (APT O8 / Stud8).
  const awarded = sides.filter((s) => s.winners.length > 0);
  const first = awarded[0]?.winners ?? [];
  const same = awarded.every((s) => s.winners.length === first.length && s.winners.every((w) => first.includes(w)));
  return { sides, high, low, wholePot: same && first.length > 0 ? first : null };
}
