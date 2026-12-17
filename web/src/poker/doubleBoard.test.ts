import { describe, expect, it } from "vitest";
import { createRng } from "./core/rng";
import { deckFor, shuffle } from "./core/cards";
import { showdown, type ShowdownResult } from "./showdown";
import { splitPot, splitSides, type PayoutSide } from "./betting/payout";
import { getVariant } from "./variants/registry";
import { groupFor } from "@/lib/groups";

const h = (s: string) => s.split(" ");
const v = getVariant;

/** Payout sides: [board, half, winners]. */
const sides = (...xs: [1 | 2, "high" | "low", number[]][]): PayoutSide[] =>
  xs.map(([board, half, winners]) => ({ board, half, rule: half === "high" ? "standard" : "a5-8", winners }));

describe("double board variants", () => {
  it("hold'em, Omaha and Omaha HI/LO each have a double-board game in their home group", () => {
    for (const [id, group, low] of [["nlhedb", "holdem", null], ["plodb", "omaha", null], ["plo8db", "omaha8", "a5-8"]] as const) {
      const spec = v(id);
      expect(spec.boards, id).toBe(2);
      expect(spec.low, id).toBe(low);
      expect(spec.drills, id).toEqual(["showdown", "payout"]);
      expect(groupFor(id).id, id).toBe(group);
    }
    expect(v("nlhedb").betting).toBe("NL");
    expect(v("plodb").betting).toBe("PL");
    expect(v("plo8db").betting).toBe("PL");
  });
});

describe("double board showdown: each board is judged on its own", () => {
  it("hold'em: a different winner on each board, sides tagged board 1 then board 2", () => {
    const r = showdown(v("nlhedb"), { hands: [h("AS AD"), h("7C 8C")], board: h("AH 2D 9S KC 3H"), board2: h("9C 10C JD 2S 4H") });
    expect(r.sides.map((s) => [s.board, s.half, s.winners])).toEqual([
      [1, "high", [0]],
      [2, "high", [1]],
    ]);
    expect(r.wholePot).toBeNull();
  });

  it("the same player winning both boards takes the whole pot", () => {
    const r = showdown(v("nlhedb"), { hands: [h("AS AD"), h("7C 2H")], board: h("AH 2D 9S KC 3H"), board2: h("AC 5D 9H QS 4C") });
    expect(r.wholePot).toEqual([0]);
  });

  it("Omaha HI/LO: board 1 high, board 1 low, board 2 high, board 2 low; a board with no low has an empty low side", () => {
    const r = showdown(v("plo8db"), {
      hands: [h("AS 2S KD KH"), h("QC QD 9S 9H")],
      board: h("3C 4D 8H KS JC"),
      board2: h("QS 10H 9C JD KC"),
    });
    expect(r.sides.map((s) => [s.board, s.half])).toEqual([
      [1, "high"],
      [1, "low"],
      [2, "high"],
      [2, "low"],
    ]);
    expect(r.sides[1].winners).toEqual([0]);
    expect(r.sides[3].winners).toEqual([]);
  });

  it("needs the second board", () => {
    expect(() => showdown(v("plodb"), { hands: [h("AS 2S KD KH")], board: h("3C 4D 8H KS JC") })).toThrow();
  });
});

describe("double board payout: half the pot to each board", () => {
  it("even pot: half to each board's winner", () => {
    expect(splitSides(sides([1, "high", [0]], [2, "high", [1]]), 2, 1000, 100).amounts).toEqual([500, 500]);
  });

  it("odd chip between boards goes to the board whose winner sits closest to the button's left (SB first)", () => {
    // 11 chips. Order from the button's left: 2 (SB), 0, 1 (button). Board 2's winner (seat 2) is first.
    const s = splitSides(sides([1, "high", [0]], [2, "high", [2]]), 3, 1100, 100, [2, 0, 1]);
    expect(s.amounts).toEqual([500, 0, 600]);
    expect(s.sides.map((x) => [x.board, x.amount])).toEqual([
      [1, 500],
      [2, 600],
    ]);
  });

  it("HI/LO: the high winners decide which board takes the odd chip, then each board halves high/low", () => {
    // 11 chips; order 0, 1, 2. Board 1 high: seat 1, board 2 high: seat 2 → board 1 gets 6 chips.
    // Board 1: high 3, low 3. Board 2 (5 chips): high 3 (odd chip to the high), low 2.
    const s = splitSides(sides([1, "high", [1]], [1, "low", [0]], [2, "high", [2]], [2, "low", [0]]), 3, 1100, 100);
    expect(s.amounts).toEqual([500, 300, 300]);
    expect(s.shares).toEqual([{ num: 1, den: 2 }, { num: 1, den: 4 }, { num: 1, den: 4 }]);
  });

  it("a board with no qualifying low: its high takes that board's half", () => {
    const s = splitSides(sides([1, "high", [0]], [1, "low", []], [2, "high", [1]], [2, "low", [2]]), 3, 800, 100);
    expect(s.amounts).toEqual([400, 200, 200]);
  });

  it("a tie inside a board's half: the odd chip to the tied winner closest to the button's left", () => {
    // 10 chips → 5 per board; board 1 split by seats 0 and 2 → 3 and 2, seat 2 first from the button.
    const s = splitSides(sides([1, "high", [0, 2]], [2, "high", [1]]), 3, 1000, 100, [2, 0, 1]);
    expect(s.amounts).toEqual([200, 500, 300]);
  });

  it("real deals: every chip goes to a winner of a board", () => {
    for (const id of ["nlhedb", "plodb", "plo8db"]) {
      const spec = v(id);
      for (let n = 0; n < 200; n++) {
        const deck = shuffle(deckFor("standard"), createRng(`${id}:${n}`));
        const hands = [0, 1, 2].map((p) => deck.slice(10 + p * spec.holeCards, 10 + (p + 1) * spec.holeCards));
        const r: ShowdownResult = showdown(spec, { hands, board: deck.slice(0, 5), board2: deck.slice(5, 10) });
        const split = splitPot(r, 3, 1030, 10);
        expect(split.amounts.reduce((a, b) => a + b, 0)).toBe(1030);
        const winners = new Set(r.sides.flatMap((s) => s.winners));
        split.amounts.forEach((a, seat) => expect(a > 0).toBe(winners.has(seat)));
      }
    }
  });
});
