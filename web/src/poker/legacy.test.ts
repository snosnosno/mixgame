import { describe, expect, it } from "vitest";
import { dealPLO, FULL_DECK } from "./core/cards";
import { combinations, ploHands } from "./core/combos";
import { compareHigh, evaluateHigh, HandCategory } from "./eval/high";
import { compareLow, describeLow, evaluateLow } from "./eval/lowA5";
import { bestHandFor, showdown } from "./showdown";
import { getVariant } from "./variants/registry";
import { postflopPotLimit, preflopPotLimit, parseAmount, formatAmount } from "./betting/potLimit";
import { isGuessCorrect, newHand, potQuestionFor, step } from "./betting/potGame";

// The original PLO tests, now asked through the generic showdown (the old plo.ts wrapper is gone).
const PLO = getVariant("plo");
const PLO8 = getVariant("plo8");
const bestHighHand = (hole: string[], board: string[]) => bestHandFor("standard", PLO, hole, board)!;
const bestLowHand = (hole: string[], board: string[]) => bestHandFor("a5-8", PLO8, hole, board);
const evaluateHighWinners = (hands: string[][], board: string[]) => showdown(PLO, { hands, board }).high!;
const evaluateLowWinners = (hands: string[][], board: string[]) => showdown(PLO8, { hands, board }).low!;

const h = (s: string) => s.split(" ");

