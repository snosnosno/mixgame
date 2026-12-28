import { describe, expect, it } from "vitest";
import { FULL_DECK, SUITS } from "@/poker/core/cards";
import { act } from "@/poker/betting/noLimit";
import { bestHandFor } from "@/poker/showdown";
import { compareScore } from "@/poker/eval/score";
import { getVariant } from "@/poker/variants/registry";
import { createRng } from "@/poker/core/rng";
import { live } from "./betting";
import { choices } from "./choices";
import { boardCards } from "./boards";
import { expectedAction, perform, startDeal, type DealState } from "./deal";
import { handSpot, readSpot } from "./handSpots";
import { CARD, tableLayout } from "./layout";
import { limitFor } from "./players";
import { stageOf } from "./report";
import { dealHand, dealHandSoon, SCENARIOS } from "./scenario";
import { wins } from "./winners";

const GAMES = ["plo", "plo5", "plo6"].map(getVariant);
const [PLO] = GAMES;
const states = (start: DealState) => {
  const seen = [start];
  for (let a = expectedAction(start); a; a = expectedAction(seen.at(-1)!)) {
    const { state, mistake } = perform(seen.at(-1)!, a);
    expect(mistake).toBeNull();
    seen.push(state);
  }
  return seen;
};
const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);

describe("Omaha from the deal to the button", () => {
  for (const spec of GAMES)
    for (const kind of SCENARIOS)
      it(`${spec.id} ${kind}: every table size runs to the end; chips, cards and the pot limit are kept`, () => {
        for (let players = 2; players <= Math.min(8, spec.maxPlayers); players++) {
          const all = states(dealHand(spec, players, kind, "omaha"));
          const chips = (s: DealState) => sum(s.stacks) + sum(s.front) + sum(s.paid) - sum(s.won.map((w) => w.amount));
          expect(all.at(-1)!.step).toBe("done");
          all.forEach((s, i) => {
            expect(chips(s)).toBe(chips(all[0]));
            const cards = [...s.stub, ...s.hands.flat(), ...s.burns, ...s.board];
            expect([cards.length, new Set(cards).size]).toEqual([52, 52]);
            if (s.step !== "bet" && s.step !== "potSize") return;
            const next = all[i + 1];
            if (next.step === "potSize") return expect(next).toEqual({ ...s, step: "potSize" });
            const done = next.street.at(-1)!;
            const limit = limitFor(s, done.seat);
            if (done.to !== undefined && done.to > s.table.round.currentBet) expect(done.to).toBeLessThanOrEqual(limit);
            // A whole pot is always for the dealer to work out.
            if (done.kind !== "allIn" && done.to === limit) expect(s.step).toBe("potSize");
          });
          expect(all.find((s) => s.step === "bet")!.hands.every((h) => h.length === spec.holeCards)).toBe(true);
        }
      });
});

describe("the pot limit", () => {
  const dealt = states(startDeal(PLO, 6, createRng("limit"), { button: 0 })).find((s) => s.step === "bet")!;
  it("100/200: the first pot is 700, the next 2,400", () => {
    expect(limitFor(dealt, 3)).toBe(700);
    const raised: DealState = { ...dealt, table: act(dealt.table, { seat: 3, kind: "raise", to: 700 }), front: dealt.front.map((f, i) => (i === 3 ? 700 : f)) };
    expect(limitFor(raised, 4)).toBe(2400);
  });

  it("chips of a player who folded count once, before and after they are in the middle", () => {
    // Seat 3 makes it 700, seat 4 makes it 2,400; the small blind folds.
    let table = act(dealt.table, { seat: 3, kind: "raise", to: 700 });
    table = act(table, { seat: 4, kind: "raise", to: 2400 });
    table = act(table, { seat: 1, kind: "fold" });
    const front = [0, 100, 200, 700, 2400, 0];
    const before: DealState = { ...dealt, table, front };
    const after: DealState = { ...before, front: [0, 0, 200, 700, 2400, 0], paid: [0, 100, 0, 0, 0, 0], pots: [100] };
    // 3,400 on the table; the big blind calls 2,200: 5,600, so 2,400 + 5,600.
    expect(limitFor(before, 2)).toBe(8000);
    expect(limitFor(after, 2)).toBe(8000);
    // The next round starts from what is in the middle.
    const flop: DealState = { ...after, table: { round: { ...table.round, currentBet: 0 }, seats: table.seats.map((s) => ({ ...s, committed: 0 })) }, front: [0, 0, 0, 0, 0, 0], paid: [0, 100, 2400, 2400, 2400, 0] };
    expect(limitFor(flop, 2)).toBe(7300);
  });

  it("no limit has none", () => {
    expect(limitFor({ ...dealt, spec: getVariant("nlhe") }, 3)).toBe(Infinity);
  });
});

