import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { afterAllIn, afterRaise, streetRound } from "@/poker/betting/noLimit";
import { answerNoLimit, explainNoLimit, generateNoLimit, isDone, noLimitDrill, points, startAttempt, type NoLimitQuestion } from "./noLimit";

const many = (players: number, n = 400) => Array.from({ length: n }, (_, i) => generateNoLimit(createRng(`nl:${players}:${i}`), { players }));

/**
 * Independent replay of the actions, written straight from TDA 45-A / 49-A without the engine:
 * the minimum raise is the largest full bet or raise so far (at least the big blind); an all-in
 * re-opens for someone who acted only if what they now face is at least that size.
 */
function replay(q: NoLimitQuestion) {
  let bet = q.street === "preflop" ? q.bigBlind : 0;
  let largestFull = q.bigBlind;
  for (const a of q.actions) {
    if (a.to <= bet) continue;
    const inc = a.to - bet;
    if (inc >= largestFull) largestFull = inc;
    else expect(a.kind).toBe("allIn"); // only an all-in may raise by less than a full raise
    bet = a.to;
  }
  return { bet, minRaise: bet + largestFull, reopened: q.actorActedAt === null || bet - q.actorActedAt >= largestFull };
}

describe("generateNoLimit", () => {
  it("is reproducible from the seed", () => {
    expect(generateNoLimit(createRng("x"), { players: 6 })).toEqual(generateNoLimit(createRng("x"), { players: 6 }));
  });

  it.each([3, 6, 9])("answers agree with an independent replay (%i players)", (players) => {
    for (const q of many(players)) {
      const r = replay(q);
      expect(q.round.currentBet).toBe(r.bet);
      if (q.kind === "minRaise") expect(q.answer).toBe(r.minRaise);
      else expect(q.answer).toBe(r.reopened);
    }
  });

  it("makes well-formed scenarios", () => {
    for (const q of many(6)) {
      expect(q.smallBlind * 2).toBe(q.bigBlind);
      expect(q.actor).toBeGreaterThanOrEqual(0);
      expect(q.actor).toBeLessThan(q.players);
      // Each seat acts at most once, in seat order.
      const seats = q.actions.map((a) => a.seat);
      expect(seats).toEqual([...seats].sort((a, b) => a - b));
      expect(new Set(seats).size).toBe(seats.length);
      if (q.kind === "minRaise") {
        expect(q.actorActedAt).toBeNull();
        expect(seats).not.toContain(q.actor);
        expect(q.actions.some((a) => a.to > a.before)).toBe(true);
      } else {
        expect(q.actorActedAt).not.toBeNull();
        expect(q.actorActedAt!).toBeLessThan(q.round.currentBet);
        // The question is about all-ins that came after the actor.
        const after = q.actions.slice(q.actions.findIndex((a) => a.seat === q.actor) + 1);
        expect(after.some((a) => a.kind === "allIn" && a.to > a.before)).toBe(true);
      }
    }
  });

  it("mixes both kinds and balances re-open answers", () => {
    const qs = many(6, 600);
    const reopen = qs.filter((q) => q.kind === "reopen");
    expect(reopen.length).toBeGreaterThan(200);
    expect(qs.length - reopen.length).toBeGreaterThan(200);
    const yes = reopen.filter((q) => q.answer === true).length;
    expect(yes / reopen.length).toBeGreaterThan(0.35);
    expect(yes / reopen.length).toBeLessThan(0.65);
  });

  it("covers short all-ins, cumulative re-opens and preflop / postflop", () => {
    const qs = many(6, 600);
    expect(qs.some((q) => q.street === "preflop")).toBe(true);
    expect(qs.some((q) => q.street === "postflop")).toBe(true);
    expect(qs.some((q) => q.kind === "minRaise" && explainNoLimit(q).shortAllIns.length > 0)).toBe(true);
    // Two or more short all-ins that together re-open the betting (TDA 49-A "cumulative").
    expect(qs.some((q) => q.kind === "reopen" && q.answer === true && explainNoLimit(q).shortAllIns.length >= 2 && !q.actions.some((a) => a.full && a.seat > q.actor))).toBe(true);
  });

  it("re-open questions always leave someone to raise against", () => {
    for (const players of [3, 6]) {
      for (const q of many(players).filter((x) => x.kind === "reopen")) {
        const out = new Set(q.actions.filter((a) => a.kind === "fold" || a.kind === "allIn").map((a) => a.seat));
        const live = Array.from({ length: q.players }, (_, s) => s).filter((s) => s !== q.actor && !out.has(s));
        expect(live.length).toBeGreaterThan(0);
      }
    }
  });

  it("draw games are labelled as draw rounds", () => {
    expect(noLimitDrill.generate(getVariant("27sd"), createRng("d"), { players: 4 }).family).toBe("draw");
    expect(noLimitDrill.generate(getVariant("nlhe"), createRng("d"), { players: 4 }).family).toBe("board");
  });

  it("needs at least 3 players and supports only no-limit games", () => {
    expect(() => generateNoLimit(createRng("x"), { players: 2 })).toThrow();
    for (const v of VARIANTS) expect(noLimitDrill.supports(v)).toBe(v.betting === "NL" && v.drills.includes("noLimit"));
    expect(noLimitDrill.playerRange(getVariant("nlhe"))).toEqual([3, 9]);
  });
});

