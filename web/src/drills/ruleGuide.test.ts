import { describe, expect, it } from "vitest";
import { LEARN_ARTICLES, learnArticle } from "@/i18n/learn";
import { getVariant } from "@/poker/variants/registry";
import { drillRoutes } from "./registry";
import { dealNote } from "./notes/notes";
import type { PayoutQuestion } from "./payout/payout";
import { payoutType } from "./questionTypes";
import { questionGuide, ruleGuide } from "./ruleGuide";

describe("the rule guide of a drill", () => {
  it("is a guide that exists, for every drill there is", () => {
    for (const { variant, drill } of drillRoutes()) {
      expect(learnArticle(ruleGuide(getVariant(variant), drill)), `${variant}/${drill}`).toBeDefined();
    }
  });

  it("every guide is opened from some drill", () => {
    const opened = new Set(drillRoutes().map(({ variant, drill }) => ruleGuide(getVariant(variant), drill)));
    expect(LEARN_ARTICLES.map((a) => a.slug).filter((s) => !opened.has(s))).toEqual([]);
  });

  it("goes by how the hand is read", () => {
    const of = (v: string, d: "showdown" | "payout") => ruleGuide(getVariant(v), d);
    expect(["plo", "plo8", "stud8", "razz", "27td", "badugi", "badeucey"].map((v) => of(v, "showdown"))).toEqual(["plo-showdown", "hi-lo-split", "hi-lo-split", "lowball-ranking", "lowball-ranking", "lowball-ranking", "lowball-ranking"]);
    expect(["nlhe", "shortdeck", "stud"].map((v) => of(v, "showdown"))).toEqual(["best-five", "best-five", "best-five"]);
    expect([of("nlhe", "payout"), of("plo8", "payout"), of("badeucey", "payout")]).toEqual(["odd-chip", "hi-lo-split", "odd-chip"]);
  });

  it("is the one about the odd chip when the split of a hi-lo pot leaves one", () => {
    const seen = new Set<string>();
    for (let n = 1; n <= 60; n++) {
      const note = { variant: "plo8", drill: "payout" as const, seed: `guide:${n}`, players: 4 };
      const odd = payoutType(dealNote(note) as PayoutQuestion) === "oddChip";
      expect(questionGuide(note)).toBe(odd ? "odd-chip" : "hi-lo-split");
      seen.add(questionGuide(note));
    }
    expect(seen.size).toBe(2);
    expect(questionGuide({ variant: "nlhe", drill: "sidePot", seed: "a:1", players: 4 })).toBe("side-pot");
  });
});
