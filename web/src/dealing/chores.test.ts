import { describe, expect, it } from "vitest";
import { createRng, randomInt } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { choices } from "./choices";
import { doing, expectedAction, heldUp, onTable, perform, putOff, tapCounts, undone, type Chore, type DealAction, type DealState } from "./deal";
import { DEALT } from "./games";
import { byHand, handScore, mistakesIn, noteOf, report } from "./report";
import { anyKind, dealHand, playOut, SCENARIOS } from "./scenario";
import { wins } from "./winners";

const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);
const chips = (s: DealState) => sum(s.stacks) + sum(s.front) + sum(s.pots);
const cards = (s: DealState) => [...s.stub, ...onTable(s), ...s.swept].sort().join();
const until = (start: DealState, stop: (s: DealState) => boolean) => {
  let s = start;
  while (!stop(s) && s.step !== "done") s = perform(s, expectedAction(s)!).state;
  return s;
};
/** The next move once everything that can wait is put off. */
const past = (start: DealState): DealAction | null => {
  let s = start;
  for (let next = putOff(s); next; next = putOff(s)) s = next;
  return expectedAction(s);
};
const BURN: DealAction = { type: "card", to: "burn" };

describe("a dealer who puts every chore off", () => {
  const seen = new Set<Chore>();
  it.each(DEALT)("%s: the hand goes on, nothing is lost, and all is done before the next card, in any order", (game) => {
    for (const kind of SCENARIOS)
      for (const players of [2, 4, 6]) {
        const start = dealHand(getVariant(game), players, kind, `lazy${players}`);
        const right = playOut(start);
        const rng = createRng(`lazy:${game}:${kind}:${players}`);
        let s = start;
        let moves = 0;
        for (let a = past(s); a; a = past(s)) {
          expect(moves++).toBeLessThan(500);
          const held = heldUp(s);
          if (held.length > 0) {
            // Whatever is picked first, the next card waits for all of it.
            if (["tap", "burn"].includes(s.step)) expect(perform(s, BURN)).toMatchObject({ state: s, mistake: expect.stringMatching(/First$/) });
            const ready = held.map((u) => doing(u, s)).filter((x) => !perform(s, x).mistake);
            expect(ready.length).toBeGreaterThan(0);
            for (const x of ready) if (x.type !== "change") expect(choices(s).map((c) => c.action)).toContainEqual(x);
            a = ready[randomInt(rng, ready.length)];
          }
          const { mistake, skipped = [], state } = perform(s, a);
          expect(mistake).toBeNull();
          // Some moves are free as it is: the last player left is paid with the bets still out.
          if (skipped.length > 0) expect(putOff(s)).not.toBeNull();
          skipped.forEach((c) => seen.add(c));
          // A card is only dealt on a clean table.
          if (state.stub.length < s.stub.length) expect(undone(s)).toEqual([]);
          s = state;
          expect(chips(s)).toBe(chips(start));
          expect(cards(s)).toBe(cards(start));
        }
        expect(s.step).toBe("done");
        expect(onTable(s)).toEqual([]);
        expect(s.stacks).toEqual(right.stacks);
        expect(s.button).toBe(right.button);
        expect(wins(s)).toEqual(wins(right));
      }
  });
  it("all that can wait come up", () => {
    // "place" only when the card was opened in front of the dealer first; "change" in one hand out of ten.
    expect([...seen].filter((c) => c !== "change").sort()).toEqual(["count", "discard", "merge", "muck", "return", "sweep", "take"]);
  });
});

