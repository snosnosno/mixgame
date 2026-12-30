import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { pileX, rowZ, STACK_X, standing, workRows } from "./cut";
import { expectedAction, perform, type DealAction, type DealState } from "./deal";
import { CARD, CHIP, studLayout, outness, tableLayout } from "./layout";
import { distance } from "./pitch";
import { dealHand } from "./scenario";
import { potParts, splitParts } from "./showdown";

const HOLDEM = getVariant("nlhe");
const after = (seed: string) => {
  let s = dealHand(HOLDEM, 6, "split", seed);
  for (let a = expectedAction(s); a && s.step !== "split"; a = expectedAction(s)) s = perform(s, a).state;
  return s;
};
const worth = (p: { stacks: { value: number; count: number }[] }) => p.stacks.reduce((n, c) => n + c.value * c.count, 0);

describe("a pot cut in front of the dealer", () => {
  const l = tableLayout(6, true);

  it("stands in a pile for each winner until it is pushed, and none of them moves when another goes", () => {
    let odd = 0;
    for (let k = 0; k < 25; k++) {
      let s: DealState = after(`stand${k}`);
      const parts = splitParts(s);
      expect(standing(s, l)).toEqual([]);
      s = perform(s, expectedAction(s)!).state;
      const piles = standing(s, l);
      expect(piles.map(({ seat, amount }) => ({ seat, amount }))).toEqual(parts.map(({ seat, amount }) => ({ seat, amount })));
      for (const p of piles) expect(worth(p)).toBe(p.amount);
      if (new Set(piles.map((p) => p.amount)).size > 1) odd++;
      const a = expectedAction(s) as Extract<DealAction, { type: "push" }>;
      s = perform(s, a).state;
      if (s.payouts.length > 0) expect(standing(s, l)).toEqual(piles.filter((p) => p.seat !== a.seat));
    }
    expect(odd).toBeGreaterThan(0);
  });

  it("is not in several places at once: halves and boards keep theirs", () => {
    for (const game of ["plo8", "plodb"]) {
      let s = dealHand(getVariant(game), 4, "split", "halves");
      for (let a = expectedAction(s); a; a = expectedAction(s)) {
        if (s.step === "push" && potParts(s.payouts).some((p) => p.half || p.board)) expect(standing(s, l)).toEqual([]);
        s = perform(s, a).state;
      }
    }
  });

  it("the change for a big chip starts as one empty pile", () => {
    const s = { step: "change", over: { seat: 0, chip: 1000 } } as DealState;
    expect(workRows(s).map((r) => [r.value, r.piles])).toEqual([[500, [0]], [100, [0]]]);
  });
});

describe("the cloth in front of the dealer", () => {
  it("has room for the stacks, off the cards, the muck, the deck and the other pots", () => {
    for (const tall of [true, false])
      for (const boards of [1, 2, 0])
        for (let players = 2; players <= 9; players++) {
          const l = boards ? tableLayout(players, tall, -1, boards) : studLayout(Math.min(players, 7), tall);
          const chips = [2, 3, 4, 5].flatMap((rows) => [2, 3, 4].flatMap((n) => Array.from({ length: rows }, (_, i) => [STACK_X, ...Array.from({ length: n }, (_, k) => pileX(n, k))].map((x) => ({ x, z: rowZ(l, rows, i) }))).flat()));
          const cards = [...l.board, ...l.board2, l.muck, l.burn, l.aside, ...l.seats];
          for (const c of chips) {
            expect(outness(l, { x: Math.abs(c.x) + CHIP.r, z: c.z + CHIP.r })).toBeLessThan(1);
            for (const q of cards) expect(Math.abs(c.x - q.x) > CARD.w / 2 + CHIP.r || Math.abs(c.z - q.z) > CARD.h / 2 + CHIP.r, `${tall} ${boards} ${players} ${JSON.stringify([c, q])}`).toBe(true);
            for (const q of l.pots) expect(distance(c, q)).toBeGreaterThan(8);
          }
        }
  });
});
