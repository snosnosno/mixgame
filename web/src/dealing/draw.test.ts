import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { createRng } from "@/poker/core/rng";
import { live } from "./betting";
import { boardCards } from "./boards";
import { choices } from "./choices";
import { expectedAction, onTable, perform, startDeal, withPrep, type DealAction, type DealState } from "./deal";
import { missing, muckCards, need } from "./draw";
import { keep } from "./drawPlayers";
import { byHand, noteOf, report } from "./report";
import { dealHand, kindOf, playOut, SCENARIOS } from "./scenario";
import { halfName } from "./cut";
import { BUTTON_R, buttonSpot, CARD, looseSpot, tableLayout } from "./layout";
import { distance } from "./pitch";
import { PREP, riffled } from "./shuffle";
import { wins } from "./winners";

const GAMES = ["27td", "27sd", "badugi", "badeucey", "badacey"] as const;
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
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
/** The first of these hands with a step that is looked for. */
function find(game: (typeof GAMES)[number], players: number, ok: (x: { s: DealState; a: DealAction }) => boolean): { s: DealState; steps: { s: DealState; a: DealAction }[] } {
  for (let i = 0; i < 60; i++) {
    const steps = walk(dealHand(getVariant(game), players, "showdown", `find${i}`));
    const at = steps.find(ok);
    if (at) return { s: at.s, steps };
  }
  throw new Error("No such hand");
}

describe.each(GAMES)("%s on the dealing table", (game) => {
  const spec = getVariant(game);
  it.each(SCENARIOS)("deals a %s hand to the end for 2 to 6 players, and no chip or card gets lost", (kind) => {
    for (const players of [2, 3, 4, 5, 6]) {
      const start = dealHand(spec, players, kind, `s${players}`);
      const total = sum(start.stacks) + sum(start.front);
      const deck = [...start.stub].sort().join();
      for (const { s, a } of walk(withPrep(start))) {
        expect(sum(s.stacks) + sum(s.front) + sum(s.pots)).toBe(total);
        expect([...s.stub, ...onTable(s), ...s.swept].sort().join()).toBe(deck);
        if (["count", "change", "halve", "split"].includes(a.type)) continue;
        // The keyboard offers the right move once, and every other pick is a mistake, a harmless tap or free in its order.
        const list = choices(s);
        expect(list.filter((c) => JSON.stringify(c.action) === JSON.stringify(a))).toHaveLength(1);
        expect(new Set(list.map((c) => `${c.key}:${c.n}:${c.pot}`)).size).toBe(list.length);
        if (["draw", "discard", "burn", "cards", "tap"].includes(s.step)) for (const c of list) if (c.action.type !== "tap" && JSON.stringify(c.action) !== JSON.stringify(a)) expect(perform(s, c.action).mistake).not.toBeNull();
      }
      const end = playOut(start);
      expect(kindOf(end)).toBe(kind === "sidePot" && players === 2 ? "allIn" : kind);
      expect(sum(end.stacks)).toBe(total);
      expect(wins(end).every((w) => live(end.table).length === 1 || w.hand || w.low)).toBe(true);
    }
  });

  it("everybody left has a full hand at the showdown, and hands are only shown after the last draw", () => {
    for (const kind of ["showdown", "allIn"] as const) {
      const { s } = walk(dealHand(spec, 4, kind, "full")).find((x) => x.a.type === "show")!;
      expect(s.draw!.round).toBe(spec.draws);
      for (const i of live(s.table)) expect(s.hands[i]).toHaveLength(spec.holeCards);
    }
  });

  it("has no board", () => expect(boardCards(dealHand(spec, 3, "showdown", "noboard"))).toEqual([]));
});

