import { describe, expect, it } from "vitest";
import { SUITS } from "@/poker/core/cards";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import type { VariantSpec } from "@/poker/variants/spec";
import { boardCards } from "./boards";
import { live } from "./betting";
import { choices } from "./choices";
import { expectedAction, perform, startDeal, type DealAction, type DealState } from "./deal";
import { isDealt } from "./games";
import { guide } from "./guide";
import { BUTTON_R, CARD, CHIP, betSpot, boardSpot, boardTarget, burnSpot, burnTarget, buttonSpot, extraSpot, seatAt, tableLayout } from "./layout";
import { handSpot, readSpot } from "./handSpots";
import { distance } from "./pitch";
import { dealHand, playOut, SCENARIOS } from "./scenario";
import { lowPile, potsOf, secondPile } from "./showdown";
import { wins } from "./winners";

const GAMES = ["nlhedb", "plodb", "plo8db"].map(getVariant);
const [HOLDEM, PLO, PLO8] = GAMES;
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
function shown(spec: VariantSpec, hands: readonly (string | null)[], top: string, bottom: string, paid: readonly number[]): DealState {
  const start = startDeal(spec, hands.length, createRng("double"), { button: 0 });
  const table = { ...start.table, seats: start.table.seats.map((t, i) => ({ ...t, committed: 0, folded: hands[i] === null })) };
  const s: DealState = {
    ...start, table, paid, hands: hands.map((h) => (h ? cards(h) : [])), board: cards(top), board2: cards(bottom),
    front: hands.map(() => 0), pots: [], step: "show", shown: hands.map(() => false),
  };
  let now: DealState = { ...s, pots: potsOf(s).map((p) => p.amount) };
  while (now.step === "show") now = perform(now, expectedAction(now)!).state;
  return now;
}
const right = (s: DealState) => perform(s, expectedAction(s)!).state;
const push = (seat: number, part: object = {}): DealAction => ({ type: "push", pot: 0, seat, ...part });

describe("two boards", () => {
  it("are dealt street by street, the top one first, with one burn before each street", () => {
    for (const spec of GAMES) {
      expect(isDealt(spec.id)).toBe(true);
      const start = dealHand(spec, 4, "showdown", "order");
      const seen = states(start);
      const middle = seen.flatMap((s, i) => {
        const before = seen[i - 1];
        if (!before) return [];
        if (s.burns.length > before.burns.length) return ["burn"];
        return s.board.length > before.board.length ? ["top"] : s.board2.length > before.board2.length ? ["bottom"] : [];
      });
      expect(middle).toEqual(["burn", "top", "top", "top", "bottom", "bottom", "bottom", "burn", "top", "bottom", "burn", "top", "bottom"]);
      const end = seen.at(-1)!;
      expect(seen.find((s) => s.step === "show")!.board).toEqual(boardCards(start));
      expect(seen.find((s) => s.step === "show")!.board2).toEqual(boardCards(start, "board2"));
      expect(end.step).toBe("done");
    }
  });

  it("each flop is turned and spread before the next card", () => {
    const steps = states(dealHand(HOLDEM, 3, "showdown", "flops")).map((s) => s.step).filter((s, i, all) => s !== all[i - 1]);
    const from = steps.indexOf("flop");
    expect(steps.slice(from, from + 6)).toEqual(["flop", "flip", "spread", "flop", "flip", "spread"]);
  });

  it("a card to the other board is a mistake, and both are always on offer", () => {
    for (const s of states(dealHand(HOLDEM, 3, "showdown", "wrong"))) {
      const a = expectedAction(s);
      if (a?.type !== "card" || (a.to !== "board" && a.to !== "board2")) continue;
      const other = a.to === "board" ? "board2" : "board";
      expect(perform(s, { type: "card", to: other })).toEqual({ state: s, mistake: "wrongBoard" });
      expect(choices(s).map((c) => c.action)).toEqual(expect.arrayContaining([a, { type: "card", to: other }]));
    }
  });

  it("a card held in front is slid to the board it was dealt for", () => {
    let s = dealHand(HOLDEM, 3, "showdown", "front");
    while (s.step !== "turn" || s.board.length === 3) s = right(s);
    const place = perform(s, { type: "card", to: "board2", front: true }).state;
    expect([place.step, place.board.length, place.board2.length]).toEqual(["place", 4, 4]);
    expect(right(place).step).not.toBe("turn");
  });

  it("chips are neither made nor lost, and every scenario can be played to the end", () => {
    for (const spec of GAMES)
      for (const kind of SCENARIOS)
        for (let players = 2; players <= Math.min(spec.maxPlayers, 8); players += 3) {
          const start = dealHand(spec, players, kind, `chips${players}`);
          const chips = (s: DealState) => sum(s.stacks) + sum(s.front) + sum(s.paid) - sum(s.won.map((w) => w.amount));
          const seen = states(start);
          const end = seen.at(-1)!;
          expect(end.step).toBe("done");
          expect(new Set(seen.map(chips)).size).toBe(1);
          expect(sum(end.won.map((w) => w.amount))).toBe(sum(end.paid));
          if (live(end.table).length === 1) expect(end.won.every((w) => !w.board)).toBe(true);
        }
  });

  it("a one-board game keeps its results as they were", () => {
    const end = playOut(dealHand(getVariant("nlhe"), 4, "showdown", "one"));
    expect(end.board2).toEqual([]);
    expect(end.won.every((w) => !("board" in w) && !("half" in w))).toBe(true);
    expect(wins(end).every((w) => w.second === null)).toBe(true);
  });
});

