import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { showdown } from "@/poker/showdown";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import {
  declareNoWinner,
  EXAMPLE_POT,
  explainShowdown,
  halfMark,
  showdownPayout,
  generateShowdown,
  isDone,
  pickSeat,
  points,
  possiblePoints,
  showdownDrill,
  startAttempt,
  type ShowdownQuestion,
} from "./showdown";

const plo = getVariant("plo");
const o8 = getVariant("o8");

/** A fixed question built from cards, so answers are known. */
function question(variant: string, hands: string[][], board: string[]): ShowdownQuestion {
  const spec = getVariant(variant);
  return { variant, hands, board, result: showdown(spec, { hands, board }) };
}

describe("generateShowdown", () => {
  it("is reproducible from the seed", () => {
    const a = generateShowdown(plo, createRng("abc"), { players: 4 });
    const b = generateShowdown(plo, createRng("abc"), { players: 4 });
    expect(a).toEqual(b);
    expect(generateShowdown(plo, createRng("abd"), { players: 4 }).board).not.toEqual(a.board);
  });

  it("deals the variant's card counts with no duplicates", () => {
    for (const spec of VARIANTS.filter((v) => showdownDrill.supports(v))) {
      const [, max] = showdownDrill.playerRange(spec);
      const q = generateShowdown(spec, createRng(spec.id), { players: max });
      expect(q.board).toHaveLength(5);
      expect(q.hands).toHaveLength(max);
      q.hands.forEach((h) => expect(h).toHaveLength(spec.holeCards));
      const all = [...q.board, ...q.hands.flat()];
      expect(new Set(all).size).toBe(all.length);
      if (spec.deck === "short") all.forEach((c) => expect(c).not.toMatch(/^[2-5]/));
      expect(q.result.sides).toHaveLength(spec.low ? 2 : 1);
    }
  });

  it("refuses more players than the deck holds", () => {
    expect(() => generateShowdown(getVariant("plo6"), createRng(1), { players: 9 })).toThrow();
  });
});

describe("showdownDrill", () => {
  it("supports board games now; stud and draw wait for their tables", () => {
    expect(showdownDrill.supports(plo)).toBe(true);
    expect(showdownDrill.supports(o8)).toBe(true);
    expect(showdownDrill.supports(getVariant("stud"))).toBe(false);
    expect(showdownDrill.supports(getVariant("badugi"))).toBe(false);
    expect(showdownDrill.playerRange(plo)).toEqual([2, 6]);
    // Two-card games seat nine (hold'em table layout).
    expect(showdownDrill.playerRange(getVariant("nlhe"))).toEqual([2, 9]);
    expect(showdownDrill.playerRange(getVariant("shortdeck"))).toEqual([2, 9]);
  });
});

