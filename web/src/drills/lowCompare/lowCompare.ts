import { shuffle, SUITS, type Suit } from "@/poker/core/cards";
import { randomInt, type Rng } from "@/poker/core/rng";
import { evaluateBadugi } from "@/poker/eval/badugi";
import { evaluateHigh, HandCategory } from "@/poker/eval/high";
import { evaluateLow27 } from "@/poker/eval/low27";
import { evaluateLowA5 } from "@/poker/eval/lowA5";
import { compareScore } from "@/poker/eval/score";
import { lowDecider, lowHandNotes, type LowAnyHand, type LowDecider, type LowHandNote } from "@/poker/lowNotes";
import type { LowRule, VariantSpec } from "@/poker/variants/spec";
import type { DrillDefinition } from "../types";

/**
 * Low-compare speed drill: two low hands side by side, pick the better low (or a tie, or — in
 * 8-or-better games — that neither qualifies). Each game uses its own low rule: A-5 8-or-better
 * (O8, PLO8, Big O, Stud8), A-5 with pairs (razz), 2-7 (triple / single draw) or badugi.
 *
 * Omaha and stud show only the five cards of each low, already picked: the drill trains reading and
 * ranking lows quickly, while making the low from hole cards and board is the showdown drill's job.
 * The two hands come from one deck (no card twice).
 *
 * Questions are built to be close and instructive (a focus per question), then judged by the
 * evaluators, so the answer never depends on how the hands were built.
 */
export type CompareRule = Exclude<LowRule, "badugiAceHigh">;

export type LowFocus =
  /** Same top card; a later card decides. */
  | "sameTop"
  /** Same top two cards; the fourth or fifth card decides. */
  | "deep"
  /** A-5: one hand is a straight or flush (ignored). 2-7: one hand is a straight (it counts against). */
  | "straight"
  /** 2-7: one hand is a flush, against a higher no-pair hand or a pair. */
  | "flush"
  /** 2-7: one hand has an ace, which is high. */
  | "aceHigh"
  /** A-5 / 2-7: a pair against a no-pair hand with a higher top card. */
  | "pair"
  /** Razz: both hands have one pair. */
  | "bothPair"
  /** 8 or better: only one hand qualifies. */
  | "qualify"
  /** 8 or better: neither hand qualifies. */
  | "none"
  /** Badugi: a high four-card badugi against a low three-card hand. */
  | "count"
  /** Badugi: both hands have a card that does not play. */
  | "dupe"
  /** Same ranks: split. */
  | "tie";

/** Which hand is better: 0 / 1 (the hand's index), a tie, or no low at all (8 or better). */
export type LowChoice = 0 | 1 | "tie" | "none";

export interface LowCompareQuestion {
  variant: string;
  rule: CompareRule;
  hands: [string[], string[]];
  focus: LowFocus;
  answer: LowChoice;
}

export interface LowCompareAnswer {
  choice: LowChoice | null;
}

/** How often each focus comes up, per rule (weights). */
export const FOCUS_MIX: Record<CompareRule, readonly (readonly [LowFocus, number])[]> = {
  "a5-8": [["sameTop", 30], ["deep", 20], ["straight", 10], ["qualify", 20], ["none", 8], ["tie", 12]],
  a5: [["sameTop", 25], ["deep", 20], ["straight", 10], ["pair", 20], ["bothPair", 15], ["tie", 10]],
  "27": [["sameTop", 25], ["deep", 15], ["straight", 15], ["flush", 15], ["aceHigh", 15], ["pair", 5], ["tie", 10]],
  badugi: [["sameTop", 25], ["deep", 15], ["count", 25], ["dupe", 25], ["tie", 10]],
};

export const compareRuleOf = (spec: VariantSpec): CompareRule | null => (spec.low && spec.low !== "badugiAceHigh" ? spec.low : null);