const TOP = "Ks 8d 4h 3c 2s";
const BOTTOM = "Qs 9d 7h 5c 2d";

describe("a pot for two boards", () => {
  it("is cut in half for the boards; each part goes to the winner of its own board, in any order", () => {
    const s = shown(HOLDEM, ["Kh Jd", "Qh Jc", "Th 6s"], TOP, BOTTOM, [200, 200, 200]);
    expect(s.step).toBe("halve");
    expect(expectedAction(s)).toEqual({ type: "halve", pot: 0, shares: [300, 300] });
    expect(perform(s, push(0, { board: 1 })).mistake).toBe("halveFirst");
    expect([lowPile(s), secondPile(s)]).toEqual([0, 0]);
    const cut = right(s);
    expect([cut.step, lowPile(cut), secondPile(cut)]).toEqual(["push", 0, 300]);
    expect(perform(cut, push(1, { board: 1 })).mistake).toBe("notBoardWinner");
    for (const order of [[1, 2], [2, 1]] as const) {
      let now = cut;
      for (const board of order) now = perform(now, push(board - 1, { board })).state;
      expect([now.step, now.pots]).toEqual(["sweep", [0]]);
      expect(wins(now).map((w) => [w.seat, w.board, w.amount])).toEqual([[0, 1, 300], [1, 2, 300]]);
      expect(wins(now)[1].hand!.cards).toEqual(expect.arrayContaining(cards("Qh Qs")));
    }
  });

  it("the odd chip goes to the board whose winner sits nearer the left of the button", () => {
    // Seat 1 is next to the button: the bottom board gets it.
    const s = shown(HOLDEM, ["Kh Jd", "Qh Jc", null], TOP, BOTTOM, [300, 300, 100]);
    expect(expectedAction(s)).toEqual({ type: "halve", pot: 0, shares: [300, 400] });
    expect(perform(s, { type: "halve", pot: 0, shares: [400, 300] }).mistake).toBe("wrongOddBoard");
    expect(perform(s, { type: "halve", pot: 0, shares: [300, 300] }).mistake).toBe("wrongSplit");
  });

  it("is pushed whole to a player who wins both, with both hands in the result", () => {
    const s = shown(HOLDEM, ["Kh Qh", "Jh Jc", null], TOP, BOTTOM, [300, 300, 0]);
    expect([s.step, s.payouts.length]).toEqual(["push", 1]);
    const [win] = wins(right(s));
    expect(win).toMatchObject({ seat: 0, amount: 600 });
    expect(win.board).toBeUndefined();
    expect(win.hand!.cards).toEqual(expect.arrayContaining(cards("Kh Ks")));
    expect(win.second!.hand!.cards).toEqual(expect.arrayContaining(cards("Qh Qs")));
  });

  it("a tie on one board is cut among its winners after the boards", () => {
    const s = shown(HOLDEM, ["Kh Jd", "Kd Jc", "Qh 6s"], TOP, BOTTOM, [400, 400, 400]);
    const boards = right(s);
    expect([boards.step, boards.boardOn]).toEqual(["split", 1]);
    expect(expectedAction(boards)).toEqual({ type: "split", pot: 0, board: 1, shares: [300, 300] });
    const cut = right(boards);
    expect([cut.step, cut.boardOn]).toEqual(["push", null]);
    expect(cut.payouts.map((p) => [p.seat, p.board, p.amount])).toEqual([[0, 1, 300], [1, 1, 300], [2, 2, 600]]);
  });

  it("Hi/Lo: the top board is cut in halves and pushed, then the bottom one", () => {
    // Top: three kings and an 8-low; bottom: three queens and a 7-low.
    const s = shown(PLO8, ["Kh Kd Jd Tc", "Ah 2h 9h 9c", "Qh Qc Jc Td"], "Ks 8d 5h 3c Ts", "Qs 7d 6h 4c Td".replace("Td", "9s"), [400, 400, 400]);
    expect(expectedAction(s)).toEqual({ type: "halve", pot: 0, shares: [600, 600] });
    const top = right(s);
    expect([top.step, top.boardOn, secondPile(top)]).toEqual(["halve", 1, 600]);
    expect(expectedAction(top)).toEqual({ type: "halve", pot: 0, shares: [300, 300] });
    const cut = right(top);
    expect([cut.step, lowPile(cut), secondPile(cut)]).toEqual(["push", 300, 600]);
    expect(perform(cut, push(2, { board: 2 })).mistake).toBe("topFirst");
    expect(perform(cut, push(0, { board: 1, half: "low" })).mistake).toBe("notHalfWinner");
    const bottom = right(right(cut));
    expect([bottom.step, bottom.boardOn, lowPile(bottom), secondPile(bottom)]).toEqual(["halve", 2, 0, 0]);
    let now = bottom;
    while (now.step !== "sweep") now = right(now);
    expect(wins(now).map((w) => [w.seat, w.board, w.half, w.amount])).toEqual([[0, 1, "high", 300], [1, 1, "low", 300], [2, 2, "high", 300], [1, 2, "low", 300]]);
  });

  it("the guide points at a pile that is there, for every push", () => {
    for (const spec of GAMES)
      for (let k = 0; k < 12; k++)
        for (const s of states(dealHand(spec, 4, "showdown", `guide${k}`))) {
          if (s.step !== "push") continue;
          const l = tableLayout(4, true, s.button, 2);
          const a = expectedAction(s)! as Extract<DealAction, { type: "push" }>;
          const from = guide(s, l, (place, k) => (place === "burn" ? burnSpot(l, k) : typeof place === "number" ? l.seats[place] : boardSpot(l, k, place)))!.from;
          const pile = from === l.low ? lowPile(s) : from === l.second ? secondPile(s) : s.pots[a.pot] - lowPile(s) - secondPile(s);
          expect(pile).toBeGreaterThan(0);
          expect(choices(s).map((c) => c.action)).toContainEqual(a);
        }
  });
});

