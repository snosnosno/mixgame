import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { cardValue } from "@/poker/stud";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import {
  buttonSeat,
  firstToShow,
  generateShowdownOrder,
  leftOfButtonOrder,
  liveSeats,
  playFinalRound,
  showdownOrderDrill,
  showdownOrderPoints,
  type ShowdownOrderQuestion,
  type SOStep,
} from "./showdownOrder";

const SCALE = Number(process.env.ORACLE_SCALE ?? 1);

type Table = Pick<ShowdownOrderQuestion, "players" | "button" | "foldedBefore" | "up" | "dir" | "actions">;
const board = (players: number, actions: SOStep[], folded: number[] = []): Table => ({
  players,
  button: buttonSeat(players),
  foldedBefore: Array.from({ length: players }, (_, s) => folded.includes(s)),
  up: null,
  dir: null,
  actions,
});
const check = (seat: number): SOStep => ({ seat, kind: "check" });

describe("firstToShow (06 §1)", () => {
  it("nobody bet on the river: the first player left of the button (seat 0 = SB)", () => {
    expect(firstToShow(board(4, [0, 1, 2, 3].map(check)))).toEqual({ seat: 0, reason: "leftOfButton", tied: [0] });
  });

  it("skips seats that folded earlier, then wraps past the button", () => {
    expect(firstToShow(board(5, [2, 3, 4].map(check), [0, 1])).seat).toBe(2);
    // Only the button and the seat before it are in: the next live seat clockwise from the button's left.
    expect(leftOfButtonOrder(5, 4, (s) => s === 3 || s === 4)).toEqual([3, 4]);
    expect(firstToShow(board(5, [3, 4].map(check), [0, 1, 2])).seat).toBe(3);
  });

  it("heads-up: the button is the small blind, so the big blind shows first when nobody bet", () => {
    expect(buttonSeat(2)).toBe(0);
    expect(firstToShow(board(2, [check(1), check(0)])).seat).toBe(1);
  });

  it("a bet that is called: the bettor shows first, even after earlier checks", () => {
    const t = board(4, [check(0), check(1), { seat: 2, kind: "bet", to: 400 }, { seat: 3, kind: "call", to: 400 }, { seat: 0, kind: "call", to: 400 }, { seat: 1, kind: "fold" }]);
    expect(firstToShow(t)).toEqual({ seat: 2, reason: "lastAggressor", tied: [2] });
  });

  it("bet, raise, call: the raiser shows first, not the bettor", () => {
    const t = board(3, [{ seat: 0, kind: "bet", to: 400 }, { seat: 1, kind: "raise", to: 800 }, { seat: 2, kind: "fold" }, { seat: 0, kind: "call", to: 800 }]);
    expect(firstToShow(t)).toMatchObject({ seat: 1, reason: "lastAggressor" });
    // A re-raise moves it again.
    const r = board(3, [{ seat: 0, kind: "bet", to: 400 }, { seat: 1, kind: "raise", to: 800 }, { seat: 2, kind: "raise", to: 1200 }, { seat: 0, kind: "call", to: 1200 }, { seat: 1, kind: "call", to: 1200 }]);
    expect(firstToShow(r).seat).toBe(2);
  });

  it("stud, nobody bet: the best four cards showing shows first", () => {
    const up = [
      ["KS", "9H", "7D", "2C"],
      ["5S", "5H", "3D", "2D"], // pair of fives
      ["AS", "QH", "JD", "4C"],
    ];
    expect(firstToShow({ players: 3, button: null, foldedBefore: [false, false, false], up, dir: "high", actions: [1, 2, 0].map(check) })).toMatchObject({ seat: 1, reason: "bestShowing", tied: [1] });
  });

  it("stud, nobody bet, same ranks showing: the highest card by suit shows first", () => {
    const up = [["KH", "9H", "7D", "2C"], ["KS", "9C", "7C", "2D"], ["QS", "JH", "4D", "3C"]];
    const r = firstToShow({ players: 3, button: null, foldedBefore: [false, false, false], up, dir: "high", actions: [1, 0, 2].map(check) });
    expect(r).toMatchObject({ seat: 1, reason: "bestShowing", card: "KS" });
    expect(r.tied.sort()).toEqual([0, 1]);
  });

  it("stud: a seat that folded on 7th or before does not count", () => {
    const up = [["AS", "AH", "7D", "2C"], ["KS", "9C", "7C", "2D"], ["QS", "JH", "4D", "3C"]];
    const actions: SOStep[] = [{ seat: 0, kind: "check" }, { seat: 1, kind: "check" }, { seat: 2, kind: "check" }];
    expect(firstToShow({ players: 3, button: null, foldedBefore: [true, false, false], up: [null, up[1], up[2]], dir: "high", actions: actions.slice(1) }).seat).toBe(1);
  });

  it("razz, nobody bet: the lowest hand showing (the seat that acts first on 7th)", () => {
    const up = [["KS", "9H", "7D", "2C"], ["AS", "3H", "4D", "6C"], ["8S", "5H", "4C", "2D"]];
    expect(firstToShow({ players: 3, button: null, foldedBefore: [false, false, false], up, dir: "low", actions: [1, 2, 0].map(check) }).seat).toBe(1);
  });

  it("stud with a bet: the last aggressor, whatever is showing", () => {
    const up = [["AS", "AH", "7D", "2C"], ["KS", "9C", "7C", "2D"]];
    const actions: SOStep[] = [{ seat: 0, kind: "check" }, { seat: 1, kind: "bet", to: 400 }, { seat: 0, kind: "call", to: 400 }];
    expect(firstToShow({ players: 2, button: null, foldedBefore: [false, false], up, dir: "high", actions }).seat).toBe(1);
  });
});

