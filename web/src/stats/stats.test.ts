import { describe, expect, it } from "vitest";
import { playableDrills } from "@/drills/registry";
import { VARIANTS, getVariant } from "@/poker/variants/registry";
import type { DrillId, VariantSpec } from "@/poker/variants/spec";
import type { DrillRecord } from "@/stores/records";
import { accuracyOf, bestOf, heatLevel, playableRecords, recentPlays, sessionMisses, splitKey, statsGrid, summary, weakDrills, weakStages, weakTags } from "./stats";

const rec = (correct: number, total: number, extra: Partial<DrillRecord> = {}): DrillRecord => ({ best: {}, plays: 1, correct, total, lastPlayed: null, ...extra });

describe("stats aggregation (S12)", () => {
  const records: Record<string, DrillRecord> = {
    "plo/showdown": rec(18, 20, { best: { 4: 9, 6: 12 }, plays: 3, lastPlayed: "2026-12-05T10:00:00.000Z" }),
    "plo/potLimit": rec(5, 12, { plays: 2, lastPlayed: "2026-12-06T09:00:00.000Z" }),
    "stud/bringIn": rec(6, 10, { lastPlayed: "2026-12-04T09:00:00.000Z", tags: { bringIn: { seen: 6, wrong: 1 }, showing: { seen: 4, wrong: 3 } } }),
    "razz/bringIn": rec(3, 4, { tags: { showing: { seen: 4, wrong: 1 } } }),
    "o8/showdown": rec(0, 0, { best: { 2: 9 }, plays: 0 }), // carried over from the old app
  };

  it("accuracy, best and keys", () => {
    expect(accuracyOf(records["plo/showdown"])).toBe(0.9);
    expect(accuracyOf(records["o8/showdown"])).toBeNull();
    expect(accuracyOf(undefined)).toBeNull();
    expect(bestOf(records["plo/showdown"])).toBe(12);
    expect(bestOf(undefined)).toBe(0);
    expect(splitKey("27td/fixedLimit")).toEqual({ variant: "27td", drill: "fixedLimit" });
  });

  it("builds the game × drill grid with empty cells where a game has no such drill", () => {
    const specs = ["plo", "stud"].map(getVariant);
    const drillsOf = (s: VariantSpec): DrillId[] => (s.id === "plo" ? ["showdown", "potLimit"] : ["showdown", "bringIn"]);
    const g = statsGrid(records, specs, drillsOf);
    expect(g.drills).toEqual(["showdown", "noLimit", "bringIn"]);
    expect(g.rows.map((r) => r.variant)).toEqual(["plo", "stud"]);
    expect(g.rows[0].cells[0]).toEqual({ variant: "plo", drill: "showdown", accuracy: 0.9, best: 12, plays: 3, lastPlayed: "2026-12-05T10:00:00.000Z" });
    expect(g.rows[0].cells[2]).toBeNull();
    expect(g.rows[1].cells[1]).toBeNull();
    expect(g.rows[1].cells[0]).toMatchObject({ accuracy: null, plays: 0 });
    expect(statsGrid(records, specs, () => []).rows).toEqual([]);
  });

  it("the bet amounts are one column, whatever the betting structure of the game", () => {
    const specs = ["nlhe", "plo", "27td"].map(getVariant);
    const g = statsGrid(records, specs, playableDrills);
    const at = g.drills.findIndex((d) => d === "noLimit");
    expect(g.drills).not.toContain("potLimit");
    expect(g.drills).not.toContain("fixedLimit");
    expect(g.rows.map((r) => r.cells[at]?.drill)).toEqual(["noLimit", "potLimit", "fixedLimit"]);
    // No game has two of them: one of its records would be left out.
    for (const v of VARIANTS) expect(playableDrills(v).filter((d) => ["noLimit", "potLimit", "fixedLimit"].includes(d)).length).toBeLessThanOrEqual(1);
  });

  it("a removed drill keeps counting in the totals but is never listed or linked", () => {
    const all = { ...records, "stud/cardShortage": rec(1, 20, { lastPlayed: "2026-12-13T09:00:00.000Z" }) };
    const open = playableRecords(all, VARIANTS, playableDrills);
    expect(Object.keys(open).sort()).toEqual(["plo/potLimit", "plo/showdown", "razz/bringIn", "stud/bringIn"]);
    expect(weakDrills(open).map((w) => w.drill)).not.toContain("cardShortage");
    expect(summary(all).total).toBe(summary(records).total + 20);
  });

  it("adds up everything", () => {
    expect(summary(records)).toEqual({ plays: 7, correct: 32, total: 46, accuracy: 32 / 46, lastPlayed: "2026-12-06T09:00:00.000Z" });
    expect(summary({})).toEqual({ plays: 0, correct: 0, total: 0, accuracy: null, lastPlayed: null });
  });

  it("weak drills: lowest accuracy among drills with enough questions", () => {
    expect(weakDrills(records)).toEqual([
      { variant: "plo", drill: "potLimit", accuracy: 5 / 12, total: 12 },
      { variant: "stud", drill: "bringIn", accuracy: 0.6, total: 10 },
      { variant: "plo", drill: "showdown", accuracy: 0.9, total: 20 },
    ]);
    expect(weakDrills(records, { minTotal: 15 })).toEqual([{ variant: "plo", drill: "showdown", accuracy: 0.9, total: 20 }]);
    expect(weakDrills({ "a/b": rec(10, 10) })).toEqual([]);
  });

  it("weak drills go by the latest plays where they are enough: what got better leaves the list", () => {
    const better = rec(40, 80, { lately: [[6, 6], [6, 6]] });
    const worse = rec(90, 100, { lately: [[2, 6], [4, 6]] });
    const few = rec(5, 20, { lately: [[3, 3]] });
    expect(weakDrills({ "plo/showdown": better, "plo/potLimit": worse, "plo/sidePot": few })).toEqual([
      { variant: "plo", drill: "sidePot", accuracy: 0.25, total: 20 },
      { variant: "plo", drill: "potLimit", accuracy: 0.5, total: 12, recent: true },
    ]);
  });

  it("weak question types add up over the drill's games", () => {
    expect(weakTags(records)).toEqual([
      { variant: "stud", drill: "bringIn", tag: "showing", seen: 8, wrong: 4, rate: 0.5 },
      { variant: "stud", drill: "bringIn", tag: "bringIn", seen: 6, wrong: 1, rate: 1 / 6 },
    ]);
    expect(weakTags(records, { minSeen: 7 })).toHaveLength(1);
  });

  it("weak stages of dealt hands add up over the games, apart from the drills' question types", () => {
    const dealt = { "plo/dealing": rec(1, 2, { tags: { pot: { seen: 2, wrong: 1 }, flop: { seen: 2, wrong: 0 } } }), "nlhe/dealing": rec(1, 2, { tags: { pot: { seen: 4, wrong: 3 }, river: { seen: 2, wrong: 2 } } }), "gone/dealing": rec(0, 9, { tags: { turn: { seen: 9, wrong: 9 } } }) };
    expect(weakStages({ ...records, ...dealt }, ["nlhe", "plo", "razz"])).toEqual([{ variant: "nlhe", drill: "dealing", tag: "pot", seen: 6, wrong: 4, rate: 4 / 6 }]);
    expect(weakTags(playableRecords({ ...records, ...dealt }, VARIANTS, playableDrills)).map((x) => x.drill)).not.toContain("dealing");
  });

  it("recent plays, newest first", () => {
    expect(recentPlays(records).map((r) => r.key)).toEqual(["plo/potLimit", "plo/showdown", "stud/bringIn"]);
    expect(recentPlays(records, 1)).toHaveLength(1);
  });

  it("misses of one game", () => {
    expect(
      sessionMisses([
        { tag: "a", correct: true },
        { tag: "b", correct: false },
        { tag: "c", correct: false },
        { tag: "c", correct: false },
      ]),
    ).toEqual([
      { tag: "c", wrong: 2, seen: 2 },
      { tag: "b", wrong: 1, seen: 1 },
    ]);
  });

  it("heat levels", () => {
    expect([null, 0, 0.5, 0.7, 0.85, 0.95, 1].map(heatLevel)).toEqual([null, 0, 1, 2, 3, 4, 4]);
  });
});
