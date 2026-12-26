import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { rankLabel } from "@/poker/core/cards";
import { showdown } from "@/poker/showdown";
import { cardValue } from "@/poker/stud";
import { splitSides, oddChipSideFor } from "@/poker/betting/payout";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { VARIANTS, getVariant } from "@/poker/variants/registry";
import { CHIP_DENOMINATIONS } from "@/poker/core/chips";
import { amountLeft, BREAK_SHARE, breakChip, payableAsIs, buttonOrder, chipsFor, cutInto, cutParts, denominations, stackToPick, generatePayout, moveAll, moveChips, moveOnFelt, payoutDrill, payoutMarks, payoutPoints, payoutPossible, pilesFor, potStacks, stacked, startPayout, studOrder, typeAmount, worth, type ChipPlace, type Felt, type PayoutQuestion } from "./payout";

const gen = (id: string, seed: string, players = 5) => generatePayout(getVariant(id), createRng(seed), { players });
const right = (q: PayoutQuestion) => ({ values: q.winners.map((w) => String(q.split.amounts[w])), submitted: true });

describe("payout drill (06 §2)", () => {
  it("supports every variant, 3 players up to the table size", () => {
    for (const spec of VARIANTS) {
      expect(payoutDrill.supports(spec)).toBe(spec.drills.includes("payout"));
      expect(payoutDrill.playerRange(spec)).toEqual([3, spec.maxPlayers]);
    }
  });

  it("stud: no card shows for two winners (one deck across both halves)", () => {
    for (const id of ["stud", "stud8", "razz"]) {
      for (let i = 0; i < 400; i++) {
        const q = generatePayout(getVariant(id), createRng(`dup:${id}:${i}`), { players: 6 });
        const shown = q.sides.flatMap((s) => (s.cards ?? []).flatMap((five, seat) => (five ?? []).map((c) => ({ c, seat }))));
        for (const x of shown) for (const y of shown) if (x !== y && x.c === y.c) expect(x.seat).toBe(y.seat);
      }
    }
  });
  it("stud: tied winners show the same five ranks, and the shown cards win as asked", () => {
    for (const id of ["stud", "stud8", "razz"]) {
      const spec = getVariant(id);
      for (let i = 0; i < 100; i++) {
        const q = generatePayout(spec, createRng(`five:${id}:${i}`), { players: 6 });
        const hands = Array.from({ length: q.players }, (_, seat) => [...new Set(q.sides.flatMap((s) => s.cards?.[seat] ?? []))]);
        const shown = hands.flatMap((h, seat) => (h.length ? [seat] : []));
        const judged = showdown(spec, { hands: shown.map((seat) => hands[seat]) });
        q.sides.forEach((s, k) => {
          expect(judged.sides[k].winners.map((w) => shown[w])).toEqual(s.winners);
          expect(new Set(s.winners.map((w) => s.cards![w]!.map(rankLabel).join())).size).toBe(s.winners.length ? 1 : 0);
          for (const w of s.winners) expect(hands[w].length).toBeLessThanOrEqual(7);
        });
      }
    }
  });
  it("is deterministic for a seed", () => {
    const spec = getVariant("plo8");
    expect(payoutDrill.generate(spec, createRng("a:1"), { players: 6, rules: APT_HOUSE_RULES })).toEqual(payoutDrill.generate(spec, createRng("a:1"), { players: 6, rules: APT_HOUSE_RULES }));
  });

  it("button order runs from the button's left round to the button", () => {
    expect(buttonOrder(6, 3)).toEqual([4, 5, 0, 1, 2, 3]);
    expect(buttonOrder(4, 3)).toEqual([0, 1, 2, 3]);
  });

  it("stud order: top card by suit, higher first in a high half, lower first in a low half (A low)", () => {
    const high = { half: "high" as const, rule: "standard" as const, winners: [0, 2], cards: [["KC", "QD", "JD", "10D", "9D"], null, ["KD", "QC", "JC", "10C", "9C"]] };
    expect(studOrder(high)).toEqual([2, 0]);
    const low = { half: "low" as const, rule: "a5" as const, winners: [0, 1, 2], cards: [["8S", "6C", "4C", "2C", "AC"], ["8C", "6S", "4S", "2S", "AS"], ["8D", "6H", "4H", "2H", "AH"]] };
    expect(studOrder(low)).toEqual([1, 2, 0]);
    const ace = { half: "low" as const, rule: "a5" as const, winners: [0, 1], cards: [["5S", "4C", "3C", "2C", "AC"], ["5H", "4S", "3S", "2S", "AS"]] };
    expect(studOrder(ace)).toEqual([1, 0]);
  });

  for (const spec of VARIANTS.filter((v) => payoutDrill.supports(v))) {
    it(`${spec.id}: every chip paid, whole chips, odd chips by the house rule`, () => {
      let odd = 0;
      let quartered = 0;
      for (let i = 0; i < 150; i++) {
        const q = gen(spec.id, `${spec.id}:${i}`, 3 + (i % (spec.maxPlayers - 2)));
        const amounts = q.split.amounts;
        expect(amounts.reduce((a, b) => a + b, 0)).toBe(q.pot);
        amounts.forEach((a) => expect(a % q.unit).toBe(0));
        expect(q.winners).toEqual(amounts.flatMap((a, k) => (a > 0 ? [k] : [])));
        // The screen offers no "one player" cut.
        expect(q.winners.length).toBeGreaterThanOrEqual(2);
        expect(q.kind).toBe(spec.family === "stud" ? "stud" : "button");
        // Two paying halves: the high half (split games: the 2-7 / A-5 half) is never smaller.
        for (const bd of spec.boards === 2 ? ([1, 2] as const) : ([undefined] as const)) {
          const own = q.split.sides.filter((s) => s.board === bd);
          if (own.length !== 2) continue;
          expect(own[0].half).toBe(spec.badugi ? "low" : "high");
          if (spec.badugi) expect(own[1].half).toBe("badugi");
          expect(own[0].amount - own[1].amount).toBeGreaterThanOrEqual(0);
          expect(own[0].amount - own[1].amount).toBeLessThanOrEqual(q.unit);
        }
        // Double board: half to each board; the odd chip to the board whose high winner is first from the button's left.
        if (spec.boards === 2) {
          const order = buttonOrder(q.players, q.button!);
          const [a, b] = ([1, 2] as const).map((bd) => q.split.sides.filter((s) => s.board === bd).reduce((t, s) => t + s.amount, 0));
          expect(Math.abs(a - b)).toBeLessThanOrEqual(q.unit);
          const first = (bd: 1 | 2) => Math.min(...q.sides.find((s) => s.board === bd)!.winners.map((w) => order.indexOf(w)));
          if (a !== b) expect(a > b).toBe(first(1) <= first(2));
        }
        for (const side of q.split.sides) {
          const qs = q.sides.find((s) => s.half === side.half && s.board === side.board)!;
          // The one(s) with an extra chip come first in the odd-chip order.
          if (q.kind === "button") {
            const order = buttonOrder(q.players, q.button!);
            const pos = side.winners.map((w) => order.indexOf(w));
            expect(pos).toEqual([...pos].sort((a, b) => a - b));
          } else {
            const aceLow = side.half === "low";
            const vals = side.winners.map((w) => cardValue(qs.cards![w]![0], aceLow));
            expect(vals).toEqual([...vals].sort((a, b) => (aceLow ? a - b : b - a)));
          }
          expect(side.each).toEqual([...side.each].sort((a, b) => b - a));
          if (side.oddChips.length) odd++;
        }
        if (q.split.quartered) quartered++;
        expect(payoutPoints(q, right(q))).toBe(payoutPossible(q));
      }
      expect(odd).toBeGreaterThan(40);
      if ((spec.high && spec.low) || spec.badugi) expect(quartered).toBeGreaterThan(10);
    });
  }

  it("hand-written: O8, pot 1,005 in 5-chips, high split two ways, low alone", () => {
    // 201 chips: high 101 (odd chip to the high), low 100. High 101 between seats 1 and 4, button on 2:
    // order 3, 4, 0, 1, 2 → seat 4 gets 51 chips (255), seat 1 gets 50 (250).
    const sides = [
      { half: "high" as const, winners: [1, 4] },
      { half: "low" as const, winners: [0] },
    ];
    expect(splitSides(sides, 5, 1005, 5, buttonOrder(5, 2)).amounts).toEqual([500, 250, 0, 0, 255]);
  });

  it("split draw games always pay both halves; the low half takes the odd chip between them", () => {
    for (const id of ["badeucey", "badacey"]) {
      for (let i = 0; i < 60; i++) {
        const q = gen(id, `${id}:split:${i}`, 4);
        expect(q.sides.map((s) => s.half)).toEqual(["low", "badugi"]);
        expect(q.sides.every((s) => s.winners.length > 0)).toBe(true);
        if ((q.pot / q.unit) % 2 === 1) expect(q.split.sides[0].amount - q.split.sides[1].amount).toBe(q.unit);
      }
    }
    // Badeucey, pot 1,005 in 5-chips: 2-7 half 101 chips to seat 0, badugi 100 chips split by seats 1 and 2.
    const sides = [
      { half: "low" as const, rule: "27" as const, winners: [0] },
      { half: "badugi" as const, rule: "badugiAceHigh" as const, winners: [1, 2] },
    ];
    expect(splitSides(sides, 3, 1005, 5, buttonOrder(3, 2), { oddChipTo: oddChipSideFor(sides) }).amounts).toEqual([505, 250, 250]);
  });

  it("scoring: one point per right winner", () => {
    const q = gen("plo", "score", 6);
    const a = right(q);
    expect(payoutMarks(q, a).every(Boolean)).toBe(true);
    const wrong = { ...a, values: a.values.map((v, i) => (i === 0 ? String(Number(v) + q.unit) : v)) };
    expect(payoutPoints(q, wrong)).toBe(payoutPossible(q) - 1);
    expect(payoutPoints(q, startPayout(q))).toBe(0);
  });
});