describe("playFinalRound", () => {
  it("never leaves fewer than two players, never folds with nothing to call, and closes the action", () => {
    for (let i = 0; i < 300 * SCALE; i++) {
      const rng = createRng(`round:${i}`);
      const order = [0, 1, 2, 3, 4].slice(0, 2 + (i % 4));
      for (const mode of ["check", "bet", "raise"] as const) {
        const steps = playFinalRound(order, mode, rng, i % 2 === 0);
        const folded = new Set(steps.filter((s) => s.kind === "fold").map((s) => s.seat));
        expect(order.length - folded.size).toBeGreaterThanOrEqual(2);
        let bet = 0;
        const put = new Map<number, number>();
        for (const s of steps) {
          if (s.kind === "check") expect(bet).toBe(0);
          if (s.kind === "fold") expect(bet).toBeGreaterThan(0);
          if (s.kind === "bet") expect(bet).toBe(0);
          if (s.kind === "raise") expect(s.to!).toBeGreaterThan(bet);
          if (s.kind === "call") expect(s.to).toBe(bet);
          if (s.to !== undefined) {
            bet = Math.max(bet, s.to);
            put.set(s.seat, s.to);
          }
        }
        // Everyone still in has matched the last bet.
        for (const seat of order) if (!folded.has(seat) && bet > 0) expect(put.get(seat)).toBe(bet);
        if (mode === "check") expect(steps.every((s) => s.kind === "check")).toBe(true);
        if (mode === "raise") expect(steps.some((s) => s.kind === "raise")).toBe(true);
        if (mode === "bet") expect(steps.some((s) => s.kind === "raise")).toBe(false);
      }
    }
  });
});

/** An independent reading of the rule, from the actions alone. */
function oracle(q: ShowdownOrderQuestion): number {
  if (q.allIn !== null) return -1;
  let last: number | null = null;
  for (const s of q.actions) if (s.kind === "bet" || s.kind === "raise") last = s.seat;
  if (last !== null) return last;
  const live = liveSeats(q);
  if (q.up) {
    const tuple = (c: string[]) => {
      const low = q.dir === "low";
      const r = (x: string) => {
        const k = "23456789TJQKA".indexOf(x.length === 3 ? "T" : x[0]);
        return low && k === 12 ? -1 : k;
      };
      const m = new Map<number, number>();
      c.forEach((x) => m.set(r(x), (m.get(r(x)) ?? 0) + 1));
      const g = [...m].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
      const shape = g.map(([, n]) => n).join("");
      const kind = shape === "1111" ? 0 : shape.startsWith("4") ? 4 : shape.startsWith("3") ? 3 : shape === "22" ? 2 : 1;
      return [kind, ...g.map(([x]) => x)];
    };
    const cmp = (a: number[], b: number[]) => a.map((x, i) => x - b[i]).find((d) => d !== 0) ?? 0;
    const sign = q.dir === "low" ? -1 : 1;
    const best = live.reduce((b, s) => (sign * cmp(tuple(q.up![s]!), tuple(q.up![b]!)) > 0 ? s : b));
    const tied = live.filter((s) => cmp(tuple(q.up![s]!), tuple(q.up![best]!)) === 0);
    const key = (c: string[]) => (q.dir === "low" ? -Math.min(...c.map((x) => cardValue(x, true))) : Math.max(...c.map((x) => cardValue(x))));
    return tied.sort((a, b) => key(q.up![b]!) - key(q.up![a]!))[0];
  }
  for (let k = 1; k <= q.players; k++) {
    const s = (q.button! + k) % q.players;
    if (live.includes(s)) return s;
  }
  throw new Error("no live seat");
}

