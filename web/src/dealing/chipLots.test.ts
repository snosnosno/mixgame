import { describe, expect, it } from "vitest";
import { carry, fits, lotsOf, rowOf, settle } from "./chipLots";
import { share } from "./chipWork";

const row = (left: number, ...piles: number[]) => ({ value: 100, left, piles });

describe("cutting a pot by hand", () => {
  it("puts down as many chips as the dealer holds", () => {
    expect(rowOf(100, carry(100, lotsOf(row(12, 0, 0)), null, 0, 5))).toEqual(row(7, 5, 0));
    expect(rowOf(100, carry(100, lotsOf(row(7, 5, 0)), null, 1, 3))).toEqual(row(4, 5, 3));
    // Level piles can grow again.
    expect(rowOf(100, carry(100, lotsOf(row(6, 3, 3)), null, 0, 4))).toEqual(row(2, 7, 3));
  });

  it("sizes the chips against the pile beside it; the rest goes back", () => {
    expect(rowOf(100, carry(100, lotsOf(row(7, 5, 0)), null, 1, 7))).toEqual(row(2, 5, 5));
    // The whole stack on one pile, then half of it over to the other.
    expect(rowOf(100, carry(100, lotsOf(row(0, 12, 0)), 0, 1, 12))).toEqual(row(0, 6, 6));
    expect(rowOf(100, carry(100, lotsOf(row(0, 5, 0)), 0, 1, 4))).toEqual(row(0, 3, 2));
    // The odd chip can still change its owner.
    expect(rowOf(100, carry(100, lotsOf(row(0, 3, 2)), 0, 1, 1))).toEqual(row(0, 2, 3));
    expect(fits(row(0, 3, 2), 0, 1, 3)).toBe(1);
    // Two odd chips are not for one winner.
    expect(fits(row(2, 3, 3, 3), null, 0, 2)).toBe(1);
    expect(fits(row(0, 9, 0, 0), 0, 1, 3)).toBe(3);
    expect(fits(row(0, 5, 5), 0, null, 5)).toBe(5);
  });

  it("keeps every chip the same one", () => {
    const lots = carry(100, lotsOf(row(6, 2, 0)), null, 1, 4);
    expect(lots).toEqual({ stack: [0, 1, 4, 5], piles: [[6, 7], [2, 3]] });
    expect(carry(100, lots, 1, null, 2)).toEqual({ stack: [0, 1, 4, 5, 2, 3], piles: [[6, 7], []] });
    expect(carry(100, lots, 1, 1, 2)).toBe(lots);
    for (const next of [share(row(4, 2, 2), 1), share(row(4, 2, 2), -1), row(8, 0, 0)]) {
      const now = settle(lots, next);
      expect(rowOf(100, now)).toEqual(next);
      expect([...now.stack, ...now.piles.flat()].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    }
  });
});
