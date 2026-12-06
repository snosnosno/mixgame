import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { badugiKey, compareKeys, low27Key, lowA5Key } from "@/poker/__oracle__/oracles";
import { rounds } from "@/poker/__oracle__/crossCheck";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { drillFor } from "../registry";
import {
  choicesFor,
  explainLowCompare,
  FOCUS_MIX,
  generateLowCompare,
  judgeLow,
  lowCompareDrill,
  lowComparePoints,
  showsFocus,
  startLowCompare,
  type CompareRule,
  type LowChoice,
  type LowCompareQuestion,
} from "./lowCompare";

const RULE_VARIANT: Record<CompareRule, string> = { "a5-8": "o8", a5: "razz", "27": "27td", badugi: "badugi" };

/** The oracle's answer (independent evaluators, ADR-0004). */
function oracleAnswer(rule: CompareRule, hands: string[][]): LowChoice {
  const key = (h: string[]) => (rule === "27" ? low27Key(h) : rule === "badugi" ? badugiKey(h, false).key : lowA5Key(h, rule === "a5-8"));
  const [a, b] = hands.map(key);
  if (!a && !b) return "none";
  if (!a) return 1;
  if (!b) return 0;
  const c = compareKeys(a, b);
  return c > 0 ? 0 : c < 0 ? 1 : "tie";
}

const q = (rule: CompareRule, a: string[], b: string[]): LowCompareQuestion => ({ variant: RULE_VARIANT[rule], rule, hands: [a, b], focus: "sameTop", answer: judgeLow(rule, [a, b]) });

describe("lowCompareDrill", () => {
  it("is offered by every game that lists it, with that game's low rule", () => {
    const listed = VARIANTS.filter((v) => v.drills.includes("lowCompare"));
    expect(listed.map((v) => v.id).sort()).toEqual(["27sd", "27td", "badacey", "badeucey", "badugi", "bigo", "o8", "plo8", "razz", "stud8"]);
    for (const spec of listed) {
      expect(drillFor(spec, "lowCompare")).toBe(lowCompareDrill);
      expect(generateLowCompare(spec, createRng(spec.id)).rule).toBe(spec.low);
    }
    expect(lowCompareDrill.supports(getVariant("plo"))).toBe(false);
    expect(lowCompareDrill.playerRange(getVariant("o8"))).toEqual([2, 2]);
  });

  it("is reproducible from the seed", () => {
    const spec = getVariant("27td");
    expect(generateLowCompare(spec, createRng("s"))).toEqual(generateLowCompare(spec, createRng("s")));
  });

  it("deals two hands of the right size from one deck, and the answer agrees with the oracle", () => {
    for (const rule of Object.keys(RULE_VARIANT) as CompareRule[]) {
      const spec = getVariant(RULE_VARIANT[rule]);
      for (let i = 0; i < rounds(400); i++) {
        const x = generateLowCompare(spec, createRng(`${rule}:${i}`));
        x.hands.forEach((h) => expect(h).toHaveLength(rule === "badugi" ? 4 : 5));
        const all = x.hands.flat();
        expect(new Set(all).size, all.join(" ")).toBe(all.length);
        expect(x.answer, `${rule} ${x.focus}: ${all.join(" ")}`).toBe(oracleAnswer(rule, x.hands));
        expect(choicesFor(rule)).toContain(x.answer);
      }
    }
  });

  it("builds every focus of every rule nearly always (close, instructive pairs)", () => {
    for (const [rule, mix] of Object.entries(FOCUS_MIX) as [CompareRule, (typeof FOCUS_MIX)[CompareRule]][]) {
      const spec = getVariant(RULE_VARIANT[rule]);
      for (const [focus] of mix) {
        let hits = 0;
        const n = 100;
        for (let i = 0; i < n; i++) {
          const x = generateLowCompare(spec, createRng(`${rule}:${focus}:${i}`), focus);
          if (showsFocus(rule, focus, x.hands)) hits++;
        }
        expect(hits, `${rule} ${focus}`).toBeGreaterThanOrEqual(n * 0.98);
      }
    }
  });

  it("puts the better hand on either side", () => {
    const spec = getVariant("o8");
    const answers = Array.from({ length: 200 }, (_, i) => generateLowCompare(spec, createRng(`side:${i}`)).answer);
    for (const a of [0, 1, "tie", "none"] as const) expect(answers).toContain(a);
  });

  it("scores one point for the right choice", () => {
    const x = q("27", ["7S", "5H", "4D", "3C", "2S"], ["8S", "5D", "4C", "3S", "2H"]);
    expect(lowComparePoints(x, { choice: 0 })).toBe(1);
    expect(lowComparePoints(x, { choice: "tie" })).toBe(0);
    expect(lowComparePoints(x, startLowCompare())).toBe(0);
  });
});

