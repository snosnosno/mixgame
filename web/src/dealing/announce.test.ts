import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { announceOptions } from "./announce";
import { expectedAction, perform, type DealState } from "./deal";
import { DEALT, type Dealt } from "./games";
import { byHand, handScore, report } from "./report";
import { pack, unpack } from "./saved";
import { dealHand, SCENARIOS } from "./scenario";

/** Every state of a hand dealt right. */
function states(start: DealState): DealState[] {
  const all = [start];
  for (let a = expectedAction(start); a; a = expectedAction(all.at(-1)!)) {
    const { state, mistake } = perform(all.at(-1)!, a);
    expect(mistake).toBeNull();
    all.push(state);
  }
  return all;
}
/** What a real table alone keeps track of. */
const plainly = (s: DealState) => ({ ...s, real: false, reads: 0, beaten: [], killed: [] });
const EXTRA = ["announce", "read", "kill"];
const real = (s: DealState): DealState => ({ ...s, real: true });
const hands = (game: Dealt, n = 6) => SCENARIOS.flatMap((kind) => Array.from({ length: n }, (_, i) => dealHand(getVariant(game), 5, kind, `say:${i}`)));
const asked = (game: Dealt) => hands(game).flatMap((h) => states(real(h)).filter((s) => s.step === "announce"));

describe("reading a bet out", () => {
  it("changes nothing else in the hand, in any game, and never comes up unless asked for", () => {
    for (const game of DEALT)
      for (const hand of hands(game, 2)) {
        const [plain, told] = [states(hand), states(real(hand))];
        expect(plain.some((s) => s.step === "announce")).toBe(false);
        expect(plainly(told.at(-1)!)).toEqual(plain.at(-1)!);
        expect(told.filter((s) => !EXTRA.includes(s.step)).map(plainly)).toEqual(plain);
        if (getVariant(game).betting === "FL") expect(told.some((s) => s.step === "announce")).toBe(false);
      }
  });

  it("follows every bet and raise that is neither counted nor a named pot bet", () => {
    let seen = 0;
    for (const game of ["nlhe", "plo"] as const)
      for (const hand of hands(game)) {
        const all = states(real(hand));
        all.forEach((s, i) => {
          const next = all[i + 1];
          if (s.step !== "bet" || next.turns === s.turns || next.table.round.currentBet <= s.table.round.currentBet || next.step === "count") return;
          seen++;
          expect(next.step).toBe("announce");
          expect(expectedAction(next)).toEqual({ type: "announce", seat: s.turn, amount: next.table.round.currentBet });
        });
      }
    expect(seen).toBeGreaterThan(40);
  });

  it("a wrong amount changes nothing; the right one goes on to the next player", () => {
    for (const s of asked("nlhe")) {
      const { seat, amount } = expectedAction(s) as { seat: number; amount: number };
      expect(perform(s, { type: "announce", seat, amount: amount + 100 })).toEqual({ state: s, mistake: "wrongAnnounce" });
      expect(perform(s, { type: "announce", seat, amount })).toEqual({ state: { ...s, step: "bet" }, mistake: null });
    }
  });

  it("can be passed over: the next player acts, and it counts as a mistake", () => {
    for (const s of asked("nlhe")) {
      expect(perform(s, { type: "pass" })).toEqual({ state: { ...s, step: "bet" }, mistake: null, skipped: ["announce"] });
      const { state, mistake, skipped } = perform(s, { type: "point", seat: s.turn! });
      expect([mistake, skipped, state.turns]).toEqual([null, ["announce"], s.turns + 1]);
      const wrong = s.table.seats.findIndex((p, i) => !p.folded && i !== s.turn);
      expect(perform(s, { type: "point", seat: wrong })).toEqual({ state: s, mistake: "wrongTurn" });
    }
  });

  it("offers four amounts, the right one among them and not always at the same place", () => {
    const places = [0, 0, 0, 0];
    for (const game of ["nlhe", "plo", "shortdeck"] as const satisfies readonly Dealt[])
      for (const s of asked(game)) {
        const offered = announceOptions(s);
        const { amount } = expectedAction(s) as { amount: number };
        expect(offered).toHaveLength(4);
        expect(new Set(offered).size).toBe(4);
        expect(offered).toEqual([...offered].sort((a, b) => a - b));
        expect(offered.every((n) => n > 0 && n % 100 === 0)).toBe(true);
        expect(offered).toEqual(announceOptions(s));
        places[offered.indexOf(amount)]++;
      }
    const all = places.reduce((a, b) => a + b, 0);
    for (const n of places) expect(n / all).toBeLessThan(0.6);
    expect(places.filter((n) => n > 0).length).toBeGreaterThan(2);
  });

  it("is kept with the hand", () => {
    const s = asked("nlhe")[0];
    expect(unpack(pack({ game: "nlhe", kind: "any", state: s, notes: [], ms: 0 }))).toMatchObject({ state: { real: true, step: "announce" } });
  });
});

describe("looking up what comes next", () => {
  it("costs the stage its point and is no move of the dealer's own", () => {
    const stages = report([{ stage: "deal" }, { stage: "flop", peeked: true }, { stage: "flop" }]);
    expect(handScore(stages)).toEqual({ score: 1, total: 2 });
    expect(stages[1]).toMatchObject({ helped: false, peeked: true });
    expect(byHand([{ stage: "flop", peeked: true }])).toBe(false);
  });
});