describe("a draw", () => {
  it("asks from the left of the button, mucks what is thrown in, burns one and fills one player after the other", () => {
    const { s, steps } = find("27td", 4, ({ s }) => s.step === "cards" && s.draw!.asked.filter((n) => (n ?? 0) > 1).length > 1);
    const order = (seat: number) => (seat - s.button - 1 + s.players) % s.players;
    const mine = steps.filter((x) => x.s.draw!.round === s.draw!.round && x.s.step !== "bet");
    const asked = mine.flatMap(({ s, a }) => (s.step === "draw" && a.type === "point" ? [order(a.seat)] : []));
    expect(asked).toEqual([...asked].sort());
    const burned = mine.findIndex(({ a }) => a.type === "card" && a.to === "burn");
    expect(mine.findLastIndex(({ s }) => s.step === "discard")).toBeLessThan(burned);
    const dealt = mine.slice(burned + 1).flatMap(({ a }) => (a.type === "card" && typeof a.to === "number" ? [a.to] : []));
    expect(dealt.map(order)).toEqual(dealt.map(order).sort());
    expect(dealt).toHaveLength(need(s));
  });

  it("says what is wrong: the wrong player, cards still in front, dealing before everybody was asked", () => {
    const { s } = find("27td", 4, ({ s }) => s.step === "draw" && live(s.table).length > 2);
    const other = live(s.table).find((i) => i !== s.turn)!;
    expect(perform(s, { type: "point", seat: other }).mistake).toBe("wrongDraw");
    expect(perform(s, { type: "card", to: "burn" }).mistake).toBe("drawFirst");
    const thrown = find("27td", 4, ({ s }) => s.step === "discard").s;
    expect(perform(thrown, { type: "point", seat: thrown.turn! }).mistake).toBe("discardFirst");
    expect(perform(thrown, { type: "card", to: "burn" }).mistake).toBe("discardFirst");
    expect(perform(thrown, { type: "muck", seat: (thrown.turn! + 1) % 4 }).mistake).toBe("stillIn");
    // What the player keeps is still in play.
    expect(perform(thrown, { type: "muck", seat: thrown.turn!, hand: true }).mistake).toBe("stillIn");
    const dealing = find("27td", 4, ({ s }) => s.step === "cards" && live(s.table).length > 2).s;
    const next = expectedAction(dealing) as { to: number };
    expect(perform(dealing, { type: "card", to: live(dealing.table).find((i) => i !== next.to)! }).mistake).toBe("wrongDrawSeat");
  });

  it("burns nothing when everybody stands pat", () => {
    const { s, steps } = find("badugi", 2, ({ s }) => s.step === "bet" && s.draw!.round > 0 && need(s) === 0);
    expect(steps.some((x) => x.s.draw!.round === s.draw!.round && ["burn", "cards"].includes(x.s.step))).toBe(false);
  });

  it("goes on without betting when all are in, and nobody shows before the end", () => {
    const steps = walk(dealHand(getVariant("27td"), 2, "allIn", "in"));
    const closed = steps.findIndex(({ s }) => s.step === "draw" && s.table.seats.some((t) => t.allIn));
    if (closed < 0) return;
    expect(steps.slice(closed).filter(({ s }) => s.step === "tap" || s.step === "bet")).toEqual([]);
  });
});

describe("too few cards for a draw", () => {
  const short = find("badeucey", 6, ({ a }) => a.type === "scoop");

  it("has to be seen by the dealer: a burn is one card too many", () => {
    expect(short.s.stub.length).toBeLessThan(need(short.s) + 1);
    expect(missing(short.s)).toBe("burns");
    expect(perform(short.s, { type: "card", to: "burn" }).mistake).toBe("shortFirst");
    expect(perform(short.s, { type: "scoop", from: "muck" }).mistake).toBe("burnsFirst");
    const enough = find("badeucey", 6, ({ s }) => s.step === "burn" && missing(s) === null && s.burns.length > 0).s;
    expect(perform(enough, { type: "scoop", from: "burns" }).mistake).toBe("enoughCards");
  });

  it("takes the burns first and the muck only when it must; this draw's cards stay out", () => {
    const { s, steps } = find("badeucey", 6, ({ a }) => a.type === "scoop" && a.from === "muck");
    expect(s.burns).toEqual([]);
    const back = muckCards(s);
    const after = perform(s, { type: "scoop", from: "muck" }).state;
    expect(after.stub).toHaveLength(s.stub.length + back.length);
    expect(s.draw!.out.length).toBeGreaterThan(0);
    expect(s.draw!.out.filter((c) => after.stub.includes(c))).toEqual([]);
    // The deck is riffled and cut again, then the draw goes on with a burn.
    expect([after.prep, after.step]).toEqual([PREP.indexOf("riffle"), "riffle"]);
    expect(perform(after, { type: "card", to: "burn" }).mistake).toBe("shuffleFirst");
    const on = perform(after, { type: "prep", move: "skip" }).state;
    expect([on.step, expectedAction(on)]).toEqual(["burn", { type: "card", to: "burn" }]);
    expect(steps.at(-1)!.a.type).toBe("button");
  });
});

describe("at the table", () => {
  it("a short deck is riffled whole, also with an odd number of cards", () => {
    for (const n of [2, 7, 12, 15]) {
      const deck = Array.from({ length: n }, (_, i) => i);
      expect([...riffled(deck)].sort((a, b) => a - b)).toEqual(deck);
    }
  });

  it("thrown in cards lie on the cloth, off the muck, the pot and the button", () => {
    for (const tall of [true, false])
      for (let players = 2; players <= 6; players++)
        for (let button = 0; button < players; button++) {
          const l = tableLayout(players, tall, button, 0);
          l.seats.forEach((_, seat) => {
            const at = [0, 1, 2, 3, 4].map((k) => looseSpot(l, seat, k));
            const name = `${tall ? "tall" : "wide"} ${players} ${button} ${seat}`;
            for (const p of at) {
              expect(Math.hypot(p.x / l.rx, p.z / l.rz), name).toBeLessThan(0.9);
              expect(distance(p, l.muck), name).toBeGreaterThan(9);
              expect(distance(p, l.pots[0]), name).toBeGreaterThan(7);
            }
            if (seat === button) expect(distance(at[1], buttonSpot(l, seat)), name).toBeGreaterThan(BUTTON_R + CARD.w / 2);
          });
        }
  });

  it("names the halves of the split games", () => {
    expect((["badeucey", "badacey", "plo8"] as const).map((id) => (["high", "low"] as const).map((h) => halfName(getVariant(id), h)))).toEqual([["deal27", "dealBadugi"], ["dealA5", "dealBadugi"], ["dealHigh", "dealLow"]]);
  });
});

