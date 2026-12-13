import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { actionOrder, generateMinRaise, generateNoLimit, generateReopen, isCorrect, noLimitDrill, noLimitPoints, shortAllIns, type NLQuestion } from "./noLimit";

/**
 * Independent re-reading of the action list, written straight from the rule text:
 * TDA 45-A (raise ≥ largest prior full bet/raise) and 49-A (short all-ins reopen only when the
 * player faces at least a full bet/raise in total).
 */
function oracle(q: NLQuestion) {
  let bet = q.street === "preflop" ? q.blinds.big : 0;
  let full = q.blinds.big;
  const lastSeen = new Map<number, number>();
  for (const a of q.actions) {
    if (a.to !== undefined && a.to > bet) {
      const inc = a.to - bet;
      if (inc >= full) full = inc;
      bet = a.to;
    }
    lastSeen.set(a.seat, bet);
  }
  const seen = lastSeen.get(q.target);
  return { minRaiseTo: bet + full, canRaise: seen === undefined || bet - seen >= full };
}

const seeds = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("noLimit drill generation", () => {
  it("is reproducible from the seed", () => {
    expect(generateNoLimit(createRng("x"), 6)).toEqual(generateNoLimit(createRng("x"), 6));
  });

  it("answers agree with an independent reading of the rules", () => {
    for (const players of [2, 3, 6, 9])
      for (const i of seeds(400)) {
        const q = generateNoLimit(createRng(`nl:${players}:${i}`), players);
        const o = oracle(q);
        expect(q.minRaiseTo, JSON.stringify(q)).toBe(o.minRaiseTo);
        expect(q.canRaise, JSON.stringify(q)).toBe(o.canRaise);
      }
  });

  it("minRaise questions go to a player who has not acted, and half test a short all-in", () => {
    let withShort = 0;
    for (const i of seeds(500)) {
      const players = 2 + (i % 8);
      const q = generateMinRaise(createRng(`mr:${i}`), players);
      expect(q.kind).toBe("minRaise");
      expect(q.actions.some((a) => a.seat === q.target)).toBe(false);
      expect(q.canRaise).toBe(true);
      expect(q.actions.length).toBeGreaterThan(0);
      if (shortAllIns(q).length > 0) withShort++;
    }
    expect(withShort).toBeGreaterThan(150);
  });

  it("reopen questions return to the first bettor, with yes and no answers about even", () => {
    let yes = 0;
    for (const i of seeds(600)) {
      const players = 2 + (i % 8);
      const q = generateReopen(createRng(`ro:${i}`), players);
      const order = actionOrder(players, q.street);
      expect(q.target).toBe(order[0]);
      expect(q.actions[0].seat).toBe(order[0]);
      // Every other player acted exactly once before the action returns.
      expect(q.actions.map((a) => a.seat)).toEqual(order);
      expect(q.actions.some((a) => a.kind === "allIn")).toBe(true);
      expect(q.faced).toBeGreaterThan(0);
      if (q.canRaise) yes++;
    }
    expect(yes).toBeGreaterThan(240);
    expect(yes).toBeLessThan(360);
  });

  it("amounts are whole small-blind units", () => {
    for (const i of seeds(300)) {
      const q = (i % 2 ? generateMinRaise : generateReopen)(createRng(`u:${i}`), 6);
      for (const a of q.actions) if (a.to !== undefined) expect(a.to % q.blinds.small).toBe(0);
    }
  });
});

describe("noLimit drill answers", () => {
  const q = generateMinRaise(createRng("a"), 4);
  it("scores the exact minimum only", () => {
    expect(isCorrect(q, { value: q.minRaiseTo })).toBe(true);
    expect(noLimitPoints(q, { value: q.minRaiseTo })).toBe(1);
    expect(noLimitPoints(q, { value: q.minRaiseTo - q.blinds.small })).toBe(0);
    expect(noLimitPoints(q, { value: null })).toBe(0);
  });
  it("supports NL games only", () => {
    expect(noLimitDrill.supports(getVariant("nlhe"))).toBe(true);
    expect(noLimitDrill.supports(getVariant("shortdeck"))).toBe(true);
    expect(noLimitDrill.supports(getVariant("plo"))).toBe(false);
    expect(noLimitDrill.playerRange(getVariant("nlhe"))).toEqual([2, 8]);
    expect(noLimitDrill.generate(getVariant("nlhe"), createRng(1), { players: 3, rules: APT_HOUSE_RULES }).players).toBe(3);
  });
});

describe("actionOrder", () => {
  it("preflop starts left of the big blind, postflop with the small blind", () => {
    expect(actionOrder(6, "preflop")).toEqual([2, 3, 4, 5, 0, 1]);
    expect(actionOrder(6, "postflop")).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it("heads-up: the button (small blind) acts first preflop and last after the flop", () => {
    expect(actionOrder(2, "preflop")).toEqual([0, 1]);
    expect(actionOrder(2, "postflop")).toEqual([1, 0]);
  });
});
