import { describe, expect, it } from "vitest";
import { VARIANTS } from "@/poker/variants/registry";
import { drillFor, drillRoutes, parseSeed, playableDrills } from "./registry";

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