describe("a small pot cut many ways", () => {
  it("never leaves a part with no chips in it, and every push is on offer", () => {
    for (const seed of ["z1", "z3", "z5"])
      for (const s of states(dealHand(PLO8, 2, "split", seed))) {
        expect(s.payouts.every((p) => p.amount > 0), seed).toBe(true);
        if (s.step === "push") expect(choices(s).map((c) => c.action)).toContainEqual(expectedAction(s));
      }
  });
});

describe("the table with two boards", () => {
  const every = function* () {
    for (const tall of [true, false])
      for (let players = 2; players <= 8; players++) for (let button = 0; button < players; button++) yield { tall, players, button, l: tableLayout(players, tall, button, 2) };
  };
  const clearOf = (c: { x: number; z: number }, p: { x: number; z: number }) => Math.hypot(Math.max(Math.abs(p.x - c.x) - CARD.w / 2, 0), Math.max(Math.abs(p.z - c.z) - CARD.h / 2, 0));

  it("cards, bets, the button and the piles keep clear of both boards", () => {
    for (const { l, players, button, tall } of every()) {
      const at = `${tall ? "tall" : "wide"} ${players} ${button}`;
      const middle = [...l.board, ...l.board2];
      middle.forEach((a, i) => middle.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= CARD.w || Math.abs(a.z - b.z) >= CARD.h, at).toBe(true)));
      for (const c of middle) {
        for (const p of [l.burn, l.deck, l.muck, ...l.seats]) expect(Math.abs(p.x - c.x) >= CARD.w || Math.abs(p.z - c.z) >= CARD.h, at).toBe(true);
        for (const p of [...l.pots, l.low, l.second]) expect(clearOf(c, p), at).toBeGreaterThan(CHIP.r);
        l.seats.forEach((_, i) => {
          expect(clearOf(c, betSpot(l, i)), `${at} bet ${i}`).toBeGreaterThan(CHIP.r);
          expect(clearOf(c, extraSpot(l, i)), `${at} extra ${i}`).toBeGreaterThan(CHIP.r);
        });
        expect(clearOf(c, buttonSpot(l, button)), `${at} button`).toBeGreaterThan(BUTTON_R);
      }
      l.seats.forEach((p, i) => { for (const q of [p, betSpot(l, i)]) expect(seatAt(l, q), at).toBe(i); });
      const piles = [...l.pots, l.low, l.second];
      piles.forEach((a, i) => piles.slice(i + 1).forEach((b) => expect(distance(a, b), at).toBeGreaterThan(3 * CHIP.r)));
      for (const p of [l.low, l.second]) for (const q of [l.muck, l.deck, l.burn]) expect(distance(p, q), at).toBeGreaterThan(CARD.w);
      for (const out of [0, 3, 4]) {
        const all = [burnTarget(l), boardTarget(l, out), boardTarget(l, out, "board2")];
        for (const t of all) for (const u of all) if (t !== u) expect(distance(t, u), at).toBeGreaterThan(CARD.h);
      }
    }
  });

  it("shown hands can be read above the boards", () => {
    for (const { l, players, button, tall } of every()) {
      if (button > 0) continue;
      const s = dealHand(PLO, players, "showdown", "read");
      const all = { ...s, table: { ...s.table, seats: s.table.seats.map((x) => ({ ...x, folded: false })) } };
      const hands = all.table.seats.flatMap((_, n) => Array.from({ length: 4 }, (_, k) => ({ ...handSpot(l, n, k, { cards: 4, shown: readSpot(l, all, n), folded: false }), n })));
      for (const a of hands) {
        for (const b of hands) if (a.n < b.n) expect(Math.abs(a.x - b.x) >= CARD.w || Math.abs(a.z - b.z) >= CARD.h, `${tall} ${players}`).toBe(true);
        for (const c of [...l.board, ...l.board2]) expect(Math.abs(a.x - c.x) >= CARD.w || Math.abs(a.z - c.z) >= CARD.h, `${tall} ${players}`).toBe(true);
      }
    }
  });
});