/** Hand-written cases from plan/06-house-rules.md §3. */
describe("low rules (06 §3)", () => {
  it("A-5 8 or better: the wheel is the best low; straights and flushes are ignored", () => {
    expect(judgeLow("a5-8", [["5S", "4S", "3S", "2S", "AS"], ["6H", "4D", "3C", "2H", "AD"]])).toBe(0);
    const ex = explainLowCompare(q("a5-8", ["5S", "4S", "3S", "2S", "AS"], ["6H", "4D", "3C", "2H", "AD"]));
    expect(ex.why).toEqual({ kind: "card", position: 1, winner: "5", loser: "6", paired: false });
    expect(ex.notes).toEqual([{ hand: 0, note: { kind: "straightIgnored", category: 9 } }]);
  });

  it("A-5 8 or better: compare from the top card; a 9 or a pair does not qualify", () => {
    expect(judgeLow("a5-8", [["8S", "6H", "4D", "3C", "2S"], ["8H", "7D", "3S", "2H", "AC"]])).toBe(0);
    expect(explainLowCompare(q("a5-8", ["8S", "6H", "4D", "3C", "2S"], ["8H", "7D", "3S", "2H", "AC"])).why).toEqual({ kind: "card", position: 2, winner: "6", loser: "7", paired: false });
    expect(judgeLow("a5-8", [["9S", "4H", "3D", "2C", "AS"], ["8H", "7D", "6S", "5H", "4C"]])).toBe(1);
    expect(judgeLow("a5-8", [["9S", "4H", "3D", "2C", "AS"], ["6H", "6D", "3S", "2H", "AC"]])).toBe("none");
    expect(explainLowCompare(q("a5-8", ["9S", "4H", "3D", "2C", "AS"], ["6H", "6D", "3S", "2H", "AC"])).why).toEqual({ kind: "none" });
    // Same ranks: suits do not count.
    expect(judgeLow("a5-8", [["7S", "5H", "4D", "3C", "2S"], ["7H", "5D", "4C", "3S", "2H"]])).toBe("tie");
  });

  it("razz: any no-pair hand beats a pair; between pairs the lower pair wins", () => {
    expect(judgeLow("a5", [["KS", "QH", "JD", "10C", "9S"], ["2S", "2H", "4D", "3C", "AS"]])).toBe(0);
    const why = explainLowCompare(q("a5", ["3S", "3H", "4D", "5C", "AS"], ["2D", "2C", "KD", "QC", "JS"])).why;
    expect(why).toEqual({ kind: "card", position: 1, winner: "2", loser: "3", paired: true });
  });

  it("2-7: aces are high, straights and flushes count against you; 7-5-4-3-2 is the best", () => {
    expect(judgeLow("27", [["AS", "5H", "4D", "3C", "2S"], ["KS", "QH", "JD", "9C", "8S"]])).toBe(1);
    expect(judgeLow("27", [["8S", "7H", "6D", "5C", "4S"], ["QS", "JH", "9D", "8C", "7D"]])).toBe(1);
    // A flush is worse than a pair.
    expect(judgeLow("27", [["8H", "6H", "4H", "3H", "2H"], ["2S", "2D", "5C", "4S", "3D"]])).toBe(1);
    expect(judgeLow("27", [["7S", "5H", "4D", "3C", "2S"], ["7H", "6D", "4C", "3S", "2H"]])).toBe(0);
    const ex = explainLowCompare(q("27", ["8H", "6H", "4H", "3H", "2H"], ["2S", "2D", "5C", "4S", "3D"]));
    expect(ex.why).toEqual({ kind: "shape", winner: { kind: "category", category: 2 }, loser: { kind: "category", category: 6 } });
    expect(ex.notes).toEqual([{ hand: 0, note: { kind: "against", category: 6 } }]);
  });

  it("badugi: more cards win; duplicates are ignored; then the highest card", () => {
    expect(judgeLow("badugi", [["KS", "QH", "JD", "10C"], ["AS", "2H", "3D", "4D"]])).toBe(0);
    // 4-3-2-A rainbow is the best hand.
    expect(judgeLow("badugi", [["4S", "3H", "2D", "AC"], ["5S", "3D", "2H", "AS"]])).toBe(0);
    const ex = explainLowCompare(q("badugi", ["8S", "5H", "3D", "3C"], ["8H", "6D", "2S", "KH"]));
    // 8-5-3 beats 8-6-2 on the second card; 3♣ (rank) and K♥ (suit) do not play.
    expect(ex.why).toEqual({ kind: "card", position: 2, winner: "5", loser: "6", paired: false });
    expect(ex.notes.map((n) => n.note)).toEqual([
      { kind: "ignored", cards: ["3C"] },
      { kind: "ignored", cards: ["KH"] },
    ]);
  });
});

