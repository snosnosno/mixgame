import { describe, expect, it } from "vitest";
import { LEARN_ARTICLES, learnArticle } from "@/i18n/learn";
import { getVariant } from "@/poker/variants/registry";
import { drillRoutes } from "./registry";
import { ruleGuide } from "./ruleGuide";

describe("the rule guide of a drill", () => {
  it("is a guide that exists, for every drill there is", () => {
    const without = new Set<string>();
    for (const { variant, drill } of drillRoutes()) {
      const slug = ruleGuide(getVariant(variant), drill);
      if (slug) expect(learnArticle(slug), `${variant}/${drill}`).toBeDefined();
      else without.add(drill);
    }
    expect([...without].sort()).toEqual(["drawShortage", "showdown"]);
  });

  it("each practice a guide leads to leads back to a guide", () => {
    for (const a of LEARN_ARTICLES)
      for (const p of a.practice) {
        const [, variant, drill] = p.href.match(/^\/games\/([^/]+)\/([^/]+)\/$/) ?? [];
        if (variant) expect(ruleGuide(getVariant(variant), drill as never), p.href).not.toBeNull();
      }
  });

  it("goes by how the hand is read", () => {
    const of = (v: string, d: "showdown" | "payout") => ruleGuide(getVariant(v), d);
    expect(["plo", "plo8", "stud8", "razz", "27td", "badugi", "badeucey"].map((v) => of(v, "showdown"))).toEqual(["plo-showdown", "hi-lo-split", "hi-lo-split", "lowball-ranking", "lowball-ranking", "lowball-ranking", "lowball-ranking"]);
    expect(of("nlhe", "showdown")).toBeNull();
    expect([of("nlhe", "payout"), of("plo8", "payout"), of("badeucey", "payout")]).toEqual(["odd-chip", "hi-lo-split", "odd-chip"]);
  });
});
