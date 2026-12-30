import { describe, expect, it } from "vitest";
import { boardCards } from "./boards";
import { getVariant } from "@/poker/variants/registry";
import { createRng } from "@/poker/core/rng";
import { live } from "./betting";
import { choices } from "./choices";
import { expectedAction, perform, startDeal, withPrep, type DealAction, type DealState } from "./deal";
import { report, noteOf } from "./report";
import { dealHand, kindOf, playOut, SCENARIOS } from "./scenario";
import { faceUp, showing, STRUCTURES, studRound } from "./stud";
import { wins } from "./winners";

const GAMES = ["stud", "stud8", "razz"] as const;
/** Every state of the hand with the right move from it. */
function walk(start: DealState): { s: DealState; a: DealAction }[] {
  const seen = [];
  let s = start;
  for (let a = expectedAction(s); a; a = expectedAction(s)) {
    seen.push({ s, a });
    s = perform(s, a).state;
  }
  return seen;
}
const hand = (deck: string, stacks = [50_000, 50_000, 50_000], game: (typeof GAMES)[number] = "stud") => {
  const cards = deck.split(" ");
  return startDeal(getVariant(game), stacks.length, createRng("t"), { stakes: STRUCTURES[0], stacks, deck: [...cards, ...startDeal(getVariant("nlhe"), 2, createRng("r")).stub.filter((c) => !cards.includes(c))] });
};
const until = (s: DealState, stop: (s: DealState) => boolean): DealState => walk(s).find((x) => stop(x.s))!.s;
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);

describe.each(GAMES)("%s on the dealing table", (game) => {
  it.each(SCENARIOS)("deals a %s hand to the end for 2 to 7 players, and no chip or card gets lost", (kind) => {
    for (const players of [2, 3, 4, 5, 6, 7]) {
      const start = dealHand(getVariant(game), players, kind, `s${players}`);
      const total = sum(start.stacks) + sum(start.front);
      expect(new Set(start.stub).size).toBe(52);
      for (const { s, a } of walk(start)) {
        expect(sum(s.stacks) + sum(s.front) + sum(s.pots)).toBe(total);
        expect([...s.stub, ...s.burns, ...s.hands.flat()]).toHaveLength(52);
        // The keyboard offers the right move; chips are counted and cut on the desk.
        if (!["count", "change", "halve", "split"].includes(a.type)) expect(choices(s).map((c) => c.action)).toContainEqual(a);
      }
      const end = playOut(start);
      expect(kindOf(end)).toBe(kind === "sidePot" && players === 2 ? "allIn" : kind);
      expect(sum(end.stacks)).toBe(total);
      expect(wins(end).every((w) => live(end.table).length === 1 || w.hand || w.low)).toBe(true);
      expect(sum(end.stacks.map((n) => n % 100))).toBe(0);
    }
  });

  it("gives everybody still in seven cards by the river, one burned before each street after the 3rd", () => {
    const end = playOut(dealHand(getVariant(game), 5, "showdown", "seven"));
    expect(end.burns).toHaveLength(4);
    for (const i of live(end.table)) expect(end.hands[i]).toHaveLength(7);
  });
});

