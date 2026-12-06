import { parseCard, RANK_LABELS } from "./core/cards";
import type { BadugiHand } from "./eval/badugi";
import { evaluateHigh, HandCategory } from "./eval/high";
import type { Low27Hand } from "./eval/low27";
import { lowLabel, type LowHand } from "./eval/lowA5";
import { compareScore } from "./eval/score";
import type { LowRule } from "./variants/spec";
import { tieBreakRanks } from "./showdownNotes";

/**
 * Why one low hand beats another, and what a dealer should notice about a single low hand
 * (06-house-rules §3: A-5, 2-7, badugi). Pure data; the UI words it.
 */
export type LowAnyHand = LowHand | Low27Hand | BadugiHand;

/** The "shape" that is compared before any card: pairs / straight / flush (A-5, 2-7) or the badugi card count. */
export type LowShape = { kind: "category"; category: HandCategory } | { kind: "badugi"; cards: number };

export type LowDecider =
  /** Same cards, suits do not count: split. */
  | { kind: "tie" }
  /** Nobody makes an 8-or-better low. */
  | { kind: "none" }
  /** Only the winner qualifies (8 or better). */
  | { kind: "qualify" }
  /** Different shapes: unpaired beats paired, a straight or flush is bad in 2-7, more badugi cards win. */
  | { kind: "shape"; winner: LowShape; loser: LowShape }
  /**
   * Same shape, decided card by card from the top. `position` is 1-based in comparison order
   * (paired hands compare the pair first, then the side cards). Labels are what the cards read ("7", "A").
   */
  | { kind: "card"; position: number; winner: string; loser: string; paired: boolean };

export function lowShape(rule: LowRule, hand: LowAnyHand): LowShape {
  if (rule === "badugi" || rule === "badugiAceHigh") return { kind: "badugi", cards: hand.cards.length };
  return { kind: "category", category: rule === "27" ? (hand as Low27Hand).high.category : (hand as LowHand).category };
}

/** Card labels in the order the rule compares them (best hands read lowest). */
export function comparedLabels(rule: LowRule, hand: LowAnyHand): string[] {
  switch (rule) {
    case "27":
      return tieBreakRanks(hand.cards).ranks.map((r) => RANK_LABELS[r]);
    case "badugi":
    case "badugiAceHigh":
      return (hand as BadugiHand).values.map(lowLabel);
    default:
      // A-5 score: [-category, -group values …] (pairs first in razz).
      return hand.score.slice(1).map((v) => lowLabel(-v));
  }
}

/** Why `winner` beats (or ties) `loser`. null hands do not qualify. */
export function lowDecider(rule: LowRule, winner: LowAnyHand | null, loser: LowAnyHand | null): LowDecider {
  if (!winner && !loser) return { kind: "none" };
  if (!winner || !loser) return { kind: "qualify" };
  if (compareScore(winner.score, loser.score) === 0) return { kind: "tie" };
  if (winner.score[0] !== loser.score[0]) return { kind: "shape", winner: lowShape(rule, winner), loser: lowShape(rule, loser) };
  const w = comparedLabels(rule, winner);
  const l = comparedLabels(rule, loser);
  const i = w.findIndex((x, k) => x !== l[k]);
  const shape = lowShape(rule, winner);
  const paired = shape.kind === "category" && shape.category !== HandCategory.HighCard && shape.category !== HandCategory.Flush && shape.category !== HandCategory.Straight;
  return { kind: "card", position: i + 1, winner: w[i], loser: l[i], paired };
}

/** Something about one hand that a dealer misreads easily. */
export type LowHandNote =
  /** A-5: this five makes a straight or flush, which does not count (the wheel is the best low). */
  | { kind: "straightIgnored"; category: HandCategory }
  /** 2-7: a straight or flush counts against the hand. */
  | { kind: "against"; category: HandCategory }
  /** 2-7: an ace is always high (A-5-4-3-2 is ace high, not a wheel). */
  | { kind: "aceHigh"; wheel: boolean }
  /** Badugi: cards that pair a rank or repeat a suit do not play. */
  | { kind: "ignored"; cards: string[] };

const STRAIGHT_OR_FLUSH = new Set([HandCategory.Straight, HandCategory.Flush, HandCategory.StraightFlush, HandCategory.RoyalFlush]);

/** Notes for one player's hand under a low rule (`cards` = the hand as dealt; `hand` = what plays, or null). */
export function lowHandNotes(rule: LowRule, cards: readonly string[], hand: LowAnyHand | null): LowHandNote[] {
  if (!hand) return [];
  switch (rule) {
    case "a5":
    case "a5-8": {
      const high = evaluateHigh(hand.cards);
      return STRAIGHT_OR_FLUSH.has(high.category) ? [{ kind: "straightIgnored", category: high.category }] : [];
    }
    case "27": {
      const h = (hand as Low27Hand).high;
      const out: LowHandNote[] = [];
      if (STRAIGHT_OR_FLUSH.has(h.category)) out.push({ kind: "against", category: h.category });
      const ranks = hand.cards.map((c) => parseCard(c).rank);
      if (ranks.includes(12)) out.push({ kind: "aceHigh", wheel: [0, 1, 2, 3, 12].every((r) => ranks.includes(r)) });
      return out;
    }
    case "badugi":
    case "badugiAceHigh": {
      const ignored = cards.filter((c) => !hand.cards.includes(c));
      return ignored.length ? [{ kind: "ignored", cards: ignored }] : [];
    }
  }
}
