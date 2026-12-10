import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { cardValue, upCards } from "@/poker/stud";
import { bringInDrill, bringInPoints, dealStreet, generateBringIn, upCount, type BringInQuestion } from "./bringIn";

const SCALE = Number(process.env.ORACLE_SCALE ?? 1);

/** An independent reading of the APT text, card by card. */
function oracle(q: BringInQuestion): number {
  const live = q.up.flatMap((c, seat) => (c ? [{ seat, c }] : []));
  const low = q.dir === "low";
  const rank = (code: string) => {
    const r = "23456789TJQKA".indexOf(code[0] === "1" ? "T" : code[0]);
    return low && r === 12 ? -1 : r;
  };
  if (q.street === 3) {
    // Stud: lowest door card, lower suit on a tie. Razz: highest door card (A low), higher suit.
    const v = (x: (typeof live)[number]) => cardValue(x.c[0], low);
    return (low ? live.sort((a, b) => v(b) - v(a)) : live.sort((a, b) => v(a) - v(b)))[0].seat;
  }
  // Rank each face-up hand by a string: group size, then ranks; compare as tuples.
  const tuple = (c: string[]) => {
    const m = new Map<number, number>();
    c.forEach((x) => m.set(rank(x), (m.get(rank(x)) ?? 0) + 1));
    const g = [...m].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const shape = g.map(([, n]) => n).join("");
    const kind = ["1111", "111", "11", "1"].includes(shape) ? 0 : shape.startsWith("4") ? 4 : shape.startsWith("3") ? 3 : shape.startsWith("22") ? 2 : 1;
    return [kind, ...g.map(([r]) => r)];
  };
  const cmp = (a: number[], b: number[]) => a.map((x, i) => x - b[i]).find((d) => d !== 0) ?? 0;
  const sign = low ? -1 : 1;
  const best = live.reduce((b, x) => (sign * cmp(tuple(x.c), tuple(b.c)) > 0 ? x : b));
  const tied = live.filter((x) => cmp(tuple(x.c), tuple(best.c)) === 0);
  const tieKey = (c: string[]) => (low ? -Math.min(...c.map((x) => cardValue(x, true))) : Math.max(...c.map((x) => cardValue(x))));
  return tied.sort((a, b) => tieKey(b.c) - tieKey(a.c))[0].seat;
}

describe("bring-in drill", () => {
  it("is offered for stud games, 2–7 players (the stud table)", () => {
    for (const id of ["stud", "stud8", "razz"]) {
      const spec = getVariant(id);
      expect(bringInDrill.supports(spec)).toBe(true);
      expect(bringInDrill.playerRange(spec)).toEqual([2, 7]);
    }
    expect(bringInDrill.supports(getVariant("plo"))).toBe(false);
  });

  it("deals the right number of face-up cards, no card twice, at least two seats live", () => {
    const rng = createRng("deal");
    for (const id of ["stud", "stud8", "razz"]) {
      for (let i = 0; i < 200; i++) {
        const q = generateBringIn(getVariant(id), rng, { players: 2 + (i % 7) });
        const live = q.up.filter((c) => c);
        expect(live.length).toBeGreaterThanOrEqual(2);
        for (const c of live) expect(c).toHaveLength(upCount(q.street));
        const all = live.flat();
        expect(new Set(all).size).toBe(all.length);
        if (q.street === 3) expect(live).toHaveLength(q.up.length);
      }
    }
  });

  it("razz plays low; stud and Stud8 play high", () => {
    const rng = createRng("dir");
    expect(dealStreet(getVariant("razz"), rng, 4, 4).dir).toBe("low");
    expect(dealStreet(getVariant("stud8"), rng, 4, 4).dir).toBe("high");
    expect(dealStreet(getVariant("stud"), rng, 4, 4).dir).toBe("high");
  });

  it("a good share of questions (aim 40%; rare ties on late streets can miss) need the suits", () => {
    const rng = createRng("ties");
    const qs = Array.from({ length: 600 }, (_, i) => generateBringIn(getVariant("stud"), rng, { players: 2 + (i % 7) }));
    const ties = qs.filter((q) => q.result.tied.length > 1).length / qs.length;
    expect(ties).toBeGreaterThan(0.3);
    expect(new Set(qs.map((q) => q.street)).size).toBe(5);
  });

  it(`matches an independent reading of the APT rules (${1500 * SCALE} streets)`, () => {
    const rng = createRng("oracle");
    for (let i = 0; i < 1500 * SCALE; i++) {
      const spec = getVariant(["stud", "stud8", "razz"][i % 3]);
      const q = generateBringIn(spec, rng, { players: 2 + (i % 7) });
      expect(q.result.seat, JSON.stringify(q.up)).toBe(oracle(q));
    }
  });

  it("one point for the right seat", () => {
    const q = dealStreet(getVariant("stud"), createRng("p"), 3, 3);
    expect(bringInPoints(q, { pick: q.result.seat })).toBe(1);
    expect(bringInPoints(q, { pick: (q.result.seat + 1) % 3 })).toBe(0);
    expect(bringInPoints(q, { pick: null })).toBe(0);
    expect(upCards(["a", "b", "c"])).toEqual(["c"]);
  });
});
