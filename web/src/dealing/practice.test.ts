import { describe, expect, it } from "vitest";
import { choices } from "./choices";
import { expectedAction, perform, withPrep, type DealState } from "./deal";
import { buttonSeat, buttonSpot, tableLayout } from "./layout";
import { clock, handScore, noteOf, report, stageAnswers, stageOf, type Note } from "./report";
import { dealHand, SCENARIOS } from "./scenario";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

const states = (start: DealState) => {
  const seen = [start];
  for (let a = expectedAction(start); a; a = expectedAction(seen.at(-1)!)) seen.push(perform(seen.at(-1)!, a).state);
  return seen;
};

describe("dealing with the keyboard", () => {
  for (const kind of SCENARIOS)
    it(`${kind}: the right move can always be picked, once, and every other pick is a mistake, a harmless tap or leaves a chore out`, () => {
      for (const players of [2, 3, 6, 8])
        for (const s of states(withPrep(dealHand(HOLDEM, players, kind, "keys")))) {
          const now = expectedAction(s);
          // Done on the chip desk.
          if (["count", "potSize", "change", "split"].includes(s.step)) {
            expect(choices(s)).toEqual([]);
            continue;
          }
          const list = choices(s);
          const labels = list.map((c) => `${c.key}:${c.n}:${c.pot}`);
          expect(new Set(labels).size).toBe(labels.length);
          expect(list.filter((c) => JSON.stringify(c.action) === JSON.stringify(now))).toHaveLength(now ? 1 : 0);
          for (const { action } of list) {
            const r = perform(s, action);
            // Shared pots, all-in hands, folded cards and chips, and what one winner gets go in any order, and two all-ins may be equally short (anyOrder.test.ts).
            const free = ["push", "show"].includes(s.step) || ["push", "award", "show", "match"].includes(action.type) || (s.step === "muck" && action.type === "collect");
            if (r.state !== s && !free && !r.skipped && action.type !== "tap") expect(action).toEqual(now);
            if (r.state === s && action.type !== "tap") expect(r.mistake).not.toBeNull();
          }
        }
    });
});

describe("the button from hand to hand", () => {
  it("the next hand starts with the button where it was put", () => {
    for (const players of [2, 5, 8]) for (const seat of [0, players - 1]) for (const kind of SCENARIOS) expect(dealHand(HOLDEM, players, kind, "next", seat).button).toBe(seat);
  });
});

describe("putting the button down", () => {
  it("a little off its place is still that seat, on every table; far away is no answer", () => {
    for (const tall of [true, false])
      for (let players = 2; players <= 8; players++) {
        const l = tableLayout(players, tall);
        for (let seat = 0; seat < players; seat++) {
          const { x, z } = buttonSpot(l, seat);
          for (let k = 0; k < 8; k++) expect(buttonSeat(l, { x: x + 3 * Math.cos((k * Math.PI) / 4), z: z + 3 * Math.sin((k * Math.PI) / 4) }, seat)).toBe(seat);
          expect(buttonSeat(l, l.seats[seat], seat)).toBe(seat);
          // Two seats further on is wrong, and says so.
          const wrong = (seat + 2) % players;
          if (players > 3) expect(buttonSeat(l, buttonSpot(l, wrong), seat)).not.toBe(seat);
        }
        expect(buttonSeat(l, l.deck, 0)).toBeNull();
      }
  });
});

describe("the result", () => {
  it("goes through the hand stage by stage", () => {
    const stages = states(withPrep(dealHand(HOLDEM, 6, "showdown", "stages"))).map(stageOf);
    expect([...new Set(stages)]).toEqual(["shuffle", "deal", "preflop", "flop", "turn", "river", "showdown", "pot", "cleanup"]);
    expect(stages.findLastIndex((s) => s === "flop")).toBeLessThan(stages.indexOf("turn"));
    expect(stages.findLastIndex((s) => s === "turn")).toBeLessThan(stages.indexOf("river"));
  });

  it("counts each kind of mistake, and says what was skipped or done by the app", () => {
    const start = withPrep(dealHand(HOLDEM, 6, "showdown", "notes"));
    const dealt = perform(start, { type: "prep", move: "skip" }).state;
    const burn = { type: "card", to: "burn" } as const;
    const wrong = noteOf(dealt, burn, perform(dealt, burn).mistake);
    const notes: Note[] = [noteOf(start, { type: "prep", move: "skip" }, null), wrong, wrong, { stage: "deal", helped: true }, { stage: "preflop" }];
    expect(report(notes)).toEqual([
      { stage: "shuffle", mistakes: [], helped: false, skipped: true },
      { stage: "deal", mistakes: [{ why: "dealFirst", count: 2 }], helped: true, skipped: false },
      { stage: "preflop", mistakes: [], helped: false, skipped: false },
    ]);
    // The skipped shuffle is left out, the deal went wrong: one good stage of two.
    expect(handScore(report(notes))).toEqual({ score: 1, total: 2 });
    expect(stageAnswers(report(notes))).toEqual([{ tag: "deal", correct: false }, { tag: "preflop", correct: true }]);
    const spread = { seen: 50, of: 52, score: 93 };
    expect(report([noteOf(start, { type: "prep", move: "fan", spread }, null)])[0].spread).toEqual(spread);
    const pitched = (how: "good" | "short") => noteOf(dealt, { type: "card", to: 0, landing: { x: 0, z: 0, miss: 0, how } }, null);
    expect(report([pitched("good"), pitched("short"), { stage: "deal" }])[0].pitched).toEqual({ all: 2, good: 1 });
    expect([clock(0), clock(61_900), clock(754_000)]).toEqual(["0:00", "1:01", "12:34"]);
  });
});