/** Seeded RNG so simulations are reproducible. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("cards", () => {
  it("has 52 unique cards", () => {
    expect(new Set(FULL_DECK).size).toBe(52);
  });

  it("makes exactly 60 PLO hands of 2 hole + 3 board cards", () => {
    const hole = h("AS KS QS JS");
    const board = h("2H 3H 4H 5D 6C");
    const hands = ploHands(hole, board);
    expect(hands).toHaveLength(60);
    for (const hand of hands) {
      expect(hand.filter((c) => hole.includes(c))).toHaveLength(2);
    }
  });

  it("deals without duplicates", () => {
    const { board, hands } = dealPLO(6, mulberry32(1));
    expect(new Set([...board, ...hands.flat()]).size).toBe(5 + 24);
  });

  it("combinations counts", () => {
    expect(combinations([1, 2, 3, 4, 5], 3)).toHaveLength(10);
  });
});

describe("high hands", () => {
  const cat = (s: string) => evaluateHigh(h(s)).category;

  it("recognises every category", () => {
    expect(cat("AS KS QS JS 10S")).toBe(HandCategory.RoyalFlush);
    expect(cat("9H 8H 7H 6H 5H")).toBe(HandCategory.StraightFlush);
    expect(cat("7C 7D 7H 7S 2C")).toBe(HandCategory.FourOfAKind);
    expect(cat("7C 7D 7H 2S 2C")).toBe(HandCategory.FullHouse);
    expect(cat("AH 9H 7H 4H 2H")).toBe(HandCategory.Flush);
    expect(cat("10C 9D 8H 7S 6C")).toBe(HandCategory.Straight);
    expect(cat("7C 7D 7H 3S 2C")).toBe(HandCategory.ThreeOfAKind);
    expect(cat("7C 7D 3H 3S 2C")).toBe(HandCategory.TwoPair);
    expect(cat("7C 7D 4H 3S 2C")).toBe(HandCategory.OnePair);
    expect(cat("AC 9D 7H 4S 2C")).toBe(HandCategory.HighCard);
  });

  it("treats A-2-3-4-5 suited as a 5-high straight flush, not a royal flush", () => {
    const wheel = evaluateHigh(h("AS 2S 3S 4S 5S"));
    expect(wheel.category).toBe(HandCategory.StraightFlush);
    expect(compareHigh(wheel, evaluateHigh(h("6S 2S 3S 4S 5S")))).toBeLessThan(0);
  });

  it("ranks the wheel below a 6-high straight", () => {
    expect(compareHigh(evaluateHigh(h("AS 2D 3H 4C 5S")), evaluateHigh(h("6S 2D 3H 4C 5S")))).toBeLessThan(0);
  });

  it("breaks ties by kickers", () => {
    expect(compareHigh(evaluateHigh(h("KC KD 9H 4S 2C")), evaluateHigh(h("KH KS 9C 3S 2D")))).toBeGreaterThan(0);
    expect(compareHigh(evaluateHigh(h("9C 9D 4H 4S AC")), evaluateHigh(h("9H 9S 4C 4D KC")))).toBeGreaterThan(0);
    expect(compareHigh(evaluateHigh(h("3C 3D 3H AS AC")), evaluateHigh(h("2H 2S 2C AD AH")))).toBeGreaterThan(0);
    expect(compareHigh(evaluateHigh(h("AH 9H 7H 4H 2H")), evaluateHigh(h("AS 9S 7S 4S 2S")))).toBe(0);
  });
});

describe("PLO rules", () => {
  it("needs two suited hole cards for a flush, even on a four-flush board", () => {
    const best = bestHighHand(h("AS KD QC JC"), h("2H 5H 8H 9H KH"));
    expect(best.category).not.toBe(HandCategory.Flush);
    expect(bestHighHand(h("AH 3H QC JC"), h("2H 5H 8H 9H KS")).category).toBe(HandCategory.Flush);
  });

  it("cannot play four board cards for a straight", () => {
    // Board 5-6-7-8-K; a single 9 in hand is not enough.
    expect(bestHighHand(h("9C 2D 2H KC"), h("5S 6D 7H 8C KS")).category).not.toBe(HandCategory.Straight);
    expect(bestHighHand(h("9C 10D 2H KC"), h("5S 6D 7H 8C KS")).category).toBe(HandCategory.Straight);
  });

  it("finds split pots", () => {
    const board = h("AS KD QH 7C 2S");
    const result = evaluateHighWinners([h("JC 10C 3D 4D"), h("JD 10H 5C 6C"), h("2C 2D 9S 8S")], board);
    expect(result.winners).toEqual([0, 1]);
  });
});

describe("low hands", () => {
  it("qualifies only five unpaired cards of eight or lower", () => {
    expect(evaluateLow(h("AS 2D 3H 4C 5S"))).not.toBeNull();
    expect(evaluateLow(h("AS 2D 3H 4C 9S"))).toBeNull();
    expect(evaluateLow(h("AS 2D 3H 3C 5S"))).toBeNull();
  });

  it("compares from the highest card down", () => {
    const a = evaluateLow(h("8S 5D 4H 3C 2S"));
    const b = evaluateLow(h("8D 6D 3H 2C AS"));
    expect(compareLow(a, b)).toBeLessThan(0);
    expect(describeLow(b!)).toBe("8-6-3-2-A");
  });

  it("uses exactly two hole cards for low", () => {
    // Board has five low cards, but the hand has no two low cards that both fit.
    expect(bestLowHand(h("KS KD QH 2C"), h("AS 3D 4H 5C 6S"))).toBeNull();
    expect(describeLow(bestLowHand(h("2S 7D QH KC"), h("AS 3D 4H 9C KS"))!)).toBe("7-4-3-2-A");
  });

  it("reports no low when nobody qualifies", () => {
    const result = evaluateLowWinners([h("KS KD QH QC"), h("JS JD 10H 10C")], h("9S 9D 4H 5C 6S"));
    expect(result.winners).toEqual([]);
  });
});

describe("pot limit math", () => {
  const labels = { sb: "SB", bb: "BB", bet: "bet", basePot: "pot" };

  it("pot-raises preflop", () => {
    expect(preflopPotLimit(100, 200, [], labels).potLimit).toBe(700);
    expect(preflopPotLimit(100, 200, [600], labels).potLimit).toBe(2100);
  });

  it("pot-bets postflop", () => {
    expect(postflopPotLimit(1000, [], labels).potLimit).toBe(1000);
    expect(postflopPotLimit(1000, [300], labels).potLimit).toBe(1900);
  });

  it("parses and formats amounts", () => {
    expect(parseAmount("1,600")).toBe(1600);
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(formatAmount(1234567)).toBe("1,234,567");
  });
});

describe("pot game simulation", () => {
  it("UTG's first POT! is 3.5 big blinds", () => {
    const state = newHand(100, 200, 6, () => 0.99);
    const q = potQuestionFor(state, state.toAct);
    expect(state.seats[state.toAct].position).toBe("UTG");
    expect(q.potLimit).toBe(700);
  });

  it("always ends in a valid POT! question or a stalled hand", () => {
    const rng = mulberry32(42);
    for (let game = 0; game < 2000; game++) {
      const state = newHand(400, 800, 6, rng);
      let guard = 0;
      while (!state.question && !state.stalled && guard++ < 50) step(state, rng);
      expect(guard).toBeLessThan(50);
      for (const seat of state.seats) {
        expect(seat.bet).toBeGreaterThanOrEqual(0);
        expect(seat.bet).toBeLessThanOrEqual(seat.stack);
      }
      if (state.question) {
        const q = state.question;
        expect(q.potLimit).toBe(q.currentPot + q.callAmount * 2);
        expect(q.answer).toBe(Math.min(q.potLimit, state.seats[q.actor].stack));
        expect(q.answer).toBeGreaterThanOrEqual(q.callAmount > state.seats[q.actor].stack ? 0 : q.callAmount);
      }
    }
  });

  it("accepts guesses within 5%", () => {
    expect(isGuessCorrect(2100, 2100)).toBe(true);
    expect(isGuessCorrect(2000, 2100)).toBe(true);
    expect(isGuessCorrect(1900, 2100)).toBe(false);
  });
});
