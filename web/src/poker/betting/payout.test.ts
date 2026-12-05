import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { createRng } from "../core/rng";
import { deckFor, shuffle } from "../core/cards";
import { showdown, type ShowdownResult } from "../showdown";
import { getVariant } from "../variants/registry";
import { splitPot } from "./payout";

/** A result with the given winners per half (hands are not needed to split chips). */
function result(high: number[], low?: number[]): ShowdownResult {
  const side = (half: "high" | "low", winners: number[]) => ({ rule: half === "high" ? "standard" : "a5-8", half, winners, best: null, perPlayer: [] }) as ShowdownResult["sides"][number];
  const sides = low === undefined ? [side("high", high)] : [side("high", high), side("low", low)];
  return { sides, wholePot: null };
}

const frac = (num: number, den: number) => ({ num, den });

describe("splitPot (06-house-rules §2)", () => {
  it("one winner takes it all; a tie splits evenly", () => {
    expect(splitPot(result([1]), 3, 600).amounts).toEqual([0, 600, 0]);
    expect(splitPot(result([0, 2]), 3, 600).amounts).toEqual([300, 0, 300]);
  });

  it("hi-lo: half each; no qualifying low → the high scoops", () => {
    expect(splitPot(result([0], [1]), 2, 600).amounts).toEqual([300, 300]);
    expect(splitPot(result([0], []), 2, 600).amounts).toEqual([600, 0]);
  });

  it("quartering: high alone plus half the low = 3/4, the other low = 1/4", () => {
    const s = splitPot(result([0], [0, 1]), 3, 800);
    expect(s.amounts).toEqual([600, 200, 0]);
    expect(s.shares).toEqual([frac(3, 4), frac(1, 4), frac(0, 1)]);
    expect(s.quartered).toBe(true);
  });

  it("the odd chip between halves goes to the high", () => {
    // 21 chips of 5: high 11 (55), low 10 (50).
    const s = splitPot(result([0], [1]), 2, 105, 5);
    expect(s.amounts).toEqual([55, 50]);
    expect(s.sides.map((x) => x.amount)).toEqual([55, 50]);
  });

  it("inside a half the odd chip goes to the winner closest to the button's left", () => {
    // High 55 between players 2 and 0: 11 chips → 6 and 5. Order from the button's left: 2, 0, 1.
    const s = splitPot(result([0, 2], [1]), 3, 105, 5, [2, 0, 1]);
    expect(s.amounts).toEqual([25, 50, 30]);
    expect(s.sides[0].oddChips).toEqual([2]);
    // Default order: seat 0 first.
    expect(splitPot(result([0, 2], [1]), 3, 105, 5).amounts).toEqual([30, 50, 25]);
  });

  it("rejects pots that are not whole chips and pots nobody wins", () => {
    expect(() => splitPot(result([0]), 2, 101, 5)).toThrow();
    expect(() => splitPot(result([]), 2, 100)).toThrow();
  });

  it("never loses or makes chips; parts differ by at most one chip inside a half", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 9 }),
        fc.integer({ min: 1, max: 5000 }),
        fc.constantFrom(1, 5, 25, 100),
        fc.integer({ min: 0, max: 1 << 20 }),
        (players, chips, unit, bits) => {
          const pick = (shift: number) => Array.from({ length: players }, (_, i) => i).filter((i) => (bits >> (i + shift)) & 1);
          const high = pick(0).length ? pick(0) : [0];
          const r = result(high, pick(10));
          const s = splitPot(r, players, chips * unit, unit);
          expect(s.amounts.reduce((a, b) => a + b, 0)).toBe(chips * unit);
          for (const side of s.sides) expect(Math.max(...side.each) - Math.min(...side.each)).toBeLessThanOrEqual(unit);
          if (s.sides.length === 2) expect(s.sides[0].amount - s.sides[1].amount).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });

  it("real O8 and Big O showdowns: every chip goes to a winner", () => {
    for (const id of ["o8", "plo8", "bigo"]) {
      const spec = getVariant(id);
      for (let i = 0; i < 200; i++) {
        const deck = shuffle(deckFor(spec.deck), createRng(`${id}:${i}`));
        const hands = Array.from({ length: 4 }, (_, p) => deck.slice(5 + p * spec.holeCards, 5 + (p + 1) * spec.holeCards));
        const r = showdown(spec, { hands, board: deck.slice(0, 5) });
        const s = splitPot(r, 4, 1000, 5);
        const winners = new Set(r.sides.flatMap((x) => x.winners));
        s.amounts.forEach((a, p) => expect(a > 0).toBe(winners.has(p)));
        expect(s.amounts.reduce((a, b) => a + b, 0)).toBe(1000);
      }
    }
  });
});
