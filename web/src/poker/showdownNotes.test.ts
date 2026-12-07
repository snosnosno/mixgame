import { describe, expect, it } from "vitest";
import { createRng } from "./core/rng";
import { evaluateHigh } from "./eval/high";
import { resolveHouseRules } from "./rules/houseRules";
import { showdown } from "./showdown";
import { decidingKicker, highNotes, tieBreakRanks } from "./showdownNotes";
import { getVariant } from "./variants/registry";
import { dealBoardPlays, explainShowdown, generateShowdown, HOLDEM_MIX } from "@/drills/showdown/showdown";

const nlhe = getVariant("nlhe");
const notes = (hands: string[][], board: string[], variant = "nlhe") => {
  const spec = getVariant(variant);
  return highNotes(spec, { hands, board }, showdown(spec, { hands, board }));
};
const K = 11;
const Q = 10;

describe("tieBreakRanks / decidingKicker", () => {
  it("orders groups before kickers", () => {
    expect(tieBreakRanks(["AS", "AD", "KC", "9H", "2D"])).toEqual({ ranks: [12, 11, 7, 0], grouped: 1 });
    expect(tieBreakRanks(["7S", "7D", "KC", "KH", "2D"])).toEqual({ ranks: [11, 5, 0], grouped: 2 });
  });
  it("a higher pair is not a kicker; the side card after an equal pair is", () => {
    const kk = evaluateHigh(["KS", "KD", "9C", "7H", "2D"]);
    const qq = evaluateHigh(["QS", "QD", "AC", "7H", "2D"]);
    expect(decidingKicker(kk, qq)).toBeNull();
    const aK = evaluateHigh(["AS", "AD", "KC", "9H", "7D"]);
    const aQ = evaluateHigh(["AH", "AC", "QC", "9D", "7S"]);
    expect(decidingKicker(aK, aQ)).toEqual({ winnerRank: K, loserRank: Q });
  });
  it("a top card difference in high-card hands, straights and flushes are not kickers", () => {
    expect(decidingKicker(evaluateHigh(["AS", "9D", "7C", "4H", "2D"]), evaluateHigh(["KS", "QD", "7H", "4C", "2C"]))).toBeNull();
    expect(decidingKicker(evaluateHigh(["AS", "KD", "7C", "4H", "2D"]), evaluateHigh(["AH", "QD", "7H", "4C", "2C"]))).toEqual({ winnerRank: K, loserRank: Q });
    expect(decidingKicker(evaluateHigh(["AS", "KS", "7S", "4S", "2S"]), evaluateHigh(["AH", "QH", "7H", "4H", "2H"]))).toBeNull();
  });
});

describe("highNotes (hold'em)", () => {
  it("the board plays: a broadway straight on board, everyone chops with no hole cards", () => {
    const n = notes([["2C", "3D"], ["4H", "5S"], ["7C", "7D"]], ["AS", "KD", "QC", "JH", "10S"]);
    expect(n?.boardPlays).toBe(true);
    expect(n?.split).toBe(true);
    expect(n?.holeCardsUsed).toEqual({ 0: 0, 1: 0, 2: 0 });
  });

  it("aces with a king kicker beat aces with a queen kicker", () => {
    const n = notes([["AH", "KC"], ["AD", "QC"], ["8S", "8D"]], ["AS", "9D", "7C", "4H", "2S"]);
    expect(n?.kicker).toEqual({ winner: 0, loser: 1, winnerRank: K, loserRank: Q });
    expect(n?.boardPlays).toBe(false);
    expect(n?.holeCardsUsed).toEqual({ 0: 2 });
  });

  it("two pair on board: the kicker in the hand decides", () => {
    const n = notes([["AH", "3C"], ["QD", "3D"]], ["KS", "KD", "7C", "7H", "2S"]);
    expect(n?.kicker).toEqual({ winner: 0, loser: 1, winnerRank: 12, loserRank: Q });
    expect(n?.holeCardsUsed).toEqual({ 0: 1 });
  });

  it("kickers that play from the board make a split, not a kicker win", () => {
    const n = notes([["AH", "3C"], ["AD", "4D"]], ["AS", "KD", "QC", "7H", "2S"]);
    expect(n?.split).toBe(true);
    expect(n?.kicker).toBeNull();
    expect(n?.holeCardsUsed).toEqual({ 0: 1, 1: 1 });
  });

  it("Omaha gets no hold'em notes", () => {
    expect(notes([["AS", "KD", "2C", "3C"], ["AH", "KC", "4D", "4H"]], ["QS", "JD", "10C", "5H", "2D"], "plo")).toBeNull();
  });
});

