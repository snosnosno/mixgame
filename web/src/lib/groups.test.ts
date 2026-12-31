import { describe, expect, it } from "vitest";
import { VARIANTS } from "@/poker/variants/registry";
import { COMMON_DRILLS, FIRST_GAME, GROUPS, groupFor, homeDrills, isCommonDrill, isGame } from "./groups";
import { drillFor, drillRoutes } from "@/drills/registry";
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

  it("lead from the home page only to pages that exist, each drill once", () => {
    const pages = new Set(drillRoutes().map((r) => `${r.variant}/${r.drill}`));
    for (const v of VARIANTS) {
      const list = homeDrills(v);
      expect(new Set(list.map((x) => x.drill)).size).toBe(list.length);
      for (const { drill, host } of list) expect(pages).toContain(`${host}/${drill}`);
      expect(list.map((x) => x.drill)).toEqual(expect.arrayContaining(["showdown", "payout", "sidePot", "showdownOrder"].filter((d) => d !== "payout" || v.drills.includes("payout"))));
    }
    for (const id of ["stud", "stud8", "razz"]) expect(homeDrills(getVariant(id)).find((x) => x.drill === "showdownOrder")?.host).toBe("stud");
  });

  it("know which saved game still exists", () => {
    expect(isGame(FIRST_GAME)).toBe(true);
    for (const id of [null, undefined, "", "toString", "gone"]) expect(isGame(id)).toBe(false);
  });
});
