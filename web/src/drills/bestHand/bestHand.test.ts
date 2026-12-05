import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { bestHandFor } from "@/poker/showdown";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { bestHandDrill, canPick, dealOneHand, holeCardsNeeded, isBestPick, startBestHand, togglePick, type HandQuestion } from "./bestHand";

const nlhe = getVariant("nlhe");
const plo = getVariant("plo");
const q = (variant: string, hole: string[], board: string[], half: "high" | "low" = "high"): HandQuestion => {
  const spec = getVariant(variant);
  const rule = half === "high" ? spec.high! : spec.low!;
  return { variant, hole, board, rule, half, best: bestHandFor(rule, spec, hole, board)! };
};

describe("dealOneHand", () => {
  it("is reproducible and deals the variant's cards", () => {
    for (const spec of VARIANTS.filter((v) => bestHandDrill.supports(v))) {
      const a = dealOneHand(spec, createRng(spec.id));
      expect(a).toEqual(dealOneHand(spec, createRng(spec.id)));
      expect(a.hole).toHaveLength(spec.holeCards);
      expect(a.board).toHaveLength(5);
      expect(new Set([...a.hole, ...a.board]).size).toBe(spec.holeCards + 5);
    }
  });
  it("hi-lo games ask both halves, and the low asked always qualifies", () => {
    const halves = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const h = dealOneHand(getVariant("o8"), createRng(`o8:${i}`));
      halves.add(h.half);
      if (h.half === "low") expect(h.best.cards.every((c) => /^(A|[2-8])/.test(c))).toBe(true);
    }
    expect(halves).toEqual(new Set(["high", "low"]));
  });
  it("supports board games; stud waits for its table", () => {
    expect(bestHandDrill.supports(nlhe)).toBe(true);
    expect(bestHandDrill.supports(getVariant("bigo"))).toBe(true);
    expect(bestHandDrill.supports(getVariant("stud"))).toBe(false);
    expect(bestHandDrill.generate(nlhe, createRng(1), { players: 1, rules: APT_HOUSE_RULES }).hole).toHaveLength(2);
  });
});

describe("picking the five cards", () => {
  it("hold'em: the board can play (no hole cards)", () => {
    const b = q("nlhe", ["2C", "3D"], ["AS", "KD", "QC", "JH", "10S"]);
    expect(isBestPick(nlhe, b, b.board)).toBe(true);
    expect(holeCardsNeeded(nlhe, b)).toBe(0);
  });

  it("hold'em: any tie between card sets counts (same ranks, different suits)", () => {
    // Pair of aces with K-Q-J kickers: either ace from the hand... only one ace, but the 9s on the board differ only by suit.
    const b = q("nlhe", ["AH", "KC"], ["AS", "QD", "JC", "4H", "3S"]);
    expect(isBestPick(nlhe, b, ["AH", "KC", "AS", "QD", "JC"])).toBe(true);
    expect(isBestPick(nlhe, b, ["AH", "KC", "AS", "QD", "4H"])).toBe(false);
    expect(holeCardsNeeded(nlhe, b)).toBe(2);
  });

  it("Omaha: four of a suit on board is no flush with one suited hole card", () => {
    const o = q("plo", ["AS", "KD", "QC", "2H"], ["9S", "7S", "5S", "3S", "JD"]);
    // The board flush plus the ace of spades uses 1 hole + 4 board: not allowed.
    expect(isBestPick(plo, o, ["AS", "9S", "7S", "5S", "3S"])).toBe(false);
    expect(o.best.cards).not.toContain("3S");
    expect(isBestPick(plo, o, o.best.cards)).toBe(true);
  });

  it("Omaha limits: at most 2 hole and 3 board cards can be picked", () => {
    const o = q("plo", ["AS", "KD", "QC", "2H"], ["9S", "7S", "5S", "3S", "JD"]);
    let a = startBestHand();
    a = togglePick(plo, o, a, "AS");
    a = togglePick(plo, o, a, "KD");
    expect(canPick(plo, o, a, "QC")).toBe(false);
    a = togglePick(plo, o, a, "QC");
    expect(a.picks).toEqual(["AS", "KD"]);
    // Taking one back frees the slot.
    a = togglePick(plo, o, a, "KD");
    expect(canPick(plo, o, a, "QC")).toBe(true);
  });

  it("the fifth card judges the pick", () => {
    const o = q("nlhe", ["AH", "KC"], ["AS", "QD", "JC", "4H", "3S"]);
    let a = startBestHand();
    for (const c of ["AH", "KC", "AS", "QD"]) a = togglePick(nlhe, o, a, c);
    expect(a.status).toBe("open");
    a = togglePick(nlhe, o, a, "JC");
    expect(a.status).toBe("correct");
    expect(togglePick(nlhe, o, a, "JC")).toBe(a); // finished: no more changes
    let w = startBestHand();
    for (const c of ["AH", "KC", "AS", "QD", "3S"]) w = togglePick(nlhe, o, w, c);
    expect(w.status).toBe("wrong");
  });

  it("O8 low: the 2 + 3 rule applies to the low too", () => {
    const o8 = getVariant("o8");
    const lo = q("o8", ["AS", "2D", "KC", "KD"], ["3H", "4C", "8S", "QD", "JC"], "low");
    expect(isBestPick(o8, lo, ["AS", "2D", "3H", "4C", "8S"])).toBe(true);
    expect(isBestPick(o8, lo, ["AS", "2D", "3H", "4C", "QD"])).toBe(false);
  });

  it("random deals: the engine's best cards are always a correct pick", () => {
    for (const id of ["nlhe", "shortdeck", "plo", "o8", "plo6", "bigo"]) {
      const spec = getVariant(id);
      for (let i = 0; i < 80; i++) {
        const h = dealOneHand(spec, createRng(`${id}:${i}`));
        expect(isBestPick(spec, h, h.best.cards)).toBe(true);
        let a = startBestHand();
        for (const c of h.best.cards) a = togglePick(spec, h, a, c);
        expect(a.status).toBe("correct");
        // Nothing else these cards make is better.
        expect(compareScore(h.best.score, bestHandFor(h.rule, spec, h.hole, h.board)!.score)).toBe(0);
      }
    }
  });
});
