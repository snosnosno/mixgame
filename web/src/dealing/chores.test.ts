import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { choices } from "./choices";
import { choreNow, choresBefore, expectedAction, onTable, perform, scolded, tapCounts, type Chore, type DealAction, type DealState } from "./deal";
import { DEALT } from "./games";
import { byHand, handScore, noteOf, report } from "./report";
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
/** The next move that is no chore. */
const past = (start: DealState): DealAction | null => {
  let s = start;
  while (choreNow(s)) s = perform(s, expectedAction(s)!).state;
  return expectedAction(s);
};

describe("a dealer who leaves every chore out", () => {
  const seen = new Set<Chore>();
  it.each(DEALT)("%s: the hand goes on and everybody gets the same chips", (game) => {
    for (const kind of SCENARIOS)
      for (const players of [2, 4, 6]) {
        const start = dealHand(getVariant(game), players, kind, `lazy${players}`);
        const right = playOut(start);
        const left: Chore[] = [];
        const due: Chore[] = [];
        for (let s = start, a = expectedAction(s); a; a = expectedAction(s)) {
          const chore = choreNow(s);
          if (chore) due.push(chore);
          s = perform(s, a).state;
        }
        const count = (list: readonly Chore[], c: Chore) => list.filter((x) => x === c).length;
        let s = start;
        for (let a = past(s); a; a = past(s)) {
          expect(choresBefore(s, a).length > 0).toBe(choreNow(s) !== null && !perform(s, a).mistake && perform(s, a).skipped !== undefined);
          // The keyboard can go on without the chore too; chips are cut and counted with keys of their own.
          if (choices(s).length > 0 && ["ante", "muck", "take", "collect", "tap", "discard", "place", "sweep"].includes(s.step) && ["card", "lay"].includes(a.type)) expect(choices(s).map((c) => c.action)).toContainEqual(a);
          const r = perform(s, a);
          expect(r.mistake).toBeNull();
          left.push(...(r.skipped ?? []));
          s = r.state;
          expect(chips(s)).toBe(chips(start));
          expect(cards(s)).toBe(cards(start));
        }
        // Without a button the last sweep ends the hand: nothing comes after it.
        while (expectedAction(s)) {
          left.push(choreNow(s)!);
          s = perform(s, expectedAction(s)!).state;
        }
        // Fewer where a move is free anyway: the hands are shown, or the last player is paid, with the bets still out (then they come in at once, not pot by pot).
        for (const c of left) if (c !== "collect") expect(count(left, c)).toBeLessThanOrEqual(count(due, c));
        if (!due.includes("return") && !["showdown", "split", "allFold"].includes(kind)) expect(count(left, "tap")).toBe(count(due, "tap"));
        expect(s.stacks).toEqual(right.stacks);
        expect(wins(s)).toEqual(wins(right));
        left.forEach((c) => seen.add(c));
      }
  });
  it("all of them come up", () => {
    // "place" only when the card was opened in front of the dealer first; "change" in one hand out of ten (chipWork.test.ts).
    expect([...seen].filter((c) => c !== "change").sort()).toEqual(["ante", "collect", "count", "discard", "merge", "muck", "pots", "return", "sweep", "take", "tap"]);
  });
});

describe("chores", () => {
  const HOLDEM = getVariant("nlhe");
  const hand = dealHand(HOLDEM, 6, "showdown", "chores");

  it("a card opened in front of the dealer may stay there", () => {
    const turn = until(hand, (s) => s.step === "turn");
    const open = perform(turn, { type: "card", to: "board", front: true }).state;
    const next = perform(turn, { type: "card", to: "board" }).state;
    expect(perform(open, expectedAction(next)!)).toEqual({ ...perform(next, expectedAction(next)!), skipped: ["place"] });
  });

  it("a tap before the bets are in counts, once; without one the dealer hears of both", () => {
    const s = until(hand, (h) => h.step === "collect");
    const burn: DealAction = { type: "card", to: "burn" };
    expect(perform(s, burn)).toMatchObject({ mistake: null, skipped: ["collect", "tap"] });
    expect(tapCounts(s)).toBe(true);
    const tapped = perform(s, { type: "tap" }).state;
    expect(tapCounts(tapped)).toBe(false);
    expect(perform(tapped, burn)).toMatchObject({ mistake: null, skipped: ["collect"] });
    const collected = perform(tapped, expectedAction(tapped)!).state;
    expect(scolded(collected)).toBeNull();
    const burned = perform(collected, burn);
    expect(burned.skipped).toBeUndefined();
    // It does not count for the next street as well.
    expect(burned.state.tapped).toBe(false);
    expect(tapCounts(until(hand, (h) => h.step === "bet"))).toBe(false);
  });

  it("what decides the hand still has to be done", () => {
    const tap = until(hand, (s) => s.step === "tap");
    expect(perform(tap, { type: "card", to: "board" })).toEqual({ state: tap, mistake: "burnFirst" });
    const show = until(hand, (s) => s.step === "show");
    expect(perform(show, { type: "push", pot: 0, seat: 0 }).mistake).toBe("showFirst");
    const pots = until(dealHand(HOLDEM, 6, "sidePot", "chores"), (s) => s.step === "pots" && !s.cut);
    expect(perform(pots, { type: "card", to: "burn" }).mistake).toBe("potsFirst");
  });

  it("are named in the report and cost no point", () => {
    const s = until(hand, (h) => h.step === "collect");
    const stage = noteOf(s, { type: "tap" }, null).stage;
    const [r] = report([noteOf(s, { type: "tap" }, null), { stage, left: "collect" }, { stage, left: "collect" }]);
    expect(r).toMatchObject({ mistakes: [], left: [{ chore: "collect", count: 2 }] });
    expect(handScore([r])).toEqual({ score: 1, total: 1 });
    expect(byHand([{ stage, left: "collect" }])).toBe(false);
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