/** Answer buttons for a rule: both hands, a tie, and "no low" where a qualifier exists. */
export const choicesFor = (rule: CompareRule): LowChoice[] => (rule === "a5-8" ? [0, 1, "tie", "none"] : [0, 1, "tie"]);

/** Evaluates one shown hand under the rule (five cards; badugi four). null = no qualifying low. */
export function evaluateShown(rule: CompareRule, cards: readonly string[]): LowAnyHand | null {
  switch (rule) {
    case "a5-8":
      return evaluateLowA5(cards, { qualifier: 8 });
    case "a5":
      return evaluateLowA5(cards, { qualifier: null });
    case "27":
      return evaluateLow27(cards);
    case "badugi":
      return evaluateBadugi(cards);
  }
}

export function judgeLow(rule: CompareRule, hands: readonly (readonly string[])[]): LowChoice {
  const [a, b] = hands.map((h) => evaluateShown(rule, h));
  if (!a && !b) return "none";
  if (!a) return 1;
  if (!b) return 0;
  const c = compareScore(a.score, b.score);
  return c > 0 ? 0 : c < 0 ? 1 : "tie";
}

// ── Building hands ──

/** Value → rank label. A-5 and badugi: A = 1 … K = 13. 2-7: 2 … 14 (A). */
const LABELS: Record<number, string> = { 1: "A", 11: "J", 12: "Q", 13: "K", 14: "A" };
const label = (v: number) => LABELS[v] ?? String(v);

/** n different values from lo..hi, in random order. */
function pickValues(rng: Rng, n: number, lo: number, hi: number, not: readonly number[] = []): number[] {
  const pool = [];
  for (let v = lo; v <= hi; v++) if (!not.includes(v)) pool.push(v);
  return shuffle(pool, rng).slice(0, n);
}

const pick = <T>(rng: Rng, items: readonly T[]): T => items[randomInt(rng, items.length)];

/** Cards for these values, suits at random, never a card already used. `suits` forces suits per card. */
function cardsOf(rng: Rng, values: readonly number[], used: Set<string>, suits?: readonly (Suit | null)[]): string[] | null {
  const out: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const choices = suits?.[i] ? [suits[i]!] : shuffle(SUITS, rng);
    const code = choices.map((s) => `${label(values[i])}${s}`).find((c) => !used.has(c) && !out.includes(c));
    if (!code) return null;
    out.push(code);
  }
  out.forEach((c) => used.add(c));
  return out;
}

const sortDesc = (v: number[]) => [...v].sort((a, b) => b - a);

/** Two value lists for a five-card low rule and a focus. Values: A-5 → 1..13, 2-7 → 2..14. */
type Build = (rng: Rng) => { values: [number[], number[]]; suits?: [(Suit | null)[]?, (Suit | null)[]?] };

const STRAIGHTS_A5 = [[5, 4, 3, 2, 1], [6, 5, 4, 3, 2], [7, 6, 5, 4, 3], [8, 7, 6, 5, 4]];
const STRAIGHTS_27 = [[6, 5, 4, 3, 2], [7, 6, 5, 4, 3], [8, 7, 6, 5, 4], [9, 8, 7, 6, 5]];

function sameTop(rng: Rng, lo: number, topLo: number, topHi: number, keep: number) {
  const head = sortDesc([randomInt(rng, topHi - topLo + 1) + topLo]);
  // Same first `keep` cards: draw them once, then two different tails below the last one.
  while (head.length < keep) head.push(...pickValues(rng, 1, lo, head[head.length - 1] - 1));
  const rest = 5 - keep;
  const floor = head[head.length - 1] - 1;
  return [sortDesc([...head, ...pickValues(rng, rest, lo, floor)]), sortDesc([...head, ...pickValues(rng, rest, lo, floor)])] as [number[], number[]];
}

const unpaired = (rng: Rng, top: number, lo: number) => sortDesc([top, ...pickValues(rng, 4, lo, top - 1)]);

