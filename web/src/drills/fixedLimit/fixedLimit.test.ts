import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { firstToAct, studDirection } from "@/poker/stud";
import { answerFor, fixedLimitDrill, fixedLimitPoints, generateFixedLimit, roundsOf, type FLQuestion } from "./fixedLimit";

const SCALE = Number(process.env.ORACLE_SCALE ?? 1);
const LIMIT_GAMES = ["lhe", "stud", "stud8", "razz", "27td", "badugi"];

/** Replays the round from scratch and works the answer out the long way. */
function oracle(q: FLQuestion): number | "cap" {
  const big = q.family === "stud" ? q.round >= 2 : q.rounds <= 2 ? q.round >= 1 : q.round >= 2;
  const unit = big ? q.stakes.big : q.stakes.small;
  let bet = 0;
  let count = 0;
  for (const a of q.actions) {
    if (a.kind === "post" && a.to === q.stakes.small) {
      bet = a.to;
      count = 1;
    } else if (a.kind === "bringIn") bet = a.to;
    else if (a.kind === "complete") {
      bet = q.stakes.small;
      count = 1;
    } else if (a.kind === "bet" || a.kind === "raise") {
      bet += unit;
      count++;
      expect(a.to).toBe(bet);
    }
  }
  if (count >= 5) return "cap";
  if (q.family === "stud" && q.round === 0 && count === 0) return q.stakes.small;
  return bet + unit;
}

describe("limit bet-size drill", () => {
  it("runs on every fixed-limit game (3+ players)", () => {
    for (const id of LIMIT_GAMES) {
      const spec = getVariant(id);
      expect(fixedLimitDrill.supports(spec), id).toBe(true);
      expect(fixedLimitDrill.playerRange(spec)[0]).toBe(3);
    }
    expect(fixedLimitDrill.supports(getVariant("nlhe"))).toBe(false);
    expect(roundsOf(getVariant("stud"))).toBe(5);
    expect(roundsOf(getVariant("27td"))).toBe(4);
  });

  it("reads the rules: units, the blind as a bet, the bring-in not a bet, five bets cap", () => {
    // Preflop 100/200: BB is bet 1, a raise makes it 200.
    expect(answerFor("board", 0, 100, 1, 100, 100)).toEqual({ ask: "raise", answer: 200 });
    // Turn: first bet is the big bet.
    expect(answerFor("board", 2, 200, 0, 0, 100)).toEqual({ ask: "bet", answer: 200 });
    // Stud 3rd street after a 50 bring-in: complete to the small bet.
    expect(answerFor("stud", 0, 200, 0, 50, 200)).toEqual({ ask: "complete", answer: 200 });
    // Complete 200 + four raises = 1,000: capped.
    expect(answerFor("stud", 0, 200, 4, 800, 200)).toEqual({ ask: "raise", answer: 1000 });
    expect(answerFor("stud", 0, 200, 5, 1000, 200)).toEqual({ ask: "raise", answer: "cap" });
    expect(APT_HOUSE_RULES.limitCap).toBe(5);
  });

  it(`matches a replay of every round (${1000 * SCALE} rounds), with caps and every round of each game`, () => {
    const rng = createRng("fl-oracle");
    let caps = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 1000 * SCALE; i++) {
      const spec = getVariant(LIMIT_GAMES[i % LIMIT_GAMES.length]);
      const q = generateFixedLimit(spec, rng, { players: 3 + (i % 6) });
      expect(q.answer, JSON.stringify(q.actions)).toBe(oracle(q));
      if (q.answer === "cap") {
        caps++;
        // Heads-up is left out: three or more players are still in at the cap.
        const folded = new Set(q.actions.filter((a) => a.kind === "fold").map((a) => a.seat));
        expect(q.players - folded.size).toBeGreaterThanOrEqual(3);
      }
      seen.add(`${spec.id}:${q.round}`);
      // The target is in the hand and acts in turn.
      expect(q.actions.some((a) => a.seat === q.target && a.kind === "fold")).toBe(false);
    }
    expect(caps / (1000 * SCALE)).toBeGreaterThan(0.2);
    expect(seen.has("stud:0") && seen.has("stud:4") && seen.has("lhe:3") && seen.has("27td:3")).toBe(true);
  });

  it("one point for the exact total or for calling the cap", () => {
    const q = generateFixedLimit(getVariant("lhe"), createRng("pts"), { players: 4 });
    expect(fixedLimitPoints(q, { value: q.answer })).toBe(1);
    expect(fixedLimitPoints(q, { value: null })).toBe(0);
    expect(fixedLimitPoints(q, { value: q.answer === "cap" ? 0 : "cap" })).toBe(0);
  });

  it("stud: the face-up cards are dealt, and the seat they point to acts first", () => {
    for (const id of ["stud", "stud8", "razz"]) {
      const spec = getVariant(id);
      const dir = studDirection(spec.low !== null, spec.high !== null);
      for (let i = 0; i < 300 * SCALE; i++) {
        const players = 3 + (i % 6);
        const q = generateFixedLimit(spec, createRng(`${id}-up-${i}`), { players });
        const up = q.up!;
        expect(up).toHaveLength(players);
        for (const cards of up) expect(cards).toHaveLength(Math.min(q.round + 1, 4));
        expect(new Set(up.flat()).size).toBe(up.flat().length);
        const first = firstToAct(up, dir).seat;
        expect(q.order[0]).toBe(first);
        // 3rd street: the seat that brings in is the one the door cards name.
        if (q.round === 0) expect(q.actions[0]).toMatchObject({ seat: first, kind: "bringIn" });
        else expect(q.actions[0]?.seat ?? q.target).toBe(first);
      }
    }
  });

  it("board and draw games deal no face-up cards", () => {
    for (const id of ["lhe", "27td", "badugi"]) expect(generateFixedLimit(getVariant(id), createRng("no-up"), { players: 4 }).up).toBeUndefined();
  });
});
