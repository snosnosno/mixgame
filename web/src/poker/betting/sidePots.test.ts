import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { buildPots, type Contribution } from "./sidePots";

const live = (...amounts: number[]): Contribution[] => amounts.map((amount) => ({ amount }));
const summary = (cs: Contribution[]) => {
  const r = buildPots(cs);
  return { pots: r.pots.map((p) => [p.amount, p.eligible]), returned: r.returned };
};

describe("buildPots (06-house-rules §1)", () => {
  it("everyone in for the same amount: one pot, nothing returned", () => {
    expect(summary(live(500, 500, 500))).toEqual({ pots: [[1500, [0, 1, 2]]], returned: null });
  });

  it("one short all-in: main pot for all, side pot for the rest", () => {
    // Seat 0 all in for 300; seats 1 and 2 put in 1,000.
    expect(summary(live(300, 1000, 1000))).toEqual({
      pots: [
        [900, [0, 1, 2]],
        [1400, [1, 2]],
      ],
      returned: null,
    });
  });

  it("three all-ins at different levels and a covering caller", () => {
    // 100, 250, 600 all in; seat 3 covers with 600 called.
    const r = buildPots(live(100, 250, 600, 600));
    expect(r.pots.map((p) => [p.amount, p.eligible, p.from, p.level])).toEqual([
      [400, [0, 1, 2, 3], 0, 100],
      [450, [1, 2, 3], 100, 250],
      [700, [2, 3], 250, 600],
    ]);
    expect(r.returned).toBeNull();
    expect(r.total).toBe(1550);
  });

  it("four all-ins and an uncalled excess", () => {
    // 200, 500, 900, 1,400 all in; seat 4 bet 3,000, only 1,400 of it called → 1,600 back.
    const r = buildPots(live(200, 500, 900, 1400, 3000));
    expect(r.returned).toEqual({ seat: 4, amount: 1600 });
    expect(r.pots.map((p) => [p.amount, p.eligible])).toEqual([
      [1000, [0, 1, 2, 3, 4]],
      [1200, [1, 2, 3, 4]],
      [1200, [2, 3, 4]],
      [1000, [3, 4]],
    ]);
    expect(r.pots.reduce((s, p) => s + p.amount, 0) + 1600).toBe(r.total);
  });

  it("heads-up uncalled bet: the bettor gets the excess back", () => {
    // Seat 1 bets 5,000 into seat 0's all-in for 2,000.
    expect(summary(live(2000, 5000))).toEqual({ pots: [[4000, [0, 1]]], returned: { seat: 1, amount: 3000 } });
  });

  it("folded money stays in the layers it reached, folded players are never eligible", () => {
    // SB folded 100, BB folded 400; seat 2 all in 300, seats 3 and 4 put in 1,000.
    const r = buildPots([{ amount: 100, folded: true }, { amount: 400, folded: true }, ...live(300, 1000, 1000)]);
    expect(r.pots.map((p) => [p.amount, p.eligible])).toEqual([
      [1300, [2, 3, 4]], // 300 × 4 (BB, 2, 3, 4) + SB's 100
      [1500, [3, 4]], // 700 × 2 + BB's 100
    ]);
    expect(r.pots[0].full).toEqual([1, 2, 3, 4]);
    expect(r.pots[0].partial).toEqual([{ seat: 0, amount: 100 }]);
    expect(r.pots[1].partial).toEqual([{ seat: 1, amount: 100 }]);
  });

  it("a folded player who out-bet the all-in still feeds the side pot", () => {
    // Seat 0 all in 400; seat 1 raised to 1,500 and folded to seat 2's shove for 4,000 → 2,500 back.
    const r = buildPots([{ amount: 400 }, { amount: 1500, folded: true }, { amount: 4000 }]);
    expect(r.returned).toEqual({ seat: 2, amount: 2500 });
    expect(r.pots.map((p) => [p.amount, p.eligible])).toEqual([
      [1200, [0, 2]],
      [2200, [2]],
    ]);
  });

  it("two all-ins at the same level share one pot level", () => {
    expect(summary(live(300, 300, 800, 800))).toEqual({
      pots: [
        [1200, [0, 1, 2, 3]],
        [1000, [2, 3]],
      ],
      returned: null,
    });
  });

  it("rejects negative or fractional amounts", () => {
    expect(() => buildPots(live(-1, 5))).toThrow();
    expect(() => buildPots(live(1.5, 5))).toThrow();
  });

  const arb = fc.array(fc.record({ amount: fc.integer({ min: 0, max: 50 }).map((n) => n * 100), folded: fc.boolean() }), { minLength: 2, maxLength: 9 });

  it("property: pots + returned = everything put in", () => {
    fc.assert(
      fc.property(arb, (cs) => {
        const r = buildPots(cs);
        expect(r.pots.reduce((s, p) => s + p.amount, 0) + (r.returned?.amount ?? 0)).toBe(cs.reduce((s, c) => s + c.amount, 0));
      }),
    );
  });

  it("property: eligible players are still in and reached the pot's level; sets shrink pot by pot", () => {
    fc.assert(
      fc.property(arb, (cs) => {
        const r = buildPots(cs);
        const back = (i: number) => (r.returned?.seat === i ? r.returned.amount : 0);
        let prev: number[] | null = null;
        for (const p of r.pots) {
          for (const e of p.eligible) {
            expect(cs[e].folded).toBe(false);
            expect(cs[e].amount - back(e)).toBeGreaterThanOrEqual(p.level);
          }
          if (prev) expect(p.eligible.every((e) => prev!.includes(e))).toBe(true);
          if (prev) expect(p.eligible.length).toBeLessThan(prev.length);
          prev = p.eligible;
          expect(p.amount).toBeGreaterThan(0);
        }
        // Every live contributor is eligible for the main pot.
        const liveIn = cs.flatMap((c, i) => (!c.folded && c.amount - back(i) > 0 ? [i] : []));
        if (liveIn.length) expect(r.pots[0].eligible).toEqual(liveIn);
      }),
    );
  });

  it("property: the uncalled excess goes back only to a lone top contributor, never more than they put in", () => {
    fc.assert(
      fc.property(arb, (cs) => {
        const r = buildPots(cs);
        const top = Math.max(...cs.map((c) => c.amount));
        const tops = cs.filter((c) => c.amount === top).length;
        if (tops > 1 || top === 0) expect(r.returned).toBeNull();
        else {
          expect(r.returned).not.toBeNull();
          expect(cs[r.returned!.seat].amount).toBe(top);
          const second = Math.max(...cs.filter((_, i) => i !== r.returned!.seat).map((c) => c.amount));
          expect(r.returned!.amount).toBe(top - second);
        }
      }),
    );
  });

  it("property: a player can win at most what they matched from each opponent", () => {
    fc.assert(
      fc.property(arb, (cs) => {
        const r = buildPots(cs);
        const back = (i: number) => (r.returned?.seat === i ? r.returned.amount : 0);
        // Dead money above every live player cannot happen at a real table (see buildPots step 4).
        const topLive = Math.max(0, ...cs.map((c, i) => (c.folded ? 0 : c.amount - back(i))));
        fc.pre(cs.every((c, i) => c.amount - back(i) <= topLive));
        cs.forEach((c, i) => {
          if (c.folded) return;
          const mine = c.amount - back(i);
          const winnable = r.pots.filter((p) => p.eligible.includes(i)).reduce((s, p) => s + p.amount, 0);
          const cap = cs.reduce((s, o, j) => s + Math.min(o.amount - back(j), mine), 0);
          expect(winnable).toBe(cap);
        });
      }),
    );
  });
});
