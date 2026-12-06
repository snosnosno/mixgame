import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { cardShortageDrill, generateShortage, judgeShortage, shortagePoints } from "./cardShortage";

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
    expect(cardShortageDrill.supports(getVariant("lhe"))).toBe(false);
    expect(cardShortageDrill.playerRange(getVariant("stud"))).toEqual([7, 8]);
    const rng = createRng("short");
    const counts = { normal: 0, scramble: 0, community: 0 };
    for (let i = 0; i < 600; i++) {
      const q = generateShortage(getVariant("stud"), rng, { players: 8 });
      counts[q.answer]++;
      expect(q.live[4]).toBeGreaterThanOrEqual(2);
      for (let s = 1; s < 5; s++) expect(q.live[s]).toBeLessThanOrEqual(q.live[s - 1]);
      expect(shortagePoints(q, { pick: q.answer })).toBe(1);
    }
    for (const n of Object.values(counts)) expect(n).toBeGreaterThan(150);
    // Seven players: stub + burns always covers them.
    for (let i = 0; i < 200; i++) expect(generateShortage(getVariant("stud"), rng, { players: 7 }).answer).not.toBe("community");
    expect(judgeShortage([7, 7, 7, 7, 7]).answer).toBe("scramble");
  });
});
