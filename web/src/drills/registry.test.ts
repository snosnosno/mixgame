import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { drillHome, getVariant, VARIANTS, MERGED, mergedInto } from "@/poker/variants/registry";
import { drillFor, drillPairs, drillRoutes, parseSeed, playableDrills } from "./registry";

describe("drill registry (ADR-0002)", () => {
  it("every generated route has a drill definition that supports the variant", () => {
    const routes = drillRoutes();
    expect(routes.length).toBeGreaterThan(0);
    for (const { variant, drill } of routes) {
      const spec = VARIANTS.find((v) => v.id === variant)!;
      expect(spec.drills).toContain(drill);
      expect(drillFor(spec, drill)).not.toBeNull();
    }
  });

  it("includes the Phase 2 showdown drills for PLO and O8", () => {
    expect(drillRoutes()).toEqual(expect.arrayContaining([{ variant: "plo", drill: "showdown" }, { variant: "plo8", drill: "showdown" }]));
  });

  it("every drill a variant names can be played", () => {
    for (const spec of VARIANTS) expect(playableDrills(spec), spec.id).toEqual(spec.drills);
  });

  it("a drill shared between games has one page, and asks there what the game itself would ask", () => {
    const shared = drillPairs().filter((p) => drillHome(p.variant, p.drill) !== p.variant);
    expect(shared.map((p) => `${p.variant}/${p.drill}>${drillHome(p.variant, p.drill)}`)).toMatchInlineSnapshot(`
      [
        "plo8/potLimit>plo",
        "stud8/fixedLimit>stud",
        "badugi/fixedLimit>27td",
        "shortdeck/noLimit>nlhe",
        "plo5/potLimit>plo",
        "plo6/potLimit>plo",
        "bigo/potLimit>plo",
        "27sd/noLimit>nlhe",
        "badeucey/fixedLimit>27td",
        "badeucey/drawShortage>27td",
        "badacey/fixedLimit>27td",
        "badacey/drawShortage>27td",
      ]
    `);
    const routes = drillRoutes().map((r) => `${r.variant}/${r.drill}`);
    for (const { variant, drill } of shared) {
      const home = drillHome(variant, drill);
      expect(routes).not.toContain(`${variant}/${drill}`);
      expect(routes).toContain(`${home}/${drill}`);
      const ask = (id: string, n: number) => {
        const q = drillFor(getVariant(id), drill)!.generate(getVariant(id), createRng(`same:${n}`), { players: 4, rules: APT_HOUSE_RULES });
        // The board cards are only for show: a draw game leaves them out.
        return JSON.stringify({ ...(q as object), variant: "", board: [] });
      };
      for (let n = 0; n < 20; n++) expect(ask(variant, n), `${variant}/${drill}`).toBe(ask(home, n));
    }
  });

  it("practices merged into the showdown are gone, and each game that had one has the showdown", () => {
    const pairs = drillPairs().map((p) => `${p.variant}/${p.drill}`);
    for (const { drill, variants } of MERGED)
      for (const v of variants) {
        expect(pairs).not.toContain(`${v}/${drill}`);
        expect(pairs).toContain(`${v}/${mergedInto(v, drill)}`);
      }
    expect(mergedInto("nlhe", "lowCompare")).toBeNull();
  });

  it("lists no drill the variant does not name", () => {
    for (const spec of VARIANTS) playableDrills(spec).forEach((d) => expect(spec.drills).toContain(d));
  });

  it("accepts only safe seeds", () => {
    expect(parseSeed("abc-12_X")).toBe("abc-12_X");
    expect(parseSeed("")).toBeNull();
    expect(parseSeed(null)).toBeNull();
    expect(parseSeed("<script>")).toBeNull();
    expect(parseSeed("x".repeat(33))).toBeNull();
  });
});