describe("“pot!”: the dealer says how much", () => {
  const asked = Array.from({ length: 40 }, (_, n) => states(dealHand(PLO, 6, "showdown", `pot:${n}`))).flatMap((all) => all.filter((s) => s.step === "potSize"));
  it("comes up, waits for the right amount, and is judged on its street", () => {
    expect(asked.length).toBeGreaterThan(5);
    for (const s of asked) {
      const seat = s.turn!;
      const amount = limitFor(s, seat);
      expect(expectedAction(s)).toEqual({ type: "potSize", seat, amount });
      expect(choices(s)).toEqual([]);
      expect(stageOf(s)).toBe(["preflop", "", "", "flop", "turn", "river"][s.board.length]);
      expect(perform(s, { type: "potSize", seat, amount: amount - 100 })).toEqual({ state: s, mistake: "wrongPotSize" });
      expect(perform(s, { type: "point", seat }).mistake).toBe("potSizeFirst");
      expect(perform(s, { type: "muck", seat }).mistake).toBe("potSizeFirst");
      expect(perform(s, { type: "card", to: "burn" }).mistake).toBe("potSizeFirst");
      const { state } = perform(s, { type: "potSize", seat, amount });
      expect(state.front[seat]).toBe(amount);
      expect(state.stacks[seat]).toBe(s.stacks[seat] - (amount - s.front[seat]));
      expect(state.turns).toBe(s.turns + 1);
    }
  });
});

describe("two cards from the hand, three from the board", () => {
  it("the winner is the best of those, also where the best five of all nine would win for somebody else", () => {
    let differs = 0;
    for (let n = 0; n < 40; n++) {
      const end = states(dealHand(PLO, 6, "showdown", `two:${n}`)).at(-1)!;
      const [win] = wins(end);
      expect(win.hand!.cards.filter((c) => end.hands[win.seat].includes(c))).toHaveLength(2);
      const loose = (seat: number) => bestHandFor("standard", { ...PLO, use: "any" }, end.hands[seat], end.board)!.score;
      if (live(end.table).some((seat) => compareScore(loose(seat), loose(win.seat)) > 0)) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });

  it("four spades on the board are no flush for one spade in the hand", () => {
    // Two players, the button is dealt last: seat 1 gets the 1st, 3rd, 5th and 7th card.
    const cards = (list: string) => list.split(" ").map((c) => c[0] + SUITS["shdc".indexOf(c[1])]);
    const top = cards("As Kd 2h Kh 7c 4d 8d 9c 3c Ks Qs 5s 3d 6s 3h Jd");
    const start = startDeal(PLO, 2, createRng("board"), { button: 0, deck: [...top, ...FULL_DECK.filter((c) => !top.includes(c))] });
    expect(boardCards(start)).toEqual(cards("Ks Qs 5s 6s Jd"));
    const end: DealState = { ...start, hands: [cards("Kd Kh 4d 9c"), cards("As 2h 7c 8d")], board: boardCards(start), paid: [200, 200], pots: [400], won: [{ pot: 0, seat: 0, amount: 400 }] };
    expect(wins(end)[0].hand!.cards.filter((c) => c[0] === "K")).toHaveLength(3);
    const river = { ...end, step: "show" as const, front: [0, 0], shown: [true, false], won: [] };
    expect(perform(river, { type: "show", seat: 1 }).state.payouts).toEqual([{ pot: 0, seat: 0, amount: 400 }]);
  });
});

describe("making a hand without holding up the screen", () => {
  it("gives the same hand", async () => {
    for (const kind of SCENARIOS) expect(await dealHandSoon(PLO, 6, kind, "soon", 2)).toEqual(dealHand(PLO, 6, kind, "soon", 2));
  });
});

describe("where the cards lie", () => {
  it("every shown hand can be read: apart from the others and the board, no two cards at one height", () => {
    for (const tall of [true, false])
      for (const players of [2, 5, 9]) {
        const l = tableLayout(players, tall);
        const s = dealHand(PLO, players, "showdown", "read");
        // Nobody folded: as many hands as there can be.
        const all = { ...s, table: { ...s.table, seats: s.table.seats.map((x) => ({ ...x, folded: false })) } };
        for (const cards of [2, 4, 5, 6]) {
          const hands = all.table.seats.map((_, seat) => Array.from({ length: cards }, (_, k) => handSpot(l, seat, k, { cards, shown: readSpot(l, all, seat), folded: false })));
          for (const hand of hands) hand.slice(1).forEach((p, i) => expect(p.y - hand[i].y).toBeGreaterThan(CARD.t));
          const cardsOut = [...hands.map((h, n) => ({ n, spots: h })), { n: -1, spots: l.board }].flatMap(({ n, spots }) => spots.map((p) => ({ ...p, n })));
          for (const a of cardsOut) for (const b of cardsOut) if (a.n < b.n) expect(Math.abs(a.x - b.x) >= CARD.w || Math.abs(a.z - b.z) >= CARD.h).toBe(true);
          // Enough of each card is in sight for its number.
          for (const hand of hands) expect(hand[1].x - hand[0].x).toBeGreaterThan(2);
        }
      }
  });

  it("a hand face down stays as small as in hold'em", () => {
    for (const cards of [2, 4, 5, 6]) {
      const closed = Array.from({ length: cards }, (_, k) => handSpot(tableLayout(6, true), 2, k, { cards, shown: null, folded: false }));
      expect(Math.hypot(closed.at(-1)!.x - closed[0].x, closed.at(-1)!.z - closed[0].z)).toBeLessThanOrEqual(4.81);
    }
  });
});