describe("chores", () => {
  const HOLDEM = getVariant("nlhe");
  const hand = dealHand(HOLDEM, 6, "showdown", "chores");
  const of = (kind: (typeof SCENARIOS)[number], stop: (s: DealState) => boolean, game = "nlhe") => {
    for (let n = 0; n < 400; n++) {
      const s = until(dealHand(getVariant(game), 6, kind, `left:${n}`), stop);
      if (s.step !== "done") return s;
    }
    throw new Error("No such hand");
  };
  const does = (s: DealState, a: DealAction, skipped?: Chore[]) => {
    const r = perform(s, a);
    expect(r.mistake).toBeNull();
    expect(r.skipped).toEqual(skipped);
    return r.state;
  };

  it("folded cards and chips stay where they lie, and are taken later, chips first or cards first", () => {
    const s = of("showdown", (h) => h.step === "muck" && h.front[h.street.at(-1)!.seat] > 0 && putOff(h)!.step === "take" && putOff(putOff(h)!)!.step === "bet");
    const { seat } = s.street.at(-1)!;
    const next: DealAction = { type: "point", seat: putOff(putOff(s)!)!.turn! };
    const on = does(s, next, ["muck", "take"]);
    expect([on.lying, on.front[seat]]).toEqual([[seat], s.front[seat]]);
    expect(undone(on)).toEqual(expect.arrayContaining([{ chore: "muck", seat }, { chore: "take", seat }]));
    const [cardsIn, chipsIn]: DealAction[] = [{ type: "muck", seat }, { type: "collect", seats: [seat] }];
    const both = does(does(on, cardsIn), chipsIn);
    expect(does(does(on, chipsIn), cardsIn)).toEqual(both);
    expect(undone(both)).toEqual([]);
    expect(both.step).toBe(on.step);
    // Only what is folded: the others are still betting.
    const other = on.front.findIndex((f, i) => f > 0 && !on.table.seats[i].folded);
    expect(perform(on, { type: "collect", seats: [seat, other] }).mistake).not.toBeNull();
    // Left out to the end of the round, the chips come in with all the others.
    let end = on;
    while (end.front[seat] > 0 && end.step !== "push") end = perform(end, past(end)!).state;
    expect(undone(end)).toContainEqual({ chore: "muck", seat });
  });

  it("the bets go in before the uncalled one goes back", () => {
    const s = of("allIn", (h) => h.step === "return" && putOff(h)!.step === "collect" && h.board.length < 5 && !h.table.seats.every((x) => x.folded || x.allIn) && h.front.filter((f) => f > 0).length > 1);
    const { seat } = expectedAction(s) as { seat: number };
    const all: DealAction = { type: "collect", seats: s.front.flatMap((f, i) => (f > 0 ? [i] : [])) };
    const on = does(s, all, ["return"]);
    expect(on.back?.seat).toBe(seat);
    expect(does(on, { type: "return", seat })).toEqual(until(s, (h) => h.step === "show"));
    // All in: the hands are shown with it still out, but no card comes.
    let open = on;
    while (open.step === "show") open = perform(open, expectedAction(open)!).state;
    expect(perform(open, BURN)).toEqual({ state: open, mistake: "returnFirst" });
    // The other seat gets nothing.
    expect(perform(on, { type: "return", seat: (seat + 1) % 6 }).mistake).not.toBeNull();
  });

  it("change may wait until the bets are in, not until the next card", () => {
    const start = [...Array(400).keys()].map((n) => dealHand(HOLDEM, 6, "showdown", `late:${n}`)).find((h) => h.bigChip !== null && until(h, (x) => x.step === "change").board.length < 5)!;
    const s = until(start, (h) => h.step === "change");
    const { seat, amount } = expectedAction(s) as { seat: number; amount: number };
    const later = does(s, { type: "pass" }, ["change"]);
    expect(later.late).toEqual({ ...s.over!, bet: s.front[seat] });
    let on = later;
    while (on.step !== "tap") on = perform(on, expectedAction(on)!).state;
    expect(perform(on, BURN).mistake).toBe("changeFirst");
    expect(perform(on, { type: "change", seat, amount: amount + 100 }).mistake).toBe("wrongChange");
    expect(does(on, { type: "change", seat, amount })).toEqual(until(s, (h) => h.step === "tap"));
  });

  it("an all-in need not be counted, but it is a mistake", () => {
    const s = of("allIn", (h) => h.step === "count");
    expect(does(s, { type: "pass" }, ["count"]).step).toBe("bet");
    expect(perform(until(hand, (h) => h.step === "bet"), { type: "pass" }).mistake).toBe("notClosed");
  });

  it("a card opened in front of the dealer may stay there until the next one", () => {
    const turn = until(hand, (s) => s.step === "turn");
    const open = perform(turn, { type: "card", to: "board", front: true }).state;
    const next = perform(turn, { type: "card", to: "board" }).state;
    const on = does(open, expectedAction(next)!, ["place"]);
    expect(does(on, { type: "place" })).toEqual(perform(next, expectedAction(next)!).state);
    let tap = on;
    while (tap.step !== "tap") tap = perform(tap, past(tap)!).state;
    expect(perform(does(tap, { type: "tap" }), BURN).mistake).toBe("placeFirst");
    const two = until(dealHand(getVariant("nlhedb"), 4, "showdown", "two"), (s) => s.step === "turn");
    const first = perform(two, { type: "card", to: "board", front: true }).state;
    expect(perform(first, { type: "card", to: "board2" })).toEqual({ state: first, mistake: "placeFirst" });
  });

  it("a tap before the bets are in counts, once, and the burn needs both", () => {
    const s = until(hand, (h) => h.step === "collect");
    expect(perform(s, BURN)).toEqual({ state: s, mistake: "collectFirst" });
    expect(tapCounts(s)).toBe(true);
    const tapped = does(s, { type: "tap" });
    expect(tapCounts(tapped)).toBe(false);
    expect(perform(tapped, BURN).mistake).toBe("collectFirst");
    const ready = does(tapped, expectedAction(tapped)!);
    expect([ready.step, ready.tapped]).toEqual(["burn", false]);
    const tap = until(hand, (h) => h.step === "tap");
    expect(perform(tap, BURN)).toEqual({ state: tap, mistake: "tapFirst" });
    expect(tapCounts(until(hand, (h) => h.step === "bet"))).toBe(false);
  });

  it("the button may go before the cards are swept up, and the hand ends when they are", () => {
    const s = until(hand, (h) => h.step === "sweep");
    const on = does(s, { type: "button", seat: (s.button + 1) % 6 }, ["sweep"]);
    expect(on.step).toBe("sweep");
    expect(perform(on, { type: "button", seat: (on.button + 1) % 6 }).mistake).toBe("sweepFirst");
    expect(does(on, expectedAction(on)!)).toMatchObject({ step: "done", button: (s.button + 1) % 6 });
  });

  it("discards wait through the betting, not for the next draw", () => {
    const s = of("showdown", (h) => h.step === "discard" && h.draw!.round < 3 && putOff(h) !== null, "27td");
    const seat = s.turn!;
    const on = does(s, past(s)!, ["discard", "merge"]);
    const late = undone(on).map((u) => u.chore);
    expect(late.slice(-2)).toEqual(["discard", "merge"]);
    expect(perform(on, { type: "merge" }).mistake).toBe("discardFirst");
    const apart = does(does(on, { type: "apart", seat }), { type: "merge" });
    expect(does(on, { type: "apart", seat, muck: true })).toEqual(apart);
    expect(apart.draw!.dead).toEqual(expect.arrayContaining([...s.draw!.loose[seat], ...s.draw!.out]));
    let tap = on;
    while (tap.step !== "tap") tap = perform(tap, past(tap)!).state;
    const tapped = does(tap, { type: "tap" });
    expect(tapped.step).toBe("tap");
    expect(perform(tapped, { type: "point", seat: tapped.table.seats.findIndex((x) => !x.folded) }).mistake).not.toBeNull();
  });

  it("what decides the hand still has to be done", () => {
    const tap = until(hand, (s) => s.step === "tap");
    expect(perform(tap, { type: "card", to: "board" }).mistake).toBe("tapFirst");
    const show = until(hand, (s) => s.step === "show");
    expect(perform(show, { type: "push", pot: 0, seat: 0 }).mistake).toBe("showFirst");
    const pots = until(dealHand(HOLDEM, 6, "sidePot", "chores"), (s) => s.step === "pots" && !s.cut);
    expect(perform(pots, BURN).mistake).toBe("potsFirst");
  });

  it("put off, they count as mistakes", () => {
    const s = until(hand, (h) => h.step === "collect");
    const { stage } = noteOf(s, { type: "tap" }, null);
    const [r] = report([noteOf(s, { type: "tap" }, null), { stage, left: "return" }, { stage, left: "return" }]);
    expect(r).toMatchObject({ mistakes: [], left: [{ chore: "return", count: 2 }] });
    expect(mistakesIn(r)).toBe(2);
    expect(handScore([r])).toEqual({ score: 0, total: 1 });
    expect(byHand([{ stage, left: "return" }])).toBe(false);
  });
});

describe("change", () => {
  it("is to be given in about one hand out of ten", () => {
    const seen = { all: 0, change: 0 };
    for (const game of ["nlhe", "stud", "razz", "plo", "27sd"] as const) {
      const rng = createRng(`change:${game}`);
      let here = 0;
      for (let n = 0; n < 120; n++) here += Number(dealHand(getVariant(game), 6, anyKind(rng), `change:${game}:${n}`).bigChip !== null);
      expect(here).toBeLessThanOrEqual(24);
      seen.all += 120;
      seen.change += here;
    }
    expect(seen.change / seen.all).toBeGreaterThan(0.06);
    expect(seen.change / seen.all).toBeLessThan(0.14);
  });
});
