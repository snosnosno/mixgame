import { describe, expect, it } from "vitest";
import { FULL_DECK, SUITS } from "@/poker/core/cards";
import { createRng } from "@/poker/core/rng";
import { splitPot } from "@/poker/betting/payout";
import { showdown } from "@/poker/showdown";
import { getVariant } from "@/poker/variants/registry";
import type { HighHand } from "@/poker/eval/high";
import type { LowHand } from "@/poker/eval/lowA5";
import { live } from "./betting";
import { choices } from "./choices";
import { expectedAction, perform, startDeal, type DealState } from "./deal";
import { isDealt } from "./games";
import { limitFor, strengthOf } from "./players";
import { stageOf } from "./report";
import { dealHand, playOut, SCENARIOS } from "./scenario";
import { lowPile, potsOf } from "./showdown";
import { wins } from "./winners";

const GAMES = ["plo8", "bigo"].map(getVariant);
const [PLO8, BIGO] = GAMES;
const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);
const cards = (list: string) => list.split(" ").map((c) => (c[0] === "T" ? "10" : c[0]) + SUITS["shdc".indexOf(c[1])]);

const states = (start: DealState) => {
  const seen = [start];
  for (let a = expectedAction(start); a; a = expectedAction(seen.at(-1)!)) {
    const { state, mistake } = perform(seen.at(-1)!, a);
    expect(mistake).toBeNull();
    seen.push(state);
  }
  return seen;
};

/** All hands shown on the river, the button at seat 0. A seat without cards has folded. */
function shown(spec: typeof PLO8, hands: readonly (string | null)[], board: string, paid: readonly number[]): DealState {
  const start = startDeal(spec, hands.length, createRng("hilo"), { button: 0 });
  const table = { ...start.table, seats: start.table.seats.map((t, i) => ({ ...t, committed: 0, folded: hands[i] === null })) };
  const none = hands.map(() => 0);
  const s: DealState = { ...start, table, hands: hands.map((h) => (h ? cards(h) : [])), board: cards(board), front: none, paid, pots: [], step: "show", shown: hands.map(() => false) };
  const river = { ...s, pots: potsOf(s).map((p) => p.amount) };
  let now: DealState = river;
  while (now.step === "show") now = perform(now, expectedAction(now)!).state;
  return now;
}

const LOW_BOARD = "3s 5d 8h Kc Qd";
const HIGH = "Ks Kh Jd Tc"; // three kings, no low
const LOW = "As 2d 9h 9c"; // 8-5-3-2-A
const THIRD = "Jh Js Td 9d"; // neither

describe("a pot with a high and a low half", () => {
  it("is cut in two before it is pushed; the odd chip goes to the high", () => {
    const s = shown(PLO8, [HIGH, LOW, null], LOW_BOARD, [300, 300, 100]);
    expect(s.step).toBe("halve");
    expect(stageOf(s)).toBe("pot");
    expect(choices(s)).toEqual([]);
    expect(expectedAction(s)).toEqual({ type: "halve", pot: 0, shares: [400, 300] });
    expect(perform(s, { type: "halve", pot: 0, shares: [300, 400] })).toEqual({ state: s, mistake: "wrongOddHalf" });
    expect(perform(s, { type: "halve", pot: 0, shares: [300, 300] }).mistake).toBe("wrongSplit");
    expect(perform(s, { type: "push", pot: 0, seat: 0, half: "high" }).mistake).toBe("halveFirst");
    expect(perform(s, { type: "sweep", cards: [] }).mistake).toBe("halveFirst");
    const cut = perform(s, { type: "halve", pot: 0, shares: [400, 300] }).state;
    expect(cut.step).toBe("push");
    expect([lowPile(s), lowPile(cut)]).toEqual([0, 300]);
  });

  it("each half goes to its own winner, in either order", () => {
    const s = shown(PLO8, [HIGH, LOW, THIRD], LOW_BOARD, [200, 200, 200]);
    const cut = perform(s, expectedAction(s)!).state;
    expect(perform(cut, { type: "push", pot: 0, seat: 1, half: "high" })).toEqual({ state: cut, mistake: "notHalfWinner" });
    expect(perform(cut, { type: "push", pot: 0, seat: 0, half: "low" }).mistake).toBe("notHalfWinner");
    expect(perform(cut, { type: "push", pot: 0, seat: 2, half: "low" }).mistake).toBe("notHalfWinner");
    for (const order of [["high", "low"], ["low", "high"]] as const) {
      let now = cut;
      for (const half of order) now = perform(now, { type: "push", pot: 0, seat: half === "high" ? 0 : 1, half }).state;
      expect(now.step).toBe("sweep");
      expect(now.pots).toEqual([0]);
      expect(now.stacks.map((n, i) => n - cut.stacks[i])).toEqual([300, 300, 0]);
    }
  });

  it("names the high hand of the one and the low of the other", () => {
    const s = shown(PLO8, [HIGH, LOW, THIRD], LOW_BOARD, [200, 200, 200]);
    const [high, low] = wins(playOut(s));
    expect([high.seat, high.half, (high.hand as HighHand).category, high.low]).toEqual([0, "high", 4, null]);
    expect([low.seat, low.half, low.hand, (low.low as LowHand).ranks]).toEqual([1, "low", null, [8, 5, 3, 2, 1]]);
    expect([high.noLow, low.noLow]).toEqual([false, false]);
  });
});

