import { describe, expect, it } from "vitest";
import { FULL_DECK } from "@/poker/core/cards";
import { dealHand, kindOf, playOut, SCENARIOS } from "./scenario";
import { allIn, expectedAction, onTable, perform, type DealAction, type DealState, type DealStep } from "./deal";
import { canBet } from "./betting";
import { nextToShow, uncalled } from "./showdown";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);
const chips = (s: DealState) => sum(s.stacks) + sum(s.front) + sum(s.pots);
const cards = (s: DealState) => [...s.stub, ...s.hands.flat(), ...s.burns, ...s.board];
const until = (start: DealState, stop: (s: DealState) => boolean) => {
  let s = start;
  while (!stop(s)) s = perform(s, expectedAction(s)!).state;
  return s;
};
const at = (step: DealStep) => (s: DealState) => s.step === step;
const path = (start: DealState) => {
  const seen: DealStep[] = [];
  for (let s = start, a = expectedAction(s); a; s = perform(s, a).state, a = expectedAction(s)) if (s.step !== seen.at(-1)) seen.push(s.step);
  return seen.join(" ");
};

describe("every kind of hand", () => {
  for (const kind of SCENARIOS)
    it(`${kind}: 2 to 8 players run to the end; no card or chip is lost on the way`, () => {
      for (let players = 2; players <= 8; players++)
        for (let n = 0; n < 6; n++) {
          let s = dealHand(HOLDEM, players, kind, `${kind}:${n}`);
          const total = chips(s);
          for (let a = expectedAction(s); a; a = expectedAction(s)) {
            // Nothing to pull in would leave the dealer stuck.
            if (a.type === "collect") expect(a.seats.length).toBeGreaterThan(0);
            const r = perform(s, a);
            expect(r.mistake).toBeNull();
            // Nobody raises when every other player is already all in.
            const last = r.state.street.at(-1);
            if (a.type === "point" && canBet(s.table).length === 1) expect(r.state.table.round.currentBet, JSON.stringify(last)).toBe(s.table.round.currentBet);
            s = r.state;
            if (a.type !== "push" && s.step === "push") s.pots.forEach((p, k) => expect(sum(s.payouts.filter((x) => x.pot === k).map((x) => x.amount))).toBe(p));
            expect(chips(s)).toBe(total);
            expect(new Set(cards(s)).size).toBe(FULL_DECK.length);
            expect(Math.min(...s.stacks, ...s.front, ...s.pots)).toBeGreaterThanOrEqual(0);
          }
          expect(sum(s.pots)).toBe(0);
          expect(kindOf(s)).toBe(kind === "sidePot" && players === 2 ? "allIn" : kind);
        }
    });

  it("the same seed deals the same hand", () => {
    expect(playOut(dealHand(HOLDEM, 6, "sidePot", "x"))).toEqual(playOut(dealHand(HOLDEM, 6, "sidePot", "x")));
  });
});

describe("the order of a hand", () => {
  it("everybody folds: no more cards, nothing is shown", () => {
    const seen = path(dealHand(HOLDEM, 6, "allFold", "a"));
    expect(seen).not.toContain("show");
    expect(seen).toMatch(/(return|collect) push sweep button$/);
  });

  it("all in with cards to come: hands are shown before the board is burned and opened, with no tap", () => {
    let s: DealState | null = null;
    for (let n = 0; !s; n++) {
      const h = dealHand(HOLDEM, 6, "allIn", `run:${n}`);
      if (until(h, at("show")).board.length === 0) s = h;
    }
    const seen = path(s);
    expect(seen.slice(seen.indexOf("show"))).toBe("show burn flop flip spread burn turn burn river push sweep button");
  });

  it("all in: hands may be opened in any order", () => {
    const s = until(dealHand(HOLDEM, 6, "allIn", "any"), at("show"));
    const last = s.table.seats.flatMap((t, i) => (t.folded ? [] : [i])).findLast((i) => i !== nextToShow(s))!;
    expect(allIn(s)).toBe(true);
    expect(perform(s, { type: "show", seat: last }).mistake).toBeNull();
  });

  it("a player who folds behind a bet: the cards are mucked, then those chips alone go in; left lying, the next player may act all the same", () => {
    const hands = Array.from({ length: 20 }, (_, n) => until(dealHand(HOLDEM, 6, "showdown", `dead:${n}`), (h) => h.step === "take" || h.step === "done"));
    const s = hands.find(at("take"))!;
    const { seat, kind } = s.street.at(-1)!;
    expect(kind).toBe("fold");
    expect(s.front[seat]).toBeGreaterThan(0);
    const others = s.front.map((f, i) => (i === seat ? 0 : f));
    const { turn } = perform(s, expectedAction(s)!).state;
    expect(perform(s, { type: "point", seat: turn! })).toMatchObject({ mistake: null, skipped: ["take"] });
    expect(perform(s, { type: "card", to: "burn" }).mistake).toBe("notClosed");
    expect(perform(s, { type: "collect", seats: [0, 1, 2, 3, 4, 5] })).toEqual({ state: s, mistake: "onlyFolded" });
    const r = perform(s, { type: "collect", seats: [seat] }).state;
    expect(r.front).toEqual(others);
    expect(sum(r.pots)).toBe(sum(s.pots) + s.front[seat]);
    expect(["bet", "return", "collect"]).toContain(r.step);
  });

  it("half the bets pulled in: the rest still have to come", () => {
    const s = until(dealHand(HOLDEM, 6, "showdown", "half"), at("collect"));
    const a = expectedAction(s) as DealAction & { type: "collect" };
    const half = perform(s, { type: "collect", seats: a.seats.slice(0, 1) }).state;
    expect(half.step).toBe("collect");
    expect(chips(half)).toBe(chips(s));
    expect(perform(half, { type: "collect", seats: a.seats.slice(1) }).state).toEqual(perform(s, a).state);
  });
});

