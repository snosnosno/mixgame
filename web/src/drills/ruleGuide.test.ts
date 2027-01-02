import { describe, expect, it } from "vitest";
import { LEARN_ARTICLES, learnArticle } from "@/i18n/learn";
import { getVariant } from "@/poker/variants/registry";
import { drillRoutes } from "./registry";
import { ruleGuide } from "./ruleGuide";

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
});