describe("a pot that is not cut in half", () => {
  it("no low: the high takes it all", () => {
    const s = shown(PLO8, [HIGH, LOW], "3s Jd 9d Kc Qd", [300, 300]);
    expect(s.step).toBe("push");
    expect(s.payouts).toHaveLength(1);
    const end = playOut(s);
    expect(wins(end)).toMatchObject([{ amount: 600, low: null, noLow: true }]);
    expect(wins(end)[0].half).toBeUndefined();
  });

  it("no low and a tie for the high: shared as in Omaha, the odd chip left of the button", () => {
    // Both play A-K with the board's Q-J-T.
    const s = shown(PLO8, ["As Kd 4h 4c", "Ah Ks 2h 2c", null], "Qs Jd Th 9c 9d", [300, 300, 100]);
    expect(expectedAction(s)).toEqual({ type: "split", pot: 0, shares: [300, 400] });
  });

  it("one player with the best high and the best low gets it in one push", () => {
    const s = shown(PLO8, ["Ah 2h Kd Kh", "Qs Qh Js 9s"], LOW_BOARD, [300, 300]);
    expect(s.step).toBe("push");
    expect(expectedAction(s)).toEqual({ type: "push", pot: 0, seat: 0 });
    const [win] = wins(playOut(s));
    expect(win).toMatchObject({ amount: 600, noLow: false });
    expect((win.hand as HighHand).category).toBe(4);
    expect((win.low as LowHand).ranks).toEqual([8, 5, 3, 2, 1]);
  });
});

describe("a half with several winners", () => {
  /** Seat 0 has the high and ties seat 1 for the low; the low half is 900, 500 of it left of the button. */
  const quarter = shown(PLO8, ["Ac 2c Ks Kh", LOW, null], LOW_BOARD, [800, 800, 200]);

  it("the shared low is cut again: a quarter of the pot", () => {
    expect(expectedAction(quarter)).toEqual({ type: "halve", pot: 0, shares: [900, 900] });
    const low = perform(quarter, expectedAction(quarter)!).state;
    expect([low.step, low.half]).toEqual(["split", "low"]);
    expect(expectedAction(low)).toEqual({ type: "split", pot: 0, half: "low", shares: [400, 500] });
    expect(perform(low, { type: "split", pot: 0, half: "low", shares: [500, 400] }).mistake).toBe("wrongOdd");
    expect(perform(low, { type: "push", pot: 0, seat: 0, half: "high" }).mistake).toBe("splitFirst");
    const cut = perform(low, expectedAction(low)!).state;
    expect(cut.step).toBe("push");
    // Seat 0 wins from both halves: which chips are pushed makes the difference.
    const one = perform(cut, { type: "push", pot: 0, seat: 0, half: "high" }).state;
    expect([one.pots[0], lowPile(one), one.won]).toEqual([900, 900, [{ pot: 0, seat: 0, amount: 900, half: "high" }]]);
    const two = perform(one, { type: "push", pot: 0, seat: 0, half: "low" }).state;
    expect([two.pots[0], lowPile(two)]).toEqual([500, 500]);
    expect(perform(two, { type: "push", pot: 0, seat: 1, half: "low" }).state.step).toBe("sweep");
  });

  it("both halves shared: the high is cut, then the low", () => {
    const both = shown(PLO8, ["Ac 2c Js 9s", "Ad 2h Jc 9h"], LOW_BOARD, [400, 400]);
    const all = states(both);
    expect(all.map((s) => `${s.step}:${s.half ?? ""}`)).toEqual(["halve:", "split:high", "split:low", "push:", "push:", "push:", "push:", "sweep:", "button:", "done:"]);
  });
});

describe("side pots", () => {
  it("every pot has its own halves, the last side pot first", () => {
    // Seat 0 is all in for 500 with the best low; seat 2 has the low of the side pot.
    const s = shown(PLO8, [LOW, HIGH, "Ah 4d Jh Th"], LOW_BOARD, [500, 1200, 1200]);
    expect(s.pots).toEqual([1500, 1400]);
    expect(expectedAction(s)).toEqual({ type: "halve", pot: 1, shares: [700, 700] });
    const cut = perform(s, expectedAction(s)!).state;
    expect(perform(cut, { type: "push", pot: 0, seat: 1, half: "high" }).mistake).toBe("sideFirst");
    const seen = states(s);
    const main = seen.find((x) => x.step === "halve" && x.payouts.at(-1)!.pot === 0)!;
    expect(lowPile(main)).toBe(0);
    expect(expectedAction(main)).toEqual({ type: "halve", pot: 0, shares: [800, 700] });
    expect(seen.at(-1)!.won.filter((w) => w.half === "low").map((w) => [w.pot, w.seat])).toEqual([[1, 2], [0, 0]]);
  });
});

