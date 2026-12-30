import { describe, expect, it } from "vitest";
import { sameChips } from "./lots";

const chips = (place: string, ...values: number[]) => values.map((value) => ({ place, value }));

describe("sameChips", () => {
  it("chips that lie where they are wanted stay", () => {
    const now = [...chips("pot", 100, 100, 500), ...chips("s0", 100)];
    expect(sameChips(now, now)).toEqual([0, 1, 2, 3]);
  });

  it("chips pushed to a stack are those of the top of the pot", () => {
    const now = chips("pot", 100, 100, 100);
    expect(sameChips(now, [...chips("pot", 100, 100), ...chips("s0", 100)])).toEqual([0, 1, 2]);
    expect(sameChips(now, [...chips("pot", 100), ...chips("s0", 100, 100)])).toEqual([0, 2, 1]);
  });

  it("change is new, and no chip is used twice", () => {
    expect(sameChips(chips("pot", 500), chips("pot", 100, 100))).toEqual([null, null]);
    const same = sameChips([...chips("pot", 100), ...chips("s0", 100)], [...chips("s1", 100, 100, 100)]);
    expect(new Set(same.filter((i) => i !== null)).size).toBe(2);
    expect(same.filter((i) => i === null)).toHaveLength(1);
  });
});
