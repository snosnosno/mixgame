import { describe, expect, it } from "vitest";
import { LEARN_ARTICLES, learnArticle } from "./learn";
import { drillRoutes } from "@/drills/registry";
import { omahaHands } from "@/poker/core/combos";
import { evaluateHigh } from "@/poker/eval/high";
import { compareLow, evaluateLowA5 } from "@/poker/eval/lowA5";
import { evaluateLow27 } from "@/poker/eval/low27";
import { evaluateBadugi } from "@/poker/eval/badugi";
import { best, compareScore } from "@/poker/eval/score";
import { potLimit } from "@/poker/betting/potLimit";
import { afterRaise, minRaiseTo, postflopRound, preflopRound, raiseEffect } from "@/poker/betting/noLimit";
import { buildPots } from "@/poker/betting/sidePots";
import { splitSides } from "@/poker/betting/payout";
import { capAmount } from "@/poker/betting/fixedLimit";
import { firstToAct } from "@/poker/stud";

/** All the Korean text of an article, to check the numbers it states. */
const text = (slug: string) => {
  const a = learnArticle(slug)!;
  return [a.title.ko, a.summary.ko, ...a.sections.ko.flatMap((s) => [s.title, ...s.points])].join("\n");
};

describe("rule guides: structure", () => {
  it("has ten articles with unique slugs, both languages in step, and practice links that exist", () => {
    expect(LEARN_ARTICLES).toHaveLength(10);
    expect(new Set(LEARN_ARTICLES.map((a) => a.slug)).size).toBe(10);
    const pages = new Set([...drillRoutes().map((r) => `/games/${r.variant}/${r.drill}/`), "/tools/pot-calculator/", "/tools/side-pot-calculator/"]);
    for (const a of LEARN_ARTICLES) {
      expect(a.slug).toMatch(/^[a-z0-9-]+$/);
      expect(a.sections.en.map((s) => s.points.length)).toEqual(a.sections.ko.map((s) => s.points.length));
      expect(a.summary.ko.length).toBeLessThanOrEqual(160);
      expect(a.practice.length).toBeGreaterThan(0);
      for (const p of a.practice) expect(pages, `${a.slug} → ${p.href}`).toContain(p.href);
    }
  });
});

// Every worked example in the guides, recomputed by the engine the drills grade with.
describe("rule guides: worked examples match the engine", () => {
  it("plo-showdown: four spades on the board and one in hand is not a flush", () => {
    const hand = best(omahaHands(["QS", "QH", "JD", "10C"], ["AS", "9S", "6S", "3S", "KD"]).map((cards) => evaluateHigh(cards)))!;
    expect(hand.category).not.toBe("Flush");
    expect(text("plo-showdown")).toContain("A♠ 9♠ 6♠ 3♠ K♦");
  });

  it("pot-limit-raise: 700, 2,400, 2,500 and 8,500", () => {
    expect(potLimit(300, 200)).toBe(700); // blinds 100 + 200, call 200
    expect(potLimit(100 + 200 + 700, 700)).toBe(2400);
    expect(potLimit(1000 + 500, 500)).toBe(2500);
    expect(potLimit(1000 + 2500, 2500)).toBe(8500); // A's own 500 is not counted
    for (const n of ["700", "2,400", "2,500", "8,500", "6,000"]) expect(text("pot-limit-raise")).toContain(n);
  });

  it("side-pot: C gets 2,000 back, main 3,500 for A·B·C, side 4,000 for B·C", () => {
    const r = buildPots([{ amount: 1000 }, { amount: 3000 }, { amount: 5000 }, { amount: 500, folded: true }]);
    expect(r.returned).toEqual({ seat: 2, amount: 2000 });
    expect(r.pots.map((p) => [p.amount, p.eligible])).toEqual([
      [3500, [0, 1, 2]],
      [4000, [1, 2]],
    ]);
    for (const n of ["2,000", "3,500", "4,000"]) expect(text("side-pot")).toContain(n);
  });

  it("odd-chip: 1,100 in 100s split two ways is 600 to the winner closer to the button's left", () => {
    expect(splitSides([{ half: "high", winners: [1, 2] }], 3, 1100, 100).amounts).toEqual([0, 600, 500]);
    expect(text("odd-chip")).toContain("600과 500");
  });

  it("stud-bring-in: 2♣ brings it in over 2♥; razz: K♠ over K♣, the ace being low", () => {
    expect(firstToAct([["5D"], ["2H"], ["2C"], ["AS"]], "high").seat).toBe(2);
    expect(firstToAct([["KC"], ["KS"], ["AH"]], "low").seat).toBe(1);
  });

  it("hi-lo-split: 1,200 with a quartered low is 900 and 300; 7-5-4-3-2 beats 8-4-3-2-A", () => {
    const s = splitSides(
      [
        { half: "high", winners: [0] },
        { half: "low", winners: [0, 1] },
      ],
      3,
      1200,
      100,
    );
    expect(s.amounts).toEqual([900, 300, 0]);
    expect(s.quartered).toBe(true);
    const low = (cards: string[]) => evaluateLowA5(cards, { qualifier: 8 });
    expect(compareLow(low(["7S", "5H", "4D", "3C", "2S"]), low(["8S", "4H", "3D", "2C", "AS"]))).toBeLessThan(0); // negative = the first is the better low
    for (const n of ["900", "300", "1,200"]) expect(text("hi-lo-split")).toContain(n);
  });

  it("nl-min-raise: 800 after a raise to 500; 2,000 after a 1,000 bet; a 1,400 all-in is short and leaves 2,400", () => {
    expect(minRaiseTo(afterRaise(preflopRound(200), 500))).toBe(800);
    const bet = afterRaise(postflopRound(200), 1000);
    expect(minRaiseTo(bet)).toBe(2000);
    expect(raiseEffect(bet, 1400)).toBe("short");
    expect(minRaiseTo({ ...bet, currentBet: 1400 })).toBe(2400); // a short all-in keeps the last full raise
    for (const n of ["800", "2,000", "1,400", "2,400"]) expect(text("nl-min-raise")).toContain(n);
  });

  it("lowball-ranking: 7-6-5-4-3 wins at A-5, 8-5-4-3-2 wins at 2-7; a four-card badugi beats three cards", () => {
    const eight = ["8S", "5H", "4D", "3C", "2S"];
    const seven = ["7S", "6H", "5D", "4C", "3S"];
    expect(compareLow(evaluateLowA5(seven, { qualifier: null }), evaluateLowA5(eight, { qualifier: null }))).toBeLessThan(0);
    expect(compareScore(evaluateLow27(eight).score, evaluateLow27(seven).score)).toBeGreaterThan(0);
    expect(compareScore(evaluateBadugi(["KS", "QH", "JD", "10C"]).score, evaluateBadugi(["3S", "2H", "AD", "AC"]).score)).toBeGreaterThan(0);
    expect(evaluateBadugi(["4S", "3H", "2D", "AC"]).cards).toHaveLength(4);
  });

  it("limit-betting: at 200/400 the caps are 1,000 and 2,000", () => {
    expect(capAmount(200)).toBe(1000);
    expect(capAmount(400)).toBe(2000);
    for (const n of ["1,000", "2,000"]) expect(text("limit-betting")).toContain(n);
  });
});