describe("after the hand", () => {
  const end = until(dealHand(HOLDEM, 6, "showdown", "end"), at("sweep"));

  it("every card goes back to the deck, in as many sweeps as it takes, then the button moves one seat to the left", () => {
    const cards = onTable(end);
    expect(cards.length + end.stub.length).toBe(52);
    const some = perform(end, { type: "sweep", cards: cards.slice(0, 3) }).state;
    expect(some.step).toBe("sweep");
    expect(onTable(some)).toEqual(cards.slice(3));
    const all = perform(some, { type: "sweep", cards }).state;
    expect(all.swept.length + all.stub.length).toBe(52);
    expect(all.step).toBe("button");
    const next = perform(all, { type: "button", seat: (end.button + 1) % 6 }).state;
    expect([next.step, next.button]).toEqual(["done", (end.button + 1) % 6]);
  });

  it("the button only goes to the next seat, with the cards cleared or not", () => {
    const seat = (end.button + 1) % 6;
    const clear = perform(end, { type: "sweep", cards: onTable(end) }).state;
    expect(perform(end, { type: "button", seat })).toMatchObject({ mistake: null, skipped: ["sweep"], state: { step: "sweep", button: seat } });
    expect(perform(end, { type: "button", seat: (seat + 1) % 6 }).mistake).toBe("wrongButton");
    expect(perform(clear, { type: "button", seat: (seat + 1) % 6 })).toEqual({ state: clear, mistake: "wrongButton" });
    const tap = until(dealHand(HOLDEM, 6, "showdown", "end"), at("tap"));
    expect(perform(tap, { type: "sweep", cards: onTable(tap) }).mistake).toBe("handNotOver");
  });
});

describe("mistakes", () => {
  const other = (s: DealState, seat: number) => s.table.seats.findIndex((t, i) => i !== seat && !t.folded);

  it("are named and change nothing", () => {
    const hand = dealHand(HOLDEM, 6, "showdown", "m");
    const [bet, muck, collect, show, push] = (["bet", "muck", "collect", "show", "push"] as const).map((step) => until(hand, at(step)));
    const side = until(dealHand(HOLDEM, 6, "sidePot", "m"), at("push"));
    const all = [0, 1, 2, 3, 4, 5];
    const cases: [DealState, DealAction, string][] = [
      [hand, { type: "point", seat: 0 }, "dealFirst"],
      [bet, { type: "point", seat: other(bet, bet.turn!) }, "wrongTurn"],
      [bet, { type: "collect", seats: all }, "notClosed"],
      [bet, { type: "card", to: "burn" }, "notClosed"],
      [bet, { type: "muck", seat: bet.turn! }, "stillIn"],
      [muck, { type: "point", seat: other(muck, perform(muck, expectedAction(muck)!).state.turn ?? -1) }, "wrongTurn"],
      [muck, { type: "muck", seat: other(muck, -1) }, "stillIn"],
      [collect, { type: "point", seat: other(collect, -1) }, "roundOver"],
      [collect, { type: "card", to: "board" }, "collectFirst"],
      [show, { type: "show", seat: other(show, nextToShow(show)!) }, "wrongShow"],
      [show, { type: "push", pot: 0, seat: 0 }, "showFirst"],
      [push, { type: "push", pot: 0, seat: other(push, push.payouts[0].seat) }, "notWinner"],
      [push, { type: "card", to: "board" }, "pushFirst"],
      [side, { type: "push", pot: 0, seat: side.payouts[0].seat }, "sideFirst"],
    ];
    for (const [state, action, mistake] of cases) expect(perform(state, action)).toEqual({ state, mistake });
  });

  it("an uncalled bet goes back to the player who made it", () => {
    const s = until(dealHand(HOLDEM, 6, "allFold", "back"), at("return"));
    const { seat, amount } = uncalled(s)!;
    const r = perform(s, { type: "return", seat }).state;
    expect(r.stacks[seat]).toBe(s.stacks[seat] + amount);
    expect(uncalled(r)).toBeNull();
    expect(r.table.seats[seat].committed).toBe(s.table.seats[seat].committed - amount);
  });
});
