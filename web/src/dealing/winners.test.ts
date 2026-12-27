import { describe, expect, it } from "vitest";
import { compareScore } from "@/poker/eval/score";
import { live } from "./betting";
import { expectedAction, perform, withPrep } from "./deal";
import { byHand, noteOf, type Note } from "./report";
import { dealHand, playOut } from "./scenario";
import { handOf, wins } from "./winners";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

describe("why a hand won", () => {
  it("every pot names the hand of each winner, and nobody who could win it has a better one", () => {
    for (const kind of ["showdown", "split", "sidePot", "allIn"] as const)
      for (let n = 0; n < 10; n++) {
        const end = playOut(dealHand(HOLDEM, 6, kind, `wins:${n}`));
        const list = wins(end);
        expect(list.map((w) => w.pot)).toEqual(list.map((w) => w.pot).sort((a, b) => a - b));
        expect(list.reduce((sum, w) => sum + w.amount, 0)).toBe(end.paid.reduce((sum, p) => sum + p, 0));
        for (const w of list) {
          expect(w.hand!.cards).toHaveLength(5);
          // The five are the winner's own and the board's, also when the pot is shared.
          expect(w.hand!.cards.every((c) => [...end.hands[w.seat], ...end.board].includes(c))).toBe(true);
        }
        for (const seat of live(end.table)) expect(compareScore(list[0].hand!.score, handOf(end, seat)!.score)).toBeGreaterThanOrEqual(0);
      }
  });

  it("everybody folded: there is no hand to name", () => {
    expect(wins(playOut(dealHand(HOLDEM, 6, "allFold", "nobody"))).map((w) => w.hand)).toEqual([null]);
  });
});

describe("what goes into the records", () => {
  const start = withPrep(dealHand(HOLDEM, 6, "showdown", "own"));
  const dealt = perform(start, { type: "prep", move: "skip" }).state;
  const skipped = noteOf(start, { type: "prep", move: "skip" }, null);
  it("a hand the app dealt from end to end does not count; one right move does", () => {
    const all: Note[] = [skipped];
    for (let s = dealt, a = expectedAction(s); a; a = expectedAction(s)) {
      all.push({ ...noteOf(s, a, null), helped: true });
      s = perform(s, a).state;
    }
    expect(byHand(all)).toBe(false);
    expect(byHand([...all, noteOf(dealt, { type: "card", to: "burn" }, "dealFirst")])).toBe(false);
    expect(byHand([...all, noteOf(dealt, expectedAction(dealt)!, null)])).toBe(true);
  });
  it("the shuffle finishes its moves later: with help it counts as the app's", () => {
    const fan = noteOf(start, { type: "prep", move: "fan" }, null);
    expect(byHand([fan])).toBe(true);
    expect(byHand([{ stage: "shuffle", helped: true }, fan])).toBe(false);
    expect(byHand([fan, { stage: "shuffle", helped: true }, fan])).toBe(true);
  });
});
