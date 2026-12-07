import { combinations } from "@/poker/core/combos";
import { shuffle } from "@/poker/core/cards";
import type { Rng } from "@/poker/core/rng";
import { HandCategory } from "@/poker/eval/high";
import { formatTitle, titleParts, type TitleParts } from "@/poker/eval/describe";
import { compareScore } from "@/poker/eval/score";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { bestHandFor, type AnyHand, type EvalRule } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import { dealOneHand, supportsOneHand, type HandQuestion } from "./oneHand";
import type { DrillDefinition } from "../types";

/**
 * Hand-name drill: see one hand and the board, pick the hand's name out of four
 * (names come from poker/eval/describe.ts). Wrong options are near misses: the same hand one rank
 * off, the category next door, a weaker hand these cards also make, and in Omaha the hand you
 * would read if you forgot the exactly-2-hole-cards rule.
 */
export interface HandNameQuestion extends HandQuestion {
  options: TitleParts[];
  /** Index of the right name in options. */
  answer: number;
  /** Omaha only: the name you get by playing any five cards (a classic misread), when it differs. */
  misread: TitleParts | null;
}

export interface HandNameAnswer {
  choice: number | null;
}

export const OPTION_COUNT = 4;

const key = (p: TitleParts) => formatTitle(p, "en");

/** Is this a hand that can exist with these ranks in this deck and under this rule? */
export function validTitle(p: TitleParts, short: boolean, rule: EvalRule = "standard"): boolean {
  if (p.kind === "high") {
    const min = short ? 4 : 0;
    if (p.ranks.some((r) => r < min || r > 12)) return false;
    const [a, b] = p.ranks;
    switch (p.category) {
      case HandCategory.HighCard:
      case HandCategory.Flush:
        return a >= min + 5;
      case HandCategory.Straight:
        return a >= (short ? 7 : 3);
      case HandCategory.StraightFlush:
        return a >= (short ? 7 : 3) && a <= 11;
      case HandCategory.TwoPair:
        return b !== undefined && a > b;
      case HandCategory.FullHouse:
        return b !== undefined && a !== b;
      default:
        return true;
    }
  }
  if (p.kind === "low") {
    const [top, second] = p.values;
    if (rule === "27") return top > second && second >= 5 && top >= 7 && top <= 14; // 7-5 at best (A = 14)
    // A-5: 5-4 at best; 8-or-better stops at 8, razz goes up to K.
    return top > second && second >= 4 && top >= 5 && top <= (rule === "a5-8" ? 8 : 13);
  }
  return true;
}

/** Near-miss names built by moving one rank or one category. */
export function nearTitles(p: TitleParts): TitleParts[] {
  if (p.kind === "low") {
    const [t, s] = p.values;
    return [
      { kind: "low", values: [t, s + 1] },
      { kind: "low", values: [t, s - 1] },
      { kind: "low", values: [t + 1, s] },
      { kind: "low", values: [t - 1, s] },
      { kind: "low", values: [t + 1, s + 1] },
    ];
  }
  if (p.kind !== "high") return [];
  const out: TitleParts[] = [];
  const [a, b] = p.ranks;
  const c = p.category;
  const high = (category: HandCategory, ranks: number[]): TitleParts => ({ kind: "high", category, ranks });
  if (c === HandCategory.RoyalFlush) return [high(HandCategory.StraightFlush, [11]), high(HandCategory.Flush, [12]), high(HandCategory.Straight, [12])];
  for (const d of [1, -1, 2]) out.push(high(c, b === undefined ? [a + d] : [a + d, b]));
  if (b !== undefined) for (const d of [1, -1]) out.push(high(c, [a, b + d]));
  // Categories next door, named by the same top rank.
  const second = b ?? (a > 0 ? a - 1 : a + 1);
  const twoRank = (cat: HandCategory) => cat === HandCategory.TwoPair || cat === HandCategory.FullHouse;
  for (const cat of [c + 1, c - 1, c + 2]) {
    if (cat < HandCategory.HighCard || cat > HandCategory.StraightFlush) continue;
    out.push(high(cat, twoRank(cat) ? [Math.max(a, second), Math.min(a, second)] : [a]));
  }
  return out;
}

/** Names of other hands these cards make (any five, ignoring the Omaha rule), best first. */
function otherHands(spec: VariantSpec, q: HandQuestion): { parts: TitleParts; hand: AnyHand; legal: boolean }[] {
  const rules = q.rules ?? APT_HOUSE_RULES;
  const out: { parts: TitleParts; hand: AnyHand; legal: boolean }[] = [];
  for (const five of combinations([...q.hole, ...q.board], 5)) {
    const holeUsed = five.filter((c) => q.hole.includes(c));
    const hand = bestHandFor(q.rule, { ...spec, use: "any" }, holeUsed, five.filter((c) => q.board.includes(c)), rules);
    if (!hand) continue;
    out.push({ parts: titleParts(q.rule, hand), hand, legal: spec.use !== "omaha" || holeUsed.length === 2 });
  }
  return out.sort((x, y) => compareScore(y.hand.score, x.hand.score));
}