describe("the pot: mixed chips", () => {
  it("colours from the chip set, the smallest is the odd chip, the pot is their sum", () => {
    const units = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const q = generatePayout(getVariant("nlhe"), createRng(`chips:${i}`), { players: 6 });
      const ds = denominations(q);
      expect(ds).toEqual([...ds].sort((a, b) => b - a));
      expect(ds.length).toBeGreaterThanOrEqual(1);
      const idx = ds.map((d) => CHIP_DENOMINATIONS.indexOf(d as never));
      expect(idx.every((k) => k >= 0 && k <= 4)).toBe(true);
      // A pot dealt with its change made may hold fewer colours than it was dealt with.
      expect(idx[0] - idx[idx.length - 1]).toBeLessThanOrEqual(3);
      expect(q.unit).toBe(ds[ds.length - 1]);
      expect(q.stacks.every((s) => s.count >= 1)).toBe(true);
      expect(q.pot).toBe(q.stacks.reduce((t, s) => t + s.denomination * s.count, 0));
      units.add(q.unit);
    }
    expect([...units].sort((a, b) => a - b)).toEqual([100, 500, 1000]);
  });
  it("potStacks is deterministic for a seed", () => {
    expect(potStacks(createRng("s"))).toEqual(potStacks(createRng("s")));
  });
  it("chipsFor colours up an amount with the chips in play", () => {
    expect(chipsFor(23650, [5000, 1000, 500, 100])).toEqual({
      stacks: [
        { denomination: 5000, count: 4 },
        { denomination: 1000, count: 3 },
        { denomination: 500, count: 1 },
        { denomination: 100, count: 1 },
      ],
      rest: 50,
    });
    expect(chipsFor(0, [100])).toEqual({ stacks: [], rest: 0 });
  });
});

