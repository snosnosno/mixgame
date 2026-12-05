import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { evaluateHigh } from "@/poker/eval/high";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { bestHandFor } from "@/poker/showdown";
import { APT_HOUSE_RULES, withShortDeck } from "@/poker/rules/houseRules";
import {
  bestCardsAnyWay,
  bestHandDrill,
  canPick,
  explainBestHand,
  generateBestHand,
  pickCounts,
  pickedHand,
  startAttempt,
  submitBestHand,
  togglePick,
  type BestHandAttempt,
  type BestHandQuestion,
} from "./bestHand";

const nlhe = getVariant("nlhe");
const plo = getVariant("plo");

function question(variant: string, hole: string[], board: string[]): BestHandQuestion {
  const spec = getVariant(variant);
  return { variant, hole, board, best: bestHandFor(spec.high!, spec, hole, board)! as never };
}
const pickAll = (variant: string, q: BestHandQuestion, cards: string[]): BestHandAttempt =>
  cards.reduce((a, c) => togglePick(getVariant(variant), q, a, c), startAttempt());

describe("generateBestHand", () => {
  it("is reproducible and deals hole + board without duplicates", () => {
    for (const spec of VARIANTS.filter((v) => bestHandDrill.supports(v))) {
      const q = generateBestHand(spec, createRng(spec.id));
      expect(q).toEqual(generateBestHand(spec, createRng(spec.id)));
      expect(q.hole).toHaveLength(spec.holeCards);
      expect(q.board).toHaveLength(5);
      expect(new Set([...q.hole, ...q.board]).size).toBe(spec.holeCards + 5);
      expect(q.best.cards).toHaveLength(5);
    }
  });

  it("supports board games with a high hand only", () => {
    expect(bestHandDrill.supports(nlhe)).toBe(true);
    expect(bestHandDrill.supports(getVariant("o8"))).toBe(true);
    expect(bestHandDrill.supports(getVariant("stud"))).toBe(false);
    expect(bestHandDrill.supports(getVariant("27td"))).toBe(false);
    expect(bestHandDrill.playerRange(nlhe)).toEqual([1, 1]);
  });

  it("the engine's own best cards are always accepted", () => {
    for (let i = 0; i < 300; i++) {
      for (const id of ["nlhe", "plo", "shortdeck", "plo5"]) {
        const spec = getVariant(id);
        const q = generateBestHand(spec, createRng(`b:${id}:${i}`));
        const a = submitBestHand(spec, q, pickAll(id, q, q.best.cards));
        expect(a.status).toBe("correct");
      }
    }
  });
});

describe("picking", () => {
  const q = question("plo", ["AS", "AH", "KC", "2D"], ["AD", "KD", "7C", "4H", "9S"]);

  it("omaha: at most 2 hole and 3 board cards", () => {
    let a = pickAll("plo", q, ["AS", "AH", "KC"]);
    expect(a.picks).toEqual(["AS", "AH"]); // the third hole card is refused
    expect(canPick(plo, q, a.picks, "KC")).toBe(false);
    a = pickAll("plo", q, ["AS", "AH", "AD", "KD", "7C", "4H"]);
    expect(pickCounts(q, a.picks)).toEqual({ hole: 2, board: 3 });
    expect(a.picks).toHaveLength(5);
  });

  it("tapping a picked card takes it back", () => {
    const a = pickAll("plo", q, ["AS", "AS"]);
    expect(a.picks).toEqual([]);
  });

  it("hold'em: any five, even all from the board", () => {
    const h = question("nlhe", ["2C", "3D"], ["AS", "KS", "QS", "JS", "10S"]);
    const a = submitBestHand(nlhe, h, pickAll("nlhe", h, ["AS", "KS", "QS", "JS", "10S"]));
    expect(a.status).toBe("correct");
  });

  it("needs five cards before submitting", () => {
    const a = pickAll("nlhe", question("nlhe", ["2C", "3D"], ["AS", "KS", "QS", "JS", "10S"]), ["AS"]);
    expect(submitBestHand(nlhe, question("nlhe", ["2C", "3D"], ["AS", "KS", "QS", "JS", "10S"]), a).status).toBe("open");
  });
});

