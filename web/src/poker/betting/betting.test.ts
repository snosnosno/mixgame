import { describe, expect, it } from "vitest";
import { APT_HOUSE_RULES, decodeShortDeck, encodeShortDeck, isDefaultRules, resolveHouseRules } from "../rules/houseRules";
import { betsLeft, capAmount, isCapped, limitBetSize } from "./fixedLimit";
import { afterRaise, minRaiseTo, preflopRound } from "./noLimit";
import { postflopPotLimit, potRaiseTo, preflopPotLimit } from "./potLimit";
import { act, startTable } from "./noLimit";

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

describe("potRaiseTo (pot-limit table)", () => {
  it("06 example: 100/200, first POT 700, the next POT 2,400", () => {
    let t = startTable(6, { small: 100, big: 200 }, "preflop");
    expect(potRaiseTo(t, 2)).toBe(700);
    t = act(t, { seat: 2, kind: "raise", to: 700 });
    expect(potRaiseTo(t, 3)).toBe(2400);
  });
  it("re-raise: the raiser's own bet is not counted twice", () => {
    // UTG raises to 700, the next raise is 2,400, folds round to UTG.
    // Table 100 + 200 + 700 + 2,400 = 3,400; UTG calls 1,700 → pot 5,100 → raise to 2,400 + 5,100 = 7,500.
    // Counting UTG's 700 twice would give 8,200.
    let t = startTable(6, { small: 100, big: 200 }, "preflop");
    t = act(t, { seat: 2, kind: "raise", to: 700 });
    t = act(t, { seat: 3, kind: "fold" });
    t = act(t, { seat: 4, kind: "raise", to: 2400 });
    for (const seat of [5, 0, 1]) t = act(t, { seat, kind: "fold" });
    expect(potRaiseTo(t, 2)).toBe(7500);
  });
  it("the big blind's own blind is part of its call", () => {
    let t = startTable(3, { small: 100, big: 200 }, "preflop");
    t = act(t, { seat: 2, kind: "raise", to: 700 });
    t = act(t, { seat: 0, kind: "fold" });
    // 100 + 700 + call 500 = 1,500 pot (with own 200) → 700 + 1,500 = 2,200.
    expect(potRaiseTo(t, 1)).toBe(2200);
  });
  it("postflop: a pot bet is the pot; facing a bet the calculator agrees", () => {
    let t = startTable(3, { small: 100, big: 200 }, "postflop");
    expect(potRaiseTo(t, 0, 5000)).toBe(5000);
    t = act(t, { seat: 0, kind: "bet", to: 2500 });
    expect(potRaiseTo(t, 1, 5000)).toBe(postflopPotLimit(5000, [2500], labels).potLimit);
  });
});

describe("calculator re-raise (own chips excluded)", () => {
  it("agrees with the table: UTG 700, then 2,400, UTG re-pots to 7,500", () => {
    expect(preflopPotLimit(100, 200, [700, 2400], labels, 700).potLimit).toBe(7500);
    // The big blind facing 700: its 200 is part of the call.
    expect(preflopPotLimit(100, 200, [700], labels, 200).potLimit).toBe(2200);
    // Without own, the old count stays.
    expect(preflopPotLimit(100, 200, [700], labels).potLimit).toBe(2400);
  });
  it("postflop: bet 1,000 into 3,000, raise to 4,000, the bettor re-pots", () => {
    // Pot 3,000 + 1,000 + 4,000 − own 1,000 = 7,000; + 4,000 × 2 = 15,000.
    const r = postflopPotLimit(3000, [1000, 4000], { ...labels, own: "me" }, 1000);
    expect(r.potLimit).toBe(15000);
    expect(r.explanation).toContain("− 1,000(me)");
  });
});