/**
 * Hold'em-style games (any five cards): how often each hand is asked. Dealt at random, pairs and
 * high cards would be two hands in three; this spreads the questions over the hands that get misnamed.
 */
export const CATEGORY_WEIGHTS: [HandCategory, number][] = [
  [HandCategory.HighCard, 0.05],
  [HandCategory.OnePair, 0.1],
  [HandCategory.TwoPair, 0.2],
  [HandCategory.ThreeOfAKind, 0.12],
  [HandCategory.Straight, 0.16],
  [HandCategory.Flush, 0.14],
  [HandCategory.FullHouse, 0.18],
  [HandCategory.FourOfAKind, 0.05],
];

function pickCategory(rng: Rng): HandCategory {
  let r = rng();
  for (const [c, w] of CATEGORY_WEIGHTS) {
    if (r < w) return c;
    r -= w;
  }
  return HandCategory.TwoPair;
}

export function generateHandName(spec: VariantSpec, rng: Rng, rules = APT_HOUSE_RULES): HandNameQuestion {
  // Omaha already has its own trap (exactly two hole cards); hold'em gets the category spread.
  const target = spec.use === "any" && spec.high ? pickCategory(rng) : undefined;
  const q = dealOneHand(spec, rng, rules, target);
  const right = titleParts(q.rule, q.best);
  const short = spec.deck === "short";
  const seen = new Set([key(right)]);
  const chosen: TitleParts[] = [];
  const take = (p: TitleParts | undefined) => {
    if (!p || chosen.length >= OPTION_COUNT - 1 || seen.has(key(p)) || !validTitle(p, short, q.rule)) return false;
    seen.add(key(p));
    chosen.push(p);
    return true;
  };

  const others = otherHands(spec, q);
  // Omaha misread: the best five ignoring "exactly two hole cards", when it beats the real hand.
  const illegal = spec.use === "omaha" ? others.find((o) => !o.legal && compareScore(o.hand.score, q.best.score) > 0) : undefined;
  const misread = illegal && key(illegal.parts) !== key(right) ? illegal.parts : null;
  take(misread ?? undefined);
  // The closest weaker hand these cards also make.
  take(others.find((o) => o.legal && compareScore(o.hand.score, q.best.score) < 0 && !seen.has(key(o.parts)))?.parts);
  // Same hand, one rank off ("K full of 8" for "K full of 7") before other categories: names a dealer mixes up.
  const near = shuffle(nearTitles(right), rng);
  const sameKind = (p: TitleParts) => p.kind === right.kind && (p.kind !== "high" || right.kind !== "high" || p.category === right.category);
  for (const p of near.filter(sameKind)) take(p);
  for (const p of near) take(p);
  // A low question keeps low options: any other valid "X-Y low" (8-7, 8-6, 7-6 …), closest first.
  if (right.kind === "low") {
    const [t0, s0] = right.values;
    const lows: { p: TitleParts; d: number }[] = [];
    for (let t = 5; t <= 14; t++) for (let s = 2; s < t; s++) lows.push({ p: { kind: "low", values: [t, s] }, d: Math.abs(t - t0) + Math.abs(s - s0) });
    lows.sort((x, y) => x.d - y.d);
    for (const { p } of lows) take(p);
  }
  // Rare fallback (e.g. a royal flush): any other valid category names.
  for (let cat = HandCategory.HighCard; chosen.length < OPTION_COUNT - 1 && cat <= HandCategory.FourOfAKind; cat++) take({ kind: "high", category: cat, ranks: cat === HandCategory.TwoPair || cat === HandCategory.FullHouse ? [12, 11] : [12] });

  const options = shuffle([right, ...chosen], rng);
  return { ...q, options, answer: options.findIndex((p) => key(p) === key(right)), misread };
}

export const handNameDrill: DrillDefinition<HandNameQuestion> = {
  id: "handName",
  supports: (spec) => supportsOneHand(spec) && spec.drills.includes("handName"),
  playerRange: () => [1, 1],
  generate: (spec, rng, opts) => generateHandName(spec, rng, opts.rules),
};

export const startHandName = (): HandNameAnswer => ({ choice: null });
export const handNamePoints = (q: HandNameQuestion, a: HandNameAnswer) => (a.choice === q.answer ? 1 : 0);
