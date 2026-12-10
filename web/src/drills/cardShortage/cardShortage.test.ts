import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { cardShortageDrill, DECK_SIZE, foldedOn, generateShortage, judgeShortage, seventhStreet, shortagePoints } from "./cardShortage";

describe("stud card shortage", () => {
  it("eight players all the way: one card left, so even the burns are not enough → community card", () => {
    expect(judgeShortage([8, 8, 8, 8, 8])).toMatchObject({ dealt: 48, burns: 3, stub: 1, scrambled: 3, answer: "community" });
  });

  it("seven players all the way: 7 left, a burn and seven cards need 8 → scramble with the burns", () => {
    expect(judgeShortage([7, 7, 7, 7, 7])).toMatchObject({ stub: 7, scrambled: 9, answer: "scramble" });
  });

  it("one fold on 6th street among eight: 2 left → stub + burns 4, burn one, 3 short of 7 → community", () => {
    expect(judgeShortage([8, 8, 8, 7, 7]).answer).toBe("community");
  });

  it("enough cards for a burn and one each → deal as usual", () => {
    expect(judgeShortage([8, 6, 5, 4, 4])).toMatchObject({ dealt: 39, stub: 10, answer: "normal" });
    // Exactly a burn plus one each is still enough.
    expect(judgeShortage([7, 7, 7, 7, 6])).toMatchObject({ stub: 7, answer: "normal" });
  });

  it("is a stud drill for 7–8 players; at eight deals all three answers about evenly", () => {
    expect(cardShortageDrill.supports(getVariant("razz"))).toBe(true);
    expect(cardShortageDrill.supports(getVariant("27td"))).toBe(false);
    expect(cardShortageDrill.playerRange(getVariant("stud"))).toEqual([7, 8]);
    const rng = createRng("short");
    const counts = { normal: 0, scramble: 0, muck: 0, community: 0 };
    for (let i = 0; i < 600; i++) {
      const q = generateShortage(getVariant("stud"), rng, { players: 8 });
      counts[q.answer]++;
      expect(q.live[4]).toBeGreaterThanOrEqual(2);
      for (let s = 1; s < 5; s++) expect(q.live[s]).toBeLessThanOrEqual(q.live[s - 1]);
      expect(shortagePoints(q, { pick: q.answer })).toBe(1);
    }
    expect(counts.muck).toBe(0);
    for (const n of [counts.normal, counts.scramble, counts.community]) expect(n).toBeGreaterThan(150);
    // Seven players: stub + burns always covers them.
    for (let i = 0; i < 200; i++) expect(generateShortage(getVariant("stud"), rng, { players: 7 }).answer).not.toBe("community");
    expect(judgeShortage([7, 7, 7, 7, 7]).answer).toBe("scramble");
  });

  it("the table holds real cards that add up: live hands + muck + burns + stub = 52, no card twice", () => {
    const rng = createRng("table");
    for (let i = 0; i < 300; i++) {
      const q = generateShortage(getVariant("stud"), rng, { players: 8 });
      const all = q.seats.flatMap((s) => s.cards);
      expect(new Set(all).size).toBe(all.length);
      expect(all.length).toBe(q.dealt);
      expect(q.seats.length).toBe(q.live[0]);
      const live = q.seats.filter((s) => s.foldedBefore === null);
      expect(live.length).toBe(q.live[4]);
      for (const s of live) expect(s.cards).toHaveLength(6);
      // A seat folded before street k holds 2 + k cards (3 on 3rd street, one more per street it saw).
      for (const s of q.seats) if (s.foldedBefore !== null) expect(s.cards).toHaveLength(2 + s.foldedBefore);
      // Shown as the street the seat folded on: three cards = folded on 3rd street (index 0).
      for (const s of q.seats) if (s.foldedBefore !== null) expect(foldedOn(s)).toBe(s.cards.length - 3);
      for (let st = 1; st < 5; st++) expect(q.seats.filter((s) => s.foldedBefore === null || s.foldedBefore > st).length).toBe(q.live[st]);
      expect(live.length * 6 + q.muck + q.burns + q.stub).toBe(DECK_SIZE);
    }
  });

  it("7th street: what the dealer deals from and what is left", () => {
    expect(seventhStreet({ ...judgeShortage([8, 6, 5, 4, 4]), live: [8, 6, 5, 4, 4] })).toEqual({ pool: 9, eachGetsOne: true, community: false, left: 5 });
    expect(seventhStreet({ ...judgeShortage([7, 7, 7, 7, 7]), live: [7, 7, 7, 7, 7] })).toEqual({ pool: 9, eachGetsOne: true, community: false, left: 2 });
    expect(seventhStreet({ ...judgeShortage([8, 8, 8, 8, 8]), live: [8, 8, 8, 8, 8] })).toEqual({ pool: 3, eachGetsOne: false, community: true, left: 2 });
  });
});
