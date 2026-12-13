import { describe, expect, it } from "vitest";
import { HandCategory, type HighHand } from "./eval/high";
import type { LowHand } from "./eval/lowA5";
import { APT_HOUSE_RULES } from "./rules/houseRules";
import { playableHands, showdown } from "./showdown";
import { getVariant } from "./variants/registry";

const h = (s: string) => s.split(" ");
const v = getVariant;

describe("hold'em", () => {
  it("the board plays: both players split a board straight", () => {
    const r = showdown(v("nlhe"), { hands: [h("2C 3D"), h("2H 4S")], board: h("10S JD QC KH AS") });
    expect(r.high!.winners).toEqual([0, 1]);
    expect(r.wholePot).toEqual([0, 1]);
  });
  it("one hole card can play (kicker)", () => {
    const r = showdown(v("nlhe"), { hands: [h("KC 2D"), h("QH 3S")], board: h("AS AD 8C 7H 4S") });
    expect(r.high!.winners).toEqual([0]);
    expect(r.high!.best!.cards).toContain("KC");
  });
});

describe("omaha 2 + 3", () => {
  it("four flush cards on board + one suited hole card is not a flush", () => {
    const r = showdown(v("plo"), { hands: [h("AH KS QD 2C")], board: h("3H 7H 9H JH 4S") });
    expect(r.high!.best!.category).not.toBe(HandCategory.Flush);
    const two = showdown(v("plo"), { hands: [h("AH 2H QD 2C")], board: h("3H 7H 9H JH 4S") });
    expect(two.high!.best!.category).toBe(HandCategory.Flush);
  });
  it("pocket pair + board pair is quads; one hole card + board pair is only trips", () => {
    const r = showdown(v("plo"), { hands: [h("KS KD 2C 3D")], board: h("KH KC 7S 8D 9H") });
    expect(r.high!.best!.category).toBe(HandCategory.FourOfAKind);
    const r2 = showdown(v("plo"), { hands: [h("KS 2D 3C 4D")], board: h("KH KC 7S 8D QH") });
    expect(r2.high!.best!.category).toBe(HandCategory.ThreeOfAKind);
  });
  it("board trips + a pocket pair is a full house (the board's trips play with two hole cards)", () => {
    const r = showdown(v("plo"), { hands: [h("AS AD 2C 3D")], board: h("KH KC KD 8D 9H") });
    expect(r.high!.best!.category).toBe(HandCategory.FullHouse);
  });
  it("PLO5 / PLO6 / Big O hands use exactly 2 hole cards", () => {
    expect(playableHands(v("plo5"), h("AS KS QS JS 10S"), h("2C 3C 4C 5C 6C"))).toHaveLength(100);
    expect(playableHands(v("plo6"), h("AS KS QS JS 10S 9S"), h("2C 3C 4C 5C 6C"))).toHaveLength(150);
  });
});

describe("hi-lo split (PLO8 / Stud8)", () => {
  it("no qualifying low → the high hand takes the whole pot", () => {
    const r = showdown(v("plo8"), { hands: [h("AS KS QD JD"), h("2C 3C 9H 10H")], board: h("KH 9D 9C 10S QC") });
    expect(r.low!.winners).toEqual([]);
    expect(r.wholePot).toEqual(r.high!.winners);
  });
  it("high and low can use different hole cards; scoop when one player wins both", () => {
    const r = showdown(v("plo8"), { hands: [h("AS 2S KD KH"), h("QC QS JD 10H")], board: h("KS 3D 5C 8H QD") });
    expect(r.high!.winners).toEqual([0]); // set of kings
    expect(r.low!.winners).toEqual([0]); // 8-5-3-2-A
    expect((r.low!.best as LowHand).ranks).toEqual([8, 5, 3, 2, 1]);
    expect(r.wholePot).toEqual([0]);
  });
  it("counterfeit: A-2 loses the low to A-3 when the board brings a deuce", () => {
    const r = showdown(v("plo8"), { hands: [h("AS 2S KD KH"), h("AD 3C QS JS")], board: h("2D 4C 7H KC QD") });
    // P0: A-2 + 2-4-7 pairs → best low uses A-2 with 4-7-? impossible; P1: A-3 + 2-4-7 = 7-4-3-2-A.
    expect(r.low!.winners).toEqual([1]);
  });
  it("stud hi-lo uses any five for high and any five for low", () => {
    const r = showdown(v("stud8"), { hands: [h("AS 2D 3C 4H 5S KD KC"), h("QS QD QC 9H 9S 10D JC")] });
    expect(r.high!.winners).toEqual([1]); // full house beats the wheel straight
    expect(r.low!.winners).toEqual([0]);
    expect(r.wholePot).toBeNull();
  });
});