const BUILDERS: Record<"a5-8" | "a5" | "27", Partial<Record<LowFocus, Build>>> = {
  "a5-8": {
    sameTop: (rng) => ({ values: sameTop(rng, 1, 6, 8, 1) }),
    deep: (rng) => ({ values: sameTop(rng, 1, 7, 8, 2) }),
    straight: (rng) => {
      const s = pick(rng, STRAIGHTS_A5);
      const flush = rng() < 0.3 ? pick(rng, SUITS) : null;
      return { values: [s, unpaired(rng, Math.min(8, s[0] + randomInt(rng, 2)), 1)], suits: [s.map(() => flush)] };
    },
    qualify: (rng) => {
      const good = unpaired(rng, 7 + randomInt(rng, 2), 1);
      // Looks low but is not: a 9 on top, or a small pair.
      const bad = rng() < 0.5 ? sortDesc([9, ...pickValues(rng, 4, 1, 7)]) : pairedLow(rng, 1, 7);
      return { values: [good, bad] };
    },
    none: (rng) => ({ values: [sortDesc([9, ...pickValues(rng, 4, 1, 6)]), pairedLow(rng, 1, 7)] }),
    tie: (rng) => {
      const v = unpaired(rng, 6 + randomInt(rng, 3), 1);
      return { values: [v, v] };
    },
  },
  a5: {
    sameTop: (rng) => ({ values: sameTop(rng, 1, 6, 10, 1) }),
    deep: (rng) => ({ values: sameTop(rng, 1, 7, 10, 2) }),
    straight: (rng) => {
      const s = pick(rng, STRAIGHTS_A5);
      const flush = rng() < 0.3 ? pick(rng, SUITS) : null;
      return { values: [s, unpaired(rng, s[0] + randomInt(rng, 3), 1)], suits: [s.map(() => flush)] };
    },
    // Any no-pair hand beats any pair: a high no-pair hand against a small pair.
    pair: (rng) => ({ values: [unpaired(rng, 9 + randomInt(rng, 5), 1), pairedLow(rng, 1, 6)] }),
    bothPair: (rng) => {
      const a = pairedLow(rng, 1, 8);
      const pair = a.find((v, i) => a.indexOf(v) !== i)!;
      // Same pair half the time (the side cards decide), else a different pair.
      const b = rng() < 0.5 ? sortDesc([pair, pair, ...pickValues(rng, 3, 1, 8, [pair])]) : pairedLow(rng, 1, 8);
      return { values: [a, b] };
    },
    tie: (rng) => {
      const v = unpaired(rng, 6 + randomInt(rng, 5), 1);
      return { values: [v, v] };
    },
  },
  "27": {
    sameTop: (rng) => ({ values: sameTop(rng, 2, 7, 10, 1) }),
    deep: (rng) => ({ values: sameTop(rng, 2, 8, 10, 2) }),
    // A straight looks low but counts against the hand: a higher no-pair hand beats it.
    straight: (rng) => {
      const s = pick(rng, STRAIGHTS_27);
      return { values: [s, unpaired(rng, s[0] + 1 + randomInt(rng, 3), 2)] };
    },
    flush: (rng) => {
      const f = unpaired(rng, 7 + randomInt(rng, 3), 2);
      const suit = pick(rng, SUITS);
      const other = rng() < 0.5 ? unpaired(rng, f[0] + 1 + randomInt(rng, 3), 2) : pairedLow(rng, 2, 8);
      return { values: [f, other], suits: [f.map(() => suit)] };
    },
    // A-5-4-3-2 (or any ace) is ace high, worse than a king-high hand.
    aceHigh: (rng) => ({ values: [rng() < 0.5 ? [14, 5, 4, 3, 2] : sortDesc([14, ...pickValues(rng, 4, 2, 7)]), unpaired(rng, 11 + randomInt(rng, 3), 2)] }),
    pair: (rng) => ({ values: [unpaired(rng, 10 + randomInt(rng, 4), 2), pairedLow(rng, 2, 7)] }),
    tie: (rng) => {
      const v = unpaired(rng, 7 + randomInt(rng, 3), 2);
      return { values: [v, v] };
    },
  },
};

