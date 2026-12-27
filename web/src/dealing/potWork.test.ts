import { describe, expect, it } from "vitest";
import { expectedAction, perform, type DealAction, type DealState } from "./deal";
import { betChips, chipsIn, moveChips, potWork, wrongPots, type BetChip } from "./potWork";
import { dealHand } from "./scenario";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0);
/** Every state where the pots have to be made, over many hands. */
const all: DealState[] = [];
let sideHands = 0;
for (let players = 3; players <= 8; players++)
  for (let n = 0; n < 6; n++) {
    let s = dealHand(HOLDEM, players, "sidePot", `pots:${players}:${n}`);
    let seen = false;
    for (let a = expectedAction(s); a; a = expectedAction(s)) {
      if (s.step === "pots") {
        all.push(s);
        seen = true;
      }
      s = perform(s, a).state;
    }
    sideHands += Number(seen);
  }
const right = (s: DealState) => (expectedAction(s) as DealAction & { type: "pots" }).amounts;

describe("making the pots", () => {
  it("every side pot hand asks for it, and no other hand does", () => {
    expect(sideHands).toBe(36);
    for (const kind of ["showdown", "allFold", "allIn", "split"] as const)
      for (let n = 0; n < 4; n++) {
        let s = dealHand(HOLDEM, 6, kind, `none:${n}`);
        for (let a = expectedAction(s); a; a = expectedAction(s)) {
          if (kind !== "allFold") expect(s.step).not.toBe("pots");
          s = perform(s, a).state;
        }
      }
  });

  it("the chips lie together until the right amounts are given; anything else changes nothing", () => {
    for (const s of all) {
      const amounts = right(s);
      expect(amounts.length).toBeGreaterThan(1);
      expect(sum(amounts)).toBe(s.pots.at(-1));
      expect(s.front.every((f) => f === 0)).toBe(true);
      expect(perform(s, { type: "pots", amounts: [amounts[0] + 100, amounts[1] - 100, ...amounts.slice(2)] })).toEqual({ state: s, mistake: "wrongPots" });
      expect(perform(s, { type: "pots", amounts: [sum(amounts)] }).mistake).toBe("wrongPots");
      expect(perform(s, { type: "card", to: "burn" }).mistake).toBe("potsFirst");
      expect(perform(s, { type: "point", seat: 0 }).mistake).toBe("potsFirst");
      const next = perform(s, { type: "pots", amounts }).state;
      expect(next.pots).toEqual([...s.pots.slice(0, -1), ...amounts]);
      expect(next.step).not.toBe("pots");
    }
  });

  it("shows what each player bet on this round, folded chips too, and what was in the pot before", () => {
    expect(all.some((s) => potWork(s).bets.some((b) => b.folded))).toBe(true);
    expect(all.some((s) => potWork(s).base > 0)).toBe(true);
    for (const s of all) {
      const { base, bets } = potWork(s);
      expect(base).toBeGreaterThanOrEqual(0);
      expect(base + sum(bets.map((b) => b.amount))).toBe(s.pots.at(-1));
    }
  });

  it("the chips of every bet can make every pot exactly", () => {
    for (const s of all) {
      const { base, bets, layers } = potWork(s);
      let chips = betChips(bets, layers);
      for (const b of bets) expect(sum(chips.filter((c) => c.seat === b.seat).map((c) => c.value))).toBe(b.amount);
      layers.forEach((parts, k) =>
        parts.forEach((amount, seat) => {
          let left = amount;
          for (const value of [500_000, 100_000, 25_000, 5000, 1000, 500, 100]) {
            const n = Math.min(Math.floor(left / value), chips.filter((c) => c.seat === seat && c.pot === null && c.value === value).length);
            chips = moveChips(chips, { seat }, value, n, k);
            left -= n * value;
          }
          expect(left).toBe(0);
        }),
      );
      expect(chips.every((c) => c.pot !== null)).toBe(true);
      expect(layers.map((_, k) => chipsIn(chips, k) + (k === 0 ? base : 0))).toEqual(right(s));
    }
  });
});

describe("moving chips", () => {
  const chips: BetChip[] = [0, 0, 1].map((seat) => ({ seat, value: 100, pot: null }));

  it("go from a bet to a pot, and the last ones moved come back first", () => {
    const one = moveChips(moveChips(chips, { seat: 1 }, 100, 1, 0), { seat: 0 }, 100, 1, 0);
    expect(chipsIn(one, 0)).toBe(200);
    const back = moveChips(one, { pot: 0 }, 100, 1, null);
    expect(back.filter((c) => c.pot === 0).map((c) => c.seat)).toEqual([1]);
    expect(moveChips(chips, { seat: 0 }, 100, 9, 1).filter((c) => c.pot === 1)).toHaveLength(2);
    expect(chips.every((c) => c.pot === null)).toBe(true);
  });

  it("names the pots that are wrong", () => {
    expect(wrongPots([300, 200, 100], [300, 100, 200])).toEqual([1, 2]);
    expect(wrongPots([300], [300])).toEqual([]);
  });
});
