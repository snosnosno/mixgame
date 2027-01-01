import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { drillFor } from "./registry";
import { hostedDrills } from "./registry";
import { VARIANTS } from "@/poker/variants/registry";
import { en, ko } from "@/i18n/messages";
import * as types from "./questionTypes";
import { showdownOrderTag } from "./showdownOrder/showdownOrder";
import { FOCUS_SHARE, focusedKey } from "./focus";

/* eslint-disable @typescript-eslint/no-explicit-any -- each drill has its own question type */
const TAG: Record<string, (q: any) => string | null> = {
  fixedLimit: types.fixedLimitType,
  bringIn: types.bringInType,
  showdownOrder: showdownOrderTag,
  potLimit: types.potLimitType,
  noLimit: types.noLimitType,
  sidePot: types.sidePotType,
  payout: types.payoutType,
  drawShortage: types.drawShortageType,
  showdown: types.showdownType,
};

describe("practising one type more", () => {
  it.each<[string, DrillId, string]>([
    ["stud", "fixedLimit", "cap"],
    ["stud", "fixedLimit", "complete"],
    ["stud", "bringIn", "bringIn"],
    ["nlhe", "showdownOrder", "earlierBet"],
    ["nlhe", "showdownOrder", "allIn"],
    ["nlhe", "showdown", "boardPlays"],
    ["nlhe", "noLimit", "reopen"],
    ["nlhe", "sidePot", "pots3"],
    ["plo", "potLimit", "allIn"],
    ["plo8", "showdown", "sharedHalf"],
    ["plo8", "payout", "quarter"],
    ["27td", "drawShortage", "muck"],
  ])("%s %s: %s comes up most of the time, with others between", (variant, drill, tag) => {
    const spec = getVariant(variant);
    const def = drillFor(spec, drill)!;
    const deal = (key: string) => TAG[drill](def.generate(spec, createRng(key), { players: Math.max(4, def.playerRange(spec)[0]), rules: APT_HOUSE_RULES }));
    const keys = Array.from({ length: 60 }, (_, i) => focusedKey("focus", i + 1, (k) => deal(k) === tag));
    const share = keys.filter((k) => deal(k) === tag).length / keys.length;
    expect(share).toBeGreaterThan(0.5);
    expect(share).toBeLessThan(1);
    expect(keys).toEqual(Array.from({ length: 60 }, (_, i) => focusedKey("focus", i + 1, (k) => deal(k) === tag)));
  });
  it("every type of every game has its name in both languages", () => {
    for (const spec of VARIANTS)
      for (const drill of hostedDrills(spec)) {
        const def = drillFor(spec, drill)!;
        const [least, most] = def.playerRange(spec);
        for (let i = 0; i < 60; i++) {
          const players = least + (i % (most - least + 1));
          const type = TAG[drill](def.generate(spec, createRng(`name:${i}`), { players, rules: APT_HOUSE_RULES }));
          if (type !== null) expect([ko, en].map((m) => `tag_${drill}_${type}` in m), `${spec.id} ${drill} ${type}`).toEqual([true, true]);
        }
      }
  });
  it("a type that never comes up deals ordinary questions", () => {
    expect(FOCUS_SHARE).toBeLessThan(1);
    for (let n = 1; n < 6; n++) expect(focusedKey("s", n, () => false)).toBe(`s:${n}`);
  });
});
