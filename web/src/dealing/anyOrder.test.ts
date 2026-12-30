import { describe, expect, it } from "vitest";
import { createRng, randomInt } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { live, nextToAct } from "./betting";
import { choices } from "./choices";
import { expectedAction, mayShow, owing, perform, takesAll, type DealAction, type DealState } from "./deal";
import { betPlace, handSpot, readSpot } from "./handSpots";
import { CARD, CHIP, tableLayout } from "./layout";
import { distance } from "./pitch";
import { noteOf, report } from "./report";
import { dealHand, playOut, SCENARIOS } from "./scenario";
import { wins } from "./winners";

const HOLDEM = getVariant("nlhe");
const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);
const chips = (s: DealState) => sum(s.stacks) + sum(s.front) + sum(s.pots);
const does = (s: DealState, a: DealAction) => {
  const r = perform(s, a);
  expect(r.mistake).toBeNull();
  return r.state;
};
const until = (start: DealState, stop: (s: DealState) => boolean) => {
  let s = start;
  while (!stop(s) && s.step !== "done") s = perform(s, expectedAction(s)!).state;
  return s;
};
/** The first hand of a kind that comes to such a state. */
const find = (kind: (typeof SCENARIOS)[number], stop: (s: DealState) => boolean, game = HOLDEM) => {
  for (let n = 0; n < 200; n++) {
    const s = until(dealHand(game, 6, kind, `any:${n}`), stop);
    if (s.step !== "done") return s;
  }
  throw new Error("No such hand");
};
const showAll = (start: DealState) => {
  let s = start;
  while (mayShow(s)) s = does(s, { type: "show", seat: (expectedAction({ ...s, step: "show" }) as { seat: number }).seat });
  return s;
};
const expectedAfterMuck = (s: DealState, seat: number) => perform(s, { type: "muck", seat }).state.turn;
const ending = (s: DealState) => ({ stacks: s.stacks, won: wins(s), paid: s.paid, pots: s.pots, front: s.front, board: s.board, committed: s.table.seats.map((t) => t.committed) });

describe("a folded player", () => {
  const s = find("showdown", (h) => h.step === "muck" && h.front[h.street.at(-1)!.seat] > 0);
  const { seat } = s.street.at(-1)!;

  it("cards first or chips first: it comes to the same", () => {
    const cardsFirst = does(does(s, { type: "muck", seat }), { type: "collect", seats: [seat] });
    const chipsIn = does(s, { type: "collect", seats: [seat] });
    expect(chipsIn.step).toBe("muck");
    expect(does(chipsIn, { type: "muck", seat })).toEqual(cardsFirst);
  });

  it("only that player's chips, and only once; the betting has to go on first", () => {
    const other = s.front.findIndex((f, i) => f > 0 && i !== seat);
    expect(perform(s, { type: "collect", seats: [seat, other] })).toEqual({ state: s, mistake: "onlyFolded" });
    const chipsIn = does(s, { type: "collect", seats: [seat] });
    expect(perform(chipsIn, { type: "collect", seats: [other] }).mistake).toBe("notClosed");
    const wrong = live(s.table).find((i) => i !== expectedAfterMuck(chipsIn, seat))!;
    expect(perform(chipsIn, { type: "point", seat: wrong }).mistake).toBe("wrongTurn");
  });
});

describe("a fold that ends the betting", () => {
  const last = (h: DealState) => h.step === "muck" && h.front[h.street.at(-1)!.seat] > 0 && nextToAct(h.table, h.street.at(-1)!.seat) === null;
  const s = find("showdown", (h) => last(h) && perform(h, { type: "muck", seat: h.street.at(-1)!.seat }).state.step === "collect");
  const { seat } = s.street.at(-1)!;
  const all = s.front.flatMap((f, i) => (f > 0 ? [i] : []));

  it("its chips come in with all the others, before the cards are mucked or after, or alone first", () => {
    const muck: DealAction = { type: "muck", seat };
    const sweep: DealAction = { type: "collect", seats: all };
    const mucked = does(s, muck);
    expect(expectedAction(mucked)).toEqual(sweep);
    const end = does(mucked, sweep);
    expect(does(does(s, sweep), muck)).toEqual(end);
    const others = all.filter((i) => i !== seat);
    for (const way of [[{ type: "collect", seats: [seat] }, muck], [muck, { type: "collect", seats: [seat] }]] as DealAction[][]) expect(does(way.reduce(does, s), { type: "collect", seats: others })).toEqual(end);
  });

  it("with an uncalled bet out the folded chips may still go in first", () => {
    const h = find("allFold", (x) => x.step === "return" && x.front.some((f, i) => f > 0 && x.table.seats[i].folded));
    const folded = h.front.flatMap((f, i) => (f > 0 && h.table.seats[i].folded ? [i] : []));
    expect(does(h, { type: "collect", seats: folded }).step).toBe("return");
    expect(perform(h, { type: "collect", seats: h.front.map((_, i) => i) })).toMatchObject({ mistake: null, skipped: ["return"] });
  });
});

