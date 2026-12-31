import { createRng, randomInt } from "@/poker/core/rng";
import { parseCard } from "@/poker/core/cards";
import { formatTitle, titleParts, type Lang, type TitleParts } from "@/poker/eval/describe";
import { HandCategory } from "@/poker/eval/high";
import { showdown, type EvalRule } from "@/poker/showdown";
import { live } from "./betting";
import type { DealState } from "./deal";
import type { Side } from "./showdown";

const OFFERED = 4;

/** What the dealer says of a hand; null: nobody has a low. */
export type Called = TitleParts | null;
export interface Reading extends Side {
  rule: EvalRule;
  best: Called;
  /** What each of the players still in has. */
  all: readonly Called[];
}
/** One name for a hand, whatever language it is said in. */
export const nameOf = (c: Called) => (c ? formatTitle(c, "en") : "");
export const calledIn = (c: Called, lang: Lang, none: string) => (c ? formatTitle(c, lang) : none);

/** The best hands on the table, in the order they are read out: the top board first, the high before the low. */
export function readings(s: DealState): Reading[] {
  const { sides } = showdown(s.spec, { hands: live(s.table).map((i) => s.hands[i]), board: s.board, board2: s.board2 });
  return sides.map(({ rule, half, board, best, perPlayer }) => {
    const named = (hand: (typeof perPlayer)[number]) => hand && titleParts(rule, hand);
    const two = sides.filter((x) => x.board === board).length > 1;
    return { rule, best: named(best), all: perPlayer.map(named), ...(two && { half: half === "high" || (half === "low" && s.spec.badugi) ? ("high" as const) : ("low" as const) }), ...(board && { board }) };
  });
}

const C = HandCategory;
/** High hands taken for one another. */
const LIKE: Partial<Record<HandCategory, readonly HandCategory[]>> = {
  [C.HighCard]: [C.OnePair],
  [C.OnePair]: [C.HighCard, C.TwoPair, C.ThreeOfAKind],
  [C.TwoPair]: [C.OnePair, C.FullHouse],
  [C.ThreeOfAKind]: [C.OnePair, C.FullHouse, C.TwoPair],
  [C.Straight]: [C.Flush, C.HighCard],
  [C.Flush]: [C.Straight, C.HighCard],
  [C.FullHouse]: [C.TwoPair, C.ThreeOfAKind],
  [C.FourOfAKind]: [C.FullHouse, C.ThreeOfAKind],
  [C.StraightFlush]: [C.Flush, C.Straight],
  [C.RoyalFlush]: [C.StraightFlush, C.Flush],
};
const TWO: readonly HandCategory[] = [C.TwoPair, C.FullHouse];
const ROW: readonly HandCategory[] = [C.Straight, C.StraightFlush];

/** Names close to the right one: a rank read wrong, two ranks the wrong way round, a hand taken for the next one. `seen`: ranks on the table. */
function near(rule: EvalRule, p: TitleParts, seen: readonly number[]): Called[] {
  switch (p.kind) {
    case "high": {
      const ranks = p.ranks.length > 0 ? p.ranks : [12];
      const high = (category: HandCategory, r: readonly number[]): Called[] => {
        // The second rank is the lower one in two pair; a straight needs five cards below its top (a flush or no pair at least a seven).
        const fits = TWO.includes(category) ? r.length === 2 && r[0] !== r[1] && (category !== C.TwoPair || r[0] > r[1]) : (!ROW.includes(category) || r[0] >= 3) && (category !== C.StraightFlush || r[0] < 12) && ((category !== C.Flush && category !== C.HighCard) || r[0] >= 5);
        return fits ? [{ kind: "high", category, ranks: r.slice(0, TWO.includes(category) ? 2 : 1) }] : [];
      };
      const swaps = ROW.includes(p.category) ? [-1, 1, 2, 3].map((d) => ranks[0] + d).filter((r) => r <= 12) : seen;
      const other = p.category === C.RoyalFlush ? [] : ranks.flatMap((_, i) => swaps.flatMap((r) => high(p.category, ranks.map((v, k) => (k === i ? r : v)))));
      const turned = p.category === C.FullHouse ? high(p.category, [ranks[1], ranks[0]]) : [];
      const taken = (LIKE[p.category] ?? []).flatMap((c) => (TWO.includes(c) && ranks.length < 2 ? seen.flatMap((r) => high(c, [ranks[0], r])) : high(c, ranks)));
      return [...turned, ...taken, ...other];
    }
    case "low": {
      const [a, b] = p.values;
      // The best low of each rule, and an 8 at most where the low has to qualify.
      const [top, second, most] = rule === "27" ? [7, 5, 13] : [5, 4, rule === "a5-8" ? 8 : 13];
      return [[a, b - 1], [a, b + 1], [a - 1, b], [a + 1, b], [a - 1, b - 1], [a + 1, b + 1], [a, b - 2], [a + 2, b]].flatMap(([x, y]): Called[] => (x > y && x >= top && y >= second && x <= most ? [{ kind: "low", values: [x, y] }] : []));
    }
    case "pairedLow":
      return p.values.flatMap((_, i) => [-1, 1, 2, -2].flatMap((d): Called[] => {
        const values = p.values.map((v, k) => (k === i ? v + d : v));
        return values.every((v) => v >= 1 && v <= 13) && new Set(values).size === values.length ? [{ ...p, values }] : [];
      }));
    case "badugi":
      return [[0, -1], [0, 1], [-1, 0], [1, 0], [0, 2], [-1, -1]].flatMap(([n, d]): Called[] => {
        const [cards, top] = [p.cards + n, p.top + d];
        return cards >= 1 && cards <= 4 && top >= cards && top <= (rule === "badugiAceHigh" ? 14 : 13) ? [{ kind: "badugi", cards, top }] : [];
      });
  }
}

/** Lows to be offered when there is none. */
const LOWS: readonly Called[] = [
  { kind: "low", values: [8, 7] },
  { kind: "low", values: [8, 6] },
  { kind: "low", values: [7, 6] },
  { kind: "low", values: [8, 5] },
];

/**
 * What the dealer can call the best hand, in no order that tells anything: the right name, the names of other hands on the table,
 * and likely slips. Always the same for the same hand.
 */
export function readOptions(s: DealState, r: Reading = readings(s)[s.reads]): Called[] {
  const rng = createRng(`${s.seed}:read:${s.reads}`);
  const seen = [...new Set([...s.board, ...s.board2, ...live(s.table).flatMap((i) => s.hands[i])].map((c) => parseCard(c).rank))];
  const pick = (from: readonly Called[], n: number, taken: readonly Called[]): readonly Called[] => {
    const left = from.filter((c, i) => !taken.some((t) => nameOf(t) === nameOf(c)) && from.findIndex((d) => nameOf(d) === nameOf(c)) === i);
    if (n === 0 || left.length === 0) return taken;
    return pick(left, n - 1, [...taken, left[randomInt(rng, left.length)]]);
  };
  const others = pick(r.all.filter((c) => c !== null), 2, [r.best]);
  // A low that has to qualify may not be there at all.
  const none = r.rule === "a5-8" ? pick([null], 1, others) : others;
  let left = [...pick(r.best ? near(r.rule, r.best, seen) : LOWS, OFFERED - none.length, none)];
  const mixed: Called[] = [];
  while (left.length > 0) {
    const i = randomInt(rng, left.length);
    mixed.push(left[i]);
    left = left.filter((_, k) => k !== i);
  }
  return mixed;
}
