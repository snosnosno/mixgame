/**
 * Our evaluators vs. ./oracles.ts — brute-force implementations written separately from the
 * rules (no shared code with src/poker/eval) for the games handranker does not cover.
 */
import { describe, expect, it } from "vitest";
import { deckFor, shuffle } from "../core/cards";
import { createRng } from "../core/rng";
import { evaluateBadugi } from "../eval/badugi";
import { compareScore } from "../eval/score";
import { APT_HOUSE_RULES } from "../rules/houseRules";
import { showdown } from "../showdown";
import { getVariant } from "../variants/registry";
import { deal, expectSameOrder, rounds } from "./crossCheck";
import { badugiKey, bestLowA5, bestShortDeck, compareKeys, low27Key } from "./oracles";

const signOfKeys = (keys: (number[] | null)[]) => (a: number, b: number) => {
  const ka = keys[a];
  const kb = keys[b];
  if (!ka && !kb) return 0;
  if (!ka) return -1;
  if (!kb) return 1;
  return Math.sign(compareKeys(ka, kb));
};

const APT_SHORT = APT_HOUSE_RULES.shortDeck;
const NORMAL_SHORT = { flushBeatsFullHouse: false, tripsBeatStraight: false };

describe("oracle cross-check: independent brute force", () => {
  type Half = "low" | "badugi";
  const cases: [string, string, number, (cards: string[], board: string[]) => number[] | null, (typeof APT_HOUSE_RULES)?, Half?][] = [
    ["shortdeck (APT order)", "shortdeck", 8_000, (c, b) => bestShortDeck([...c, ...b], APT_SHORT).key],
    ["shortdeck (normal order)", "shortdeck", 4_000, (c, b) => bestShortDeck([...c, ...b], NORMAL_SHORT).key, { ...APT_HOUSE_RULES, shortDeck: NORMAL_SHORT }],
    ["badugi", "badugi", 20_000, (c) => badugiKey(c, false).key],
    ["2-7 (wheel included)", "27td", 20_000, (c) => low27Key(c)],
    ["razz", "razz", 6_000, (c) => bestLowA5(c, false)],
    ["stud8 low", "stud8", 6_000, (c) => bestLowA5(c, true)],
    // Split draw games: each half judged on the same five cards.
    ["badeucey 2-7 half", "badeucey", 8_000, (c) => low27Key(c), undefined, "low"],
    ["badeucey badugi half (aces high, best four of five)", "badeucey", 8_000, (c) => badugiKey(c, true).key, undefined, "badugi"],
    ["badacey A-5 half", "badacey", 8_000, (c) => bestLowA5(c, false), undefined, "low"],
    ["badacey badugi half (best four of five)", "badacey", 8_000, (c) => badugiKey(c, false).key, undefined, "badugi"],
  ];
  for (const [label, id, base, key, rules, half] of cases) {
    const n = rounds(base);
    it(`${label} matches on ${n} deals`, () => {
      const spec = getVariant(id);
      for (let i = 0; i < n; i++) {
        const d = deal(id, i);
        const r = showdown(spec, d, rules);
        const side = half ? r.sides.find((x) => x.half === half)! : id === "stud8" ? r.low! : r.sides[0];
        expectSameOrder(d, side, signOfKeys(d.hands.map((c) => key(c, d.board))), label);
      }
    });
  }

  const nBad = rounds(20_000);
  it(`badeucey badugi half (aces high) matches on ${nBad} pairs`, () => {
    for (let i = 0; i < nBad; i++) {
      const deck = shuffle(deckFor("standard"), createRng(`badeucey-${i}`));
      const a = deck.slice(0, 4);
      const b = deck.slice(4, 8);
      const ours = Math.sign(compareScore(evaluateBadugi(a, { aceHigh: true }).score, evaluateBadugi(b, { aceHigh: true }).score));
      const theirs = Math.sign(compareKeys(badugiKey(a, true).key, badugiKey(b, true).key));
      if (ours !== theirs) expect.fail(`badeucey seed=badeucey-${i} [${a.join(" ")}] vs [${b.join(" ")}] ours=${ours} oracle=${theirs}`);
    }
  });
});