describe("showdown order drill", () => {
  it("is offered for every game that lists it, 2–8 players", () => {
    for (const spec of VARIANTS) {
      expect(showdownOrderDrill.supports(spec)).toBe(spec.drills.includes("showdownOrder"));
      expect(showdownOrderDrill.playerRange(spec)).toEqual([2, Math.min(spec.maxPlayers, 8)]);
    }
  });

  it("matches an independent reading of the rule on generated questions", () => {
    let ties = 0;
    let aggressor = 0;
    let skipped = 0;
    let allIns = 0;
    let earlier = 0;
    let traps = 0;
    for (const spec of VARIANTS.filter((v) => showdownOrderDrill.supports(v))) {
      for (let i = 0; i < 60 * SCALE; i++) {
        const players = 2 + (i % (Math.min(spec.maxPlayers, 8) - 1));
        const q = generateShowdownOrder(spec, createRng(`so:${spec.id}:${i}`), { players });
        expect(q.result.seat).toBe(oracle(q));
        if (q.allIn === null) expect(liveSeats(q)).toContain(q.result.seat);
        else {
          allIns++;
          expect(liveSeats(q)).toContain(q.allIn);
          expect(q.actions.some((s) => s.seat === q.allIn)).toBe(false);
        }
        if (q.earlier) {
          earlier++;
          expect(q.allIn).toBeNull();
          if (q.result.reason !== "lastAggressor" && q.earlier.seat !== q.result.seat) traps++;
        }
        expect(liveSeats(q).length).toBeGreaterThanOrEqual(2);
        expect(showdownOrderPoints(q, { pick: q.result.seat })).toBe(1);
        if (q.result.tied.length > 1) ties++;
        if (q.result.reason === "lastAggressor") aggressor++;
        if (q.result.reason === "leftOfButton" && q.result.seat !== (q.button! + 1) % q.players) skipped++;
        expect(q.family === "stud").toBe(q.button === null && q.up !== null);
      }
    }
    expect(ties).toBeGreaterThan(0);
    expect(aggressor).toBeGreaterThan(0);
    expect(skipped).toBeGreaterThan(0);
    expect(allIns).toBeGreaterThan(0);
    expect(earlier).toBeGreaterThan(0);
    expect(traps).toBeGreaterThan(0);
  });

  it("an all-in means every hand goes face up, whatever the final round did", () => {
    const t = { ...board(4, [check(1), { seat: 2, kind: "bet", to: 500 }, { seat: 1, kind: "call", to: 500 }] as SOStep[]), allIn: 0 };
    expect(firstToShow(t)).toEqual({ seat: -1, reason: "allIn", tied: [] });
    expect(firstToShow({ ...t, allIn: null }).seat).toBe(2);
  });

  it("stud deals four distinct face-up cards to each seat in, none to seats out", () => {
    const spec = getVariant("stud");
    for (let i = 0; i < 50; i++) {
      const q = generateShowdownOrder(spec, createRng(`stud:${i}`), { players: 6 });
      const cards = q.up!.flatMap((c) => c ?? []);
      expect(new Set(cards).size).toBe(cards.length);
      q.up!.forEach((c, s) => expect(c === null).toBe(q.foldedBefore[s]));
      q.up!.forEach((c) => c && expect(c).toHaveLength(4));
    }
  });

  it("same seed, same question", () => {
    const spec = getVariant("plo");
    expect(generateShowdownOrder(spec, createRng("x:1"), { players: 6 })).toEqual(generateShowdownOrder(spec, createRng("x:1"), { players: 6 }));
  });
});
