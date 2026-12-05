import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { showdown } from "@/poker/showdown";
import { APT_HOUSE_RULES, withShortDeck } from "@/poker/rules/houseRules";
import { ruleKey } from "@/lib/ruleText";
import { shortDeckPresetFrom } from "@/stores/settings";
import {
  declareNoWinner,
  explainShowdown,
  generateShowdown,
  isDone,
  pickSeat,
  points,
  possiblePoints,
  showdownDrill,
  showdownNotes,
  tableColumns,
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
    // Two-card games seat a full ring.
    expect(showdownDrill.playerRange(getVariant("nlhe"))).toEqual([2, 9]);
    expect(showdownDrill.playerRange(getVariant("shortdeck"))).toEqual([2, 9]);
  });

  it("lays out big hold'em tables in three columns", () => {
    expect(tableColumns(2, 9)).toBe(3);
    expect(tableColumns(2, 4)).toBe(2);
    expect(tableColumns(4, 6)).toBe(2);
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

describe("hold'em notes (board plays, kicker, split)", () => {
  const nlhe = getVariant("nlhe");
  const notes = (hands: string[][], board: string[]) => showdownNotes(question("nlhe", hands, board))[0];

  it("the board plays: everyone ties with the board and splits", () => {
    const n = notes([["2C", "3D"], ["4H", "5S"]], ["AS", "KH", "QD", "JC", "9S"]);
    expect(n).toEqual([
      { kind: "boardPlays", seats: [0, 1] },
      { kind: "split", seats: [0, 1] },
    ]);
  });

  it("a board straight that nobody improves plays for everyone", () => {
    const n = notes([["2C", "3D"], ["4H", "6S"]], ["10S", "JH", "QD", "KC", "AS"]);
    expect(n[0]).toEqual({ kind: "boardPlays", seats: [0, 1] });
  });

  it("pair of aces, king kicker beats queen kicker", () => {
    const n = notes([["AH", "KC"], ["AD", "QH"], ["7S", "7C"]], ["AS", "8D", "4C", "9H", "2S"]);
    expect(n).toEqual([{ kind: "kicker", winner: 0, loser: 1, category: 2, winnerKicker: "K", loserKicker: "Q" }]);
  });

  it("two pair on the board: the kicker decides", () => {
    const n = notes([["AH", "3C"], ["QD", "4H"]], ["KS", "KD", "7C", "7H", "2S"]);
    expect(n).toEqual([{ kind: "kicker", winner: 0, loser: 1, category: 3, winnerKicker: "A", loserKicker: "Q" }]);
  });

  it("the kicker plays but ties: split, no kicker note", () => {
    const n = notes([["AH", "3C"], ["AD", "4H"]], ["AS", "KD", "QC", "9H", "7S"]);
    expect(n).toEqual([{ kind: "split", seats: [0, 1] }]);
  });

  it("a higher pair is not a kicker decision", () => {
    expect(notes([["AH", "AC"], ["KD", "KH"]], ["2S", "5D", "8C", "9H", "JS"])).toEqual([]);
  });

  it("omaha and hi-lo games get only split notes", () => {
    const q = question("plo", [["AS", "AH", "2C", "3C"], ["AD", "AC", "2D", "3D"]], ["KS", "QH", "JD", "4C", "8S"]);
    expect(showdownNotes(q)[0]).toEqual([{ kind: "split", seats: [0, 1] }]);
  });

  it("focused hold'em deals show kicker and board-play spots often, and stay reproducible", () => {
    const qs = Array.from({ length: 300 }, (_, i) => showdownDrill.generate(nlhe, createRng(`k:${i}`), { players: 6 }));
    const kinds = qs.map((q) => showdownNotes(q)[0].map((n) => n.kind));
    expect(kinds.filter((k) => k.includes("kicker")).length / qs.length).toBeGreaterThan(0.25);
    expect(kinds.filter((k) => k.includes("boardPlays")).length / qs.length).toBeGreaterThan(0.1);
    expect(showdownDrill.generate(nlhe, createRng("same"), { players: 9 })).toEqual(showdownDrill.generate(nlhe, createRng("same"), { players: 9 }));
    // Focusing only re-deals; every question is still judged by the engine.
    for (const q of qs.slice(0, 20)) expect(q.result).toEqual(showdown(nlhe, { hands: q.hands, board: q.board }));
  });

  it("explanations carry the notes", () => {
    const q = question("nlhe", [["AH", "KC"], ["AD", "QH"]], ["AS", "8D", "4C", "9H", "2S"]);
    expect(explainShowdown(q, "ko")[0].notes[0].kind).toBe("kicker");
  });
});

describe("house rules travel with the question", () => {
  const sd = getVariant("shortdeck");
  it("a short-deck question is judged by the rules it was made with", () => {
    const holdemOrder = withShortDeck(APT_HOUSE_RULES, "holdem");
    let differs = 0;
    for (let i = 0; i < 400; i++) {
      const apt = showdownDrill.generate(sd, createRng(`r${i}`), { players: 9 });
      const alt = showdownDrill.generate(sd, createRng(`r${i}`), { players: 9, rules: holdemOrder });
      expect(alt.rules).toBe(holdemOrder);
      expect(alt.result).toEqual(showdown(sd, { hands: alt.hands, board: alt.board }, holdemOrder));
      if (apt.hands.join() === alt.hands.join() && apt.result.high!.winners.join() !== alt.result.high!.winners.join()) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });

  it("rule text follows the preset", () => {
    expect(ruleKey("shortDeck")).toBe("rule_shortDeck");
    expect(ruleKey("shortDeck", withShortDeck(APT_HOUSE_RULES, "flushOnly"))).toBe("rule_shortDeck_flushOnly");
    expect(ruleKey("a5-8")).toBe("rule_a5-8");
  });

  it("an unknown saved preset falls back to APT", () => {
    expect(shortDeckPresetFrom("holdem")).toBe("holdem");
    expect(shortDeckPresetFrom("nonsense")).toBe("apt");
    expect(shortDeckPresetFrom(undefined)).toBe("apt");
  });
});
