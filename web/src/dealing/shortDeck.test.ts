import { describe, expect, it } from "vitest";
import { SHORT_DECK } from "@/poker/core/cards";
import { getVariant } from "@/poker/variants/registry";
import { onTable, startDeal, type DealState } from "./deal";
import { createRng } from "@/poker/core/rng";
import { tableLayout } from "./layout";
import { arcPath, evenGap, judge } from "./ribbon";
import { dealHand, playOut, SCENARIOS } from "./scenario";
import { payouts } from "./showdown";
import { prepSpots, riffled, rifflePose, washed } from "./shuffle";
import { handOf } from "./winners";

const SHORT = getVariant("shortdeck");
const cards = (list: string) => list.split(" ").map((c) => c.toUpperCase().replace("T", "10"));

describe("short deck on the 3D table", () => {
  it("deals from the 36 cards from 6 up, for up to 8 players", () => {
    const s = startDeal(SHORT, 8, createRng("short"));
    expect([...s.stub].sort()).toEqual([...SHORT_DECK].sort());
    const end = playOut(s);
    expect([...onTable({ ...end, swept: [] }), ...end.stub].sort()).toEqual([...SHORT_DECK].sort());
  });

  for (const kind of SCENARIOS)
    it(`finds and plays out: ${kind}`, () => {
      const start = dealHand(SHORT, 6, kind, "short");
      const end = playOut(start);
      expect(end.step).toBe("done");
      const total = (s: DealState) => [...s.stacks, ...s.front, ...s.pots].reduce((a, b) => a + b, 0);
      expect(total(end)).toBe(total(start));
    });

  it("a flush beats a full house, three of a kind beats a straight, and A-6-7-8-9 is a straight", () => {
    const end = playOut(dealHand(SHORT, 2, "showdown", "rank"));
    const won = (a: string, b: string, board: string) => {
      const s: DealState = { ...end, hands: [cards(a), cards(b)], board: cards(board), paid: [200, 200] };
      return { seats: payouts(s).map((p) => p.seat), hand: handOf(s, 0) };
    };
    expect(won("As 7s", "Kd Kh", "Ks 9s 8s 9d 6h").seats).toEqual([0]);
    expect(won("Kd Kh", "Jc Td", "Ks 9s 8s 7d 6h").seats).toEqual([0]);
    expect(won("Ac 7d", "Kd Qh", "6s 8s 9h Kc Js").seats).toEqual([0]);
  });

  it("spreads, washes and riffles 36 cards", () => {
    const deck = SHORT_DECK.map((_, i) => i);
    const s = prepSpots(tableLayout(6, true));
    const r = riffled(deck);
    expect([...r].sort((a, b) => a - b)).toEqual(deck);
    expect(r.slice(0, 4)).toEqual([0, 18, 1, 19]);
    // The top half goes to its own side.
    expect([17, 18].map((rank) => Math.sign(rifflePose(s.base, rank, 1, 1, 0, 36).x))).toEqual([-1, 1]);
    expect(judge(arcPath(s), 36)).toMatchObject({ seen: 36, of: 36 });
    expect(evenGap(arcPath(s), 36)).toBeGreaterThan(evenGap(arcPath(s)));
    expect(washed(deck.map(() => 20))).toBe(true);
    expect(washed(deck.map((i) => (i < 20 ? 30 : 0)))).toBe(false);
  });
});
