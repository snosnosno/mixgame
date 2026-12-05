import { describe, expect, it } from "vitest";
import { APT_HOUSE_RULES } from "../rules/houseRules";
import { betsLeft, capAmount, isCapped, limitBetSize } from "./fixedLimit";
import { afterAllIn, afterRaise, canRaise, isFullRaise, minRaiseTo, preflopRound, streetRound } from "./noLimit";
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

// Poker TDA Rules 2026 v1.1: Rule 45-A (minimum raise) and Rule 49-A (re-opening the bet).
describe("NL short all-ins (TDA 45-A, 49-A)", () => {
  it("postflop: the first bet is at least the big blind", () => {
    const r = streetRound(200);
    expect(minRaiseTo(r)).toBe(200);
    expect(isFullRaise(r, 199)).toBe(false);
    expect(minRaiseTo(afterRaise(r, 600))).toBe(1200);
  });
  it("a short all-in does not change the minimum raise size", () => {
    // 100/200: A bets 1000 on the flop, B all-in 1400 (short by 600) → next raise at least 2400.
    const r = afterAllIn(afterRaise(streetRound(200), 1000), 1400);
    expect(r.currentBet).toBe(1400);
    expect(r.lastRaiseSize).toBe(1000);
    expect(minRaiseTo(r)).toBe(2400);
  });
  it("a short all-in does not re-open the action for a player who already acted", () => {
    const r = afterAllIn(afterRaise(streetRound(200), 1000), 1400);
    expect(canRaise(r, 1000)).toBe(false); // A faces only 400 more
    expect(canRaise(r, null)).toBe(true); // a player still to act may raise
  });
  it("cumulative short all-ins that add up to a full raise re-open it", () => {
    // A bets 1000, B all-in 1400 (+400), C all-in 2100 (+700): A now faces 1100 ≥ 1000.
    const r = afterAllIn(afterAllIn(afterRaise(streetRound(200), 1000), 1400), 2100);
    expect(r.lastRaiseSize).toBe(1000);
    expect(canRaise(r, 1000)).toBe(true);
    expect(minRaiseTo(r)).toBe(3100); // the last full raise is still 1000
    // B's caller who matched 1400 faces only 700: not re-opened for them.
    expect(canRaise(r, 1400)).toBe(false);
  });
  it("an all-in of a full raise or more is a raise", () => {
    const r = afterAllIn(afterRaise(streetRound(200), 1000), 2500);
    expect(r.lastRaiseSize).toBe(1500);
    expect(canRaise(r, 1000)).toBe(true);
    expect(minRaiseTo(r)).toBe(4000);
  });
  it("an all-in for less than the bet is a call and changes nothing", () => {
    const r = afterRaise(streetRound(200), 1000);
    expect(afterAllIn(r, 700)).toEqual(r);
  });
  it("preflop: an all-in under a min-raise does not re-open for the limpers", () => {
    // 100/200: A calls 200, B all-in 300 (+100 < 200) → A may only call.
    const r = afterAllIn(preflopRound(200), 300);
    expect(canRaise(r, 200)).toBe(false);
    expect(minRaiseTo(r)).toBe(500);
    // The big blind posted but has not acted: the option to raise stays.
    expect(canRaise(r, null)).toBe(true);
  });
});