describe("short deck house rules", () => {
  const spec = getVariant("shortdeck");
  const deal = { hands: [["9D", "KD"], ["AS", "8S"]], board: ["9S", "9H", "KS", "7S", "6D"] };
  it("APT: the flush beats the full house; with the option off, the full house wins", () => {
    expect(showdown(spec, deal).sides[0].winners).toEqual([1]);
    const holdemOrder = resolveHouseRules({ shortDeck: { flushBeatsFullHouse: false, tripsBeatStraight: true } });
    expect(showdown(spec, deal, holdemOrder).sides[0].winners).toEqual([0]);
  });
  it("trips against a straight follows the option too", () => {
    const d = { hands: [["7D", "7H"], ["10C", "JD"]], board: ["7S", "8C", "9D", "AH", "KS"] };
    expect(showdown(spec, d).sides[0].winners).toEqual([0]);
    expect(showdown(spec, d, resolveHouseRules({ shortDeck: { flushBeatsFullHouse: true, tripsBeatStraight: false } })).sides[0].winners).toEqual([1]);
  });
});

describe("hold'em question mix", () => {
  it("board-plays deals really play the board, for 2 to 9 players and short deck", () => {
    for (const variant of ["nlhe", "shortdeck"])
      for (const players of [2, 5, 9]) {
        const spec = getVariant(variant);
        let q = null;
        for (let i = 0; !q && i < 400; i++) q = dealBoardPlays(spec, createRng(`bp:${variant}:${players}:${i}`), { players });
        expect(q).not.toBeNull();
        expect(q!.result.sides[0].winners).toHaveLength(players);
        expect(highNotes(spec, q!, q!.result)?.boardPlays).toBe(true);
        const all = [...q!.board, ...q!.hands.flat()];
        expect(new Set(all).size).toBe(all.length);
      }
  });

  it("about the mix's share of board-plays and kicker questions", () => {
    const N = 300;
    let board = 0;
    let kicker = 0;
    for (let i = 0; i < N; i++) {
      const q = generateShowdown(nlhe, createRng(`mix:${i}`), { players: 4 }, undefined, HOLDEM_MIX);
      const n = highNotes(nlhe, q, q.result)!;
      if (n.boardPlays) board++;
      if (n.kicker) kicker++;
    }
    expect(board / N).toBeGreaterThan(0.08);
    expect(board / N).toBeLessThan(0.25);
    expect(kicker / N).toBeGreaterThan(0.3);
  });

  it("without a mix the deal is unchanged and no extra randomness is used", () => {
    const a = generateShowdown(nlhe, createRng("same"), { players: 3 });
    const b = generateShowdown(nlhe, createRng("same"), { players: 3 }, undefined, null);
    expect(a).toEqual(b);
  });

  it("the explanation carries the notes on the high side only", () => {
    const q = generateShowdown(getVariant("plo8"), createRng("o8"), { players: 3 });
    expect(explainShowdown(q, "ko").every((s) => s.notes === null)).toBe(true);
    const h = { variant: "nlhe", hands: [["AH", "KC"], ["AD", "QC"]], board: ["AS", "9D", "7C", "4H", "2S"], result: showdown(nlhe, { hands: [["AH", "KC"], ["AD", "QC"]], board: ["AS", "9D", "7C", "4H", "2S"] }) };
    expect(explainShowdown(h, "ko")[0].notes?.kicker?.winnerRank).toBe(K);
  });
});
