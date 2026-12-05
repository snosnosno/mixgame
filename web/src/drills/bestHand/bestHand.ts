import { deckFor, shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import { describeHigh, type Lang } from "@/poker/eval/describe";
import type { HighHand } from "@/poker/eval/high";
import { compareScore } from "@/poker/eval/score";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { bestHandFor, playableHands } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition } from "../types";

/**
 * Best-hand drill: one player's hole cards and the full board; tap the five cards that make the
 * best high hand. Omaha games must use exactly 2 hole + 3 board cards. Any five cards making a
 * hand of the same value are accepted (e.g. either of two equal kickers).
 */
export interface BestHandQuestion {
  variant: string;
  hole: string[];
  board: string[];
  best: HighHand;
  /** Rules the hand was valued under (short-deck ranking); absent = APT. */
  rules?: HouseRules;
}

export interface BestHandAttempt {
  picks: string[];
  status: "open" | "correct" | "wrong";
}

export const HAND_SIZE = 5;
export const OMAHA_HOLE = 2;
export const OMAHA_BOARD = 3;

const highRule = (spec: VariantSpec) => spec.high ?? "standard";

export const bestHandDrill: DrillDefinition<BestHandQuestion> = {
  id: "bestHand",
  // Board games with a high hand; stud arrives with its table (Phase 5).
  supports: (spec) => spec.family === "board" && spec.high !== null && spec.drills.includes("bestHand"),
  playerRange: () => [1, 1],
  generate: (spec, rng, opts) => generateBestHand(spec, rng, opts.rules),
};

export function generateBestHand(spec: VariantSpec, rng: Rng, rules: HouseRules = APT_HOUSE_RULES): BestHandQuestion {
  const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const deck = shuffle(deckFor(spec.deck), rng);
  const board = deck.slice(0, boardCount);
  const hole = deck.slice(boardCount, boardCount + spec.holeCards);
  const best = bestHandFor(highRule(spec), spec, hole, board, rules) as HighHand;
  return { variant: spec.id, hole, board, best, rules };
}

export const startAttempt = (): BestHandAttempt => ({ picks: [], status: "open" });
export const isDone = (_q: BestHandQuestion, a: BestHandAttempt) => a.status !== "open";

/** How many hole / board cards are picked (Omaha shows "2 + 3"). */
export function pickCounts(q: BestHandQuestion, picks: readonly string[]) {
  const hole = picks.filter((c) => q.hole.includes(c)).length;
  return { hole, board: picks.length - hole };
}

/** Can `card` be added to the picks? Five at most; Omaha at most 2 hole and 3 board cards. */
export function canPick(spec: VariantSpec, q: BestHandQuestion, picks: readonly string[], card: string): boolean {
  if (picks.includes(card) || picks.length >= HAND_SIZE) return false;
  if (spec.use !== "omaha") return true;
  const { hole, board } = pickCounts(q, picks);
  return q.hole.includes(card) ? hole < OMAHA_HOLE : board < OMAHA_BOARD;
}

/** Tap a card: picks it if allowed, or takes it back. */
export function togglePick(spec: VariantSpec, q: BestHandQuestion, a: BestHandAttempt, card: string): BestHandAttempt {
  if (isDone(q, a)) return a;
  if (a.picks.includes(card)) return { ...a, picks: a.picks.filter((c) => c !== card) };
  return canPick(spec, q, a.picks, card) ? { ...a, picks: [...a.picks, card] } : a;
}

/** The hand the picked five cards make, or null if they are not a legal hand for this game. */
export function pickedHand(spec: VariantSpec, q: BestHandQuestion, picks: readonly string[]): HighHand | null {
  if (picks.length !== HAND_SIZE) return null;
  const hole = picks.filter((c) => q.hole.includes(c));
  const board = picks.filter((c) => q.board.includes(c));
  if (hole.length + board.length !== HAND_SIZE) return null;
  if (spec.use === "omaha" && hole.length !== OMAHA_HOLE) return null;
  // Exactly these five: as "any five" of the picks (Omaha 2 + 3 gives one combination too).
  return bestHandFor(highRule(spec), { ...spec, use: "any" }, [...hole, ...board], [], q.rules ?? APT_HOUSE_RULES) as HighHand;
}

/** Submit five cards: correct when they make a hand as good as the best one. */
export function submitBestHand(spec: VariantSpec, q: BestHandQuestion, a: BestHandAttempt): BestHandAttempt {
  if (isDone(q, a) || a.picks.length !== HAND_SIZE) return a;
  const hand = pickedHand(spec, q, a.picks);
  return { ...a, status: hand && compareScore(hand.score, q.best.score) === 0 ? "correct" : "wrong" };
}

/** Every card that appears in some hand worth as much as the best (equal kickers, either nine…). */
export function bestCardsAnyWay(spec: VariantSpec, q: BestHandQuestion): Set<string> {
  const rules = q.rules ?? APT_HOUSE_RULES;
  const rule = highRule(spec);
  const out = new Set<string>();
  for (const five of playableHands(spec, q.hole, q.board)) {
    const h = bestHandFor(rule, { ...spec, use: "any" }, five, [], rules);
    if (h && compareScore(h.score, q.best.score) === 0) five.forEach((c) => out.add(c));
  }
  return out;
}

export const points = (a: BestHandAttempt) => (a.status === "correct" ? 1 : 0);
export const possiblePoints = () => 1;

export interface BestHandExplanation {
  best: string;
  bestCards: string[];
  /** What the player's five cards make (null if not a legal hand), when they were wrong. */
  picked: string | null;
}

export function explainBestHand(spec: VariantSpec, q: BestHandQuestion, a: BestHandAttempt, lang: Lang): BestHandExplanation {
  const mine = a.status === "wrong" ? pickedHand(spec, q, a.picks) : null;
  return { best: describeHigh(q.best, lang), bestCards: [...q.best.cards], picked: mine ? describeHigh(mine, lang) : null };
}
