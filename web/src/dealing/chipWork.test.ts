import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { countReport, countTask, cutOff, cutRight, float, giveOdd, groupOf, handful, lay, leftOver, MAX_PILES, notch, oddLeft, pull, ROUND, rounds, type Row, rowsOf, share, shares, splitStacks, sum, undoFrom } from "./chipWork";
import { nextParts } from "./showdown";
import { expectedAction, perform, type DealState, type DealStep } from "./deal";
import { dealHand, SCENARIOS } from "./scenario";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

const cutAll = (row: Row) => {
  let r = row;
  while (r.left > 0) r = pull(r, groupOf(r.value));
  return r;
};

describe("cutting chips", () => {
  it("fives, but fours of 25,000: a pile is a round amount", () => {
    expect([100, 500, 1000, 5000, 25000].map((v) => v * groupOf(v))).toEqual([500, 2500, 5000, 25000, 100_000]);
  });

  it("a stack is cut into piles and put back without losing a chip", () => {
    const [row] = rowsOf([{ value: 1000, count: 12 }]);
    const cut = pull(pull(row, 5), 5);
    expect(cut).toEqual({ value: 1000, left: 2, piles: [5, 5] });
    expect(cutRight(cut)).toBe(false);
    expect(cutRight(pull(cut, 5))).toBe(true);
    expect(cutRight(pull(pull(pull(row, 4), 5), 3))).toBe(false);
    expect(pull(row, 0)).toBe(row);
  });

  it("counting lays proper piles by itself, and only the last one is short", () => {
    const [row] = rowsOf([{ value: 1000, count: 13 }]);
    expect(lay(row, 7)).toEqual({ value: 1000, left: 6, piles: [5, 2] });
    expect(lay(row, 13)).toEqual({ value: 1000, left: 0, piles: [5, 5, 3] });
    expect(cutRight(lay(row, 99))).toBe(true);
    expect(lay(row, 0)).toBe(row);
    expect(lay(rowsOf([{ value: 25000, count: 9 }])[0], 9).piles).toEqual([4, 4, 1]);
    expect(undoFrom(lay(row, 13), 1)).toEqual({ value: 1000, left: 8, piles: [5] });
  });

  it("a round of counting: ever more chips, all cut into piles that fit on the desk", () => {
    for (let seed = 0; seed < 40; seed++) {
      const tasks = Array.from({ length: ROUND }, (_, n) => countTask(n, createRng(`${seed}:${n}`)));
      expect(tasks.map((t) => t.length)).toEqual([1, 1, 2, 2, 2, 3, 3, 3, 4, 4]);
      for (const t of tasks)
        for (const row of rowsOf(t).map((r) => cutAll(r))) {
          expect(row.piles.length).toBeLessThanOrEqual(MAX_PILES);
          expect(cutRight(row)).toBe(true);
        }
    }
    expect(countReport([{ right: true, cut: false, ms: 1000 }, { right: false, cut: true, ms: 3000 }])).toEqual({ right: 1, cut: 1, all: 2, each: 2000 });
  });

  it("the chips on the desk are worth the amount, and any change can be made", () => {
    for (let amount = 400; amount <= 45_000; amount += 100) {
      expect(sum(handful(amount))).toBe(amount);
      for (const winners of [2, 3, 4]) expect(sum(splitStacks(amount, winners))).toBe(amount);
    }
    for (const chip of [1000, 5000])
      for (let change = 100; change < chip; change += 100) {
        let left = change;
        for (const { value, count } of float(chip)) left -= Math.min(Math.floor(left / value), count) * value;
        expect(left).toBe(0);
      }
  });

  it("has no chips bigger than those on the table, however big the pot", () => {
    for (const winners of [2, 3, 4]) {
      const stacks = splitStacks(1_234_500, winners);
      expect(sum(stacks)).toBe(1_234_500);
      expect(Math.max(...stacks.map((s) => s.value))).toBeLessThanOrEqual(25_000);
    }
  });

  it("a pot is split a chip at a time for every winner, so the piles are always level; odd chips stay", () => {
    const [row] = rowsOf([{ value: 100, count: 11 }], 3);
    expect(share(row, 2)).toEqual({ value: 100, left: 5, piles: [2, 2, 2] });
    expect(share(row, 99)).toEqual({ value: 100, left: 2, piles: [3, 3, 3] });
    expect(share(share(row, 3), -1)).toEqual(share(row, 2));
    expect(share(share(row, 3), -99)).toEqual(row);
    const rows = rowsOf(splitStacks(10_300, 2), 2).map((r) => share(r, rounds(r)));
    expect(shares(rows)).toEqual([5100, 5100]);
    expect([leftOver(rows), cutOff(rows)]).toEqual([100, 10_200]);
  });

  it("odd chips are given one by one, each to another winner, and come back before the even ones", () => {
    const [row] = rowsOf([{ value: 100, count: 11 }], 3);
    expect(giveOdd(row, 0)).toBe(row);
    const even = share(row, 3);
    expect([oddLeft(row), oddLeft(even)]).toEqual([false, true]);
    const one = giveOdd(even, 2);
    expect(one).toEqual({ value: 100, left: 1, piles: [3, 3, 4] });
    expect(giveOdd(one, 2)).toBe(one);
    const two = giveOdd(one, 0);
    expect(two).toEqual({ value: 100, left: 0, piles: [4, 3, 4] });
    expect(giveOdd(two, 1)).toBe(two);
    expect(shares([two])).toEqual([400, 300, 400]);
    expect(share(two, 1)).toBe(two);
    expect(share(two, -1)).toEqual(even);
    // A lone chip: nothing even to share.
    const lone = giveOdd({ value: 100, left: 1, piles: [0, 0] }, 1);
    expect(share(lone, -1)).toEqual({ value: 100, left: 1, piles: [0, 0] });
  });
});

