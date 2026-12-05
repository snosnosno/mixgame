import { describe, expect, it } from "vitest";
import { APT_HOUSE_RULES, decodeShortDeck, encodeShortDeck, isDefaultRules, resolveHouseRules } from "../rules/houseRules";
import { betsLeft, capAmount, isCapped, limitBetSize } from "./fixedLimit";
import { afterRaise, minRaiseTo, preflopRound } from "./noLimit";
import { postflopPotLimit, preflopPotLimit } from "./potLimit";

const labels = { sb: "SB", bb: "BB", bet: "bet", basePot: "pot" };

// Numbers from plan/06-house-rules.md §1 (APT poker rules, Texas Hold'em page, checked 2026-12-05).
describe("06-house-rules examples", () => {
  it("NL: 100/200, raise to 500 (a 300 raise) → next raise at least to 800", () => {
    const round = preflopRound(200);
    expect(minRaiseTo(round)).toBe(400);
    expect(minRaiseTo(afterRaise(round, 500))).toBe(800);
  });
  it("NL: a raise below the minimum is rejected", () => {
    expect(() => afterRaise(afterRaise(preflopRound(200), 500), 700)).toThrow();
  });
  it("PL: 100/200, first POT is 700, the next POT is 2,400", () => {
    const first = preflopPotLimit(100, 200, [], labels);
    expect(first.potLimit).toBe(700);
    expect(preflopPotLimit(100, 200, [first.potLimit], labels).potLimit).toBe(2400);
  });
  it("PL postflop: pot 5,000 facing 2,500 → raise to 12,500", () => {
    expect(postflopPotLimit(5000, [2500], labels).potLimit).toBe(12500);
  });
  it("limit cap: one bet + four raises = five bets", () => {
    expect(APT_HOUSE_RULES.limitCap).toBe(5);
    expect(betsLeft(1)).toBe(4); // after the opening bet, four raises remain
    expect(isCapped(4)).toBe(false);
    expect(isCapped(5)).toBe(true);
    expect(capAmount(100)).toBe(500);
    expect(betsLeft(3, { ...APT_HOUSE_RULES, limitCap: 4 })).toBe(1);
  });
  it("limit: small bet for the first two rounds, big bet after", () => {
    const stakes = { small: 100, big: 200 };
    expect([0, 1, 2, 3].map((r) => limitBetSize(r, stakes))).toEqual([100, 100, 200, 200]);
    // Single draw: two rounds, big bet after the draw.
    expect([0, 1].map((r) => limitBetSize(r, stakes, 2))).toEqual([100, 200]);
  });
});

describe("house rule choices", () => {
  it("APT stays APT when nothing changes", () => {
    expect(resolveHouseRules()).toBe(APT_HOUSE_RULES);
    expect(resolveHouseRules({ shortDeck: { flushBeatsFullHouse: true, tripsBeatStraight: true } })).toBe(APT_HOUSE_RULES);
    expect(isDefaultRules(resolveHouseRules({ shortDeck: null }))).toBe(true);
  });
  it("a changed short-deck order gets its own id and round-trips through a link", () => {
    const r = resolveHouseRules({ shortDeck: { flushBeatsFullHouse: true, tripsBeatStraight: false } });
    expect(r.id).toBe("apt+sd10");
    expect(r.shortDeck).toEqual({ flushBeatsFullHouse: true, tripsBeatStraight: false });
    expect(r.limitCap).toBe(5);
    expect(decodeShortDeck(encodeShortDeck(r.shortDeck))).toEqual(r.shortDeck);
    expect(decodeShortDeck("2x")).toBeNull();
    expect(decodeShortDeck(null)).toBeNull();
  });
});
