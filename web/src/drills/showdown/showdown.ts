import { deckFor, shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import { describeRuleHand, type Lang } from "@/poker/eval/describe";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { showdown, type EvalRule, type ShowdownResult, type Side } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * Showdown drill: the board and every hand are face up; the dealer names the winner(s) of each
 * half of the pot in order (high, then low). Split pots need every winner; "no low" must be
 * declared when nobody qualifies (8-or-better), as a dealer would announce it.
 */
export interface ShowdownQuestion {
  variant: string;
  hands: string[][];
  board: string[];
  result: ShowdownResult;
}

export type SideStatus = "open" | "correct" | "wrong";

export interface SideAnswer {
  picks: number[];
  declaredNone: boolean;
  status: SideStatus;
}

export interface ShowdownAttempt {
  /** Index into result.sides of the half being answered; equals sides.length when done. */
  stage: number;
  answers: SideAnswer[];
}

/** Board games only for now: stud and draw tables arrive with their packs (Phase 5–6). */
export const MAX_TABLE_PLAYERS = 6;

export const showdownDrill: DrillDefinition<ShowdownQuestion> = {
  id: "showdown",
  supports: (spec) => spec.family === "board" && spec.drills.includes("showdown"),
  playerRange: (spec) => [2, Math.min(spec.maxPlayers, MAX_TABLE_PLAYERS)],
  generate: (spec, rng, opts) => generateShowdown(spec, rng, opts, opts.rules),
};

export function generateShowdown(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">, rules: HouseRules = APT_HOUSE_RULES): ShowdownQuestion {
  const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const deck = shuffle(deckFor(spec.deck), rng);
  if (players * spec.holeCards + boardCount > deck.length) throw new Error(`Not enough cards for ${players} players`);
  const board = deck.slice(0, boardCount);
  const hands = Array.from({ length: players }, (_, i) => deck.slice(boardCount + i * spec.holeCards, boardCount + (i + 1) * spec.holeCards));
  return { variant: spec.id, hands, board, result: showdown(spec, { hands, board }, rules) };
}

/** Only a qualifier rule can leave a half unawarded. */
export const canHaveNoWinner = (rule: EvalRule) => rule === "a5-8";

export function startAttempt(q: ShowdownQuestion): ShowdownAttempt {
  return { stage: 0, answers: q.result.sides.map(() => ({ picks: [], declaredNone: false, status: "open" })) };
}

export const isDone = (q: ShowdownQuestion, a: ShowdownAttempt) => a.stage >= q.result.sides.length;

const sameSet = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((x) => b.includes(x));

function resolve(a: ShowdownAttempt, answer: SideAnswer): ShowdownAttempt {
  const answers = a.answers.map((x, i) => (i === a.stage ? answer : x));
  return { stage: answer.status === "open" ? a.stage : a.stage + 1, answers };
}

/** Tap a seat for the current half: a wrong seat ends the half; the full winner set completes it. */
export function pickSeat(q: ShowdownQuestion, a: ShowdownAttempt, seat: number): ShowdownAttempt {
  if (isDone(q, a)) return a;
  const side = q.result.sides[a.stage];
  const current = a.answers[a.stage];
  if (current.picks.includes(seat)) return resolve(a, { ...current, picks: current.picks.filter((s) => s !== seat) });
  const picks = [...current.picks, seat];
  if (!side.winners.includes(seat)) return resolve(a, { ...current, picks, status: "wrong" });
  return resolve(a, { ...current, picks, status: sameSet(picks, side.winners) ? "correct" : "open" });
}

/** Announce that nobody qualifies for the current half. */
export function declareNoWinner(q: ShowdownQuestion, a: ShowdownAttempt): ShowdownAttempt {
  if (isDone(q, a)) return a;
  const side = q.result.sides[a.stage];
  return resolve(a, { ...a.answers[a.stage], declaredNone: true, status: side.winners.length === 0 ? "correct" : "wrong" });
}

/** One point per half answered correctly. */
export const points = (a: ShowdownAttempt) => a.answers.filter((x) => x.status === "correct").length;
export const possiblePoints = (q: ShowdownQuestion) => q.result.sides.length;

export interface SideExplanation {
  half: Side["half"];
  rule: EvalRule;
  winners: number[];
  /** Winning hand, e.g. "풀하우스 · K♠ K♥ K♦ 7♣ 7♦"; null when nobody qualifies. */
  best: string | null;
  /** Cards the winning hand uses (to highlight). */
  bestCards: string[];
  /** Each player's best hand for this half, or null if it does not qualify. */
  perPlayer: (string | null)[];
  perPlayerCards: (string[] | null)[];
}

/** Explanation data for the review sheet (the UI decides how to show it). */
export function explainShowdown(q: ShowdownQuestion, lang: Lang): SideExplanation[] {
  return q.result.sides.map((s) => ({
    half: s.half,
    rule: s.rule,
    winners: s.winners,
    best: s.best ? describeRuleHand(s.rule, s.best, lang) : null,
    bestCards: s.best ? [...s.best.cards] : [],
    perPlayer: s.perPlayer.map((h) => (h ? describeRuleHand(s.rule, h, lang) : null)),
    perPlayerCards: s.perPlayer.map((h) => (h ? [...h.cards] : null)),
  }));
}
