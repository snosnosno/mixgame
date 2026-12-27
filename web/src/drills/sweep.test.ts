import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant } from "@/poker/variants/registry";
import { drillFor, drillPairs } from "./registry";

const SEEDS = 60 * Number(process.env.ORACLE_SCALE ?? 1);

/**
 * Every playable drill, at every player count and blind level the start screen offers, makes its
 * questions without throwing, and the same seed makes the same question (shared links replay).
 */
describe("question sweep over every game and drill", () => {
  for (const { variant, drill } of drillPairs()) {
    it(`${variant}/${drill}`, () => {
      const spec = getVariant(variant);
      const def = drillFor(spec, drill)!;
      const [lo, hi] = def.playerRange(spec);
      const blinds = [undefined, ...(def.blindLevels ?? []).map((b) => b.big)];
      for (let players = lo; players <= hi; players++)
        for (const bigBlind of blinds)
          for (let n = 1; n <= SEEDS; n++) {
            const seed = `sweep-${players}-${bigBlind ?? "r"}:${n}`;
            const opts = { players, rules: APT_HOUSE_RULES, bigBlind };
            const q = def.generate(spec, createRng(seed), opts);
            expect(q).toBeTruthy();
            if (n <= 3) expect(JSON.stringify(def.generate(spec, createRng(seed), opts))).toBe(JSON.stringify(q));
          }
    });
  }
});