/** One pair of a small value with three other different small values, high to low. */
function pairedLow(rng: Rng, lo: number, hi: number): number[] {
  const [p, ...rest] = pickValues(rng, 4, lo, hi);
  return sortDesc([p, p, ...rest]);
}

/** Badugi hands: values and suits per card (a repeated suit or rank makes a card that does not play). */
function buildBadugi(rng: Rng, focus: LowFocus): [{ v: number; s: Suit }[], { v: number; s: Suit }[]] {
  const four = (vals: number[]) => {
    const suits = shuffle(SUITS, rng);
    return vals.map((v, i) => ({ v, s: suits[i] }));
  };
  // A three-card hand: three clean cards plus one that repeats a suit (or a rank) of another.
  const three = (vals: number[], extra: number) => {
    const suits = shuffle(SUITS, rng);
    const cards = vals.map((v, i) => ({ v, s: suits[i] }));
    const twin = cards[randomInt(rng, 3)];
    const sameRank = rng() < 0.3;
    cards.push(sameRank ? { v: twin.v, s: suits[3] } : { v: extra, s: twin.s });
    return cards;
  };
  switch (focus) {
    case "count":
      return [four(unpaired(rng, 9 + randomInt(rng, 5), 1).slice(0, 4)), three(pickValues(rng, 3, 1, 5), randomInt(rng, 6) + 1)];
    case "dupe": {
      const top = 5 + randomInt(rng, 4);
      return [three([top, ...pickValues(rng, 2, 1, top - 1)], randomInt(rng, 13) + 1), three([top + randomInt(rng, 2), ...pickValues(rng, 2, 1, top - 1)], randomInt(rng, 13) + 1)];
    }
    case "deep": {
      const top = 7 + randomInt(rng, 4);
      const second = top - 1 - randomInt(rng, 2);
      return [four([top, second, ...pickValues(rng, 2, 1, second - 1)]), four([top, second, ...pickValues(rng, 2, 1, second - 1)])];
    }
    case "tie": {
      const v = [6 + randomInt(rng, 5), ...pickValues(rng, 3, 1, 5)];
      return [four(v), four(v)];
    }
    default: {
      const top = 6 + randomInt(rng, 6);
      return [four([top, ...pickValues(rng, 3, 1, top - 1)]), four([top, ...pickValues(rng, 3, 1, top - 1)])];
    }
  }
}

/** Does this pair of hands show what the focus is about? (Checked on the evaluated hands.) */
export function showsFocus(rule: CompareRule, focus: LowFocus, hands: readonly (readonly string[])[]): boolean {
  const [a, b] = hands.map((h) => evaluateShown(rule, h));
  const answer = judgeLow(rule, hands);
  if (focus === "none") return answer === "none";
  if (focus === "qualify") return (!a) !== (!b);
  if (!a || !b) return false;
  if (focus === "tie") return answer === "tie";
  if (answer === "tie") return false;
  const d = lowDecider(rule, answer === 0 ? a : b, answer === 0 ? b : a);
  switch (focus) {
    case "sameTop":
      return d.kind === "card" && d.position >= 2 && !d.paired;
    case "deep":
      return d.kind === "card" && d.position >= 3 && !d.paired;
    case "straight":
      if (rule === "27") return d.kind === "shape" && [a, b].some((h) => (h as ReturnType<typeof evaluateLow27>).high.category === HandCategory.Straight);
      return hands.some((h) => [HandCategory.Straight, HandCategory.StraightFlush].includes(evaluateHigh(h).category));
    case "flush":
      return d.kind === "shape" && [a, b].some((h) => (h as ReturnType<typeof evaluateLow27>).high.category === HandCategory.Flush);
    case "aceHigh":
      return d.kind === "card" && d.position === 1 && d.loser === "A";
    case "pair":
      return d.kind === "shape";
    case "bothPair":
      return d.kind === "card" && d.paired;
    case "count":
      return d.kind === "shape" && a.cards.length !== b.cards.length;
    case "dupe":
      return a.cards.length === 3 && b.cards.length === 3;
  }
}

