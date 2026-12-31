import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { announced } from "./announce";
import { betLayer, layChips, widthOf } from "./betLay";
import { chipsOf, sum } from "./chipWork";
import { expectedAction, perform, type DealState } from "./deal";
import { betPlace } from "./handSpots";
import { CHIP, outness, studLayout, tableLayout } from "./layout";
import { dealHand } from "./scenario";
import { isStud } from "./stud";

const AT = { x: 3, z: -4 };
const WAYS = [false, true].flatMap((cut) => [0, 0.5, 1].map((far) => ({ cut, far })));

/** Every bet that is called out in some hands of a game. */
function asked(game: string, players: number): DealState[] {
  return Array.from({ length: 12 }, (_, d) => d).flatMap((d) => {
    const out: DealState[] = [];
    let s: DealState = { ...dealHand(getVariant(game), players, d % 2 ? "sidePot" : "showdown", d.toString(36).repeat(8)), real: true };
    for (let a = expectedAction(s); a; a = expectedAction(s)) {
      s = perform(s, a).state;
      if (s.step === "announce") out.push(s);
    }
    return out;
  });
}

describe("a bet laid out to be read", () => {
  it("is worth the same however it lies, in the players' four kinds", () => {
    for (const amount of [100, 500, 1700, 4400, 12200, 31900])
      for (const allIn of [false, true]) {
        const stacks = chipsOf(amount, allIn);
        expect(sum(stacks)).toBe(amount);
        expect(stacks.every((s) => s.value <= 5000)).toBe(true);
        for (const lay of WAYS) expect(layChips(stacks, lay, AT).map((row) => row.length)).toEqual(stacks.map((s) => s.count));
      }
  });

  it("is cut into piles of one kind, five high at most, side by side", () => {
    const piles = new Map<number, Set<number>>();
    const stacks = chipsOf(15900, true);
    layChips(stacks, { cut: true, far: 0 }, AT).forEach((row, i) => row.forEach((c) => piles.set(c.x, (piles.get(c.x) ?? new Set()).add(i))));
    expect([...piles.values()].every((kinds) => kinds.size === 1)).toBe(true);
    expect(piles.size).toBe(stacks.reduce((n, s) => n + Math.ceil(s.count / 5), 0));
    const xs = [...piles.keys()].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(2 * CHIP.r);
  });

  it("shows an edge of every chip once it is spread, around where it lay", () => {
    for (const amount of [900, 4400, 15900])
      for (const cut of [false, true]) {
        const stacks = chipsOf(amount, true);
        const xs = layChips(stacks, { cut, far: 1 }, AT).flat().map((c) => c.x);
        for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(0.69);
        expect((xs[0] + xs[xs.length - 1]) / 2).toBeCloseTo(AT.x);
        expect(xs[xs.length - 1] - xs[0]).toBeCloseTo(widthOf(stacks, { cut, far: 1 }));
      }
  });

  it.each([["nlhe", 6], ["nlhe", 8], ["plo", 8], ["plo8", 6], ["27sd", 6]] as const)("finds open cloth for it, off the other bets and on the table: %s, %i players", (game, players) => {
    const states = asked(game, players);
    expect(states.length).toBeGreaterThan(5);
    for (const s of states)
      for (const tall of [false, true]) {
        const l = isStud(s.spec) ? studLayout(s.players, tall) : tableLayout(s.players, tall, s.button, s.draw ? 0 : 1);
        const layer = betLayer(l, s);
        expect(layer.middle({ cut: false, far: 0 })).toEqual(betPlace(l, s, announced(s).seat));
        for (const lay of [{ cut: true, far: 0 }, { cut: false, far: 1 }, { cut: true, far: 1 }]) {
          const chips = layer.chips(lay).flat();
          const others = s.front.flatMap((n, i) => (n > 0 && i !== layer.seat ? [betPlace(l, s, i)] : []));
          for (const c of chips) {
            expect(outness(l, c)).toBeLessThan(0.95);
            for (const o of others) expect(Math.hypot(c.x - o.x, c.z - o.z)).toBeGreaterThan(2 * CHIP.r - 0.3);
          }
        }
      }
  });
});
