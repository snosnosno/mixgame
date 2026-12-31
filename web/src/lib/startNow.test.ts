import { describe, expect, it } from "vitest";
import { askStart, takeStart } from "./startNow";

describe("starting at once", () => {
  it("starts the asked page once", () => {
    askStart("/dealing/?game=plo", 0);
    expect(takeStart("/dealing/", 1000)).toBe(true);
    expect(takeStart("/dealing/", 1000)).toBe(false);
  });
  it("never starts another page, one nobody asked for, or one asked for long ago", () => {
    expect(takeStart("/dealing/", 0)).toBe(false);
    askStart("/games/plo/showdown/", 0);
    expect(takeStart("/games/plo/payout/", 1)).toBe(false);
    expect(takeStart("/games/plo/showdown/", 2)).toBe(false);
    askStart("/games/plo/showdown/", 0);
    expect(takeStart("/games/plo/showdown/", 60_000)).toBe(false);
  });
});
