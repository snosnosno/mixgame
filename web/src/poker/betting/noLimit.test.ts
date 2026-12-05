import { describe, expect, it } from "vitest";
import { act, actAll, canRaise, facedIncrease, minRaiseTo, raiseEffect, startTable, toCall, type NLAction } from "./noLimit";

const blinds = { small: 100, big: 200 };
const run = (players: number, street: "preflop" | "postflop", actions: NLAction[], b = blinds) => actAll(startTable(players, b, street), actions);

describe("APT minimum raise", () => {
  it("100/200, raise to 500 (a 300 raise) → next raise at least to 800", () => {
    const t = run(4, "preflop", [{ seat: 2, kind: "raise", to: 500 }]);
    expect(minRaiseTo(t.round)).toBe(800);
    expect(() => act(t, { seat: 3, kind: "raise", to: 700 })).toThrow();
    expect(minRaiseTo(act(t, { seat: 3, kind: "raise", to: 800 }).round)).toBe(1100);
  });

  it("preflop with no raise: the minimum raise is to two big blinds", () => {
    expect(minRaiseTo(startTable(6, blinds, "preflop").round)).toBe(400);
  });

  it("postflop: the minimum bet is the big blind, then raises go by the bet size", () => {
    const t = startTable(3, blinds, "postflop");
    expect(minRaiseTo(t.round)).toBe(200);
    expect(minRaiseTo(act(t, { seat: 0, kind: "bet", to: 600 }).round)).toBe(1200);
  });
});

// TDA Rule 45 (Raise Amounts) and Rule 49-A (Re-Opening the Bet), pokertda.com, checked 2026-12-05.
describe("TDA 49-A: short all-ins do not reopen the betting", () => {
  it("a short all-in leaves the minimum raise at the last full raise", () => {
    // 100/200: A raises to 600 (a 400 raise), B is all-in for 800 (only +200).
    const t = run(5, "preflop", [
      { seat: 2, kind: "raise", to: 600 },
      { seat: 3, kind: "allIn", to: 800 },
    ]);
    expect(raiseEffect({ currentBet: 600, lastRaiseSize: 400, bigBlind: 200 }, 800)).toBe("short");
    expect(t.round.currentBet).toBe(800);
    expect(minRaiseTo(t.round)).toBe(1200); // 800 + 400, not 800 + 200
  });

  it("the first bettor facing less than a full raise may only call or fold", () => {
    // Postflop: A bets 200, B all-in 300 (short by 100), C calls. Back to A: faces 100 < 200.
    const t = run(3, "postflop", [
      { seat: 0, kind: "bet", to: 200 },
      { seat: 1, kind: "allIn", to: 300 },
      { seat: 2, kind: "call" },
    ]);
    expect(facedIncrease(t, 0)).toBe(100);
    expect(canRaise(t, 0)).toBe(false);
    expect(toCall(t, 0)).toBe(100);
    expect(() => act(t, { seat: 0, kind: "raise", to: 900 })).toThrow();
    expect(() => act(t, { seat: 0, kind: "allIn", to: 2000 })).toThrow();
    // A can still call, and C (who called the all-in) may not raise either.
    expect(act(t, { seat: 0, kind: "call" }).seats[0].committed).toBe(300);
  });

  it("an all-in of a full raise reopens the betting", () => {
    const t = run(3, "postflop", [
      { seat: 0, kind: "bet", to: 200 },
      { seat: 1, kind: "allIn", to: 400 },
      { seat: 2, kind: "call" },
    ]);
    expect(raiseEffect({ currentBet: 200, lastRaiseSize: 200, bigBlind: 200 }, 400)).toBe("full");
    expect(canRaise(t, 0)).toBe(true);
    expect(minRaiseTo(t.round)).toBe(600);
  });

  it("several short all-ins that add up to a full raise reopen it (cumulative)", () => {
    // A bets 200, B all-in 300 (+100), C all-in 400 (+100): A faces 200 = a full bet.
    const t = run(4, "postflop", [
      { seat: 0, kind: "bet", to: 200 },
      { seat: 1, kind: "allIn", to: 300 },
      { seat: 2, kind: "allIn", to: 400 },
      { seat: 3, kind: "call" },
    ]);
    expect(t.round.lastRaiseSize).toBe(200);
    expect(canRaise(t, 0)).toBe(true);
    // Minimum raise is still the last full bet or raise (TDA 49-A).
    expect(minRaiseTo(t.round)).toBe(600);
    // D called the 400 after both all-ins, so D did not face anything new.
    expect(canRaise(t, 3)).toBe(false);
  });

  it("short all-ins that stay below a full raise together do not reopen it", () => {
    const t = run(4, "postflop", [
      { seat: 0, kind: "bet", to: 400 },
      { seat: 1, kind: "allIn", to: 500 },
      { seat: 2, kind: "allIn", to: 700 },
      { seat: 3, kind: "call" },
    ]);
    expect(facedIncrease(t, 0)).toBe(300);
    expect(canRaise(t, 0)).toBe(false);
  });

  it("a later full raise reopens it for everyone who acted before", () => {
    const t = run(4, "postflop", [
      { seat: 0, kind: "bet", to: 200 },
      { seat: 1, kind: "allIn", to: 300 },
      { seat: 2, kind: "raise", to: 600 }, // +300 over 300: a full raise
    ]);
    expect(canRaise(t, 0)).toBe(true);
    expect(minRaiseTo(t.round)).toBe(900);
  });

  it("the big blind keeps the option after limps, and a player who has not acted may always raise", () => {
    let t = run(3, "preflop", [
      { seat: 2, kind: "call" },
      { seat: 0, kind: "call" },
    ]);
    expect(canRaise(t, 1)).toBe(true);
    t = act(t, { seat: 1, kind: "check" });
    expect(t.seats[1].actedAt).toBe(200);
  });

  it("an all-in below the call is only a call", () => {
    const t = run(3, "postflop", [
      { seat: 0, kind: "bet", to: 600 },
      { seat: 1, kind: "allIn", to: 250 },
    ]);
    expect(t.round.currentBet).toBe(600);
    expect(minRaiseTo(t.round)).toBe(1200);
  });
});