describe("chip work in a hand", () => {
  const find = (step: DealStep, ok: (s: DealState) => boolean = () => true): DealState => {
    for (const kind of [...SCENARIOS].reverse())
      for (let n = 0; n < 60; n++) {
        let s = dealHand(HOLDEM, 4, kind, `chip:${n}`);
        for (let a = expectedAction(s); a; a = expectedAction(s)) {
          if (s.step === step && ok(s)) return s;
          s = perform(s, a).state;
        }
      }
    throw new Error(`no ${step}`);
  };

  it("the next player asks for a count of the all-in; nobody acts before it is right", () => {
    const s = find("count");
    const a = expectedAction(s) as { type: "count"; seat: number; amount: number };
    expect(a.amount).toBe(s.front[a.seat]);
    expect(perform(s, { ...a, amount: a.amount + 100 }).mistake).toBe("wrongCount");
    expect(perform(s, { type: "point", seat: s.turn! }).mistake).toBe("countFirst");
    expect(perform(s, a)).toMatchObject({ mistake: null, state: { step: "bet", turn: s.turn } });
  });

  it("one big chip is a call; the change is given before the bets are pulled in", () => {
    const s = find("change");
    const { seat, chip } = s.over!;
    const a = expectedAction(s) as { type: "change"; seat: number; amount: number };
    expect(a.amount).toBe(chip - s.front[seat]);
    expect(s.stacks[seat]).toBeGreaterThanOrEqual(a.amount);
    expect(perform(s, { ...a, amount: chip }).mistake).toBe("wrongChange");
    expect(perform(s, { type: "collect", seats: [seat] }).mistake).toBe("changeFirst");
    const after = perform(s, a).state;
    expect(after).toMatchObject({ step: "collect", over: null, stacks: s.stacks, front: s.front });
  });

  it("nobody acts, raises or folds between the big chip and its change", () => {
    let hands = 0;
    for (const kind of SCENARIOS)
      for (let i = 0; i < 40; i++) {
        let s = dealHand(HOLDEM, 6, kind, `big${kind}${i}`);
        let seen = false;
        for (let a = expectedAction(s); a; a = expectedAction(s)) {
          if (s.over) expect(["bet", "muck"]).not.toContain(s.step);
          seen ||= s.step === "change";
          s = perform(s, a).state;
        }
        hands += Number(seen);
      }
    // Often enough to be practised, but not in every other hand.
    expect(hands / (SCENARIOS.length * 40)).toBeGreaterThan(0.1);
    expect(hands / (SCENARIOS.length * 40)).toBeLessThan(0.3);
  });

  it("a pull holds on to each whole chip, then lets go to the next", () => {
    expect([0, 1, 7].map(notch)).toEqual([0, 1, 7]);
    expect(notch(3.5)).toBeLessThan(3.2);
    expect(notch(3.99)).toBeGreaterThan(3.9);
  });

  it("a shared pot is cut into equal shares; the odd chip has its owner", () => {
    const even = (s: DealState) => new Set(nextParts(s.payouts).map((p) => p.amount)).size === 1;
    const s = find("split", even);
    const a = expectedAction(s) as { type: "split"; pot: number; shares: number[] };
    expect(a.shares.length).toBeGreaterThan(1);
    expect(perform(s, { ...a, shares: a.shares.map((n, i) => (i === 0 ? n + 100 : i === 1 ? n - 100 : n)) }).mistake).toBe("wrongSplit");
    expect(perform(s, { type: "push", pot: a.pot, seat: s.payouts[0].seat }).mistake).toBe("splitFirst");
    expect(perform(s, a).state.step).toBe("push");
    const odd: DealState = { ...s, payouts: nextParts(s.payouts).map((p, i) => ({ ...p, amount: p.amount + (i === 0 ? 100 : 0) })) };
    const right = nextParts(odd.payouts).map((p) => p.amount);
    expect(perform(odd, { ...a, shares: [...right].reverse() }).mistake).toBe("wrongOdd");
    expect(perform(odd, { ...a, shares: right }).mistake).toBeNull();
  });
});
