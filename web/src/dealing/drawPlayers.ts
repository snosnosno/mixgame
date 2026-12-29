import { deckFor, parseCard } from "@/poker/core/cards";
import { createRng, type Rng } from "@/poker/core/rng";
import { evaluateBadugi } from "@/poker/eval/badugi";
import { HandCategory } from "@/poker/eval/high";
import { evaluateLow27 } from "@/poker/eval/low27";
import { compareScore, type Score } from "@/poker/eval/score";
import type { NLAction } from "@/poker/betting/noLimit";
import { bestHandFor } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import type { DealState } from "./deal";
import { rulesOf } from "./showdown";
import { decideLimit, drawn, type Limits } from "./studPlayers";

/**
 * What draw players do. They see their own cards only: neither the hands nor what the others threw in.
 * Before the first draw strength is the share of random hands that turn out worse, later the share of a pot
 * they would win against a random hand drawn to the end, 0 to 1. The numbers were set by dealing hundreds of hands.
 */
const BEFORE: Limits = { raise: 0.76, raiseOften: 0.7, call: 0.46, price: 0.2 };
const AFTER: Limits = { raise: 0.6, raiseOften: 0.75, call: 0.34, price: 0.6 };
/** Cards up to an eight are worth keeping. */
const GOOD = 8;
/** The worst hand to stand pat with: by the draws still to come after this one. */
const PAT = [10, 9, 8] as const;
const PAT_BADUGI = [13, 11, 10] as const;
/** One draw only, and a jack will do. */
const PAT_SINGLE = 11;

const ACE = 14;
/** Which cards a player keeps when `left` more draws come after this one. */
export function keep(spec: VariantSpec, hand: readonly string[], left: number): string[] {
  // Aces are high in deuce to seven.
  const value = (c: string) => {
    const v = parseCard(c).rank + 2;
    return v === ACE && spec.low !== "27" ? 1 : v;
  };
  const sorted = [...hand].sort((a, b) => value(a) - value(b));
  const ranks = sorted.filter((c, i) => i === 0 || value(c) !== value(sorted[i - 1]));
  const highest = value(sorted[sorted.length - 1]);
  if (spec.low === "badugi") {
    if (evaluateBadugi(hand).cards.length === spec.holeCards && highest <= PAT_BADUGI[left]) return [...hand];
    const good = hand.filter((c) => value(c) <= GOOD);
    return good.length > 0 ? evaluateBadugi(good).cards : [sorted[0]];
  }
  const straight = spec.low === "27" && ranks.length === hand.length && evaluateLow27(hand).high.category !== HandCategory.HighCard;
  const good = ranks.filter((c) => value(c) <= GOOD);
  if (spec.badugi) {
    const suits = good.length > 0 ? evaluateBadugi(good, { aceHigh: spec.badugi === "badugiAceHigh" }).cards : [sorted[0]];
    // One more low card is worth it only when little is missing for the other half.
    const all = good.length >= 4 && suits.length >= 3 ? good : suits;
    return all.length === hand.length && straight ? suits : all;
  }
  if (ranks.length === hand.length && !straight && highest <= (spec.draws === 1 ? PAT_SINGLE : PAT[left])) return [...hand];
  // Five low cards that make a straight or a flush: the highest goes.
  return good.length === 0 ? [sorted[0]] : good.length === hand.length ? good.slice(0, -1) : good;
}

/** What a seat throws in on the draw it is asked for now, in the order of its hand. */
export function throws(s: DealState, seat: number): string[] {
  const kept = keep(s.spec, s.hands[seat], s.spec.draws! - s.draw!.round);
  return s.hands[seat].filter((c) => !kept.includes(c));
}

type Scores = readonly Score[];
/** The hand drawn to the end, `left` draws from now. */
function final(spec: VariantSpec, hand: readonly string[], left: number, rng: Rng): Scores {
  const cards = drawn(deckFor(spec.deck).filter((c) => !hand.includes(c)), left * spec.holeCards, rng);
  let now = [...hand];
  for (let k = left - 1; k >= 0; k--) {
    const kept = keep(spec, now, k);
    now = [...kept, ...cards.splice(0, spec.holeCards - kept.length)];
  }
  const { high, low } = rulesOf(spec);
  return [high, low].flatMap((rule) => (rule ? [bestHandFor(rule, spec, now)!.score] : []));
}
const share = (mine: Scores, other: Scores) => mine.reduce((n, a, i) => n + (Math.sign(compareScore(a, other[i])) + 1) / 2, 0) / mine.length;

const SAMPLES = 16;
interface Field {
  /** Random hands drawn to the end. */
  ends: Scores[];
  /** How much random hands win against them, before the first draw. */
  starts: number[];
}
const fields = new Map<string, Field>();
const winsOf = (spec: VariantSpec, hand: readonly string[], left: number, ends: readonly Scores[], rng: Rng) =>
  Array.from({ length: SAMPLES }, () => final(spec, hand, left, rng)).reduce((n, mine) => n + ends.reduce((m, other) => m + share(mine, other), 0) / ends.length, 0) / SAMPLES;
function fieldOf(spec: VariantSpec): Field {
  let field = fields.get(spec.id);
  if (!field) {
    const rng = createRng(`field:${spec.id}`);
    const random = () => drawn(deckFor(spec.deck), spec.holeCards, rng);
    const ends = Array.from({ length: 48 }, () => final(spec, random(), spec.draws!, rng));
    field = { ends, starts: Array.from({ length: 100 }, () => winsOf(spec, random(), spec.draws!, ends, rng)) };
    fields.set(spec.id, field);
  }
  return field;
}

/** Kept with the hand it is for, which is a new array after every draw. */
const known = new WeakMap<readonly string[], number>();
export function drawStrength(s: DealState, seat: number): number {
  const hand = s.hands[seat];
  const before = known.get(hand);
  if (before !== undefined) return before;
  const { round } = s.draw!;
  const { ends, starts } = fieldOf(s.spec);
  const won = winsOf(s.spec, hand, s.spec.draws! - round, ends, createRng(`${s.seed}:draw:${round}:${seat}`));
  const strength = round > 0 ? won : starts.filter((n) => n < won).length / starts.length;
  known.set(hand, strength);
  return strength;
}

/** The limit games. Deuce to seven single draw is no limit: players.ts. */
export const decideDraw = (s: DealState, seat: number): NLAction => decideLimit(s, seat, drawStrength(s, seat), s.draw!.round === 0 ? BEFORE : AFTER);
