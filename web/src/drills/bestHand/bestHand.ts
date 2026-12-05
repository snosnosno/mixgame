import { deckFor, shuffle } from "@/poker/core/cards";
import { combinations } from "@/poker/core/combos";
import type { Rng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { bestHandFor, type AnyHand, type EvalRule } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition } from "../types";

/**
 * One player's hand and the board (board games). Used by the best-hand and hand-name drills:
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

/** Deals a hand; in hi-lo games half the questions ask the low (redealing until the hand has one). */
export function dealOneHand(spec: VariantSpec, rng: Rng, rules: HouseRules = APT_HOUSE_RULES): HandQuestion {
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
  return make(spec.high!, "high", deal())!;
}

// ── Best hand: pick the five cards that play ──

export type PickStatus = "open" | "correct" | "wrong";

export interface BestHandAttempt {
  picks: string[];
  status: PickStatus;
}

/** How many cards may come from each place: Omaha exactly 2 + 3, otherwise any five. */
export function pickLimits(spec: VariantSpec, q: HandQuestion): { hole: number; board: number; total: number } {
  return spec.use === "omaha" ? { hole: 2, board: 3, total: 5 } : { hole: Math.min(5, q.hole.length), board: Math.min(5, q.board.length), total: 5 };
}

/** The hand the picked cards make under the question's rule, or null if they are not a legal hand. */
export function evaluatePicks(spec: VariantSpec, q: HandQuestion, picks: readonly string[]): AnyHand | null {
  const hole = picks.filter((c) => q.hole.includes(c));
  const board = picks.filter((c) => q.board.includes(c));
  const limits = pickLimits(spec, q);
  if (picks.length !== 5 || hole.length > limits.hole || board.length > limits.board) return null;
  if (spec.use === "omaha" && (hole.length !== 2 || board.length !== 3)) return null;
  return bestHandFor(q.rule, spec, hole, board, q.rules ?? APT_HOUSE_RULES);
}

/** Right when the five picked cards make a hand as good as the best one (ties between card sets all count). */
export function isBestPick(spec: VariantSpec, q: HandQuestion, picks: readonly string[]): boolean {
  const h = evaluatePicks(spec, q, picks);
  return !!h && compareScore(h.score, q.best.score) === 0;
}

export const startBestHand = (): BestHandAttempt => ({ picks: [], status: "open" });

/** Can this card be added now (limits per place)? */
export function canPick(spec: VariantSpec, q: HandQuestion, a: BestHandAttempt, card: string): boolean {
  if (a.status !== "open" || a.picks.includes(card)) return false;
  const limits = pickLimits(spec, q);
  const fromHole = q.hole.includes(card);
  const used = a.picks.filter((c) => q.hole.includes(c) === fromHole).length;
  return a.picks.length < limits.total && used < (fromHole ? limits.hole : limits.board);
}

/** Tap a card: add or remove it. The fifth card judges the hand. */
export function togglePick(spec: VariantSpec, q: HandQuestion, a: BestHandAttempt, card: string): BestHandAttempt {
  if (a.status !== "open") return a;
  if (a.picks.includes(card)) return { ...a, picks: a.picks.filter((c) => c !== card) };
  if (!canPick(spec, q, a, card)) return a;
  const picks = [...a.picks, card];
  if (picks.length < pickLimits(spec, q).total) return { ...a, picks };
  return { picks, status: isBestPick(spec, q, picks) ? "correct" : "wrong" };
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

export const bestHandDrill: DrillDefinition<HandQuestion> = {
  id: "bestHand",
  supports: (spec) => supportsOneHand(spec) && spec.drills.includes("bestHand"),
  playerRange: () => [1, 1],
  generate: (spec, rng, opts) => dealOneHand(spec, rng, opts.rules),
};
