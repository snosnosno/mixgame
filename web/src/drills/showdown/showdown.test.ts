import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { HandCategory } from "@/poker/eval/high";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { showdown } from "@/poker/showdown";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { splitPot } from "@/poker/betting/payout";
import { studOddChipOrder } from "@/poker/stud";
import {
  declareNoWinner,
  EXAMPLE_POT,
  explainShowdown,
  halfMark,
  showdownPayout,
  generateShowdown,
  isDone,
  pickSeat,
  confirmPicks,
  points,
  possiblePoints,
  showdownDrill,
  startAttempt,
  type ShowdownQuestion,
} from "./showdown";

const plo = getVariant("plo");
const o8 = getVariant("plo8");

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
      expect(q.board).toHaveLength(spec.board ? 5 : 0);
      expect(q.hands).toHaveLength(max);
      q.hands.forEach((h) => expect(h).toHaveLength(spec.holeCards));
      expect(q.board2 ?? []).toHaveLength(spec.boards === 2 ? 5 : 0);
      const all = [...q.board, ...(q.board2 ?? []), ...q.hands.flat()];
      expect(new Set(all).size).toBe(all.length);
      if (spec.deck === "short") all.forEach((c) => expect(c).not.toMatch(/^[2-5]/));
      expect(q.result.sides).toHaveLength(((spec.low && spec.high) || spec.badugi ? 2 : 1) * (spec.boards ?? 1));
    }
  });

  it("refuses more players than the deck holds", () => {
    expect(() => generateShowdown(getVariant("plo6"), createRng(1), { players: 9 })).toThrow();
  });
});

