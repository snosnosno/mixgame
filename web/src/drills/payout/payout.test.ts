import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { cardValue } from "@/poker/stud";
import { splitSides, oddChipSideFor } from "@/poker/betting/payout";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { VARIANTS, getVariant } from "@/poker/variants/registry";
import { buttonOrder, generatePayout, payoutDrill, payoutMarks, payoutPoints, payoutPossible, startPayout, studOrder, type PayoutQuestion } from "./payout";

const gen = (id: string, seed: string, players = 5) => generatePayout(getVariant(id), createRng(seed), { players });
const right = (q: PayoutQuestion) => ({ values: q.winners.map((w) => String(q.split.amounts[w])), submitted: true });

describe("payout drill (06 §2)", () => {
  it("supports every variant, 3 players up to the table size", () => {
    for (const spec of VARIANTS) {
      expect(payoutDrill.supports(spec)).toBe(spec.drills.includes("payout"));
      expect(payoutDrill.playerRange(spec)).toEqual([3, spec.maxPlayers]);
    }
  });

  it("is deterministic for a seed", () => {
    const spec = getVariant("o8");
    expect(payoutDrill.generate(spec, createRng("a:1"), { players: 6, rules: APT_HOUSE_RULES })).toEqual(payoutDrill.generate(spec, createRng("a:1"), { players: 6, rules: APT_HOUSE_RULES }));
  });

  it("button order runs from the button's left round to the button", () => {
    expect(buttonOrder(6, 3)).toEqual([4, 5, 0, 1, 2, 3]);
    expect(buttonOrder(4, 3)).toEqual([0, 1, 2, 3]);
  });

  it("stud order: highest card with suit; A counts low in a low half (razz, stud8 low)", () => {
    const high = { half: "high" as const, rule: "standard" as const, winners: [0, 2], cards: ["KC", null, "KD"] };
    expect(studOrder(high)).toEqual([2, 0]);
    const low = { half: "low" as const, rule: "a5" as const, winners: [0, 1], cards: ["8S", "8H"] };
    expect(studOrder(low)).toEqual([0, 1]);
    const ace = { half: "low" as const, rule: "a5" as const, winners: [0, 1], cards: ["AS", "2C"] };
    expect(studOrder(ace)).toEqual([1, 0]);
  });

  for (const spec of VARIANTS.filter((v) => payoutDrill.supports(v))) {
    it(`${spec.id}: every chip paid, whole chips, odd chips by the house rule`, () => {
      let odd = 0;
      let quartered = 0;
      for (let i = 0; i < 150; i++) {
        const q = gen(spec.id, `${spec.id}:${i}`, 3 + (i % (spec.maxPlayers - 2)));
        const amounts = q.split.amounts;
        expect(amounts.reduce((a, b) => a + b, 0)).toBe(q.pot);
        amounts.forEach((a) => expect(a % q.unit).toBe(0));
        expect(q.winners).toEqual(amounts.flatMap((a, k) => (a > 0 ? [k] : [])));
        expect(q.kind).toBe(spec.family === "stud" ? "stud" : "button");
        // Two paying halves: the high half (split games: the 2-7 / A-5 half) is never smaller.
        if (q.split.sides.length === 2) {
          expect(q.split.sides[0].half).toBe(spec.badugi ? "low" : "high");
          if (spec.badugi) expect(q.split.sides[1].half).toBe("badugi");
          expect(q.split.sides[0].amount - q.split.sides[1].amount).toBeGreaterThanOrEqual(0);
          expect(q.split.sides[0].amount - q.split.sides[1].amount).toBeLessThanOrEqual(q.unit);
        }
        for (const side of q.split.sides) {
          const qs = q.sides.find((s) => s.half === side.half)!;
          // The one(s) with an extra chip come first in the odd-chip order.
          if (q.kind === "button") {
            const order = buttonOrder(q.players, q.button!);
            const pos = side.winners.map((w) => order.indexOf(w));
            expect(pos).toEqual([...pos].sort((a, b) => a - b));
          } else {
            const aceLow = side.half === "low";
            const vals = side.winners.map((w) => cardValue(qs.cards![w]!, aceLow));
            expect(vals).toEqual([...vals].sort((a, b) => b - a));
          }
          expect(side.each).toEqual([...side.each].sort((a, b) => b - a));
          if (side.oddChips.length) odd++;
        }
        if (q.split.quartered) quartered++;
        expect(payoutPoints(q, right(q))).toBe(payoutPossible(q));
      }
      expect(odd).toBeGreaterThan(40);
      if ((spec.high && spec.low) || spec.badugi) expect(quartered).toBeGreaterThan(10);
    });
  }

  it("hand-written: O8, pot 1,005 in 5-chips, high split two ways, low alone", () => {
    // 201 chips: high 101 (odd chip to the high), low 100. High 101 between seats 1 and 4, button on 2:
    // order 3, 4, 0, 1, 2 → seat 4 gets 51 chips (255), seat 1 gets 50 (250).
    const sides = [
      { half: "high" as const, winners: [1, 4] },
      { half: "low" as const, winners: [0] },
    ];
    expect(splitSides(sides, 5, 1005, 5, buttonOrder(5, 2)).amounts).toEqual([500, 250, 0, 0, 255]);
  });

  it("split draw games always pay both halves; the low half takes the odd chip between them", () => {
    for (const id of ["badeucey", "badacey"]) {
      for (let i = 0; i < 60; i++) {
        const q = gen(id, `${id}:split:${i}`, 4);
        expect(q.sides.map((s) => s.half)).toEqual(["low", "badugi"]);
        expect(q.sides.every((s) => s.winners.length > 0)).toBe(true);
        if ((q.pot / q.unit) % 2 === 1) expect(q.split.sides[0].amount - q.split.sides[1].amount).toBe(q.unit);
      }
    }
    // Badeucey, pot 1,005 in 5-chips: 2-7 half 101 chips to seat 0, badugi 100 chips split by seats 1 and 2.
    const sides = [
      { half: "low" as const, rule: "27" as const, winners: [0] },
      { half: "badugi" as const, rule: "badugiAceHigh" as const, winners: [1, 2] },
    ];
    expect(splitSides(sides, 3, 1005, 5, buttonOrder(3, 2), { oddChipTo: oddChipSideFor(sides) }).amounts).toEqual([505, 250, 250]);
  });

  it("scoring: one point per right winner", () => {
    const q = gen("plo", "score", 6);
    const a = right(q);
    expect(payoutMarks(q, a).every(Boolean)).toBe(true);
    const wrong = { ...a, values: a.values.map((v, i) => (i === 0 ? String(Number(v) + q.unit) : v)) };
    expect(payoutPoints(q, wrong)).toBe(payoutPossible(q) - 1);
    expect(payoutPoints(q, startPayout(q))).toBe(0);
  });
});