describe("Hi/Lo Omaha from the deal to the button", () => {
  for (const spec of GAMES)
    for (const kind of SCENARIOS)
      it(`${spec.id} ${kind}: every table size runs to the end and pays what the payout engine says`, () => {
        for (let players = 2; players <= spec.maxPlayers; players++) {
          const all = states(dealHand(spec, players, kind, "hilo"));
          const end = all.at(-1)!;
          const chips = (s: DealState) => sum(s.stacks) + sum(s.front) + sum(s.paid) - sum(s.won.map((w) => w.amount));
          for (const [i, s] of all.entries()) {
            expect(chips(s)).toBe(chips(all[0]));
            const deck = [...s.stub, ...s.hands.flat(), ...s.burns, ...s.board];
            expect([deck.length, new Set(deck).size]).toEqual([52, 52]);
            const done = all[i + 1]?.street.at(-1);
            if (s.step === "bet" && all[i + 1].turns > s.turns && done?.to !== undefined && done.to > s.table.round.currentBet) expect(done.to).toBeLessThanOrEqual(limitFor(s, done.seat));
            if (["count", "potSize", "change", "halve", "split"].includes(s.step)) {
              expect(choices(s)).toEqual([]);
              continue;
            }
            const list = choices(s);
            const labels = list.map((c) => `${c.key}:${c.n}:${c.pot}`);
            expect(new Set(labels).size).toBe(labels.length);
            const now = JSON.stringify(expectedAction(s));
            expect(list.filter((c) => JSON.stringify(c.action) === now)).toHaveLength(s.step === "done" ? 0 : 1);
          }
          expect(end.pots.every((p) => p === 0)).toBe(true);
          if (kind === "allFold") continue;
          const order = Array.from({ length: players }, (_, k) => (end.button + players + k) % players);
          potsOf(end).forEach(({ amount, eligible }, pot) => {
            // The button has moved one on: the first seat is where it is now.
            const said = splitPot(showdown(spec, { hands: eligible.map((i) => end.hands[i]), board: end.board }), eligible.length, amount, 100, order.filter((i) => eligible.includes(i)).map((i) => eligible.indexOf(i)));
            expect(eligible.map((seat) => sum(end.won.filter((w) => w.pot === pot && w.seat === seat).map((w) => w.amount)))).toEqual(said.amounts);
          });
        }
      });

  it("a showdown gives every half to one player, a split shares at least one", () => {
    const shares = (end: DealState) => end.won.some((a, i) => end.won.some((b, k) => k > i && a.half === b.half && a.pot === b.pot));
    let halved = 0;
    for (let n = 0; n < 40; n++) {
      const end = playOut(dealHand(PLO8, 6, "showdown", `kind:${n}`));
      expect(shares(end)).toBe(false);
      halved += Number(end.won.length === 2);
    }
    // Both kinds come up often enough to be practised.
    expect(halved).toBeGreaterThan(8);
    expect(halved).toBeLessThan(32);
    for (let n = 0; n < 5; n++) expect(shares(playOut(dealHand(PLO8, 6, "split", `kind:${n}`)))).toBe(true);
  });
});

describe("the players know there is a low", () => {
  const at = (spec: typeof PLO8, hand: string, board: string): DealState => {
    const s = startDeal(spec, 2, createRng("low"), { button: 0, deck: FULL_DECK });
    return { ...s, hands: [cards(hand), []], board: cards(board) };
  };
  it("the best low is worth playing without any high", () => {
    const board = "3s 5d 7h";
    expect(strengthOf(at(PLO8, "As 2d Jh 9c", board), 0)).toBeGreaterThan(strengthOf(at(getVariant("plo"), "As 2d Jh 9c", board), 0) + 0.15);
  });
  it("before the flop low cards with an ace gain on high ones", () => {
    const gain = (hand: string) => strengthOf(at(PLO8, hand, ""), 0) - strengthOf(at(getVariant("plo"), hand, ""), 0);
    expect(gain("As 2s 3d 4h")).toBeGreaterThan(0);
    expect(gain("Js Td 9h 9c")).toBeLessThan(0);
  });
});

it("both games are on the table, and Big O is dealt five cards", () => {
  expect(["plo8", "bigo"].every(isDealt)).toBe(true);
  expect(live(dealHand(BIGO, 8, "showdown", "five").table)).toHaveLength(8);
  expect(playOut(dealHand(BIGO, 8, "showdown", "five")).hands.every((h) => h.length === 5)).toBe(true);
});
