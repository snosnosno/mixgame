import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { countDraw, drawShortageDrill, drawShortagePoints, generateDrawShortage, judgeDrawShortage, shortagePool, type DrawShortageSeat } from "./drawShortage";

const seats = (...draws: number[][]): DrawShortageSeat[] => draws.map((d) => ({ draws: d, folded: false }));

describe("draw card shortage", () => {
  it("counts 2-7 TD by hand: six players, 3 each on the 1st draw, then 2,1,0,0,0,0 asked on the 2nd", () => {
    // 52 - 30 = 22; burn 1 + 18 drawn → stub 3, burns 1, muck 18. Three cards asked: 3 - 1 < 3, 3 + 1 - 1 = 3.
    const q = countDraw("27td", 5, 2, seats([3, 2], [3, 1], [3, 0], [3, 0], [3, 0], [3, 0]))!;
    expect(q).toMatchObject({ stub: 3, burns: 1, muck: 18, need: 3, answer: "burns" });
    expect(shortagePool(q)).toBe(4);
  });

  it("one card fewer asked is dealt as usual, one more needs the muck", () => {
    expect(judgeDrawShortage({ stub: 3, burns: 1, need: 2 })).toBe("normal");
    expect(judgeDrawShortage({ stub: 3, burns: 1, need: 3 })).toBe("burns");
    expect(judgeDrawShortage({ stub: 3, burns: 1, need: 4 })).toBe("muck");
    // 3rd draw: two burns cover one card more.
    expect(judgeDrawShortage({ stub: 3, burns: 2, need: 4 })).toBe("burns");
    expect(judgeDrawShortage({ stub: 3, burns: 2, need: 5 })).toBe("muck");
  });

  it("a folded hand goes to the muck, with what it threw away before", () => {
    const q = countDraw("badugi", 4, 2, [...seats([2, 1], [2, 1], [1, 1]), { draws: [3], folded: true }])!;
    expect(q).toMatchObject({ stub: 52 - 16 - 1 - 8, muck: 8 + 4, need: 3 });
  });

  it("is for triple draw games with 5-6 players", () => {
    for (const id of ["27td", "badugi", "badeucey", "badacey"]) {
      expect(drawShortageDrill.supports(getVariant(id)), id).toBe(true);
      expect(drawShortageDrill.playerRange(getVariant(id))).toEqual([5, 6]);
    }
    for (const id of ["27sd", "stud", "nlhe"]) expect(drawShortageDrill.supports(getVariant(id)), id).toBe(false);
  });

  it.each(["27td", "badugi", "badeucey", "badacey"].flatMap((id) => [5, 6].map((n) => [id, n] as const)))(
    "%s with %i players: answers about even, all 52 cards accounted for, the answer always has enough cards",
    (id, players) => {
      const rng = createRng(`short-${id}-${players}`);
      const counts = { normal: 0, burns: 0, muck: 0 };
      for (let i = 0; i < 450; i++) {
        const q = generateDrawShortage(getVariant(id), rng, { players });
        counts[q.answer]++;
        const live = q.seats.filter((s) => !s.folded);
        expect(q.seats).toHaveLength(players);
        expect(live.length).toBeGreaterThanOrEqual(2);
        expect(q.stub).toBeGreaterThanOrEqual(0);
        expect(q.stub + q.burns + q.muck + live.length * q.hold).toBe(52);
        expect(q.need).toBeGreaterThan(0);
        expect(q.need).toBe(live.reduce((n, s) => n + s.draws[q.draw - 1], 0));
        expect(shortagePool(q) - 1).toBeGreaterThanOrEqual(q.need);
        expect(drawShortagePoints(q, { pick: q.answer })).toBe(1);
      }
      for (const n of Object.values(counts)) expect(n).toBeGreaterThan(100);
    },
  );
});