describe("everybody folded", () => {
  it("the pot goes to the last player at once; what they had bet goes back by itself", () => {
    for (const step of ["return", "collect"] as const) {
      const s = find("allFold", (h) => h.step === step && takesAll(h) !== null && sum(h.pots) > 0);
      const seat = takesAll(s)!;
      const loser = s.table.seats.findIndex((t) => t.folded);
      expect(perform(s, { type: "push", pot: 0, seat: loser })).toEqual({ state: s, mistake: "notWinner" });
      const pushed = does(s, { type: "push", pot: 0, seat });
      // Folded chips still out go to the winner as they lie.
      const after = owing(pushed).length > 0 ? does(pushed, { type: "award", seats: owing(pushed), seat }) : pushed;
      expect(after.step).toBe("sweep");
      expect(ending(after)).toEqual(ending(until(s, (h) => h.step === "sweep")));
    }
  });

  it("the last folded chips go to the pot or straight to the player left, before or after the pot", () => {
    const s = find("allFold", (h) => h.step === "return" && takesAll(h) !== null && sum(h.pots) > 0 && h.front.filter((f, i) => f > 0 && i !== takesAll(h)).length === 1);
    const seat = takesAll(s)!;
    const from = s.front.findIndex((f, i) => f > 0 && i !== seat);
    const push: DealAction = { type: "push", pot: 0, seat };
    const award: DealAction = { type: "award", seats: [from], seat };
    const into: DealAction = { type: "collect", seats: [from] };
    const right = ending(until(s, (h) => h.step === "sweep"));
    for (const way of [[push, award], [award, push], [into, push], [push, into, push]]) {
      const end = way.reduce(does, s);
      expect(end.step).toBe("sweep");
      expect(ending(end)).toEqual(right);
    }
    expect(perform(s, { ...award, seat: from }).mistake).toBe("notWinner");
  });
});