describe("lowball-only games report one low side", () => {
  it("razz: best five of seven, pairs avoided", () => {
    const r = showdown(v("razz"), { hands: [h("AS AD 2C 3H 4S 6D KC"), h("5S 5D 7C 8H 9S 10D JC")] });
    expect(r.sides).toHaveLength(1);
    expect(r.high).toBeUndefined();
    expect(r.low!.winners).toEqual([0]); // 6-4-3-2-A
    expect((r.low!.best as LowHand).ranks).toEqual([6, 4, 3, 2, 1]);
  });
  it("2-7 triple draw: ace is high", () => {
    const r = showdown(v("27td"), { hands: [h("AS 2D 3C 4H 5S"), h("KS QD JC 9H 8S")] });
    expect(r.low!.winners).toEqual([1]);
  });
  it("badugi: four-card hand wins, equal hands split", () => {
    const r = showdown(v("badugi"), { hands: [h("KS QD JC 10H"), h("AS 2S 3D 4C"), h("KD QC JH 10S")] });
    expect(r.low!.winners).toEqual([0, 2]);
  });
});

describe("split draw games: a low half and a badugi half from the same five cards", () => {
  it("badeucey: 7-5-4-3-2 with four suits is the best 2-7 and holds the best ace-high badugi 5-4-3-2", () => {
    const r = showdown(v("badeucey"), { hands: [h("7S 5H 4D 3C 2S"), h("8S 6H 4C 3D 2H")] });
    expect(r.sides.map((s) => [s.half, s.rule])).toEqual([
      ["low", "27"],
      ["badugi", "badugiAceHigh"],
    ]);
    expect(r.high).toBeUndefined();
    expect(r.wholePot).toEqual([0]);
    expect(r.sides[1].best!.cards).toHaveLength(4);
    expect((r.sides[1].best as { values: number[] }).values).toEqual([5, 4, 3, 2]);
  });
  it("badeucey: the ace is high on both halves", () => {
    // P1: A-6-4-3-2 is ace-high in 2-7 (loses to K-high) but its badugi plays 6-4-3-2 without the ace.
    const r = showdown(v("badeucey"), { hands: [h("KS QH JD 9C 8S"), h("AS 6S 4C 3D 2H")] });
    expect(r.sides[0].winners).toEqual([0]);
    expect(r.sides[1].winners).toEqual([1]);
    expect(r.sides[1].best!.cards).not.toContain("AS");
    expect(r.wholePot).toBeNull();
  });
  it("badacey: the wheel and A-2-3-4 rainbow are both nuts; a tied badugi splits that half only", () => {
    const r = showdown(v("badacey"), { hands: [h("AS 2H 3D 4C 5S"), h("AH 2S 3C 4D 6H")] });
    expect(r.sides.map((s) => [s.half, s.rule])).toEqual([
      ["low", "a5"],
      ["badugi", "badugi"],
    ]);
    expect(r.sides[0].winners).toEqual([0]);
    expect(r.sides[1].winners).toEqual([0, 1]);
    expect(r.wholePot).toBeNull();
  });
  it("badacey: A-5 has no qualifier, so a paired hand can still win the low half", () => {
    const r = showdown(v("badacey"), { hands: [h("KS KH QD JC 9S"), h("KD KC QS QH JD")] });
    expect(r.sides[0].winners).toEqual([0]);
    expect(r.sides[0].best).not.toBeNull();
  });
});

describe("short deck uses the house rules", () => {
  it("with both flush and full house available, APT picks the flush", () => {
    const deal = { hands: [h("AH KH"), h("QS QD")], board: h("QH 9H 6H AS AD") };
    const r = showdown(v("shortdeck"), deal);
    expect(r.high!.winners).toEqual([0]); // flush (APT) beats Q-full
    expect((r.high!.perPlayer[1] as HighHand).category).toBe(HandCategory.FullHouse);
    const normal = { ...APT_HOUSE_RULES, shortDeck: { flushBeatsFullHouse: false, tripsBeatStraight: false } };
    expect(showdown(v("shortdeck"), deal, normal).high!.winners).toEqual([1]);
  });
});
