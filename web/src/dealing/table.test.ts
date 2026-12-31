import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { expectedAction, onTable, perform, type DealState } from "./deal";
import { DEALT } from "./games";
import { limitFor } from "./players";
import { rightPots } from "./deal";
import { potWork } from "./potWork";
import { pack, unpack } from "./saved";
import { dealHand, kindOf, nextStacks, paysBigAnte, playOut, SCENARIOS } from "./scenario";
import { potsOf } from "./showdown";
import { asReal, flashesIn, withSurprise } from "./surprise";

const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const chips = (s: DealState) => sum(s.stacks) + sum(s.front) + sum(s.pots) + (s.back?.amount ?? 0);
const NL = DEALT.filter((g) => paysBigAnte(getVariant(g)));

describe("a big blind ante", () => {
  it("is one player's, comes in before the cards, and only then the blinds are out", () => {
    const s = dealHand(getVariant("nlhe"), 6, "showdown", "ante", 2, { bigAnte: true });
    expect([s.step, s.front, s.pots]).toEqual(["ante", [0, 0, 0, 0, 200, 0], []]);
    expect(perform(s, { type: "card", to: 3 }).mistake).toBe("anteFirst");
    expect(expectedAction(s)).toEqual({ type: "collect", seats: [4] });
    const { state } = perform(s, expectedAction(s)!);
    expect([state.step, state.front, state.pots]).toEqual(["deal", [0, 0, 0, 100, 200, 0], [200]]);
    expect(chips(state)).toBe(chips(s) + 0);
    const two = dealHand(getVariant("nlhe"), 2, "showdown", "ante", 0, { bigAnte: true });
    // Heads-up the button has the small blind.
    expect(two.front).toEqual([0, 200]);
  });

  it("belongs to no bet: no side pot comes of it, and it goes with the main pot in every kind of hand", () => {
    expect(NL).toContain("nlhe");
    for (const game of NL)
      for (const kind of SCENARIOS)
        for (let i = 0; i < 3; i++) {
          const start = dealHand(getVariant(game), 5, kind, `dead:${i}`, undefined, { bigAnte: true });
          let s = start;
          for (let a = expectedAction(s); a; a = expectedAction(s)) {
            if (s.step === "pots" && !s.cut) {
              expect(sum(rightPots(s)) + sum(s.pots.slice(0, -1))).toBe(sum(s.pots) + sum(s.front));
              const { base, layers } = potWork(s);
              expect(base + sum(layers[0])).toBe(rightPots(s)[0]);
            }
            const r = perform(s, a);
            expect(r.mistake).toBeNull();
            expect(chips(r.state)).toBe(chips(start));
            s = r.state;
          }
          expect(kindOf(s)).toBe(kind);
          expect(sum(s.won.map((w) => w.amount))).toBe(sum(s.paid) + 200);
          expect(sum(potsOf(s).map((p) => p.amount))).toBe(sum(s.paid) + 200);
        }
  });

  it("stays in the pot after a misdeal", () => {
    const start = dealHand(getVariant("nlhe"), 6, "showdown", "ante:2", 1, { bigAnte: true });
    const x = flashesIn(start)[1][0];
    let s = withSurprise({ ...start, real: true }, x);
    while (s.step !== "riffle") s = perform(s, expectedAction(s)!).state;
    expect([s.pots, s.bigAnte, onTable(s)]).toEqual([[200], false, []]);
    s = perform(s, { type: "prep", move: "skip" }).state;
    expect(s.step).toBe("deal");
    expect(playOut(s).stacks).toEqual(playOut(start).stacks);
  });

  it("is kept with the hand, and a hand of an older app has none", () => {
    const state = asReal(dealHand(getVariant("nlhe"), 6, "showdown", "kept", 1, { bigAnte: true }));
    const text = pack({ game: "nlhe", kind: "any", state, notes: [], ms: 0 });
    expect(unpack(text)).toMatchObject({ state: { bigAnte: true, front: state.front } });
    const old = JSON.parse(pack({ game: "nlhe", kind: "any", state: dealHand(getVariant("nlhe"), 6, "showdown", "kept", 1), notes: [], ms: 0 }));
    delete old.state.bigAnte;
    delete old.state.dead;
    expect(unpack(JSON.stringify(old))).toMatchObject({ state: { bigAnte: false, dead: 0 } });
  });

  it("only in no limit with a full deck", () => {
    for (const g of DEALT) {
      const spec = getVariant(g);
      expect(paysBigAnte(spec)).toBe(spec.betting === "NL" && spec.deck === "standard");
    }
    expect(limitFor(dealHand(getVariant("plo"), 5, "showdown", "pl"), 0)).toBeGreaterThan(0);
  });
});

describe("hand after hand at one table", () => {
  it("the stacks go on, and the hand still ends the wanted way", () => {
    for (const kind of SCENARIOS) {
      let stacks: readonly number[] = Array.from({ length: 6 }, () => 25_000);
      let button = 0;
      for (let i = 0; i < 4; i++) {
        const start = dealHand(getVariant("nlhe"), 6, kind, `on:${kind}:${i}`, button, { bigAnte: true, stacks });
        const before = start.stacks.map((n, j) => n + start.front[j]);
        if (kind === "showdown") expect(before.filter((n, j) => n === stacks[j]).length).toBeGreaterThanOrEqual(5);
        const end = playOut(start);
        expect(kindOf(end)).toBe(kind);
        expect(sum(end.stacks)).toBe(sum(before));
        [stacks, button] = [end.stacks, end.button];
      }
    }
  });

  it("who has less than ten big blinds or too many chips is replaced; an all-in needs two short stacks", () => {
    const next = nextStacks([0, 1900, 2000, 30_000, 100_000, 100_100], "showdown", createRng("next"));
    expect(next.slice(2, 5)).toEqual([2000, 30_000, 100_000]);
    for (const i of [0, 1, 5]) expect(next[i]).toBeGreaterThanOrEqual(20_000);
    const short = nextStacks([50_000, 40_000, 30_000, 30_000], "sidePot", createRng("short"));
    expect(short.filter((n) => n <= 7500 && n >= 2000)).toHaveLength(2);
    expect(short.every((n) => n % 100 === 0)).toBe(true);
  });
});