describe("the showdown with the bets still out", () => {
  const river = (h: DealState) => h.step === "collect" && mayShow(h);

  it("one winner: the pot and the losers' bets go to them in any order", () => {
    const s = showAll(find("showdown", river));
    const seat = takesAll(s)!;
    const losers = owing(s);
    expect(losers.length).toBeGreaterThan(0);
    expect(losers).not.toContain(seat);
    expect(s.front[seat]).toBeGreaterThan(0);
    const right = ending(until(find("showdown", river), (h) => h.step === "sweep"));
    const push: DealAction = { type: "push", pot: 0, seat };
    const award: DealAction = { type: "award", seats: losers, seat };
    for (const way of [[push, award], [award, push], [{ type: "collect", seats: losers } as const, push]]) {
      const end = way.reduce(does, s);
      expect(end.step).toBe("sweep");
      expect(ending(end)).toEqual(right);
    }
    expect(perform(s, { type: "push", pot: 0, seat: losers[0] })).toEqual({ state: s, mistake: "notWinner" });
    expect(perform(s, { ...award, seat: losers[0] })).toEqual({ state: s, mistake: "notWinner" });
    expect(perform(does(s, award), { type: "sweep", cards: [] }).mistake).toBe("pushFirst");
  });

  it("several winners: the bets have to be in the pot before it is shared", () => {
    const start = find("split", river);
    const s = showAll(start);
    expect([s.step, takesAll(s)]).toEqual(["collect", null]);
    const seat = live(s.table)[0];
    expect(perform(s, { type: "push", pot: 0, seat }).mistake).toBe("collectFirst");
    expect(perform(s, { type: "award", seats: [seat], seat }).mistake).toBe("collectFirst");
    expect(does(s, expectedAction(s)!).step).toBe("split");
    expect(ending(playOut(s))).toEqual(ending(playOut(start)));
  });

  it("Hi/Lo: high and low to different players need the bets in first; one player with both gets everything as it lies", () => {
    const PLO8 = getVariant("plo8");
    const halved = (h: DealState) => river(h) && playOut(h).won.some((w) => w.half === "low");
    const start = find("showdown", halved, PLO8);
    const s = showAll(start);
    expect([s.step, takesAll(s)]).toEqual(["collect", null]);
    expect(perform(s, { type: "halve", pot: 0, shares: [0, 0] }).mistake).toBe("collectFirst");
    expect(does(s, expectedAction(s)!).step).toBe("halve");
    expect(ending(playOut(s))).toEqual(ending(playOut(start)));

    const scooped = find("showdown", (h) => river(h) && playOut(h).won.length === 1 && wins(playOut(h))[0].low !== null, PLO8);
    const all = showAll(scooped);
    expect(takesAll(all)).toBe(playOut(scooped).won[0].seat);
    const end = [{ type: "push", pot: 0, seat: takesAll(all)! } as const, { type: "award", seats: owing(all), seat: takesAll(all)! } as const].reduce(does, all);
    expect(ending(end)).toEqual(ending(until(scooped, (h) => h.step === "sweep")));
  });

  it("the order of showing is still judged, and an uncalled bet goes back first", () => {
    const s = find("showdown", (h) => river(h) && !live(h.table).some((i) => h.table.seats[i].allIn));
    const first = (expectedAction({ ...s, step: "show" }) as { seat: number }).seat;
    const other = live(s.table).find((i) => i !== first)!;
    expect(perform(s, { type: "show", seat: other })).toEqual({ state: s, mistake: "wrongShow" });
    // From the first hand on it is the showdown, and the faces of the cards are fetched.
    expect(does(s, { type: "show", seat: first }).step).toBe("show");
    const back = [...Array(60).keys()].map((n) => until(dealHand(HOLDEM, 6, "sidePot", `back:${n}`), (h) => h.step === "return" && h.board.length === 5)).find((h) => h.step === "return")!;
    const open = (expectedAction({ ...back, step: "show" }) as { seat: number }).seat;
    expect(perform(back, { type: "show", seat: open })).toMatchObject({ mistake: null, skipped: expect.arrayContaining(["return"]) });
  });

  it("bets make room for the shown cards, clear of the button, on both table shapes", () => {
    for (const tall of [true, false])
      for (const game of ["nlhe", "plo6"])
        for (let players = 2; players <= 7; players++)
          for (let button = 0; button < players; button++) {
            const base = dealHand(getVariant(game), players, "showdown", "room");
            const l = tableLayout(players, tall, button);
            // Up to four hands: more hardly ever get to the river.
            const seats = base.table.seats.map((t, i) => ({ ...t, folded: i >= 4 }));
            const s = { ...base, button, table: { ...base.table, seats }, shown: seats.map((t) => !t.folded) };
            for (const i of live(s.table)) {
              const p = betPlace(l, s, i);
              expect(distance(p, l.pots[0])).toBeGreaterThan(CHIP.r * 2);
              if (i === button) expect(distance(p, l.seats[i])).toBeGreaterThan(CHIP.r);
              for (const j of live(s.table))
                for (let k = 0; k < s.spec.holeCards; k++) {
                  const c = handSpot(l, j, k, { cards: s.spec.holeCards, shown: readSpot(l, s, j), folded: false });
                  expect(Math.abs(p.x - c.x) > CARD.w / 2 + 0.5 || Math.abs(p.z - c.z) > CARD.h / 2 + 0.5, `${game} ${players} ${button} ${i} ${tall}`).toBe(true);
                }
            }
          }
  });

  it("is noted as the showdown and the pot", () => {
    let s = find("showdown", river);
    const notes = [];
    for (let a: DealAction | null = { type: "show", seat: (expectedAction({ ...s, step: "show" }) as { seat: number }).seat }; a && s.step !== "sweep"; a = expectedAction(s)) {
      const r = perform(s, a);
      notes.push(noteOf(s, a, r.mistake));
      s = r.state;
    }
    expect(report(notes).map((x) => x.stage)).toEqual(["showdown", "pot"]);
  });
});

describe("whatever order is allowed", () => {
  for (const game of ["nlhe", "plo", "plo6", "plo8", "bigo"])
    it(`${game}: every hand ends with the same chips, and the right move is always open`, () => {
      const seen = { early: 0, award: 0, open: 0 };
      for (const kind of SCENARIOS)
        for (let players = 2; players <= 6; players += 2)
          for (let n = 0; n < (game === "nlhe" ? 12 : game === "bigo" ? 6 : 3); n++) {
            const start = dealHand(getVariant(game), players, kind, `order:${n}`);
            const right = playOut(start);
            const rng = createRng(`order:${kind}:${players}:${n}`);
            let s = start;
            for (let k = 0, a = expectedAction(s); a; a = expectedAction(s), k++) {
              expect(k).toBeLessThan(400);
              const open = [a, ...choices(s).map((c) => c.action)].filter((c) => {
                const r = perform(s, c);
                return !r.mistake && r.state !== s;
              });
              const pick = open[randomInt(rng, open.length)];
              if (pick.type === "push" && s.step !== "push") seen.early++;
              if (pick.type === "award") seen.award++;
              if (pick.type === "show" && s.step === "collect") seen.open++;
              s = does(s, pick);
              expect(chips(s)).toBe(chips(start));
              expect(Math.min(...s.stacks, ...s.front, ...s.pots)).toBeGreaterThanOrEqual(0);
            }
            expect({ ...ending(s), won: null }).toEqual({ ...ending(right), won: null });
            const sorted = (h: DealState) => wins(h).map((w) => JSON.stringify(w)).sort();
            expect(sorted(s)).toEqual(sorted(right));
          }
      for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
    });
});