describe("judging", () => {
  it("omaha: trips aces with 2 + 3, not the 'board flush' trap", () => {
    // Three diamonds on the board and one in the hand: Omaha needs two from the hand, so no flush.
    const o = question("plo", ["AS", "AH", "KC", "2D"], ["AD", "KD", "7D", "4H", "9S"]);
    expect(o.best.category).toBe(4); // three aces
    const wrong = submitBestHand(plo, o, pickAll("plo", o, ["AS", "2D", "AD", "KD", "7D"]));
    expect(wrong.status).toBe("wrong");
    const right = submitBestHand(plo, o, pickAll("plo", o, ["AS", "AH", "AD", "KD", "9S"]));
    expect(right.status).toBe("correct");
  });

  it("an equal hand made with other cards counts as correct", () => {
    // 9-high straight: the nine can come from the hand or the board.
    const h = question("nlhe", ["9C", "2D"], ["5S", "6H", "7D", "8C", "9S"]);
    expect(h.best.category).toBe(5);
    for (const nine of ["9C", "9S"]) expect(submitBestHand(nlhe, h, pickAll("nlhe", h, ["5S", "6H", "7D", "8C", nine])).status).toBe("correct");
    // Both nines are "right" cards for the result rings; the deuce is not.
    const good = bestCardsAnyWay(nlhe, h);
    expect(good.has("9C") && good.has("9S")).toBe(true);
    expect(good.has("2D")).toBe(false);
  });

  it("a worse kicker is wrong", () => {
    const h = question("nlhe", ["AH", "KC"], ["AS", "QD", "8C", "4H", "2S"]);
    expect(submitBestHand(nlhe, h, pickAll("nlhe", h, ["AH", "AS", "QD", "8C", "4H"])).status).toBe("wrong");
  });

  it("short deck ranks trips over a straight (APT)", () => {
    const sd = getVariant("shortdeck");
    const h = question("shortdeck", ["9S", "9H"], ["9D", "10C", "JD", "QH", "KS"]);
    expect(h.best.category).toBe(4); // three nines, not the 9-K straight
    expect(submitBestHand(sd, h, pickAll("shortdeck", h, ["9S", "10C", "JD", "QH", "KS"])).status).toBe("wrong");
    expect(submitBestHand(sd, h, pickAll("shortdeck", h, ["9S", "9H", "9D", "KS", "QH"])).status).toBe("correct");
    // The same cards in regular hold'em: the straight wins.
    expect(evaluateHigh(["9S", "10C", "JD", "QH", "KS"]).category).toBe(5);
  });

  it("follows the short-deck house rule stored in the question", () => {
    const sd = getVariant("shortdeck");
    const rules = withShortDeck(APT_HOUSE_RULES, "holdem");
    const hole = ["9S", "9H"];
    const board = ["9D", "10C", "JD", "QH", "KS"];
    const h: BestHandQuestion = { variant: "shortdeck", hole, board, best: bestHandFor("shortDeck", sd, hole, board, rules)! as never, rules };
    expect(h.best.category).toBe(5); // straight under hold'em order
    expect(submitBestHand(sd, h, pickAll("shortdeck", h, ["9S", "10C", "JD", "QH", "KS"])).status).toBe("correct");
    expect(submitBestHand(sd, h, pickAll("shortdeck", h, ["9S", "9H", "9D", "KS", "QH"])).status).toBe("wrong");
  });

  it("explains what the picked cards made", () => {
    const h = question("nlhe", ["AH", "KC"], ["AS", "QD", "8C", "4H", "2S"]);
    const a = submitBestHand(nlhe, h, pickAll("nlhe", h, ["AH", "AS", "QD", "8C", "4H"]));
    const e = explainBestHand(nlhe, h, a, "ko");
    expect(e.best).toMatch(/^원페어/);
    expect(e.picked).toMatch(/^원페어/);
    expect(pickedHand(nlhe, h, ["AH"])).toBeNull();
  });
});
