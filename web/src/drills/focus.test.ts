import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { drillFor } from "./registry";
import { showdownOrderTag } from "./showdownOrder/showdownOrder";
import { FOCUS_SHARE, focusedKey } from "./focus";

/* eslint-disable @typescript-eslint/no-explicit-any -- each drill has its own question type */
const TAG: Partial<Record<DrillId, (q: any) => string>> = {
  fixedLimit: (q) => (q.answer === "cap" ? "cap" : q.ask),
  bringIn: (q) => q.result.reason,
  showdownOrder: showdownOrderTag,
};

describe("practising one type more", () => {
  it.each<[string, DrillId, string]>([
    ["stud", "fixedLimit", "cap"],
    ["stud", "fixedLimit", "complete"],
    ["stud", "bringIn", "bringIn"],
    ["nlhe", "showdownOrder", "earlierBet"],
    ["nlhe", "showdownOrder", "allIn"],
  ])("%s %s: %s comes up most of the time, with others between", (variant, drill, tag) => {
    const spec = getVariant(variant);
    const def = drillFor(spec, drill)!;
    const deal = (key: string) => TAG[drill]!(def.generate(spec, createRng(key), { players: 4, rules: APT_HOUSE_RULES }));
    const keys = Array.from({ length: 60 }, (_, i) => focusedKey("focus", i + 1, (k) => deal(k) === tag));
    const share = keys.filter((k) => deal(k) === tag).length / keys.length;
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThan(1);
    expect(keys).toEqual(Array.from({ length: 60 }, (_, i) => focusedKey("focus", i + 1, (k) => deal(k) === tag)));
  });
  it("a type that never comes up deals ordinary questions", () => {
    expect(FOCUS_SHARE).toBeLessThan(1);
    for (let n = 1; n < 6; n++) expect(focusedKey("s", n, () => false)).toBe(`s:${n}`);
  });
});
