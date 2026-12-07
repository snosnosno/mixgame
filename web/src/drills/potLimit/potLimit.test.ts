import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { actionOrder } from "../noLimit/noLimit";
import { actAll, startTable } from "@/poker/betting/noLimit";
import { currentStage, generatePotHand, generatePotLimit, potLimitDrill, potLimitPoints, potLimitPossible, stagePoints, startPotLimit, type PLQuestion } from "./potLimit";

/** Independent replay: chips in front of each seat, counted straight from the actions. */
function chips(q: PLQuestion): number[] {
  const c = Array(q.players).fill(0);
  if (q.street === "preflop") [c[0], c[1]] = [q.blinds.small, q.blinds.big];
  for (const a of q.actions) {
    if (a.kind === "call") c[a.seat] = Math.max(...c);
    else if (a.to !== undefined) c[a.seat] = a.to;
  }
  return c;
}

/** The 06-house-rules way: call first, then raise by the whole pot. */
function oracle(q: PLQuestion): { potMax: number; answer: number } {
  const c = chips(q);
  const bet = Math.max(...c);
  const call = bet - c[q.target];
  const potAfterCall = q.deadPot + c.reduce((a, b) => a + b, 0) + call;
  const potMax = bet + potAfterCall;
  return { potMax, answer: Math.min(potMax, c[q.target] + q.behind[q.target]) };
}

const questions = Array.from({ length: 1500 }, (_, i) => generatePotLimit(createRng(`pl:${i}`), 2 + (i % 8)));

describe("POT! drill", () => {
  it("is offered for every pot-limit game and nothing else", () => {
    for (const v of VARIANTS) expect(potLimitDrill.supports(v)).toBe(v.betting === "PL" && v.drills.includes("potLimit"));
    expect(potLimitDrill.supports(getVariant("plo"))).toBe(true);
    expect(potLimitDrill.supports(getVariant("nlhe"))).toBe(false);
  });

  it("is reproducible", () => {
    const opts = { players: 6, rules: APT_HOUSE_RULES };
    expect(potLimitDrill.generate(getVariant("plo"), createRng("x"), opts)).toEqual(potLimitDrill.generate(getVariant("plo"), createRng("x"), opts));
  });

  it("every answer matches the call-then-pot count", () => {
    for (const q of questions) {
      const o = oracle(q);
      expect(q.potMax).toBe(o.potMax);
      expect(q.answer).toBe(o.answer);
      expect(q.allIn).toBe(q.answer < q.potMax);
      expect(q.answer).toBeGreaterThan(q.currentBet);
      expect(q.answer % q.blinds.small).toBe(0);
    }
  });

  it("actions follow the order of action and never raise past the pot", () => {
    for (const q of questions) {
      const order = actionOrder(q.players, q.street);
      const c = Array(q.players).fill(0);
      if (q.street === "preflop") [c[0], c[1]] = [q.blinds.small, q.blinds.big];
      let k = 0;
      for (const a of q.actions) {
        while (order[k % order.length] !== a.seat) k++;
        k++;
        if (a.kind === "raise" || a.kind === "bet") {
          const bet = Math.max(...c);
          const max = bet + q.deadPot + c.reduce((x, y) => x + y, 0) + (bet - c[a.seat]);
          expect(a.to!).toBeLessThanOrEqual(max);
          c[a.seat] = a.to!;
        } else if (a.kind === "call") c[a.seat] = Math.max(...c);
      }
    }
  });

  it("re-raise questions: the target already has chips in and faces a raise", () => {
    const re = questions.filter((q) => q.kind === "reraise");
    expect(re.length).toBeGreaterThan(questions.length * 0.35);
    for (const q of re) {
      expect(q.actions.some((a) => a.seat === q.target)).toBe(true);
      expect(q.own).toBeGreaterThan(0);
      expect(q.currentBet).toBeGreaterThan(q.own);
    }
  });

  it("mixes preflop and postflop, short stacks and every table size", () => {
    expect(questions.filter((q) => q.street === "postflop").length).toBeGreaterThan(400);
    expect(questions.filter((q) => q.allIn).length).toBeGreaterThan(100);
    expect(questions.filter((q) => q.deadPot > 0).every((q) => q.street === "postflop")).toBe(true);
  });

  it("scores exact answers only", () => {
    const q = questions[0];
    expect(stagePoints(q, q.answer)).toBe(1);
    expect(stagePoints(q, q.answer + q.blinds.small)).toBe(0);
    expect(stagePoints(q, null)).toBe(0);
  });
});

