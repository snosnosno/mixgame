import { deckFor, shuffle } from "@/poker/core/cards";
import { combinations } from "@/poker/core/combos";
import type { Rng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { bestHandFor, type AnyHand, type EvalRule } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";

/**
 * One player's hand and the board (board games), for the hand-name drill:
 * which five cards play, and what is the hand called. Hi-lo games ask the high or the low half.
 */
export interface HandQuestion {
  variant: string;
  hole: string[];
  board: string[];
  /** Which half is asked: the game's high rule, or its low rule (only when this hand has a low). */
  rule: EvalRule;
  half: "high" | "low";
  best: AnyHand;
  /** House rules used, when not APT (short-deck options). */
  rules?: HouseRules;
}

/** Deals that may be redrawn to find a hand that qualifies for the low half. */
const LOW_TRIES = 60;

export const supportsOneHand = (spec: VariantSpec) => spec.family === "board" && !!(spec.high || spec.low);

/** Deals redrawn at most to hit a wanted category (quads come about once in 600 seven-card deals). */
const CATEGORY_TRIES = 1500;

/**
 * Deals a hand; in hi-lo games half the questions ask the low (redealing until the hand has one).
 * `category`: keep redealing until the high hand is that category (or the tries run out), so a
 * drill can ask for full houses and flushes as often as for pairs.
 */
export function dealOneHand(spec: VariantSpec, rng: Rng, rules: HouseRules = APT_HOUSE_RULES, category?: number): HandQuestion {
  const wantLow = !!spec.low && (!spec.high || rng() < 0.5);
  const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const deal = () => {
    const deck = shuffle(deckFor(spec.deck), rng);
    return { board: deck.slice(0, boardCount), hole: deck.slice(boardCount, boardCount + spec.holeCards) };
  };
  const make = (rule: EvalRule, half: HandQuestion["half"], d: { hole: string[]; board: string[] }): HandQuestion | null => {
    const best = bestHandFor(rule, spec, d.hole, d.board, rules);
    return best ? { variant: spec.id, ...d, rule, half, best, rules: rules.id === APT_HOUSE_RULES.id ? undefined : rules } : null;
  };
  if (wantLow) {
    for (let i = 0; i < LOW_TRIES; i++) {
      const q = make(spec.low!, "low", deal());
      if (q) return q;
    }
    if (!spec.high) throw new Error(`No qualifying low found for ${spec.id}`);
  }
  let q = make(spec.high!, "high", deal())!;
  for (let i = 1; category !== undefined && i < CATEGORY_TRIES && (q.best as { category?: number }).category !== category; i++) q = make(spec.high!, "high", deal())!;
  return q;
}

/** Fewest hole cards that make the best hand (hold'em: 0 = the board plays). */
export function holeCardsNeeded(spec: VariantSpec, q: HandQuestion): number {
  if (spec.use === "omaha") return 2;
  const rules = q.rules ?? APT_HOUSE_RULES;
  for (let k = 0; k <= q.hole.length; k++) {
    if (k + q.board.length < 5) continue;
    if (combinations(q.hole, k).some((sub) => {
      const h = bestHandFor(q.rule, spec, sub, q.board, rules);
      return !!h && compareScore(h.score, q.best.score) === 0;
    }))
      return k;
  }
  return q.hole.length;
}
