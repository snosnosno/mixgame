import { describe, expect, it } from "vitest";
import { actLimit, canRaiseLimit, limitRaiseTo, limitRound, type LimitTable } from "./limitRound";
import type { NLAction } from "./noLimit";

const table = (players: number, unit: number): LimitTable => ({ round: limitRound(unit), seats: Array.from({ length: players }, () => ({ committed: 0, actedAt: null, allIn: false, folded: false })) });
const play = (t: LimitTable, ...actions: NLAction[]) => actions.reduce(actLimit, t);

describe("a limit stud round", () => {
  it("completes the bring-in to the small bet, which is bet 1, and stops at five bets", () => {
    let t = play(table(3, 400), { seat: 0, kind: "bringIn", to: 100 });
    expect([t.round.bets, t.round.currentBet, limitRaiseTo(t)]).toEqual([0, 100, 400]);
    t = play(t, { seat: 1, kind: "complete", to: 400 }, { seat: 2, kind: "raise", to: 800 }, { seat: 0, kind: "raise", to: 1200 }, { seat: 1, kind: "raise", to: 1600 }, { seat: 2, kind: "raise", to: 2000 });
    expect(t.round.bets).toBe(5);
    expect(canRaiseLimit(t, 0)).toBe(false);
    expect(() => play(t, { seat: 0, kind: "raise", to: 2400 })).toThrow();
    expect(play(t, { seat: 0, kind: "call" }).seats[0].committed).toBe(2000);
  });

  it("lets the bring-in player complete at once, and nobody bet another amount", () => {
    expect(play(table(2, 500), { seat: 0, kind: "complete", to: 500 }).round.bets).toBe(1);
    expect(() => play(table(2, 500), { seat: 0, kind: "bet", to: 600 })).toThrow();
    expect(() => play(table(2, 500), { seat: 0, kind: "bringIn", to: 500 })).toThrow();
  });

  const bet = { seat: 0, kind: "bet", to: 800 } as const;
  it("takes an all-in of half a bet as a raise: the next one goes on from it", () => {
    const t = play(table(3, 800), bet, { seat: 1, kind: "allIn", to: 1200 });
    expect([t.round.bets, limitRaiseTo(t), canRaiseLimit(t, 0), canRaiseLimit(t, 2)]).toEqual([2, 2000, true, true]);
  });
  it("takes a smaller all-in as a call: only a player who has not acted may raise, to the full amount", () => {
    const t = play(table(3, 800), bet, { seat: 1, kind: "allIn", to: 1100 });
    expect([t.round.bets, t.round.currentBet, limitRaiseTo(t), canRaiseLimit(t, 0), canRaiseLimit(t, 2)]).toEqual([1, 1100, 1600, false, true]);
    expect(canRaiseLimit(play(t, { seat: 2, kind: "raise", to: 1600 }), 0)).toBe(true);
  });
  it("lets the bring-in player raise an all-in of half the small bet", () => {
    const t = play(table(3, 400), { seat: 0, kind: "bringIn", to: 100 }, { seat: 1, kind: "allIn", to: 200 });
    expect([t.round.bets, canRaiseLimit(t, 0), limitRaiseTo(t)]).toEqual([1, true, 600]);
  });
  it("lets who only called the bring-in raise it too, but not a smaller all-in", () => {
    const called = play(table(4, 400), { seat: 0, kind: "bringIn", to: 100 }, { seat: 1, kind: "call" });
    expect(canRaiseLimit(play(called, { seat: 2, kind: "allIn", to: 200 }), 1)).toBe(true);
    expect(canRaiseLimit(play(called, { seat: 2, kind: "allIn", to: 150 }), 1)).toBe(false);
  });
});
