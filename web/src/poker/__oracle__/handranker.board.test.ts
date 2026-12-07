/**
 * Our showdown vs. handranker 1.0.5 (BSD-2-Clause, test-only oracle) on seeded random deals.
 */
import Ranker from "handranker";
import { describe, it } from "vitest";
import { showdown } from "../showdown";
import { getVariant } from "../variants/registry";
import { deal, expectSameOrder, hrOrder, hrRanks, rounds, signFromRanks } from "./crossCheck";

type Groups = { id: number }[][];

describe("oracle cross-check: handranker (board games)", () => {
  const single: [string, string, number][] = [
    ["nlhe", Ranker.TEXAS_HOLDEM, 10_000],
    ["plo", Ranker.OMAHA_HI, 3_000],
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
    ["plo8", Ranker.OMAHA_HI_LO, 2_000],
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
});