/** Build tries before keeping whatever came out (the answer is always judged, so it stays right). */
export const BUILD_TRIES = 200;

export function generateLowCompare(spec: VariantSpec, rng: Rng, focus?: LowFocus): LowCompareQuestion {
  const rule = compareRuleOf(spec);
  if (!rule) throw new Error(`${spec.id} has no low to compare`);
  const mix = FOCUS_MIX[rule];
  if (!focus) {
    let r = rng() * mix.reduce((s, [, w]) => s + w, 0);
    focus = mix.find(([, w]) => (r -= w) < 0)![0];
  }
  let hands: [string[], string[]] | null = null;
  for (let i = 0; i < BUILD_TRIES; i++) {
    const built = build(rule, focus, rng);
    if (!built) continue;
    hands = built;
    if (showsFocus(rule, focus, hands)) break;
  }
  if (!hands) throw new Error(`Could not deal a ${focus} question for ${rule}`);
  // Either side may hold the better hand.
  if (rng() < 0.5) hands = [hands[1], hands[0]];
  return { variant: spec.id, rule, hands, focus, answer: judgeLow(rule, hands) };
}

function build(rule: CompareRule, focus: LowFocus, rng: Rng): [string[], string[]] | null {
  const used = new Set<string>();
  if (rule === "badugi") {
    const [x, y] = buildBadugi(rng, focus);
    const a = cardsOf(rng, x.map((c) => c.v), used, x.map((c) => c.s));
    const b = a && cardsOf(rng, y.map((c) => c.v), used, y.map((c) => c.s));
    return a && b ? [shuffle(a, rng), shuffle(b, rng)] : null;
  }
  const builder = BUILDERS[rule][focus];
  if (!builder) throw new Error(`No ${focus} questions for ${rule}`);
  const { values, suits } = builder(rng);
  // A range can run out of smaller values (e.g. a low second card): try again.
  if (values.some((v) => v.length !== 5)) return null;
  const a = cardsOf(rng, values[0], used, suits?.[0]);
  const b = a && cardsOf(rng, values[1], used, suits?.[1]);
  return a && b ? [a, b] : null;
}

export const lowCompareDrill: DrillDefinition<LowCompareQuestion> = {
  id: "lowCompare",
  supports: (spec) => compareRuleOf(spec) !== null && spec.drills.includes("lowCompare"),
  // Always two hands, side by side (no player-count choice).
  playerRange: () => [2, 2],
  generate: (spec, rng) => generateLowCompare(spec, rng),
};

export const startLowCompare = (): LowCompareAnswer => ({ choice: null });
export const lowComparePoints = (q: LowCompareQuestion, a: LowCompareAnswer) => (a.choice === q.answer ? 1 : 0);

export interface LowCompareExplanation {
  /** Each hand as it plays, or null when it does not qualify. */
  hands: (LowAnyHand | null)[];
  /** Why the better hand wins (better hand first); for a tie or no low, the kind says so. */
  why: LowDecider;
  notes: { hand: number; note: LowHandNote }[];
}

export function explainLowCompare(q: LowCompareQuestion): LowCompareExplanation {
  const hands = q.hands.map((h) => evaluateShown(q.rule, h));
  const [w, l] = q.answer === 1 ? [hands[1], hands[0]] : [hands[0], hands[1]];
  return {
    hands,
    why: lowDecider(q.rule, w, l),
    notes: q.hands.flatMap((cards, hand) => lowHandNotes(q.rule, cards, hands[hand]).map((note) => ({ hand, note }))),
  };
}
