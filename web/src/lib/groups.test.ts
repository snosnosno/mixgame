import { describe, expect, it } from "vitest";
import { VARIANTS } from "@/poker/variants/registry";
import { COMMON_DRILLS, GROUPS, groupFor, isCommonDrill } from "./groups";
import { drillFor } from "@/drills/registry";
import { getVariant } from "@/poker/variants/registry";

describe("game groups", () => {
  it("put every variant in exactly one group", () => {
    const listed = GROUPS.flatMap((g) => g.variants);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual(VARIANTS.map((v) => v.id).sort());
    for (const v of VARIANTS) expect(groupFor(v.id).variants).toContain(v.id);
  });

  it("keep one family per group", () => {
    for (const g of GROUPS) expect(new Set(g.variants.map((v) => getVariant(v).family)).size).toBe(1);
  });

  it("host each common drill on a variant that plays it", () => {
    for (const c of COMMON_DRILLS) expect(drillFor(getVariant(c.variant), c.drill)).not.toBeNull();
  });

  it("keep the showdown order once for every game, plus stud's own", () => {
    expect(VARIANTS.filter((v) => v.drills.includes("showdownOrder")).map((v) => v.id)).toEqual(["nlhe", "stud"]);
    expect(isCommonDrill("nlhe", "showdownOrder")).toBe(true);
    expect(isCommonDrill("stud", "showdownOrder")).toBe(false);
  });
});
