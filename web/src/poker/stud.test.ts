import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { FULL_DECK } from "./core/cards";
import { compareShowing, firstToAct, oddChipByCard, showing, ShowingKind } from "./stud";

describe("stud: bring-in on 3rd street", () => {
  it("stud: the lowest door card; a tie goes to the lower suit (clubs lowest)", () => {
    expect(firstToAct([["KS"], ["3H"], ["3C"], ["4D"]], "high")).toEqual({ seat: 2, reason: "bringIn", tied: [1, 2], card: "3C" });
    // APT's own example: 3♣ and 3♥ → 3♣.
    expect(firstToAct([["3H"], ["3C"]], "high").seat).toBe(1);
    // A is high in stud: the 2 brings in, not the ace.
    expect(firstToAct([["AC"], ["2S"]], "high")).toMatchObject({ seat: 1, tied: [1] });
  });

  it("razz: the highest door card, A counting low; a tie goes to the higher suit", () => {
    expect(firstToAct([["AS"], ["KC"], ["QD"]], "low")).toMatchObject({ seat: 1, tied: [1] });
    expect(firstToAct([["KC"], ["5D"], ["KS"]], "low")).toEqual({ seat: 2, reason: "bringIn", tied: [0, 2], card: "KS" });
    expect(firstToAct([["AS"], ["2C"]], "low").seat).toBe(1);
  });

  it("folded seats are skipped", () => {
    expect(firstToAct([null, ["9C"], ["5H"]], "high").seat).toBe(2);
  });
});

describe("stud: first to act from 4th street", () => {
  it("reads pairs, two pair, trips; straights and flushes showing count for nothing", () => {
    expect(showing(["9C", "9D"]).kind).toBe(ShowingKind.Pair);
    expect(showing(["9C", "9D", "4S", "4H"])).toEqual({ kind: ShowingKind.TwoPair, ranks: [7, 2] });
    expect(showing(["7C", "7D", "7S", "AH"]).kind).toBe(ShowingKind.Trips);
    expect(showing(["5H", "6H", "7H", "8H"]).kind).toBe(ShowingKind.HighCard);
  });

  it("stud: the best hand showing; a pair beats any high cards", () => {
    expect(firstToAct([["AS", "KS"], ["2C", "2D"], ["QH", "JH"]], "high")).toMatchObject({ seat: 1, reason: "showing", tied: [1] });
    expect(firstToAct([["AS", "KS", "QS", "JS"], ["2C", "2D", "3H", "7C"]], "high").seat).toBe(1);
    expect(firstToAct([["KC", "KD", "3H"], ["KS", "KH", "2H"]], "high").seat).toBe(0);
  });

  it("stud: same ranks showing → the highest card by suit acts first", () => {
    expect(firstToAct([["KH", "7S"], ["KS", "7D"], ["5C", "9D"]], "high")).toEqual({ seat: 1, reason: "showing", tied: [0, 1], card: "KS" });
    // Pairs: the higher card of the pair by suit (both 9s here, the spade wins).
    expect(firstToAct([["9C", "9D", "4H"], ["9H", "9S", "4C"]], "high")).toMatchObject({ seat: 1, card: "9S" });
  });

  it("razz: the lowest hand showing; pairs are bad, A is low", () => {
    expect(firstToAct([["2C", "2D"], ["KS", "QS"]], "low")).toMatchObject({ seat: 1, tied: [1] });
    expect(firstToAct([["7C", "4D"], ["6S", "5H"], ["AS", "8H"]], "low").seat).toBe(1);
    expect(firstToAct([["AS", "3H", "7C"], ["2C", "3D", "7D"]], "low").seat).toBe(0);
  });

  it("razz: same ranks showing → the lowest card by suit acts first", () => {
    expect(firstToAct([["7C", "4H"], ["7S", "4D"]], "low")).toEqual({ seat: 1, reason: "showing", tied: [0, 1], card: "4D" });
    expect(firstToAct([["AS", "5C"], ["AH", "5D"]], "low")).toMatchObject({ seat: 1, card: "AH" });
  });

  it("the answer does not depend on where the seats sit", () => {
    fc.assert(
      fc.property(
        fc.shuffledSubarray([...FULL_DECK], { minLength: 12, maxLength: 12 }),
        fc.integer({ min: 1, max: 4 }),
        fc.constantFrom("high" as const, "low" as const),
        fc.integer({ min: 0, max: 5 }),
        (cards, n, dir, rot) => {
          const hands = [0, 1, 2].map((p) => cards.slice(p * 4, p * 4 + n));
          const a = firstToAct(hands, dir);
          const turned = hands.map((_, i) => hands[(i + rot) % 3]);
          const b = firstToAct(turned, dir);
          expect(b.card).toBe(a.card);
          // From 4th street nobody shows a better hand (3rd street brings in the worst card).
          const aceLow = dir === "low";
          if (n > 1) for (const h of hands) expect(compareShowing(showing(h, aceLow), showing(hands[a.seat], aceLow), dir)).toBeLessThanOrEqual(0);
        },
      ),
    );
  });
});

describe("stud: odd chip between tied winners (06 §2)", () => {
  it("top card by suit: higher first in a high half, lower first in a low half (A low)", () => {
    const order = (hands: string[][], low: boolean) => oddChipByCard(hands.map((_, i) => i), (seat) => hands[seat], low);
    expect(order([["KC", "QD", "JD", "10D", "9D"], ["KD", "QC", "JC", "10C", "9C"]], false)).toEqual([1, 0]);
    expect(order([["8S", "6C", "4C", "2C", "AC"], ["8C", "6S", "4S", "2S", "AS"], ["8D", "6H", "4H", "2H", "AH"]], true)).toEqual([1, 2, 0]);
    expect(order([["5S", "4C", "3C", "2C", "AC"], ["5H", "4S", "3S", "2S", "AS"]], true)).toEqual([1, 0]);
  });
});