describe("a stud hand", () => {
  // Seats 1 to 3 get their door cards K♠, 5♦ and 5♣.
  const deck = "2S 3S 4S 7H 8H 9H KS 5D 5C";

  it("starts with the antes, also after the shuffle", () => {
    const s = hand(deck);
    expect(expectedAction(s)).toEqual({ type: "collect", seats: [0, 1, 2] });
    expect(perform(s, { type: "card", to: 0 })).toMatchObject({ mistake: null, skipped: ["ante"], state: { step: "deal", pots: [300] } });
    expect(perform(s, { type: "card", to: 1 }).mistake).toBe("wrongSeat");
    expect(perform(withPrep(s), { type: "prep", move: "skip" }).state.step).toBe("ante");
    const dealt = perform(s, expectedAction(s)!).state;
    expect([dealt.step, dealt.pots]).toEqual(["deal", [300]]);
    expect(perform(perform(s, { type: "collect", seats: [1] }).state, { type: "card", to: 0 }).state.pots).toEqual([300]);
  });

  it("is brought in by the lowest door card, clubs first; in razz by the highest", () => {
    const s = until(hand(deck), (x) => x.step === "bet");
    expect(s.turn).toBe(2);
    expect(perform(s, { type: "point", seat: 1 }).mistake).toBe("wrongBringIn");
    const { kind, to } = perform(s, { type: "point", seat: 2 }).state.street[0];
    expect([["bringIn", 100], ["complete", 400]]).toContainEqual([kind, to]);
    expect(until(hand(deck, undefined, "razz"), (x) => x.step === "bet").turn).toBe(0);
  });

  it("bets small on the 3rd and 4th street and big from the 5th on", () => {
    const rounds = new Map<number, number>();
    for (let i = 0; i < 12; i++) for (const { s } of walk(dealHand(getVariant("stud"), 4, "showdown", `unit${i}`))) for (const a of s.street) if (a.kind === "bet") rounds.set(studRound(s), a.to! / s.stakes!.small);
    expect([...rounds].every(([round, n]) => n === (round < 2 ? 1 : 2))).toBe(true);
    expect(rounds.size).toBeGreaterThan(2);
  });

  it("passes folded seats over, and says so", () => {
    const steps = walk(dealHand(getVariant("stud"), 5, "showdown", "fold"));
    const at = steps.find(({ s }) => s.step === "cards" && s.table.seats.some((t) => t.folded))!.s;
    const folded = at.table.seats.findIndex((t) => t.folded);
    expect(perform(at, { type: "card", to: folded }).mistake).toBe("foldedSeat");
    expect(perform(at, { type: "card", to: "burn" }).mistake).toBe("alreadyBurned");
    expect(showing(at)[folded]).toBeNull();
  });

  it("shows the 3rd to 6th card and keeps the others down", () => {
    const { s } = walk(dealHand(getVariant("stud"), 4, "showdown", "up")).find((x) => x.a.type === "show")!;
    const seat = live(s.table)[0];
    expect([0, 1, 2, 3, 4, 5, 6].map((k) => faceUp(s, seat, k))).toEqual([false, false, true, true, true, true, false]);
  });

  it("all in: the hands are opened, the 7th card still comes face down and is opened last", () => {
    let seen = 0;
    for (let i = 0; i < 8; i++) {
      const steps = walk(dealHand(getVariant("stud"), 3, "allIn", `late${i}`));
      const first = steps.find((x) => x.a.type === "show")!.s;
      const seat = live(first.table)[0];
      if (first.hands[seat].length === 7) continue;
      seen++;
      const last = steps.find((x) => x.s.laidOpen && x.a.type === "show")!.s;
      expect([5, 6].map((k) => faceUp(last, seat, k))).toEqual([true, false]);
      const push = steps.find((x) => x.a.type === "push" || x.a.type === "split" || x.a.type === "halve")!.s;
      expect(faceUp(push, seat, 6)).toBe(true);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("has no button to move, and is reported street by street", () => {
    const steps = walk(dealHand(getVariant("stud"), 4, "showdown", "report"));
    expect(steps.at(-1)!.a.type).toBe("sweep");
    expect(report(steps.map(({ s, a }) => noteOf(s, a, null))).map((r) => r.stage)).toEqual(["ante", "deal", "street3", "street4", "street5", "street6", "street7", "showdown", "pot", "cleanup"]);
  });
});

it("has no board: no card of the deck is taken for one", () => {
  for (const id of ["stud", "stud8", "razz"] as const)
    for (const players of [2, 7]) {
      const s = dealHand(getVariant(id), players, "showdown", "noboard");
      expect(boardCards(s)).toEqual([]);
      expect(boardCards(s, "board2")).toEqual([]);
    }
});
