import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { buildPots } from "@/poker/betting/sidePots";
import { getVariant } from "@/poker/variants/registry";
import { fixedLimitSlip, minRaiseSlip, payoutSlip, potLimitSlip, sidePotSlips } from "./amountSlip";
import type { FLQuestion } from "./fixedLimit/fixedLimit";
import { generateMinRaise, type NLQuestion } from "./noLimit/noLimit";
import { generatePayout } from "./payout/payout";
import { generatePotLimit, type PLQuestion } from "./potLimit/potLimit";
import { generateSidePot, type SidePotQuestion } from "./sidePot/sidePot";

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

describe("where a wrong limit bet comes from", () => {
  const raise = { ask: "raise", unit: 1000, stakes: { small: 500, big: 1000 }, currentBet: 2000, own: 1000, answer: 3000 } as unknown as FLQuestion;
  it("names the slip", () => {
    expect(fixedLimitSlip(raise, 3000)).toBeNull();
    expect(fixedLimitSlip(raise, "cap")).toBe("notCapped");
    expect(fixedLimitSlip({ ...raise, answer: "cap" }, 3000)).toBe("capped");
    expect(fixedLimitSlip(raise, 2500)).toBe("otherUnit");
    expect(fixedLimitSlip(raise, 1000)).toBe("sizeOnly");
    // To call, and what would be added with an own bet of 1,000: it cannot be told.
    expect(fixedLimitSlip(raise, 2000)).toBeNull();
    expect(fixedLimitSlip({ ...raise, own: 0 }, 2000)).toBe("call");
    const complete = { ask: "complete", unit: 400, stakes: { small: 400, big: 800, bringIn: 100 }, currentBet: 100, own: 0, answer: 400 } as unknown as FLQuestion;
    expect(fixedLimitSlip(complete, 500)).toBe("onBringIn");
    expect(fixedLimitSlip(complete, 800)).toBe("otherUnit");
  });
});

describe("where a wrong side pot comes from", () => {
  // Seat 1 all in 1,000; seat 2 bet 5,000 (1,000 uncalled), seat 3 all in 4,000, seat 4 folded 2,000.
  const seats = [{ amount: 1000, role: "allIn" }, { amount: 5000, role: "bet" }, { amount: 4000, role: "allIn" }, { amount: 2000, role: "fold" }] as SidePotQuestion["seats"];
  const q: SidePotQuestion = { variant: "nlhe", players: 4, seats, result: buildPots(seats.map((s) => ({ amount: s.amount, folded: s.role === "fold" }))) };
  const give = (...rows: [number, number[]][]) => sidePotSlips(q, { rows: rows.map(([amount, eligible]) => ({ amount: String(amount), eligible })), submitted: true });

  it("names the slips of each pot", () => {
    expect(q.result.pots.map((p) => p.amount)).toEqual([4000, 7000]);
    expect(give([4000, [0, 1, 2]], [7000, [1, 2]])).toEqual([[], []]);
    expect(give([3000, [0, 1, 2]], [6000, [1, 2]])).toEqual([[{ kind: "dead", amount: 1000 }], [{ kind: "dead", amount: 1000 }]]);
    expect(give([4000, [0, 1, 2, 3]], [8000, [0, 1]])).toEqual([[{ kind: "folded", seats: [3] }], [{ kind: "noChips", seats: [0] }, { kind: "missing", seats: [2] }, { kind: "uncalled", amount: 1000 }]]);
    expect(give([4000, [0, 1, 2]], [10000, [1, 2]])[1]).toEqual([{ kind: "whole" }]);
    expect(give([4000, [0, 1, 2]], [11000, [1, 2]])[1]).toEqual([{ kind: "sum" }]);
    expect(give([4000, [0, 1, 2]], [700, [1, 2]], [5, [1]])).toEqual([[], [{ kind: "zeros" }], []]);
  });

  it("finds nothing wrong in the right pots", () => {
    for (let n = 0; n < 200; n++) {
      const x = generateSidePot("nlhe", createRng(`slip:${n}`), { players: 6 });
      expect(sidePotSlips(x, { rows: x.result.pots.map((p) => ({ amount: String(p.amount), eligible: p.eligible })), submitted: true }).flat()).toEqual([]);
    }
  });
});

describe("where a wrong payout comes from", () => {
  const all = ["nlhe", "plo8", "badeucey", "plo8db"].flatMap((v) => Array.from({ length: 60 }, (_, n) => generatePayout(getVariant(v), createRng(`slip:${n}`), { players: 5 })));
  const answer = (q: (typeof all)[number], change: (w: number) => number = () => 0) => ({ values: q.winners.map((w) => String(q.split.amounts[w] + change(w))), submitted: true });

  it("only the odd chip went wrong", () => {
    let tried = 0;
    for (const q of all) {
      expect(payoutSlip(q, answer(q))).toBeNull();
      const odd = q.split.sides.find((s) => s.oddChips.length > 0 && s.winners.length > s.oddChips.length);
      if (!odd) continue;
      const from = odd.oddChips[0];
      const to = odd.winners.find((w) => !odd.oddChips.includes(w))!;
      expect(payoutSlip(q, answer(q, (w) => (w === to ? q.unit : w === from ? -q.unit : 0)))).toEqual({ kind: "oddChip", over: [to], under: [from] });
      tried++;
    }
    expect(tried).toBeGreaterThan(20);
  });

  it("the winners got the same although the halves differ; nothing is said of a pot not given out", () => {
    const q = all.find((x) => x.split.quartered && x.winners.length === 2 && (x.pot / x.unit) % 2 === 0)!;
    expect(payoutSlip(q, { values: q.winners.map(() => String(q.pot / 2)), submitted: true })).toEqual({ kind: "even" });
    expect(payoutSlip(q, { values: [String(q.pot / 2), ""], submitted: true })).toBeNull();
  });
});
