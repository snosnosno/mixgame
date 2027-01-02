import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { minRaiseSlip, potLimitSlip } from "./amountSlip";
import { generateMinRaise, type NLQuestion } from "./noLimit/noLimit";
import { generatePotLimit, type PLQuestion } from "./potLimit/potLimit";

// BB 1,000. UTG raised to 3,500, BTN to 12,000, BB to 40,000, SB folded 500: UTG says POT!.
const pl = { deadPot: 0, currentBet: 40_000, own: 3_500, potMax: 132_500, answer: 132_500, allIn: false, target: 2, behind: [0, 0, 200_000, 0] } as unknown as PLQuestion;

describe("where a wrong pot-limit amount comes from", () => {
  it("names the slip", () => {
    expect(potLimitSlip(pl, 132_500)).toBeNull();
    expect(potLimitSlip(pl, 92_500)).toBe("raiseOnly");
    expect(potLimitSlip(pl, 96_000)).toBe("noCall");
    expect(potLimitSlip(pl, 136_000)).toBe("ownTwice");
    expect(potLimitSlip(pl, 56_000)).toBe("potOnly");
    expect(potLimitSlip(pl, 129_000)).toBe("addedOnly");
    expect(potLimitSlip(pl, 13_250)).toBe("zeros");
    expect(potLimitSlip(pl, 1)).toBeNull();
    expect(potLimitSlip(pl, 0)).toBeNull();
    const short = { ...pl, allIn: true, answer: 99_500, behind: [0, 0, 96_000, 0] } as PLQuestion;
    expect(potLimitSlip(short, 132_500)).toBe("stack");
    // 96,000 is both the stack behind and the pot without the call: it cannot be told.
    expect(potLimitSlip(short, 96_000)).toBeNull();
    const flop = { ...pl, deadPot: 10_000, potMax: 142_500, answer: 142_500 } as PLQuestion;
    expect(potLimitSlip(flop, 132_500)).toBe("noDeadPot");
  });

  it("never calls the right answer a slip", () => {
    for (let n = 0; n < 300; n++) {
      const q = generatePotLimit(createRng(`slip:${n}`), 6);
      expect(potLimitSlip(q, q.answer)).toBeNull();
      const m = generateMinRaise(createRng(`slip:${n}`), 6);
      expect(minRaiseSlip(m, m.minRaiseTo)).toBeNull();
    }
  });
});

describe("where a wrong minimum raise comes from", () => {
  // BB 1,000. A raise to 6,000 (from 2,000), then all-in 7,000: 11,000.
  const q = { currentBet: 7_000, lastFull: 4_000, minRaiseTo: 11_000, blinds: { small: 500, big: 1_500 }, actions: [{ increase: 4_000, effect: "full" }, { increase: 1_000, effect: "short" }, { increase: 0, effect: null }] } as unknown as NLQuestion;
  it("names the slip", () => {
    expect(minRaiseSlip(q, 8_000)).toBe("shortIncrease");
    expect(minRaiseSlip(q, 14_000)).toBe("double");
    expect(minRaiseSlip(q, 4_000)).toBe("sizeOnly");
    expect(minRaiseSlip(q, 8_500)).toBe("bigBlind");
    expect(minRaiseSlip(q, 7_000)).toBe("call");
    expect(minRaiseSlip(q, 110_000)).toBe("zeros");
    expect(minRaiseSlip(q, 9_999)).toBeNull();
  });
});
