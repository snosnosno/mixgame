import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { deckFor } from "@/poker/core/cards";
import { choices } from "./choices";
import { expectedAction, nextSeat, onTable, perform, type DealAction, type DealState } from "./deal";
import { DEALT, type Dealt } from "./games";
import { pack, unpack } from "./saved";
import { dealHand, playOut, SCENARIOS } from "./scenario";
import { faceUp } from "./stud";
import { asReal, flashesIn, withSurprise } from "./surprise";

function states(start: DealState): DealState[] {
  const all = [start];
  for (let a = expectedAction(start); a; a = expectedAction(all.at(-1)!)) {
    const { state, mistake, skipped } = perform(all.at(-1)!, a);
    expect([mistake, skipped]).toEqual([null, undefined]);
    // No card is ever lost or there twice.
    expect([...state.stub, ...onTable(state), ...state.swept].sort()).toEqual([...deckFor(state.spec.deck)].sort());
    all.push(state);
  }
  return all;
}
const FLOP_GAMES = DEALT.filter((g) => getVariant(g).family === "board");
const hand = (game: Dealt, i = 0, kind: (typeof SCENARIOS)[number] = "showdown") => dealHand(getVariant(game), 5, kind, `flash:${i}`);
const until = (s: DealState, step: string) => {
  let now = s;
  while (now.step !== step) now = perform(now, expectedAction(now)!).state;
  return now;
};
const does = (s: DealState, a: DealAction) => {
  const r = perform(s, a);
  expect(r.mistake).toBeNull();
  return r.state;
};
const MISDEAL = { type: "flash", misdeal: true } as const;
const GO_ON = { type: "flash", misdeal: false } as const;

describe("cards that turn over on the deal (TDA 37)", () => {
  it("whatever turns over, every flop game goes on and ends as the hand without it", () => {
    for (const game of FLOP_GAMES)
      for (const kind of SCENARIOS) {
        const plain = hand(game, 0, kind);
        const end = playOut(plain);
        flashesIn(plain).forEach((list, which) => {
          const x = list[list.length >> 1];
          const seen = states(withSurprise({ ...plain, real: true }, x));
          const last = seen.at(-1)!;
          expect([last.stacks, last.won.map((w) => [w.seat, w.amount]), last.turns]).toEqual([end.stacks, end.won.map((w) => [w.seat, w.amount]), end.turns]);
          expect(seen.filter((s) => s.step === "flash")).toHaveLength(which === 2 ? 2 : 1);
          expect(seen.some((s) => s.step === "redo")).toBe(which > 0);
          expect(seen.some((s) => s.step === "swap")).toBe(which === 0);
        });
      }
  });

  it("one of the first two cards is a misdeal, any other single one is not, a second one is", () => {
    const plain = { ...hand("nlhe"), real: true };
    for (let i = 0; i < 10; i++) {
      const again = i < 2 ? plain.stub : null;
      const s = until(withSurprise(plain, { kind: "flash", cards: [i], again }), "flash");
      expect(perform(s, i < 2 ? GO_ON : MISDEAL)).toEqual({ state: s, mistake: "wrongFlash" });
      expect(does(s, i < 2 ? MISDEAL : GO_ON).step).toBe(i < 2 ? "redo" : i === 9 ? "swap" : "deal");
      expect(perform(s, { type: "card", to: 0 }).mistake).toBe("flashFirst");
      expect(choices(s)).toEqual([]);
      const seat = s.hands.findIndex((h) => h.includes(s.exposed[0]));
      expect(faceUp(s, seat, s.hands[seat].length - 1)).toBe(true);
    }
    const two = until(withSurprise(plain, { kind: "flash", cards: [3, 6], again: plain.stub }), "flash");
    const second = until(does(two, GO_ON), "flash");
    expect(perform(second, GO_ON).mistake).toBe("wrongFlash");
    expect(does(second, MISDEAL).step).toBe("redo");
  });

  it("a misdeal: every card goes back, it is shuffled, and dealt again with the same button and blinds", () => {
    const plain = { ...hand("plo", 1), real: true };
    const redo = until(withSurprise(plain, { kind: "flash", cards: [0], again: plain.stub }), "redo");
    expect(perform(redo, { type: "card", to: nextSeat(plain)! }).mistake).toBe("redoFirst");
    const shuffled = does(redo, { type: "sweep", cards: onTable(redo) });
    expect(shuffled).toMatchObject({ step: "riffle", button: plain.button, front: plain.front, stacks: plain.stacks, exposed: [], swept: [], surprise: null });
    const { state } = perform(shuffled, { type: "prep", move: "skip" });
    expect(state).toEqual({ ...plain, surprise: null });
  });

  it("the replaced card is the burn for the flop; it may be moved before or after the new card comes", () => {
    const plain = { ...hand("nlhe", 2), real: true };
    const swap = until(withSurprise(plain, { kind: "flash", cards: [4], again: null }), "swap");
    const [open] = swap.exposed;
    const seat = nextSeat(swap)!;
    expect(swap.hands[seat]).toContain(open);
    expect(perform(swap, { type: "card", to: (seat + 1) % 5 }).mistake).toBe("wrongSwap");
    expect(perform(swap, { type: "card", to: "burn" }).mistake).toBe("swapFirst");
    expect(perform(swap, { type: "point", seat }).mistake).toBe("swapFirst");
    const one = does(does(swap, { type: "tuck" }), { type: "card", to: seat });
    const other = does(does(swap, { type: "card", to: seat }), { type: "tuck" });
    expect(other).toEqual(one);
    expect(one).toMatchObject({ step: "bet", burns: [open], surprise: null });
    expect(one.hands.every((h) => h.length === 2)).toBe(true);
    const flop = until(one, "flop");
    expect(flop.burns).toEqual([open]);
    expect(perform(flop, { type: "card", to: "burn" }).mistake).toBe("alreadyBurned");
    expect(until(flop, "turn").burns).toHaveLength(2);
  });

  it("comes up now and then at a real table of a flop game, never in the others, and is kept with the hand", () => {
    const many = Array.from({ length: 60 }, (_, i) => asReal(hand("nlhe", i), 1));
    const flashed = many.filter((s) => s.surprise?.kind === "flash");
    expect(flashed.length).toBeGreaterThan(8);
    expect(flashed.length).toBeLessThan(52);
    for (const s of [flashed[0], until(flashed[0], "flash")]) expect(unpack(pack({ game: "nlhe", kind: "any", state: s, notes: [], ms: 0 }))).toMatchObject({ state: s });
    for (const game of DEALT.filter((g) => !FLOP_GAMES.includes(g))) expect(flashesIn(hand(game))).toEqual([]);
  });
});
