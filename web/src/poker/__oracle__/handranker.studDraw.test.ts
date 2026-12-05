/**
 * Our showdown vs. handranker 1.0.5 (BSD-2-Clause, test-only oracle) on seeded random deals.
 */
import Ranker from "handranker";
import { describe, expect, it } from "vitest";
import { showdown } from "../showdown";
import { getVariant } from "../variants/registry";
import { deal, expectSameOrder, hrOrder, hrRanks, isWheel, rounds, signFromRanks } from "./crossCheck";

type Groups = { id: number }[][];

describe("oracle cross-check: handranker (stud and draw)", () => {
  const single: [string, string, number][] = [
    ["stud", Ranker.STUD, 8_000],
    ["razz", Ranker.RAZZ, 8_000],
  ];
  for (const [id, type, base] of single) {
    const n = rounds(base);
    it(`${id} matches ${type} on ${n} deals`, () => {
      for (let i = 0; i < n; i++) {
        const d = deal(id, i);
        const r = showdown(getVariant(id), d);
        const ranks = hrRanks(hrOrder(d, type) as Groups, d.hands.length);
        expectSameOrder(d, r.sides[0], (a, b) => signFromRanks(ranks, a, b), id);
      }
    });
  }

  const hiLo: [string, string, number][] = [
    ["stud8", Ranker.STUD_HI_LO, 5_000],
  ];
  for (const [id, type, base] of hiLo) {
    const n = rounds(base);
    it(`${id} high and low match ${type} on ${n} deals`, () => {
      for (let i = 0; i < n; i++) {
        const d = deal(id, i);
        const r = showdown(getVariant(id), d);
        const hr = hrOrder(d, type) as { high: Groups; low: Groups | false };
        const hi = hrRanks(hr.high, d.hands.length);
        const lo = hrRanks(hr.low, d.hands.length);
        expectSameOrder(d, r.high!, (a, b) => signFromRanks(hi, a, b), `${id} high`);
        expectSameOrder(d, r.low!, (a, b) => signFromRanks(lo, a, b), `${id} low`);
      }
    });
  }

  const n27 = rounds(20_000);
  it(`2-7 matches DEUCE_TO_SEVEN on ${n27} deals, except the A-2-3-4-5 wheel`, () => {
    // Known oracle difference (ADR-0004): handranker ranks A-2-3-4-5 as a straight in 2-7.
    // APT deucetoseven page: "A 5 4 3 2 (not a straight - ace-high)". We follow APT, so deals
    // holding a wheel are skipped here; the independent oracle (bruteForce.test.ts) covers them.
    let skipped = 0;
    for (let i = 0; i < n27; i++) {
      const d = deal("27td", i);
      if (d.hands.some(isWheel)) {
        skipped++;
        continue;
      }
      const r = showdown(getVariant("27td"), d);
      const ranks = hrRanks(hrOrder(d, Ranker.DEUCE_TO_SEVEN) as Groups, d.hands.length);
      expectSameOrder(d, r.sides[0], (a, b) => signFromRanks(ranks, a, b), "27td");
    }
    expect(skipped).toBeLessThan(n27 * 0.01);
  });

  it("the wheel difference is real: handranker calls A-2-3-4-5 a straight in 2-7, APT does not", () => {
    const d = { seed: "wheel", board: [], hands: ["AS 2D 3C 4H 5S".split(" "), "KS QD JC 9H 8S".split(" ")] };
    const hr = hrRanks(hrOrder(d, Ranker.DEUCE_TO_SEVEN) as Groups, 2);
    expect(hr[1]).toBeLessThan(hr[0]!); // handranker: K-Q-J-9-8 wins (it reads the wheel as a straight)
    expect(showdown(getVariant("27td"), d).low!.winners).toEqual([1]); // ours: K-high also wins…
    // …but for a different reason: A-high no-pair loses to K-high no-pair. Against a pair the two disagree:
    const pair = { seed: "wheel-pair", board: [], hands: ["AS 2D 3C 4H 5S".split(" "), "2S 2H 7C 8D 9S".split(" ")] };
    const hr2 = hrRanks(hrOrder(pair, Ranker.DEUCE_TO_SEVEN) as Groups, 2);
    expect(hr2[1]).toBeLessThan(hr2[0]!); // handranker: the pair beats the "straight"
    expect(showdown(getVariant("27td"), pair).low!.winners).toEqual([0]); // APT: ace-high beats a pair
  });
});
