import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { compareScore } from "@/poker/eval/score";
import { bestHandFor } from "@/poker/showdown";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { dealOneHand, holeCardsNeeded, supportsOneHand, type HandQuestion } from "./oneHand";

const nlhe = getVariant("nlhe");
const q = (variant: string, hole: string[], board: string[], half: "high" | "low" = "high"): HandQuestion => {
  const spec = getVariant(variant);
  const rule = half === "high" ? spec.high! : spec.low!;
  return { variant, hole, board, rule, half, best: bestHandFor(rule, spec, hole, board)! };
};

describe("dealOneHand", () => {
  it("is reproducible and deals the variant's cards", () => {
    for (const spec of VARIANTS.filter(supportsOneHand)) {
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
      const h = dealOneHand(getVariant("plo8"), createRng(`o8:${i}`));
      halves.add(h.half);
      if (h.half === "low") expect(h.best.cards.every((c) => /^(A|[2-8])/.test(c))).toBe(true);
    }
    expect(halves).toEqual(new Set(["high", "low"]));
  });

  it("supports board games; stud waits for its table", () => {
    expect(supportsOneHand(nlhe)).toBe(true);
    expect(supportsOneHand(getVariant("bigo"))).toBe(true);
    expect(supportsOneHand(getVariant("stud"))).toBe(false);
  });

  it("the best hand is the best any legal five make", () => {
    for (const id of ["nlhe", "shortdeck", "plo", "plo8", "plo6", "bigo"]) {
      const spec = getVariant(id);
      for (let i = 0; i < 40; i++) {
        const h = dealOneHand(spec, createRng(`${id}:${i}`));
        expect(compareScore(h.best.score, bestHandFor(h.rule, spec, h.hole, h.board)!.score)).toBe(0);
      }
    }
  });
});

describe("holeCardsNeeded", () => {
  it("hold'em: the board can play (no hole cards)", () => {
    expect(holeCardsNeeded(nlhe, q("nlhe", ["2C", "3D"], ["AS", "KD", "QC", "JH", "10S"]))).toBe(0);
  });
  it("hold'em: both hole cards when both play", () => {
    expect(holeCardsNeeded(nlhe, q("nlhe", ["AH", "KC"], ["AS", "QD", "JC", "4H", "3S"]))).toBe(2);
  });
  it("Omaha: always two", () => {
    expect(holeCardsNeeded(getVariant("plo"), q("plo", ["AS", "KD", "QC", "2H"], ["9S", "7S", "5S", "3S", "JD"]))).toBe(2);
  });
});