describe("answers and explanation", () => {
  // 06-house-rules: 100/200, raise to 500 → next raise at least 800.
  const round = afterRaise({ currentBet: 200, lastRaiseSize: 200, bigBlind: 200 }, 500);
  const minQ: NoLimitQuestion = {
    kind: "minRaise",
    street: "preflop",
    family: "board",
    smallBlind: 100,
    bigBlind: 200,
    players: 4,
    actions: [{ seat: 0, kind: "raise", to: 500, before: 200, full: true }],
    actor: 1,
    actorActedAt: null,
    round,
    answer: 800,
  };

  it("scores the raise-to amount", () => {
    const ok = answerNoLimit(minQ, startAttempt(), 800);
    expect(ok.status).toBe("correct");
    expect(points(ok)).toBe(1);
    expect(isDone(minQ, ok)).toBe(true);
    expect(answerNoLimit(minQ, startAttempt(), 700).status).toBe("wrong");
    // A yes/no answer to a number question is ignored; a finished answer cannot change.
    expect(answerNoLimit(minQ, startAttempt(), true).status).toBe("open");
    expect(answerNoLimit(minQ, ok, 700)).toBe(ok);
  });

  it("explains the last full raise", () => {
    const e = explainNoLimit(minQ);
    expect(e.lastFull).toEqual({ seat: 0, from: 200, to: 500 });
    expect(e.fullRaise).toBe(300);
    expect(e.minRaiseTo).toBe(800);
    expect(e.facing).toBeNull();
  });

  it("explains a short all-in that does not re-open", () => {
    // Flop, 100/200: P1 bets 1000, P2 all-in 1400 → back to P1, who faces only 400.
    const r = afterAllIn(afterRaise(streetRound(200), 1000), 1400);
    const q: NoLimitQuestion = {
      ...minQ,
      kind: "reopen",
      street: "postflop",
      actions: [
        { seat: 0, kind: "bet", to: 1000, before: 0, full: true },
        { seat: 1, kind: "allIn", to: 1400, before: 1000, full: false },
      ],
      actor: 0,
      actorActedAt: 1000,
      round: r,
      answer: false,
    };
    expect(answerNoLimit(q, startAttempt(), false).status).toBe("correct");
    const e = explainNoLimit(q);
    expect(e.facing).toBe(400);
    expect(e.fullRaise).toBe(1000);
    expect(e.shortAllIns.map((a) => a.seat)).toEqual([1]);
  });
});
