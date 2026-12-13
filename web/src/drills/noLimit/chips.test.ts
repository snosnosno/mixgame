import { describe, expect, it } from "vitest";
import { canRaise, startTable, act } from "@/poker/betting/noLimit";
import { createRng } from "@/poker/core/rng";
import { CHIP_LEVELS, chipsInPlay, generateChips, smallestChip } from "./chips";
import { generateNoLimit, isCorrect, type NLQuestion } from "./noLimit";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const many = (n: number) => Array.from({ length: n }, (_, i) => generateChips(createRng(`chips:${i}`), 2 + (i % 8)));

/** The flowchart, read straight from the action list and the chips (not from the engine's ruling). */
function flowchart(q: NLQuestion): number {
  let bet = q.street === "preflop" ? q.blinds.big : 0;
  let full = q.blinds.big;
  for (const a of q.actions)
    if (a.to !== undefined && a.to > bet) {
      full = Math.max(full, a.to - bet);
      bet = a.to;
    }
  const { prior, pulled, added } = q.chips!;
  const total = sum(prior) - sum(pulled) + sum(added);
  const fifty = () => (total >= bet + full / 2 ? Math.max(total, bet + full) : bet);
  if (sum(prior) >= bet) return fifty();
  if (pulled.length > 0 && pulled.length < prior.length) return fifty();
  if (added.length === 1) return bet;
  if (total - Math.min(...added) < bet) return bet;
  return fifty();
}

describe("chip questions", () => {
  const qs = many(4000);

  it("the answer follows the flowchart", () => {
    for (const q of qs) {
      expect(q.chips!.ruling.to, JSON.stringify(q)).toBe(flowchart(q));
      expect(isCorrect(q, { value: flowchart(q) })).toBe(true);
      expect(isCorrect(q, { value: null })).toBe(false);
    }
  });

  it("the target has chips out, faces a full raise and may raise", () => {
    for (const q of qs) {
      const t = q.actions.reduce(act, startTable(q.players, q.blinds, q.street));
      const seat = t.seats[q.target];
      expect(seat.committed).toBeGreaterThan(0);
      expect(seat.committed).toBeLessThan(t.round.currentBet);
      expect(canRaise(t, q.target)).toBe(true);
      // The chips out are the bet, or one bigger chip that has not been changed yet.
      const { prior } = q.chips!;
      if (sum(prior) !== seat.committed) expect(prior.length === 1 && prior[0] > seat.committed && prior[0] >= t.round.currentBet).toBe(true);
    }
  });

  it("every chip is in play at the blinds and the new chips reach the call", () => {
    for (const q of qs) {
      const { prior, pulled, added, ruling } = q.chips!;
      const allowed = chipsInPlay(q.blinds, q.currentBet);
      for (const c of [...prior, ...added]) expect(allowed, JSON.stringify(q)).toContain(c);
      for (const a of q.actions) if (a.to) expect(a.to % smallestChip(q.blinds)).toBe(0);
      expect(added.length).toBeLessThanOrEqual(6);
      expect(prior.length).toBeLessThanOrEqual(6);
      expect(pulled.length).toBeLessThanOrEqual(prior.length);
      expect(ruling.total).toBeGreaterThanOrEqual(q.currentBet);
    }
  });

  it("offers the call and two different raises, the answer among them", () => {
    for (const q of qs) {
      const { options, ruling } = q.chips!;
      expect(options).toHaveLength(3);
      expect(options[0]).toBe(q.currentBet);
      expect(options[0] < options[1] && options[1] < options[2]).toBe(true);
      expect(options).toContain(ruling.to);
    }
  });

  it("the place of an option gives nothing away", () => {
    const raises = qs.filter((q) => q.chips!.ruling.action === "raise");
    const middle = raises.filter((q) => q.chips!.options[1] === q.chips!.ruling.to).length / raises.length;
    expect(middle).toBeGreaterThan(0.4);
    expect(middle).toBeLessThan(0.6);
    // Nor does the larger raise being the chips as they lie or the minimum: it is so as often for calls as for raises.
    const topIsPlain = (xs: NLQuestion[]) => xs.filter((q) => q.chips!.options[2] === Math.max(q.minRaiseTo, q.chips!.ruling.total)).length / xs.length;
    expect(topIsPlain(raises)).toBeCloseTo(topIsPlain(qs.filter((q) => q.chips!.ruling.action === "call")), 0.5);
  });

  it("never puts back a kind of chip just pulled back", () => {
    for (const q of qs) expect(q.chips!.added.some((c) => q.chips!.pulled.includes(c)), JSON.stringify(q.chips)).toBe(false);
  });

  it("mixes calls and raises, reasons, ways to handle the chips, levels and streets", () => {
    const share = (f: (q: NLQuestion) => boolean) => qs.filter(f).length / qs.length;
    expect(share((q) => q.chips!.ruling.action === "raise")).toBeCloseTo(0.5, 1);
    for (const reason of ["overchip", "needed", "half"]) expect(share((q) => q.chips!.ruling.reason === reason)).toBeGreaterThan(0.1);
    for (const handling of ["left", "all", "part"]) expect(share((q) => q.chips!.ruling.handling === handling)).toBeGreaterThan(0.1);
    expect(share((q) => q.chips!.ruling.covers)).toBeGreaterThan(0.08);
    for (const l of CHIP_LEVELS) expect(share((q) => q.blinds.big === l.big && q.blinds.small === l.small), `${l.small}/${l.big}`).toBeGreaterThan(0.02);
    for (const s of ["preflop", "postflop"]) expect(share((q) => q.street === s)).toBeGreaterThan(0.2);
    expect(new Set(qs.map((q) => JSON.stringify([q.actions, q.chips]))).size).toBeGreaterThan(3900);
  });

  it("is a third of the drill", () => {
    const n = Array.from({ length: 900 }, (_, i) => generateNoLimit(createRng(`mix:${i}`), 6)).filter((q) => q.kind === "chips").length;
    expect(n).toBeGreaterThan(240);
    expect(n).toBeLessThan(360);
  });
});
