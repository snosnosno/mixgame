import { ACE, FIVE, NINE, deckFor, shuffle } from "@/poker/core/cards";

const KING = ACE - 1;
import type { Rng } from "@/poker/core/rng";
import { highName, type Lang } from "@/poker/eval/describe";
import { HandCategory, type HighHand } from "@/poker/eval/high";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { bestHandFor } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition } from "../types";

/**
 * Hand-name drill: one player's hole cards and the board; choose the name of their best high hand
 * from four. Wrong choices come from the usual mistakes first: the board alone, Omaha read as
 * "any five", a neighbouring category, a straight one card off.
 */
export interface HandNameOption {
  category: HandCategory;
  /** Top card of a straight / straight flush, else -1. */
  straightHigh: number;
}

export interface HandNameQuestion {
  variant: string;
  hole: string[];
  board: string[];
  best: HighHand;
  rules?: HouseRules;
  options: HandNameOption[];
  /** Index of the right option. */
  answer: number;
}

export interface HandNameAttempt {
  choice: number | null;
  status: "open" | "correct" | "wrong";
}

export const OPTION_COUNT = 4;

const isStraight = (c: HandCategory) => c === HandCategory.Straight || c === HandCategory.StraightFlush;
const option = (h: Pick<HighHand, "category" | "straightHigh">): HandNameOption => ({ category: h.category, straightHigh: isStraight(h.category) ? h.straightHigh : -1 });
const key = (o: HandNameOption) => `${o.category}:${o.straightHigh}`;

export const handNameDrill: DrillDefinition<HandNameQuestion> = {
  id: "handName",
  // Board games with a high hand for now; stud, draw and lowball names come with their packs.
  supports: (spec) => spec.family === "board" && spec.high !== null && spec.drills.includes("handName"),
  playerRange: () => [1, 1],
  generate: (spec, rng, opts) => generateHandName(spec, rng, opts.rules),
};

export function generateHandName(spec: VariantSpec, rng: Rng, rules: HouseRules = APT_HOUSE_RULES): HandNameQuestion {
  const rule = spec.high ?? "standard";
  const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
  const deck = shuffle(deckFor(spec.deck), rng);
  const board = deck.slice(0, boardCount);
  const hole = deck.slice(boardCount, boardCount + spec.holeCards);
  const best = bestHandFor(rule, spec, hole, board, rules) as HighHand;

  const right = option(best);
  const seen = new Set([key(right)]);
  const wrong: HandNameOption[] = [];
  const add = (o: HandNameOption) => {
    if (wrong.length < OPTION_COUNT - 1 && !seen.has(key(o))) {
      seen.add(key(o));
      wrong.push(o);
    }
  };
  // Typical misreads first.
  const boardOnly = bestHandFor(rule, { ...spec, use: "any" }, [], board, rules) as HighHand;
  if (spec.use === "omaha") add(option(bestHandFor(rule, { ...spec, use: "any" }, hole, board, rules) as HighHand));
  add(option(boardOnly));
  const lowTop = spec.deck === "short" ? NINE : FIVE;
  // An ace-high straight flush is called a royal flush, so straight-flush options stop at king.
  const top = (t: number, category: HandCategory = right.category) => Math.min(category === HandCategory.StraightFlush ? KING : ACE, Math.max(lowTop, t));
  if (isStraight(right.category)) {
    add({ ...right, straightHigh: top(right.straightHigh + 1) });
    add({ ...right, straightHigh: top(right.straightHigh - 1) });
  }
  // Neighbouring categories, then any others, in rng order.
  const near = [right.category + 1, right.category - 1].filter((c) => c >= HandCategory.HighCard && c <= HandCategory.StraightFlush);
  const rest = shuffle(
    Array.from({ length: 9 }, (_, i) => i + 1).filter((c) => !near.includes(c)),
    rng,
  );
  for (const c of [...shuffle(near, rng), ...rest]) {
    add({ category: c, straightHigh: isStraight(c) ? top(right.straightHigh >= 0 ? right.straightHigh : lowTop + Math.floor(rng() * (ACE - lowTop + 1)), c) : -1 });
  }

  const options = shuffle([right, ...wrong], rng);
  return { variant: spec.id, hole, board, best, rules, options, answer: options.findIndex((o) => key(o) === key(right)) };
}

export const startAttempt = (): HandNameAttempt => ({ choice: null, status: "open" });
export const isDone = (_q: HandNameQuestion, a: HandNameAttempt) => a.status !== "open";

export function chooseName(q: HandNameQuestion, a: HandNameAttempt, choice: number): HandNameAttempt {
  if (isDone(q, a) || choice < 0 || choice >= q.options.length) return a;
  return { choice, status: choice === q.answer ? "correct" : "wrong" };
}

export const points = (a: HandNameAttempt) => (a.status === "correct" ? 1 : 0);
export const possiblePoints = () => 1;

export const optionLabel = (o: HandNameOption, lang: Lang) => highName(o, lang);
