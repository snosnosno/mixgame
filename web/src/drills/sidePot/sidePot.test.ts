import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { VARIANTS, getVariant } from "@/poker/variants/registry";
import { generateSidePot, matchRows, seatsWithChips, sidePotDrill, sidePotPoints, sidePotPossible, startSidePot, type SidePotQuestion } from "./sidePot";

const q = (n: number, seed = "sp") => generateSidePot("nlhe", createRng(seed), { players: n });

/** The right answer, written out as rows. */
const perfect = (x: SidePotQuestion) => ({ rows: x.result.pots.map((p) => ({ amount: String(p.amount), eligible: [...p.eligible].reverse() })), submitted: true });

describe("side-pot drill", () => {
  it("supports every variant (family-agnostic) with 3–6 players", () => {
    for (const spec of VARIANTS) {
      expect(sidePotDrill.supports(spec)).toBe(spec.drills.includes("sidePot"));
      const [lo, hi] = sidePotDrill.playerRange(spec);
      expect(lo).toBe(3);
      expect(hi).toBeLessThanOrEqual(6);
    }
  });

  it("is deterministic for a seed", () => {
    const spec = getVariant("razz");
    const a = sidePotDrill.generate(spec, createRng("x:1"), { players: 5, rules: APT_HOUSE_RULES });
    const b = sidePotDrill.generate(spec, createRng("x:1"), { players: 5, rules: APT_HOUSE_RULES });
    expect(a).toEqual(b);
  });

  it("scenes: one or more all-ins, someone covering, every pot has 2+ eligible players, chips add up", () => {
    let uncalled = 0;
    let folded = 0;
    let multi = 0;
    for (let i = 0; i < 400; i++) {
      const n = 3 + (i % 4);
      const x = q(n, `s${i}`);
      expect(x.seats).toHaveLength(n);
      expect(x.seats.some((s) => s.role === "allIn")).toBe(true);
      expect(x.seats.some((s) => s.role === "bet")).toBe(true);
      for (const p of x.result.pots) expect(p.eligible.length).toBeGreaterThanOrEqual(2);
      expect(x.result.pots.length).toBeLessThanOrEqual(5);
      const sum = x.result.pots.reduce((s, p) => s + p.amount, 0) + (x.result.returned?.amount ?? 0);
      expect(sum).toBe(x.seats.reduce((s, p) => s + p.amount, 0));
      x.seats.forEach((s) => expect(s.amount % 100).toBe(0));
      if (x.result.returned) uncalled++;
      if (x.seats.some((s) => s.role === "fold")) folded++;
      if (x.result.pots.length >= 3) multi++;
    }
    // A healthy mix of the cases the drill teaches.
    expect(uncalled).toBeGreaterThan(40);
    expect(folded).toBeGreaterThan(100);
    expect(multi).toBeGreaterThan(80);
  });

  it("scoring: every pot right = full marks, in any order", () => {
    for (let i = 0; i < 50; i++) {
      const x = q(5, `p${i}`);
      const a = perfect(x);
      expect(sidePotPoints(x, a)).toBe(sidePotPossible(x));
      expect(sidePotPoints(x, { ...a, rows: [...a.rows].reverse() })).toBe(sidePotPossible(x));
    }
  });

  it("scoring: a wrong amount or eligible set loses that pot only; extra pots cost a point each", () => {
    const x = generateSidePot("plo", createRng("fixed"), { players: 6 });
    const n = x.result.pots.length;
    const a = perfect(x);
    const wrongAmount = { ...a, rows: a.rows.map((r, i) => (i === 0 ? { ...r, amount: String(Number(r.amount) + 100) } : r)) };
    expect(sidePotPoints(x, wrongAmount)).toBe(n - 1);
    const wrongPlayers = { ...a, rows: a.rows.map((r, i) => (i === 0 ? { ...r, eligible: r.eligible.slice(1) } : r)) };
    expect(sidePotPoints(x, wrongPlayers)).toBe(n - 1);
    const extra = { ...a, rows: [...a.rows, { amount: "500", eligible: [0] }] };
    expect(sidePotPoints(x, extra)).toBe(n - 1);
    // A blank row left at the end does not count as a pot.
    expect(sidePotPoints(x, { ...a, rows: [...a.rows, { amount: "", eligible: [] }] })).toBe(n);
    expect(sidePotPoints(x, startSidePot())).toBe(0);
    // The same right pot entered twice counts once (and the copy is an extra pot).
    const twice = { ...a, rows: [a.rows[0], a.rows[0]] };
    expect(matchRows(x, twice).filter((k) => k !== null)).toHaveLength(1);
  });

  it("the uncalled bet is not a pot: adding it to the top pot makes that pot wrong", () => {
    let seen = 0;
    for (let i = 0; i < 200 && seen < 10; i++) {
      const x = q(4, `u${i}`);
      if (!x.result.returned) continue;
      seen++;
      const a = perfect(x);
      const last = a.rows.length - 1;
      const withExcess = { ...a, rows: a.rows.map((r, k) => (k === last ? { ...r, amount: String(Number(r.amount) + x.result.returned!.amount) } : r)) };
      expect(sidePotPoints(x, withExcess)).toBe(sidePotPossible(x) - 1);
    }
    expect(seen).toBe(10);
  });

  it("the chips left for a pot: seats whose whole stack went into the pots before it have none", () => {
    const seats = [300, 1000, 2500, 200].map((amount) => ({ amount, role: "call" as const }));
    const rows = [
      { amount: "", eligible: [0, 1, 2] },
      { amount: "", eligible: [1, 2] },
      { amount: "", eligible: [] },
    ];
    expect(seatsWithChips({ seats }, rows, 0)).toEqual([true, true, true, true]);
    expect(seatsWithChips({ seats }, rows, 1)).toEqual([false, true, true, false]);
    expect(seatsWithChips({ seats }, rows, 2)).toEqual([false, false, true, false]);
  });
});
