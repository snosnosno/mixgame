import { describe, expect, it } from "vitest";
import { FULL_DECK, shuffle } from "@/poker/core/cards";
import { createRng } from "@/poker/core/rng";
import { live } from "./betting";
import { expectedAction, perform, type DealState } from "./deal";
import { decide } from "./players";
import { dealHand, SCENARIOS } from "./scenario";
import { nextToShow } from "./showdown";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

/** Every state of the hand, dealt without a mistake. */
const states = (start: DealState) => {
  const seen = [start];
  for (let a = expectedAction(start); a; a = expectedAction(seen.at(-1)!)) seen.push(perform(seen.at(-1)!, a).state);
  return seen;
};

/** The same spot with other cards for everybody but `seat`. The board is a new array, so nothing remembered for the old one is used. */
function otherHands(s: DealState, seat: number): DealState {
  const free = shuffle(FULL_DECK.filter((c) => !s.board.includes(c) && !s.hands[seat].includes(c)), createRng(`other:${s.seed}`));
  return { ...s, board: [...s.board], hands: s.hands.map((h, i) => (i === seat ? h : free.slice(i * h.length, (i + 1) * h.length))) };
}

describe("what a player does", () => {
  it("depends on their own cards, not on what the others hold", () => {
    for (const [spec, kind] of [HOLDEM, getVariant("plo"), getVariant("plo6")].flatMap((v) => SCENARIOS.map((k) => [v, k] as const)))
      for (let n = 0; n < 5; n++)
        for (const s of states(dealHand(spec, 6, kind, `own:${n}`)).filter((x) => x.step === "bet")) expect(decide(otherHands(s, s.turn!), s.turn!)).toEqual(decide(s, s.turn!));
  });

  it("the first to show wins about as often as anybody else: the hands have to be read", () => {
    const N = 300;
    let wins = 0;
    let left = 0;
    for (let n = 0; n < N; n++) {
      const all = states(dealHand(HOLDEM, 6, "showdown", `first:${n}`));
      const show = all.find((s) => s.step === "show")!;
      left += live(show.table).length;
      if (all.at(-1)!.won.some((w) => w.seat === nextToShow(show))) wins++;
    }
    expect(wins / N).toBeGreaterThan(0.35);
    expect(wins / N).toBeLessThan(0.6);
    expect(left / N).toBeGreaterThan(2.1);
  });

  it("some hands end before the flop", () => {
    const N = 300;
    for (const kind of ["allFold", "allIn"] as const) {
      const early = Array.from({ length: N }, (_, n) => states(dealHand(HOLDEM, 6, kind, `early:${n}`))).filter((all) => all.find((s) => s.step === "show" || s.step === "push")!.board.length === 0);
      expect(early.length / N).toBeGreaterThan(0.06);
    }
  });
});
