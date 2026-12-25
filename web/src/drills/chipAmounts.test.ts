import { describe, expect, it } from "vitest";
import { chipBreakdown, CHIP_DENOMINATIONS, isChipAmount } from "@/poker/core/chips";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { VARIANTS } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";
import { drillFor } from "./registry";

/** Question fields that hold chips (bets, blinds, stacks, pots, shares). Counts and seats are left out. */
const MONEY_KEYS = new Set(["small", "big", "bringIn", "ante", "to", "increase", "currentBet", "lastFull", "minRaiseTo", "faced", "deadPot", "behind", "own", "potMax", "answer", "unit", "amount", "pot", "each", "prior", "pulled", "added", "options", "total", "finals"]);

function moneyIn(value: unknown, key: string | null, out: { key: string; value: number }[]) {
  if (typeof value === "number") {
    if (key && MONEY_KEYS.has(key)) out.push({ key, value });
  } else if (Array.isArray(value)) value.forEach((v) => moneyIn(v, key, out));
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) moneyIn(v, k, out);
  return out;
}

const BETTING_DRILLS: DrillId[] = ["noLimit", "potLimit", "fixedLimit", "sidePot", "payout", "showdownOrder", "allInHand"];

describe("chip set (smallest chip 100)", () => {
  it("breaks amounts into the fewest chips of the set", () => {
    expect(chipBreakdown(2600)).toEqual([
      { denomination: 1000, count: 2 },
      { denomination: 500, count: 1 },
      { denomination: 100, count: 1 },
    ]);
    expect(chipBreakdown(631_200).map((c) => c.denomination)).toEqual([500000, 100000, 25000, 5000, 1000, 100]);
    expect(() => chipBreakdown(50)).toThrow();
    expect(() => chipBreakdown(250)).toThrow();
    expect(isChipAmount(100)).toBe(true);
    expect(isChipAmount(0)).toBe(false);
    expect([...CHIP_DENOMINATIONS]).toEqual([100, 500, 1000, 5000, 25000, 100000, 500000]);
  });

  for (const drill of BETTING_DRILLS) {
    it(`${drill}: every amount is 0 or a multiple of 100 (at least 100)`, () => {
      let checked = 0;
      for (const spec of VARIANTS) {
        const def = drillFor(spec, drill);
        if (!def) continue;
        const [min, max] = def.playerRange(spec);
        for (let n = 0; n < 120; n++) {
          const players = min + (n % (max - min + 1));
          const q = def.generate(spec, createRng(`chips:${drill}:${spec.id}:${n}`), { players, rules: APT_HOUSE_RULES });
          for (const m of moneyIn(q, null, [])) {
            if (m.value !== 0 && !isChipAmount(m.value)) throw new Error(`${drill}/${spec.id} #${n}: ${m.key} = ${m.value}`);
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  }
});
