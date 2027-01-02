import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { firstToAct, type StudDirection } from "@/poker/stud";
import { VARIANTS } from "@/poker/variants/registry";
import { generateBringIn, type BringInQuestion, type StudStreet } from "./bringIn/bringIn";
import { DRAW_SHORTAGE_ACTIONS, generateDrawShortage, judgeDrawShortage, type DrawShortageQuestion } from "./drawShortage/drawShortage";
import { bringInSlip, orderSlip, shortageSlip } from "./pickSlip";
import { ALL_FACE_UP, firstToShow, generateShowdownOrder, liveSeats, type SOStep } from "./showdownOrder/showdownOrder";

const shortage = (stub: number, burns: number, muck: number, need: number) =>
  ({ stub, burns, muck, need, answer: judgeDrawShortage({ stub, burns, need }) }) as DrawShortageQuestion;

describe("the way to deal that was picked", () => {
  it("says when the burn was left out, and when there are simply too few cards", () => {
    expect(shortageSlip(shortage(3, 1, 18, 3), "normal")).toEqual({ kind: "noBurn", pool: 3 });
    expect(shortageSlip(shortage(2, 1, 18, 3), "normal")).toEqual({ kind: "short", pool: 2 });
    expect(shortageSlip(shortage(2, 1, 18, 3), "burns")).toEqual({ kind: "noBurn", pool: 3 });
    expect(shortageSlip(shortage(1, 1, 18, 3), "burns")).toEqual({ kind: "short", pool: 2 });
  });
  it("says what was already enough when more was scrambled in than needed", () => {
    expect(shortageSlip(shortage(6, 1, 18, 3), "burns")).toEqual({ kind: "early", pool: 6 });
    expect(shortageSlip(shortage(6, 1, 18, 3), "muck")).toEqual({ kind: "early", pool: 6 });
    expect(shortageSlip(shortage(3, 1, 18, 3), "muck")).toEqual({ kind: "early", pool: 4 });
  });
  it("is silent on the right answer", () => expect(shortageSlip(shortage(6, 1, 18, 3), "normal")).toBeNull());
});

const stud = (dir: StudDirection, ...up: (string | null)[]): BringInQuestion => {
  const cards = up.map((u) => u?.split(" ") ?? null);
  const n = cards.find((c) => c)!.length;
  return { variant: dir === "low" ? "razz" : "stud", street: (n + 2) as StudStreet, dir, up: cards, result: firstToAct(cards, dir) };
};

describe("the seat picked to bring in or act first", () => {
  it("3rd street: suit, the ace, and the wrong end", () => {
    expect(bringInSlip(stud("high", "2C", "2D", "KS"), 1)).toBe("suit");
    expect(bringInSlip(stud("high", "2C", "9D", "AS"), 2)).toBe("aceHigh");
    expect(bringInSlip(stud("high", "2C", "9D", "KS"), 2)).toBe("highest");
    expect(bringInSlip(stud("high", "2C", "9D", "KS"), 1)).toBeNull();
    expect(bringInSlip(stud("low", "2C", "9D", "KS"), 0)).toBe("lowest");
    expect(bringInSlip(stud("low", "AC", "9D", "KS"), 0)).toBe("aceLow");
  });
  it("later streets: cards to a flush or straight, a razz pair, and the worst hand", () => {
    expect(bringInSlip(stud("high", "4H 9H KH", "2C 2D 7S"), 0)).toBe("drawing");
    expect(bringInSlip(stud("high", "AC 2D 3S", "4C 4D 7S"), 0)).toBe("drawing");
    expect(bringInSlip(stud("high", "QC KD AS", "4C 4D 7S"), 0)).toBe("drawing");
    expect(bringInSlip(stud("high", "QC AD 2S", "4C 4D 7S"), 0)).toBe("worst");
    expect(bringInSlip(stud("low", "2C 2D", "KC QD"), 0)).toBe("pair");
    expect(bringInSlip(stud("low", "KC 5D", "8C 7D", "QC 2D"), 0)).toBe("razzWorst");
    expect(bringInSlip(stud("low", "KC 5D", "8C 7D", "QC 2D"), 2)).toBeNull();
  });
});

const order = (actions: SOStep[], over: { players?: number; foldedBefore?: boolean[]; allIn?: number; earlier?: number } = {}) => {
  const players = over.players ?? 4;
  const q = {
    variant: "nlhe", family: "board" as const, players, button: players === 2 ? 0 : players - 1, foldedBefore: over.foldedBefore ?? Array(players).fill(false),
    up: null, dir: null, draws: null, actions, allIn: over.allIn ?? null, earlier: over.earlier === undefined ? null : { seat: over.earlier, kind: "bet" as const, to: 300 },
  };
  return { ...q, result: firstToShow(q) };
};
const checks = (...seats: number[]): SOStep[] => seats.map((seat) => ({ seat, kind: "check" }));

describe("the seat picked to show first", () => {
  const raised: SOStep[] = [...checks(0), { seat: 1, kind: "bet", to: 300 }, { seat: 2, kind: "raise", to: 900 }, { seat: 3, kind: "call", to: 900 }, { seat: 0, kind: "call", to: 900 }, { seat: 1, kind: "call", to: 900 }];
  it("after a bet", () => {
    expect(orderSlip(order(raised), 1)).toBe("raised");
    expect(orderSlip(order(raised), 0)).toBe("hadBet");
    expect(orderSlip(order(raised), 3)).toBe("caller");
    expect(orderSlip(order(raised, { earlier: 3 }), 3)).toBe("earlier");
    expect(orderSlip(order(raised), ALL_FACE_UP)).toBe("nobodyAllIn");
    expect(orderSlip(order(raised), 2)).toBeNull();
  });
  it("with no bet", () => {
    expect(orderSlip(order(checks(0, 1, 2, 3)), 3)).toBe("button");
    expect(orderSlip(order(checks(0, 1, 2, 3)), 2)).toBe("farther");
    expect(orderSlip(order(checks(0, 1, 2, 3), { earlier: 2 }), 2)).toBe("earlier");
  });
  it("with a player all-in", () => {
    const side: SOStep[] = [{ seat: 0, kind: "bet", to: 300 }, { seat: 1, kind: "call", to: 300 }];
    const q = order(side, { players: 3, allIn: 2 });
    expect(orderSlip(q, 0)).toBe("allInAggressor");
    expect(orderSlip(q, 1)).toBe("allIn");
  });
});

it("holds on generated questions: silent only on the right answer, except a middling stud hand", () => {
  const rng = createRng("pick-slip");
  for (const spec of VARIANTS) {
    for (let i = 0; i < 60; i++) {
      if (spec.drills.includes("drawShortage")) {
        const q = generateDrawShortage(spec, rng, { players: 6 });
        for (const x of DRAW_SHORTAGE_ACTIONS) expect(shortageSlip(q, x) === null).toBe(x === q.answer);
      }
      if (spec.drills.includes("bringIn")) {
        const q = generateBringIn(spec, rng, { players: 5 });
        expect(bringInSlip(q, q.result.seat)).toBeNull();
        for (const s of q.result.tied) if (s !== q.result.seat) expect(bringInSlip(q, s)).toBe("suit");
      }
      if (spec.drills.includes("showdownOrder")) {
        const q = generateShowdownOrder(spec, rng, { players: Math.min(5, spec.maxPlayers) });
        for (const s of [ALL_FACE_UP, ...liveSeats(q)]) {
          const slip = orderSlip(q, s);
          if (s === q.result.seat) expect(slip).toBeNull();
          else if (q.result.reason !== "bestShowing") expect(slip).not.toBeNull();
        }
      }
    }
  }
});