describe("answering", () => {
  // Player 1 (index 0) and player 2 split the high with the same straight; player 3 has nothing.
  const split = question("plo", [["AS", "KD", "2C", "3C"], ["AH", "KC", "4D", "4H"], ["7S", "7D", "8C", "9H"]], ["QS", "JD", "10C", "5H", "2D"]);

  it("needs every winner of a split pot", () => {
    expect(split.result.sides[0].winners).toEqual([0, 1]);
    let a = startAttempt(split);
    a = pickSeat(split, a, 1);
    expect(a.answers[0].status).toBe("open");
    a = pickSeat(split, a, 0);
    expect(a.answers[0].status).toBe("correct");
    expect(isDone(split, a)).toBe(true);
    expect(points(a)).toBe(1);
  });

  it("a wrong seat ends the half", () => {
    let a = pickSeat(split, startAttempt(split), 0);
    a = pickSeat(split, a, 2);
    expect(a.answers[0].status).toBe("wrong");
    expect(isDone(split, a)).toBe(true);
    expect(points(a)).toBe(0);
  });

  it("tapping a picked seat again takes it back", () => {
    let a = pickSeat(split, startAttempt(split), 0);
    a = pickSeat(split, a, 0);
    expect(a.answers[0].picks).toEqual([]);
    expect(a.answers[0].status).toBe("open");
  });

  it("declaring no winner is wrong when someone wins", () => {
    const a = declareNoWinner(split, startAttempt(split));
    expect(a.answers[0].status).toBe("wrong");
  });

  // O8 with no possible low on the board (only two cards 8 or lower).
  const noLow = question("o8", [["AS", "2D", "KC", "QC"], ["3H", "4H", "JC", "JD"]], ["KS", "KD", "9C", "8H", "7D"]);

  it("O8 with no qualifying low: declare it", () => {
    expect(noLow.result.sides[1].winners).toEqual([]);
    expect(possiblePoints(noLow)).toBe(2);
    let a = pickSeat(noLow, startAttempt(noLow), 0); // high: trip kings with A-2? both have kings on board: AK kicker wins
    expect(a.stage).toBe(1);
    a = declareNoWinner(noLow, a);
    expect(a.answers[1].status).toBe("correct");
    expect(isDone(noLow, a)).toBe(true);
  });

  it("O8 with no low: picking a seat for low is wrong", () => {
    let a = pickSeat(noLow, startAttempt(noLow), noLow.result.sides[0].winners[0]);
    a = pickSeat(noLow, a, 1);
    expect(a.answers[1].status).toBe("wrong");
  });

  it("ignores input once done", () => {
    const a = pickSeat(split, pickSeat(split, startAttempt(split), 0), 1);
    expect(pickSeat(split, a, 2)).toBe(a);
    expect(declareNoWinner(split, a)).toBe(a);
  });
});

describe("explainShowdown", () => {
  it("names each half's winning hand and its cards", () => {
    const q = question("o8", [["AS", "2D", "KC", "QC"], ["3H", "4H", "JC", "JD"]], ["5S", "6D", "9C", "KH", "7D"]);
    const [high, low] = explainShowdown(q, "ko");
    expect(high.half).toBe("high");
    expect(high.best).toContain("스트레이트");
    expect(high.bestCards).toHaveLength(5);
    expect(low.half).toBe("low");
    expect(low.best).toMatch(/로우/);
    expect(low.perPlayer).toHaveLength(2);
    const en = explainShowdown(q, "en");
    expect(en[1].best).toMatch(/low/);
  });

  it("reports no low as null", () => {
    const q = question("o8", [["AS", "2D", "KC", "QC"], ["3H", "4H", "JC", "JD"]], ["KS", "KD", "9C", "8H", "7D"]);
    const low = explainShowdown(q, "en")[1];
    expect(low.best).toBeNull();
    expect(low.perPlayer).toEqual([null, null]);
  });
});

describe("payout and per-half marks", () => {
  const qs = Array.from({ length: 300 }, (_, i) => showdownDrill.generate(o8, createRng(`pay:${i}`), { players: 4, rules: APT_HOUSE_RULES }) as ShowdownQuestion);

  it("every chip of the example pot goes to a winner; hi-lo quarters show up", () => {
    let quartered = 0;
    for (const q of qs) {
      const p = showdownPayout(q);
      expect(p.amounts.reduce((a, b) => a + b, 0)).toBe(EXAMPLE_POT);
      if (p.quartered) quartered++;
    }
    expect(quartered).toBeGreaterThan(0);
  });

  it("marks each half separately: a right high pick and a wrong low pick on the same seat", () => {
    const q = qs.find((x) => x.result.sides.length === 2 && x.result.sides[1].winners.length > 0 && !x.result.sides[1].winners.includes(x.result.sides[0].winners[0]))!;
    const hi = q.result.sides[0].winners[0];
    const loWinner = q.result.sides[1].winners[0];
    let a = startAttempt(q);
    for (const w of q.result.sides[0].winners) a = pickSeat(q, a, w);
    a = pickSeat(q, a, hi); // the high winner, wrongly, for the low
    expect(halfMark(q, a, hi, 0)).toBe("hit");
    expect(halfMark(q, a, hi, 1)).toBe("wrong");
    expect(halfMark(q, a, loWinner, 1)).toBe("missed");
  });
});