/** Chips in front of each seat at the end of a street's actions, counted from the actions alone. */
function streetChips(players: number, preflop: boolean, sb: number, bb: number, actions: { seat: number; kind: string; to?: number }[]): number[] {
  const c = Array(players).fill(0);
  if (preflop) [c[0], c[1]] = [sb, bb];
  for (const a of actions) {
    if (a.kind === "call") c[a.seat] = Math.max(...c);
    else if (a.to !== undefined) c[a.seat] = a.to;
  }
  return c;
}

describe("POT! hand: preflop, then the flop of the same hand", () => {
  const hands = Array.from({ length: 600 }, (_, i) => generatePotHand(createRng(`hand:${i}`), 2 + (i % 8)));

  it("each stage is a correct POT! on its own street", () => {
    for (const h of hands) {
      const [pre, flop] = h.stages;
      expect(pre.street).toBe("preflop");
      expect(flop.street).toBe("postflop");
      for (const q of h.stages) {
        const o = oracle(q);
        expect(q.potMax).toBe(o.potMax);
        expect(q.answer).toBe(o.answer);
      }
      expect(pre.allIn).toBe(false);
    }
  });

  it("the flop starts from the preflop pot: the POT!, then calls and folds close the round", () => {
    for (const h of hands) {
      const [pre, flop] = h.stages;
      expect(h.closing[0]).toMatchObject({ seat: pre.target, kind: "raise", to: pre.answer });
      expect(h.closing.slice(1).every((s) => s.kind === "call" || s.kind === "fold")).toBe(true);
      const c = streetChips(h.players, true, h.blinds.small, h.blinds.big, [...pre.actions, ...h.closing]);
      const folded = new Set([...pre.actions, ...h.closing].filter((s) => s.kind === "fold").map((s) => s.seat));
      // Everyone still in has matched the POT!.
      for (let k = 0; k < h.players; k++) if (!folded.has(k)) expect(c[k]).toBe(pre.answer);
      expect(flop.deadPot).toBe(c.reduce((a, b) => a + b, 0));
      expect([...(flop.out ?? [])].sort()).toEqual([...folded].sort());
      expect(h.players - folded.size).toBeGreaterThanOrEqual(2);
      // Nobody who folded preflop acts on the flop.
      for (const a of flop.actions) expect(folded.has(a.seat)).toBe(false);
      expect(folded.has(flop.target)).toBe(false);
      // The engine accepts the whole hand.
      expect(() => actAll(startTable(h.players, h.blinds, "preflop"), [...pre.actions, ...h.closing])).not.toThrow();
    }
  });

  it("stacks carry over: a flop POT! is sometimes all-in for less", () => {
    expect(hands.filter((h) => h.stages[1].allIn).length).toBeGreaterThan(10);
    expect(hands.filter((h) => h.stages[0].kind === "reraise").length).toBeGreaterThan(150);
    expect(hands.filter((h) => h.stages[1].kind === "reraise").length).toBeGreaterThan(150);
  });

  it("scores one point per street and asks the streets in order", () => {
    const h = hands[0];
    let a = startPotLimit();
    expect(currentStage(a)).toBe(0);
    a = { values: [h.stages[0].answer, null] };
    expect(currentStage(a)).toBe(1);
    expect(potLimitPoints(h, a)).toBe(1);
    a = { values: [h.stages[0].answer, h.stages[1].answer + 1] };
    expect(currentStage(a)).toBe(2);
    expect(potLimitPoints(h, a)).toBe(1);
    expect(potLimitPossible(h)).toBe(2);
  });
});
