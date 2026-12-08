import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { actionOrder } from "../noLimit/noLimit";
import { act, actAll, canRaise, startTable } from "@/poker/betting/noLimit";
import { generatePotLimit, potLimitDrill, potLimitPoints, startPotLimit, type PLQuestion } from "./potLimit";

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
        if (a.kind === "raise" || a.kind === "bet" || a.kind === "allIn") {
          const bet = Math.max(...c);
          const max = bet + q.deadPot + c.reduce((x, y) => x + y, 0) + (bet - c[a.seat]);
          expect(a.to!).toBeLessThanOrEqual(max);
          c[a.seat] = a.to!;
        } else if (a.kind === "call") c[a.seat] = Math.max(...c);
      }
    }
  });

  it("now and then a seat goes all-in short; it never acts again, and the target may still raise", () => {
    const withShort = questions.filter((q) => q.actions.some((a) => a.kind === "allIn"));
    expect(withShort.length).toBeGreaterThan(questions.length * 0.08);
    const below = withShort.filter((q) => q.actions.some((a) => a.kind === "allIn" && a.effect === "call"));
    const shortRaise = withShort.filter((q) => q.actions.some((a) => a.kind === "allIn" && a.effect === "short"));
    expect(below.length).toBeGreaterThan(20);
    expect(shortRaise.length).toBeGreaterThan(20);
    for (const q of withShort) {
      const t = actAll(startTable(q.players, q.blinds, q.street), q.actions);
      const k = q.actions.findIndex((a) => a.kind === "allIn");
      const seat = q.actions[k].seat;
      // All-in: no more actions, nothing behind, never the seat that says POT!.
      expect(q.actions.slice(k + 1).some((a) => a.seat === seat)).toBe(false);
      expect(q.behind[seat]).toBe(0);
      expect(q.target).not.toBe(seat);
      expect(q.actions[k].effect).not.toBe("full");
      // The engine lets the target raise: the betting is open to them (TDA 49-A).
      expect(canRaise(t, q.target)).toBe(true);
      expect(() => act(t, { seat: q.target, kind: q.allIn ? "allIn" : "raise", to: q.answer })).not.toThrow();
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

  it("after the flop some seats folded earlier: they never act and are never asked", () => {
    const post = questions.filter((q) => q.street === "postflop");
    expect(post.filter((q) => (q.out ?? []).length > 0).length).toBeGreaterThan(post.length * 0.3);
    for (const q of questions) {
      const out = new Set(q.out ?? []);
      if (q.street === "preflop") expect(out.size).toBe(0);
      expect(q.players - out.size).toBeGreaterThanOrEqual(2);
      expect(q.actions.some((a) => out.has(a.seat))).toBe(false);
      expect(out.has(q.target)).toBe(false);
      for (const k of out) expect(q.behind[k]).toBe(0);
    }
  });

  it("mixes preflop and postflop, short stacks and every table size", () => {
    expect(questions.filter((q) => q.street === "postflop").length).toBeGreaterThan(400);
    expect(questions.filter((q) => q.allIn).length).toBeGreaterThan(100);
    expect(questions.filter((q) => q.deadPot > 0).every((q) => q.street === "postflop")).toBe(true);
  });

  it("a blind level picked on the start screen holds for every question; unset = random levels", () => {
    const spec = getVariant("plo");
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const q = potLimitDrill.generate(spec, createRng(`bb:${i}`), { players: 6, rules: APT_HOUSE_RULES, bigBlind: 1000 });
      expect(q.blinds).toEqual({ small: 500, big: 1000 });
      seen.add(potLimitDrill.generate(spec, createRng(`bb:${i}`), { players: 6, rules: APT_HOUSE_RULES }).blinds.big);
    }
    expect(seen.size).toBeGreaterThan(3);
    expect(potLimitDrill.blindLevels?.map((b) => b.big)).toEqual([200, 400, 1000, 2000, 5000]);
  });

  it("scores exact answers only", () => {
    const q = questions[0];
    expect(potLimitPoints(q, { value: q.answer })).toBe(1);
    expect(potLimitPoints(q, { value: q.answer + q.blinds.small })).toBe(0);
    expect(potLimitPoints(q, { value: null })).toBe(0);
  });
});

describe("POT! drill questions: one betting round, as in the original app", () => {
  it("preflop or postflop at random; the board (flop, turn or river) only after the flop, dealt after the betting", () => {
    const qs = Array.from({ length: 300 }, (_, i) => potLimitDrill.generate(getVariant("plo"), createRng(`round:${i}`), { players: 2 + (i % 7), rules: APT_HOUSE_RULES }));
    qs.forEach((q, i) => {
      const { board, ...rest } = q;
      expect(rest).toEqual(generatePotLimit(createRng(`round:${i}`), 2 + (i % 7)));
      if (q.street === "preflop") expect(board).toBeUndefined();
      else expect([3, 4, 5]).toContain(board!.length);
    });
    expect(qs.filter((q) => q.street === "preflop").length).toBeGreaterThan(100);
    expect(qs.filter((q) => q.street === "postflop").length).toBeGreaterThan(80);
  });

  it("scores one point for the exact total", () => {
    const q = questions[0];
    expect(startPotLimit()).toEqual({ value: null });
    expect(potLimitPoints(q, { value: q.answer })).toBe(1);
    expect(potLimitPoints(q, { value: q.answer + q.blinds.small })).toBe(0);
    expect(potLimitPoints(q, { value: null })).toBe(0);
  });
});