describe("paying the winners", () => {
  const q = generatePayout(getVariant("plo8"), createRng("push"), { players: 5 });
  it("chips move from the pot to a winner and back, never more than the pot holds", () => {
    let a = startPayout(q);
    a = moveChips(q, a, "pot", 0, q.unit);
    expect(a.values[0]).toBe(String(q.unit));
    a = moveChips(q, a, 0, "pot", q.unit);
    expect(a.values[0]).toBe("");
    expect(moveChips(q, a, 0, "pot", q.unit)).toBe(a);
    a = moveChips(q, a, "pot", 0, q.pot);
    expect(amountLeft(q, a)).toBe(0);
    expect(moveChips(q, a, "pot", 1, q.unit)).toBe(a);
  });
  it("chips move between winners without touching the pot; dropping them where they were does nothing", () => {
    let a = moveChips(q, startPayout(q), "pot", 0, q.unit * 2);
    const left = amountLeft(q, a);
    a = moveChips(q, a, 0, 1, q.unit);
    expect(a.values.slice(0, 2)).toEqual([String(q.unit), String(q.unit)]);
    expect(amountLeft(q, a)).toBe(left);
    expect(moveChips(q, a, 0, 0, q.unit)).toBe(a);
    expect(moveChips(q, a, "pot", "pot", q.unit)).toBe(a);
    expect(moveChips(q, a, 0, 1, q.unit * 2)).toBe(a);
  });
  const pile = (...xs: [number, number][]) => xs.map(([denomination, count]) => ({ denomination, count }));
  it("about BREAK_SHARE of pots need a chip broken; the rest pay as they lie, in a handful of chips", () => {
    for (const id of ["plo8", "stud8", "nlhe"]) {
      let need = 0;
      for (let i = 0; i < 300; i++) {
        const x = gen(id, `brk${i}`, 6);
        expect(worth(x.stacks)).toBe(x.pot);
        expect(Math.max(...x.stacks.map((s) => s.count))).toBeLessThanOrEqual(25);
        if (!payableAsIs(x.stacks, cutParts(x))) need++;
      }
      expect(Math.abs(need / 300 - BREAK_SHARE)).toBeLessThan(0.1);
    }
  });
  it("payableAsIs cuts the pot into the amounts only with the chips there", () => {
    const pot = pile([25000, 3], [5000, 6], [1000, 1]);
    expect(payableAsIs(pot, [53000, 27000, 26000])).toBe(false);
    expect(payableAsIs(pot, [55000, 26000, 25000])).toBe(true);
    expect(payableAsIs(pot, [25000, 5000])).toBe(true);
    expect(payableAsIs(pot, [2000])).toBe(false);
  });
  it("cutParts: one part per winner of each half, adding up to the pot and to each winner's amount", () => {
    for (const id of ["plo8db", "nlhedb", "badeucey", "stud8"]) {
      for (let i = 0; i < 100; i++) {
        const x = gen(id, `parts${i}`, 6);
        expect(cutParts(x).reduce((t, n) => t + n, 0)).toBe(x.pot);
        // Cut half by half, the pot pays wherever its parts do: so do the winners' whole amounts.
        if (payableAsIs(x.stacks, cutParts(x))) expect(payableAsIs(x.stacks, x.winners.map((w) => x.split.amounts[w]))).toBe(true);
      }
    }
  });
  it("chips move as they lie: a short colour is not made up, a big chip is broken by hand", () => {
    const pot = pile([25000, 3], [5000, 6], [1000, 1]);
    const f: Felt = { a: { values: ["", ""], submitted: false }, piles: [pot, [], []], stacks: [[], []], cut: { at: 0, n: 2 } };
    const x = { pot: worth(pot) };
    // Stacking leaves the amounts alone: the stack is still the pot's money.
    const built = moveOnFelt(x, f, "pot", "s0", 5000, 5)!;
    expect(built.a).toBe(f.a);
    expect(built.piles[0]).toEqual(pile([25000, 3], [5000, 1], [1000, 1]));
    expect(built.stacks).toEqual([pile([5000, 5]), []]);
    // Stacks are compared and evened up between themselves.
    expect(moveOnFelt(x, built, "s0", "s1", 5000, 2)!.stacks).toEqual([pile([5000, 3]), pile([5000, 2])]);
    expect(moveOnFelt(x, built, "s0", "s2", 5000, 1)).toBeNull();
    // Four 1,000s with one there: refused until a 5,000 is broken.
    expect(moveOnFelt(x, f, "pot", "s0", 1000, 4)).toBeNull();
    const colours = denominations({ stacks: pot });
    expect(breakChip(pot, 5000, colours)).toEqual(pile([25000, 3], [5000, 5], [1000, 6]));
    expect(breakChip(pot, 25000, colours)).toEqual(pile([25000, 2], [5000, 11], [1000, 1]));
    expect(breakChip(pot, 1000, colours)).toBeNull();
    expect(breakChip(pile([5000, 1]), 25000, colours)).toBeNull();
    // The stack goes to a winner whole.
    const paid = moveAll(x, built, "s0", 1);
    expect(paid.a.values).toEqual(["", "25000"]);
    expect(paid.stacks).toEqual([[], []]);
    expect(paid.piles[2]).toEqual(pile([5000, 5]));
  });
  it("the pot is cut into stacks, and a stack goes back to the middle to be cut again", () => {
    const pot = pile([1000, 2], [100, 2]);
    const x = { pot: worth(pot) };
    const start: Felt = { a: { values: ["", ""], submitted: false }, piles: [pot, [], []], stacks: [], cut: { at: 0, n: 0 } };
    const two = cutInto(x, start, 0, 2)!;
    expect(two.stacks).toEqual([[], []]);
    const half = pile([1000, 1], [100, 1]);
    const put = (f: Felt, to: ChipPlace) => moveOnFelt(x, moveOnFelt(x, f, "pot", to, 1000, 1)!, "pot", to, 100, 1)!;
    // The pot not cut up yet: the number changes how many stacks this cut makes.
    const changed = cutInto(x, put(cutInto(x, two, 0, 3)!, "s2"), 0, 2)!;
    expect(changed.stacks).toEqual([[], []]);
    expect(changed.piles[0]).toEqual(pot);
    // Pot empty: the stack picked is cut, in its own place, and the other one waits.
    const halves = put(put(two, "s0"), "s1");
    const again = cutInto(x, halves, 0, 2)!;
    expect(again.piles[0]).toEqual(half);
    expect(again.stacks).toEqual([[], [], half]);
    expect(again.cut).toEqual({ at: 0, n: 2 });
    // Changing that cut leaves the waiting stack alone.
    expect(cutInto(x, again, 0, 3)!.stacks).toEqual([[], [], [], half]);
    expect(again.a).toBe(start.a);
    // A pushed stack is gone from the row at the next cut; an empty one cannot be cut.
    const pushed = moveAll(x, halves, "s0", 0);
    expect(cutInto(x, pushed, 0, 2)).toBeNull();
    const last = cutInto(x, pushed, 1, 2)!;
    expect(last.stacks).toEqual([[], []]);
    expect(last.a.values).toEqual(["1100", ""]);
    // No more stacks than the row holds.
    expect(cutInto(x, again, 0, 8)).toBeNull();
  });
  it("the stack picked stays in the cut under way; with the middle empty, it is one still to push", () => {
    const [chips, none] = [pile([100, 1]), pile()];
    const f = (middle: typeof chips, stacks: (typeof chips)[], at: number, n: number): Felt => ({ a: { values: [""], submitted: false }, piles: [middle, []], stacks, cut: { at, n } });
    // A stack pushed (or a step undone) with chips left in the middle: not the one that waits.
    expect(stackToPick(f(chips, [none, none, chips], 0, 2), 0)).toBe(0);
    expect(stackToPick(f(chips, [chips, none, chips], 0, 2), 2)).toBe(1);
    expect(stackToPick(f(chips, [chips, none, none], 1, 2), 0)).toBe(1);
    expect(stackToPick(f(none, [none, chips], 0, 2), 0)).toBe(1);
    expect(stackToPick(f(none, [chips, chips], 0, 2), 1)).toBe(1);
    expect(stackToPick(f(none, [none, none], 0, 2), 5)).toBe(0);
    expect(stackToPick(f(chips, [], 0, 0), 3)).toBe(0);
  });
  it("chips taken back once every stack is pushed start a new cut of the pot", () => {
    const back: Felt = { a: { values: ["", ""], submitted: false }, piles: [pile([100, 2]), [], []], stacks: [[], [], []], cut: { at: 1, n: 2 } };
    const next = cutInto({ pot: 200 }, back, 0, 2)!;
    expect(next.stacks).toEqual([[], []]);
    expect(next.cut).toEqual({ at: 0, n: 2 });
  });
  it("after any run of moves and breaks every pile is worth its amount, in whole chips", () => {
    const rng = createRng("piles");
    const pick = (n: number) => Math.floor(rng() * n);
    for (let g = 0; g < 60; g++) {
      const x = gen("plo8", `piles${g}`);
      const places: ChipPlace[] = ["pot", "s0", "s1", "s2", ...x.winners.keys()];
      const colours = denominations(x);
      let f: Felt = { a: startPayout(x), piles: [x.stacks, ...x.winners.map(() => [])], stacks: [[], [], []], cut: { at: 0, n: 3 } };
      for (let m = 0; m < 60; m++) {
        const d = colours[pick(colours.length)];
        if (pick(4) === 0) {
          const broken = breakChip(f.piles[0], d, colours);
          if (broken) f = { ...f, piles: [broken, ...f.piles.slice(1)] };
        } else if (pick(10) === 0) {
          f = cutInto(x, f, pick(f.stacks.length), 2 + pick(3)) ?? f;
        } else {
          const next = moveOnFelt(x, f, places[pick(places.length)], places[pick(places.length)], d, 1 + pick(6));
          if (next) f = next;
        }
        expect([...f.piles, ...f.stacks].flat().every((s) => Number.isInteger(s.count) && s.count > 0)).toBe(true);
        expect(worth(f.piles[0]) + stacked(f)).toBe(amountLeft(x, f.a));
        // Piles worth their amounts come back as they are.
        pilesFor(x, f.a, f.piles, stacked(f)).forEach((p, i) => expect(p).toBe(f.piles[i]));
      }
    }
  });
  it("typed amounts count like pushed ones; typing past the pot leaves a negative remainder", () => {
    let a = typeAmount(startPayout(q), 0, String(q.pot + q.unit));
    expect(amountLeft(q, a)).toBe(-q.unit);
    expect(pilesFor(q, typeAmount(a, 0, "999999999"), [])[1]).toEqual(chipsFor(q.pot, denominations(q)).stacks);
    a = typeAmount(a, 0, "");
    expect(amountLeft(q, a)).toBe(q.pot);
  });
  it("paying each winner its share, typed or in chips, scores every winner", () => {
    let typed = startPayout(q);
    let pushed = startPayout(q);
    q.winners.forEach((w, k) => {
      typed = typeAmount(typed, k, String(q.split.amounts[w]));
      for (const s of chipsFor(q.split.amounts[w], denominations(q)).stacks) for (let c = 0; c < s.count; c++) pushed = moveChips(q, pushed, "pot", k, s.denomination);
    });
    expect(amountLeft(q, typed)).toBe(0);
    expect(payoutPoints(q, typed)).toBe(q.winners.length);
    expect(pushed.values).toEqual(typed.values);
  });
});