describe("showdownDrill", () => {
  it("supports board, stud and draw games", () => {
    expect(showdownDrill.supports(plo)).toBe(true);
    expect(showdownDrill.supports(o8)).toBe(true);
    for (const id of ["stud", "stud8", "razz"]) {
      expect(showdownDrill.supports(getVariant(id))).toBe(true);
      // Seven cards each: seven players use 49 of the 52 cards.
      expect(showdownDrill.playerRange(getVariant(id))).toEqual([2, 7]);
    }
    for (const id of ["27td", "27sd", "badugi"]) {
      expect(showdownDrill.supports(getVariant(id))).toBe(true);
      expect(showdownDrill.playerRange(getVariant(id))).toEqual([2, 6]);
    }
    expect(showdownDrill.playerRange(plo)).toEqual([2, 6]);
    // Two-card games seat nine (hold'em table layout).
    expect(showdownDrill.playerRange(getVariant("nlhe"))).toEqual([2, 8]);
    expect(showdownDrill.playerRange(getVariant("shortdeck"))).toEqual([2, 8]);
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
    expect(a.answers[0].status).toBe("open");
    a = confirmPicks(split, a);
    expect(a.answers[0].status).toBe("correct");
    expect(isDone(split, a)).toBe(true);
    expect(points(a)).toBe(1);
  });

  it("one winner of a split is not enough", () => {
    const a = confirmPicks(split, pickSeat(split, startAttempt(split), 0));
    expect(a.answers[0].status).toBe("wrong");
    expect(points(a)).toBe(0);
  });

  it("a losing seat among the picks is wrong", () => {
    let a = pickSeat(split, startAttempt(split), 0);
    a = pickSeat(split, a, 1);
    a = pickSeat(split, a, 2);
    a = confirmPicks(split, a);
    expect(a.answers[0].status).toBe("wrong");
    expect(isDone(split, a)).toBe(true);
  });

  it("confirming with no pick does nothing", () => {
    const a = startAttempt(split);
    expect(confirmPicks(split, a)).toBe(a);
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
  const noLow = question("plo8", [["AS", "2D", "KC", "QC"], ["3H", "4H", "JC", "JD"]], ["KS", "KD", "9C", "8H", "7D"]);

  it("O8 with no qualifying low: declare it", () => {
    expect(noLow.result.sides[1].winners).toEqual([]);
    expect(possiblePoints(noLow)).toBe(2);
    let a = confirmPicks(noLow, pickSeat(noLow, startAttempt(noLow), noLow.result.sides[0].winners[0]));
    expect(a.stage).toBe(1);
    a = declareNoWinner(noLow, a);
    expect(a.answers[1].status).toBe("correct");
    expect(isDone(noLow, a)).toBe(true);
  });

  it("O8 with no low: picking a seat for low is wrong", () => {
    let a = confirmPicks(noLow, pickSeat(noLow, startAttempt(noLow), noLow.result.sides[0].winners[0]));
    a = confirmPicks(noLow, pickSeat(noLow, a, 1));
    expect(a.answers[1].status).toBe("wrong");
  });

  it("ignores input once done", () => {
    const a = confirmPicks(split, pickSeat(split, pickSeat(split, startAttempt(split), 0), 1));
    expect(pickSeat(split, a, 2)).toBe(a);
    expect(declareNoWinner(split, a)).toBe(a);
  });
});

describe("explainShowdown", () => {
  it("names each half's winning hand and its cards", () => {
    const q = question("plo8", [["AS", "2D", "KC", "QC"], ["3H", "4H", "JC", "JD"]], ["5S", "6D", "9C", "KH", "7D"]);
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
    const q = question("plo8", [["AS", "2D", "KC", "QC"], ["3H", "4H", "JC", "JD"]], ["KS", "KD", "9C", "8H", "7D"]);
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
    a = confirmPicks(q, a);
    a = confirmPicks(q, pickSeat(q, a, hi)); // the high winner, wrongly, for the low
    expect(halfMark(q, a, hi, 0)).toBe("hit");
    expect(halfMark(q, a, hi, 1)).toBe("wrong");
    expect(halfMark(q, a, loWinner, 1)).toBe("missed");
  });
});

describe("stud showdown", () => {
  it("razz is one low half everyone qualifies for; stud8 splits with an 8-or-better low", () => {
    for (let i = 0; i < 100; i++) {
      const razz = generateShowdown(getVariant("razz"), createRng(`razz:${i}`), { players: 7 });
      expect(razz.result.sides).toHaveLength(1);
      expect(razz.result.sides[0].half).toBe("low");
      expect(razz.result.sides[0].winners.length).toBeGreaterThan(0);
      const s8 = generateShowdown(getVariant("stud8"), createRng(`s8:${i}`), { players: 5 });
      expect(s8.result.sides.map((x) => x.half)).toEqual(["high", "low"]);
    }
  });

  it("odd chips in a tied low go to the lower suit on the top card of the winning five", () => {
    // Two identical wheels for the low split: A-2-3-4-5; player 1's 5 is a spade, player 0's a club.
    const q = question("stud8", [
      ["AC", "2C", "3D", "4D", "5C", "KS", "QH"],
      ["AD", "2H", "3S", "4H", "5S", "KD", "JC"],
      ["KH", "KC", "9S", "9D", "9H", "7C", "6D"],
    ], []);
    expect(q.result.low!.winners.sort()).toEqual([0, 1]);
    expect(studOddChipOrder(q.result.low!)).toEqual([0, 1]);
    // 103 chips of 10: high 52 (520) to player 2, low 51 split 26 / 25: the odd chip to player 0 (5♣ is lower than 5♠).
    const pay = splitPot(q.result, 3, 1030, 10, studOddChipOrder);
    expect(pay.amounts).toEqual([260, 250, 520]);
    // The drill's own example pot uses the same order.
    expect(showdownPayout(q).amounts.reduce((a, b) => a + b, 0)).toBe(EXAMPLE_POT);
  });
});

describe("draw showdown", () => {
  const td = getVariant("27td");
  const badugi = getVariant("badugi");

  it("plays every draw: one count per draw, cards from one deck, the final hands judged", () => {
    for (const spec of [td, getVariant("27sd"), badugi]) {
      for (let i = 0; i < 200; i++) {
        const q = generateShowdown(spec, createRng(`${spec.id}:${i}`), { players: 2 + (i % 5) });
        expect(q.board).toEqual([]);
        expect(q.draws).toHaveLength(q.hands.length);
        for (const d of q.draws!) {
          expect(d).toHaveLength(spec.draws!);
          d.forEach((n) => expect(n).toBeGreaterThanOrEqual(0));
          d.forEach((n) => expect(n).toBeLessThanOrEqual(spec.holeCards));
        }
        const all = q.hands.flat();
        expect(new Set(all).size).toBe(all.length);
        q.hands.forEach((h) => expect(h).toHaveLength(spec.holeCards));
        expect(q.result).toEqual(showdown(spec, { hands: q.hands, board: [] }));
        expect(q.result.sides.map((s) => s.half)).toEqual(["low"]);
      }
    }
  });

  it("is reproducible from the seed", () => {
    expect(generateShowdown(badugi, createRng("x"), { players: 6 })).toEqual(generateShowdown(badugi, createRng("x"), { players: 6 }));
  });

  it("2-7: a wheel is ace high, a straight counts against the hand (06 §3)", () => {
    const q = question("27td", [["AS", "5H", "4D", "3C", "2S"], ["KD", "QH", "9C", "8S", "6D"], ["6S", "5S", "4H", "3H", "2D"]], []);
    // K-Q high beats A-5-4-3-2 (ace high) and 6-5-4-3-2 (a straight).
    expect(q.result.sides[0].winners).toEqual([1]);
    const [side] = explainShowdown(q, "ko");
    // Notes only for the winner and the best losing hand (player 3's straight is third).
    expect(side.lowNotes).toEqual([{ seat: 0, note: { kind: "aceHigh", wheel: true } }]);
    const [straight] = explainShowdown(question("27td", [["KD", "QH", "9C", "8S", "6D"], ["6S", "5S", "4H", "3H", "2D"]], []), "ko");
    expect(straight.lowNotes).toEqual([{ seat: 1, note: { kind: "against", category: 5 } }]);
    // The runner-up is the ace-high hand: K beats A on the first card.
    expect(side.decider).toEqual({ loser: 0, why: { kind: "card", position: 1, winner: "K", loser: "A", paired: false } });
  });

  it("badugi: a four-card badugi beats any three-card hand; duplicates do not play", () => {
    const q = question("badugi", [["KS", "QH", "JD", "10C"], ["AS", "2H", "3D", "3C"]], []);
    expect(q.result.sides[0].winners).toEqual([0]);
    const [side] = explainShowdown(q, "en");
    expect(side.perPlayer[1]).toBe("3-card badugi · 3-2-A");
    expect(side.decider!.why).toEqual({ kind: "shape", winner: { kind: "badugi", cards: 4 }, loser: { kind: "badugi", cards: 3 } });
    expect(side.lowNotes).toEqual([{ seat: 1, note: { kind: "ignored", cards: ["3C"] } }]);
  });

  it("odd chips in a draw split go to the winner closest to the button's left", () => {
    // Players 2 and 3 (indexes 1, 2) tie with 7-5-4-3-2; 101 chips of 10 → the odd one to player 2.
    const q = question("27td", [["KS", "QH", "JD", "9C", "8S"], ["7S", "5H", "4D", "3C", "2S"], ["7H", "5D", "4C", "3S", "2H"]], []);
    expect(q.result.sides[0].winners).toEqual([1, 2]);
    const pay = showdownPayout(q);
    expect(pay.amounts).toEqual([0, 510, 500]);
    expect(pay.sides[0].oddChips).toEqual([1]);
  });
});

describe("split draw games (badeucey, badacey)", () => {
  it("badugi cards read top down: the ace first in badeucey, last in badacey", () => {
    const hands = [["AH", "6S", "5D", "2C", "6H"], ["KS", "KD", "QS", "QD", "JS"]];
    expect(explainShowdown(question("badeucey", hands, []), "en")[1].bestCards).toEqual(["AH", "6S", "5D", "2C"]);
    expect(explainShowdown(question("badacey", hands, []), "en")[1].bestCards).toEqual(["6S", "5D", "2C", "AH"]);
  });

  it("badeucey: the odd chip between halves goes to the 2-7 half (APT)", () => {
    const q = question("badeucey", [["KS", "QH", "JD", "9C", "8S"], ["AS", "6S", "4C", "3D", "2H"]], []);
    expect(q.result.sides.map((s) => s.winners)).toEqual([[0], [1]]);
    const pay = showdownPayout(q);
    expect(pay.amounts).toEqual([510, 500]);
    expect(pay.sides.map((s) => s.rule)).toEqual(["27", "badugiAceHigh"]);
  });

  it("badacey: the odd chip between halves goes to the A-5 half (our reading, 06 §2); flushes do not count in A-5", () => {
    const q = question("badacey", [["6S", "5S", "4S", "3S", "2S"], ["9H", "4D", "3C", "2H", "AS"]], []);
    // Player 1: 6-5-4-3-2 low (the straight flush is ignored) but a one-card badugi. Player 2: a 9 low, but A-2-3-4 of four suits.
    expect(q.result.sides.map((s) => s.winners)).toEqual([[0], [1]]);
    const pay = showdownPayout(q);
    expect(pay.amounts).toEqual([510, 500]);
    const [low, bad] = explainShowdown(q, "en");
    expect(low.lowNotes).toContainEqual({ seat: 0, note: { kind: "straightIgnored", category: HandCategory.StraightFlush } });
    expect(bad.half).toBe("badugi");
    expect(bad.perPlayer[1]).toBe("4-card badugi · 4-3-2-A");
    // The fifth card never plays in a four-card badugi.
    expect(bad.lowNotes).toContainEqual({ seat: 1, note: { kind: "ignored", cards: ["9H"] } });
  });

  it("generated deals look like real split hands: four-card badugis, split pots and scoops all appear", () => {
    for (const id of ["badeucey", "badacey"]) {
      const spec = getVariant(id);
      let four = 0;
      let split = 0;
      let scoop = 0;
      for (let i = 0; i < 200; i++) {
        const q = generateShowdown(spec, createRng(`${id}:${i}`), { players: 4 });
        expect(q.draws!.every((d) => d.length === 3)).toBe(true);
        if (q.result.sides[1].best!.cards.length === 4) four++;
        if (q.result.wholePot) scoop++;
        else split++;
        const pay = showdownPayout(q);
        expect(pay.amounts.reduce((a, b) => a + b, 0)).toBe(EXAMPLE_POT);
      }
      expect(four, id).toBeGreaterThan(40);
      expect(split, id).toBeGreaterThan(40);
      expect(scoop, id).toBeGreaterThan(10);
    }
  });
});