describe("rare hands", () => {
  it("a split is still made when six players change more cards than the deck has", () => {
    for (const seed of ["q127", "q288"]) expect(dealHand(getVariant("badeucey"), 6, "split", seed).players).toBe(6);
  });

  it("the shuffle before the deal keeps its point when only the second one is skipped", () => {
    const by = { stage: "shuffle" } as const;
    const skip = { stage: "shuffle", skipped: true } as const;
    expect(report([by, { stage: "deal" }, skip])[0].skipped).toBe(false);
    expect(report([skip, { stage: "deal" }, by])[0].skipped).toBe(true);
  });
});

describe("the limits", () => {
  it("start with the blinds, the big one a small bet, and double from the second draw on", () => {
    const sizes = new Map<number, Set<number>>();
    for (let i = 0; i < 12; i++) {
      const start = dealHand(getVariant("27td"), 4, "showdown", `unit${i}`);
      expect([...start.front].sort((a, b) => b - a).slice(0, 3)).toEqual([start.stakes!.small, start.stakes!.sb, 0]);
      for (const { s } of walk(start)) if (s.step === "bet") for (const a of s.street) if (a.kind === "bet") sizes.set(s.draw!.round, (sizes.get(s.draw!.round) ?? new Set()).add(a.to! / start.stakes!.small));
    }
    expect([1, 2, 3].map((round) => [...sizes.get(round)!])).toEqual([[1], [2], [2]]);
  });
  it("are for limit games only", () => {
    expect(dealHand(getVariant("27sd"), 3, "showdown", "nl").stakes).toBeNull();
    expect(() => startDeal(getVariant("27td"), 3, createRng("x"))).toThrow();
    expect(() => startDeal(getVariant("27sd"), 7, createRng("x"))).toThrow();
  });
});

describe("what a player keeps", () => {
  const kept = (game: (typeof GAMES)[number], hand: string, left = 2) => keep(getVariant(game), hand.split(" "), left).sort();
  it("stands pat with a good hand and never with a pair, a straight or a flush", () => {
    expect(kept("27td", "2S 3D 4H 5C 7S")).toHaveLength(5);
    expect(kept("27td", "3S 4D 5H 6C 7S")).toEqual(["3S", "4D", "5H", "6C"]);
    expect(kept("27td", "2S 2D 4H 5C 7S")).toHaveLength(4);
    // An ace is high in deuce to seven and low in badacey.
    expect(kept("27td", "AS 2D 3H 4C KS")).toEqual(["2D", "3H", "4C"]);
    expect(kept("badacey", "AS 2D 3H 4C KS")).toEqual(["2D", "3H", "4C", "AS"]);
  });
  it("keeps one card of a suit and a rank in badugi", () => {
    expect(kept("badugi", "AS 2S 3H KD")).toEqual(["3H", "AS"]);
    expect(kept("badugi", "AS 2D 3H 4C", 0)).toHaveLength(4);
  });
});

it("a split pot is cut in the 2-7 or A-5 half and the badugi half, the odd chip to the first", () => {
  let seen = 0;
  for (let i = 0; i < 10; i++) {
    const end = playOut(dealHand(getVariant("badeucey"), 4, "showdown", `half${i}`));
    const won = wins(end);
    if (!won.some((w) => w.half)) continue;
    seen++;
    const of = (half: string) => sum(won.filter((w) => w.half === half && w.pot === 0).map((w) => w.amount));
    expect(of("high") - of("low")).toBeGreaterThanOrEqual(0);
    expect(of("high") - of("low")).toBeLessThanOrEqual(100);
    expect(won.find((w) => w.half === "low")!.low!.cards.length).toBeLessThanOrEqual(4);
    expect(won.find((w) => w.half === "high")!.hand!.cards).toHaveLength(5);
  }
  expect(seen).toBeGreaterThan(0);
});

it("is reported draw by draw; a deck shuffled again counts for the shuffle", () => {
  const steps = walk(withPrep(dealHand(getVariant("27td"), 4, "showdown", "report")));
  const notes = steps.map(({ s, a }) => noteOf(s, a, null));
  expect(report(notes).map((r) => r.stage)).toEqual(["shuffle", "deal", "predraw", "draw1", "draw2", "draw3", "showdown", "pot", "cleanup"]);
  expect(byHand(notes)).toBe(true);
});