/** APT's own ranking lists (theasianpokertour.com/info/poker-rules, re-read 2026-12-06). */
describe("APT example rankings", () => {
  const cards = (s: string) => s.split(" ").map((c) => c.replace(/^T/, "10").toUpperCase());
  const expectOrder = (rule: CompareRule, bestFirst: string[]) => {
    for (let i = 0; i + 1 < bestFirst.length; i++) expect(judgeLow(rule, [cards(bestFirst[i]), cards(bestFirst[i + 1])]), `${bestFirst[i]} > ${bestFirst[i + 1]}`).toBe(0);
  };

  it("2-7 (deucetoseven): #1 best … #12 worst", () => {
    expectOrder("27", [
      "7s 5c 4d 3h 2c",
      "7s 6h 4c 3s 2s",
      "8h 6d 4s 3d 2h",
      "Ts 7d 5d 4c 3h",
      "Kh Js 8d 7d 4h",
      "As 5c 4c 3d 2h", // not a straight: ace high
      "Ad 9h 6c 4c 2s",
      "2h 2d 7d 6c 5s", // pair
      "5h 5c 5s 6d 3h", // three of a kind
      "7s 6s 5c 4h 3d", // a lower straight
      "8d 7s 6s 5c 4h", // a straight
      "Jh 7h 4h 3h 2h", // a flush
    ]);
  });

  it("badugi: #18 best … #1 worst (APT lists worst first)", () => {
    const worstFirst = [
      "Qd Jd 8d 5d",
      "Ks Js 9s 4s",
      "As Ah Ac Ad",
      "Qs Jd Js Jc",
      "Tc Td 9c 9d",
      "9s 8s 7s 6c",
      "3c 2c As Ad",
      "Kc Kd 2d Ah",
      "Qc Qs 2d Ah",
      "Qs Js Tc 9d",
      "Qs Js Tc 6d",
      "Ks Js 8c 6d", // APT prints "[J-T-6-x] (the Qs is ignored)" here, a copy slip: it is J-8-6 (K♠ ignored)
      "4d 3c 2c As",
      "3d 3c 2s Ah",
      "Kc Qd Js Th",
      "8c 7s 2h Ad",
      "8c 5s 4h 2d",
      // APT prints 4♥ 3♣ 2♠ A♣ as "the best badugi", but 3♣ and A♣ share a suit (a 3-card hand): a slip for A♦.
      "4h 3c 2s Ad",
    ];
    expect(judgeLow("badugi", [cards("4h 3c 2s Ac"), cards("Kc Qd Js Th")])).toBe(1);
    expectOrder("badugi", [...worstFirst].reverse());
    // Text example: 6♥ 4♦ 3♠ 2♥ (three-card four) beats 7♥ 5♦ 4♦ 3♠ (three-card seven).
    expect(judgeLow("badugi", [cards("6h 4d 3s 2h"), cards("7h 5d 4d 3s")])).toBe(0);
  });
});
