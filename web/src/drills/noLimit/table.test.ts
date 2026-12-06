import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { generateNoLimit } from "./noLimit";
import { seatPositions, tableView } from "./table";

describe("seatPositions", () => {
  it("names every seat from the blinds to the button", () => {
    expect(seatPositions(2)).toEqual(["BTN/SB", "BB"]);
    expect(seatPositions(3)).toEqual(["SB", "BB", "BTN"]);
    expect(seatPositions(4)).toEqual(["SB", "BB", "UTG", "BTN"]);
    expect(seatPositions(6)).toEqual(["SB", "BB", "UTG", "HJ", "CO", "BTN"]);
    expect(seatPositions(9)).toEqual(["SB", "BB", "UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO", "BTN"]);
  });
  it("never repeats a name", () => {
    for (let n = 2; n <= 9; n++) expect(new Set(seatPositions(n)).size).toBe(n);
  });
});

describe("tableView", () => {
  const questions = Array.from({ length: 200 }, (_, i) =>
    generateNoLimit(createRng(`table:${i}`), 2 + (i % 8)),
  );

  it("before any action only the blinds are in (preflop), nothing postflop", () => {
    for (const q of questions) {
      const v = tableView(q, 0);
      const bets = v.seats.map((s) => s.bet);
      if (q.street === "preflop") expect(bets.slice(0, 2)).toEqual([q.blinds.small, q.blinds.big]);
      expect(bets.slice(q.street === "preflop" ? 2 : 0).every((b) => b === 0)).toBe(true);
      expect(v.toAct).toBe(q.actions[0]?.seat ?? q.target);
    }
  });

  it("at the end the highest bet in front of anyone is the question's current bet, and the target is to act", () => {
    for (const q of questions) {
      const v = tableView(q);
      expect(Math.max(...v.seats.map((s) => s.bet))).toBe(Math.max(q.currentBet, q.street === "preflop" ? q.blinds.big : 0));
      expect(v.toAct).toBe(q.target);
      expect(v.seats[q.target].folded).toBe(false);
      expect(v.seats.flatMap((s) => s.actions).map((a) => a.order).sort((a, b) => a - b)).toEqual(q.actions.map((_, i) => i + 1));
    }
  });

  it("each bet, raise or all-in leaves exactly that total in front of the seat", () => {
    for (const q of questions)
      q.actions.forEach((s, i) => {
        if (s.to === undefined) return;
        expect(tableView(q, i + 1).seats[s.seat].bet).toBe(s.to);
      });
  });
});
