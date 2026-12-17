/**
 * Property tests (fast-check, ADR-0004): invariants that must hold for every deal.
 * Seeds are fixed so a failure prints a reproducible counterexample.
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { deckFor, FULL_DECK, parseCard, SHORT_DECK } from "./core/cards";
import { createRng } from "./core/rng";
import { evaluateBadugi } from "./eval/badugi";
import { evaluateHigh } from "./eval/high";
import { evaluateLow27 } from "./eval/low27";
import { evaluateLowA5, lowValue } from "./eval/lowA5";
import { compareScore } from "./eval/score";
import { showdown } from "./showdown";
import { getVariant, VARIANTS } from "./variants/registry";

const params = { seed: 20261205, numRuns: 300 };

/** n distinct cards from a deck. */
const cardsFrom = (deck: readonly string[], n: number) => fc.shuffledSubarray([...deck], { minLength: n, maxLength: n });
const fiveCards = cardsFrom(FULL_DECK, 5);

const evaluators = {
  high: (c: string[]) => evaluateHigh(c).score,
  shortDeck: (c: string[]) => evaluateHigh(c, { shortDeck: { flushBeatsFullHouse: true, tripsBeatStraight: true } }).score,
  razz: (c: string[]) => evaluateLowA5(c, { qualifier: null })!.score,
  low27: (c: string[]) => evaluateLow27(c).score,
  badugi: (c: string[]) => evaluateBadugi(c).score, // 5 cards = super badugi (best 4)
};

describe("evaluator properties", () => {
  for (const [name, score] of Object.entries(evaluators)) {
    const deck = name === "shortDeck" ? SHORT_DECK : FULL_DECK;
    it(`${name}: card order does not change the result`, () => {
      fc.assert(
        fc.property(cardsFrom(deck, 5), (cards) => {
          const reversed = [...cards].reverse();
          expect(compareScore(score(cards), score(reversed))).toBe(0);
        }),
        params,
      );
    });
    it(`${name}: comparison is antisymmetric and transitive`, () => {
      fc.assert(
        fc.property(cardsFrom(deck, 15), (cards) => {
          const [a, b, c] = [score(cards.slice(0, 5)), score(cards.slice(5, 10)), score(cards.slice(10, 15))];
          expect(Math.sign(compareScore(a, b)) + Math.sign(compareScore(b, a))).toBe(0);
          if (compareScore(a, b) >= 0 && compareScore(b, c) >= 0) expect(compareScore(a, c)).toBeGreaterThanOrEqual(0);
        }),
        params,
      );
    });
  }

  it("2-7 is exactly the reverse of the ace-high-only high ranking", () => {
    fc.assert(
      fc.property(cardsFrom(FULL_DECK, 10), (cards) => {
        const [a, b] = [cards.slice(0, 5), cards.slice(5)];
        const high = Math.sign(compareScore(evaluateHigh(a, { wheel: "none" }).score, evaluateHigh(b, { wheel: "none" }).score));
        expect(Math.sign(compareScore(evaluateLow27(a).score, evaluateLow27(b).score)) + high).toBe(0);
      }),
      params,
    );
  });

  it("8-or-better lows have five different ranks, all 8 or lower", () => {
    fc.assert(
      fc.property(fiveCards, (cards) => {
        const low = evaluateLowA5(cards, { qualifier: 8 });
        const values = cards.map((c) => lowValue(parseCard(c).rank));
        const qualifies = new Set(values).size === 5 && values.every((v) => v <= 8);
        expect(low !== null).toBe(qualifies);
      }),
      params,
    );
  });

  it("badugi plays distinct ranks and suits, never fewer cards than some valid subset", () => {
    fc.assert(
      fc.property(cardsFrom(FULL_DECK, 4), (cards) => {
        const hand = evaluateBadugi(cards);
        const parsed = hand.cards.map(parseCard);
        expect(new Set(parsed.map((c) => c.rank)).size).toBe(hand.cards.length);
        expect(new Set(parsed.map((c) => c.suit)).size).toBe(hand.cards.length);
        expect(hand.cards.every((c) => cards.includes(c))).toBe(true);
        // At least as many cards as distinct suits allow when ranks are all different.
        const ranks = new Set(cards.map((c) => parseCard(c).rank));
        const suits = new Set(cards.map((c) => parseCard(c).suit));
        if (ranks.size === 4 && suits.size === 4) expect(hand.cards).toHaveLength(4);
      }),
      params,
    );
  });
});

describe("showdown properties (every variant)", () => {
  const variantIds = VARIANTS.map((v) => v.id);

  const dealArb = fc.record({ id: fc.constantFrom(...variantIds), seed: fc.string({ maxLength: 12 }), players: fc.integer({ min: 2, max: 6 }) }).map(({ id, seed, players }) => {
    const spec = getVariant(id);
    const rng = createRng(seed);
    const deck = [...deckFor(spec.deck)];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const boardCount = (spec.board ?? []).reduce((a, b) => a + b, 0);
    const n = Math.min(players, spec.maxPlayers);
    const board = deck.slice(0, boardCount);
    // Double board games: a second board of the same size.
    const board2 = spec.boards === 2 ? deck.slice(boardCount, 2 * boardCount) : undefined;
    const used = boardCount * (spec.boards ?? 1);
    const hands = Array.from({ length: n }, (_, i) => deck.slice(used + i * spec.holeCards, used + (i + 1) * spec.holeCards));
    return { spec, hands, board, board2 };
  });

  it("there is always a winner of the high side (or of the single side)", () => {
    fc.assert(
      fc.property(dealArb, ({ spec, hands, board, board2 }) => {
        const r = showdown(spec, { hands, board, board2 });
        expect(r.sides[0].winners.length).toBeGreaterThan(0);
        // An unqualified low side may be empty, but then the whole pot goes to the high side.
        for (const s of r.sides) if (s.winners.length === 0) expect(s.rule).toBe("a5-8");
      }),
      params,
    );
  });

  it("winners hold the best score; everyone else scores lower", () => {
    fc.assert(
      fc.property(dealArb, ({ spec, hands, board, board2 }) => {
        for (const s of showdown(spec, { hands, board, board2 }).sides) {
          s.perPlayer.forEach((hand, i) => {
            if (!s.best) return expect(hand).toBeNull();
            const cmp = hand ? compareScore(hand.score, s.best.score) : -1;
            expect(cmp <= 0).toBe(true);
            expect(s.winners.includes(i)).toBe(cmp === 0);
          });
        }
      }),
      params,
    );
  });

  it("used cards come from the player's cards (+ board); Omaha uses exactly 2 hole + 3 board", () => {
    fc.assert(
      fc.property(dealArb, ({ spec, hands, board, board2 }) => {
        for (const s of showdown(spec, { hands, board, board2 }).sides) {
          s.perPlayer.forEach((hand, i) => {
            if (!hand) return;
            const own = hands[i];
            const cards = s.board === 2 ? board2! : board;
            expect(hand.cards.every((c) => own.includes(c) || cards.includes(c))).toBe(true);
            if (spec.use === "omaha") {
              expect(hand.cards.filter((c) => own.includes(c))).toHaveLength(2);
              expect(hand.cards.filter((c) => cards.includes(c))).toHaveLength(3);
            }
          });
        }
      }),
      params,
    );
  });

  it("seat order does not change who wins", () => {
    fc.assert(
      fc.property(dealArb, ({ spec, hands, board, board2 }) => {
        const forward = showdown(spec, { hands, board, board2 });
        const backward = showdown(spec, { hands: [...hands].reverse(), board, board2 });
        const n = hands.length;
        forward.sides.forEach((s, k) => {
          expect(backward.sides[k].winners.map((w) => n - 1 - w).sort()).toEqual([...s.winners].sort());
        });
      }),
      params,
    );
  });

  it("a player who wins every side alone takes the whole pot", () => {
    fc.assert(
      fc.property(dealArb, ({ spec, hands, board, board2 }) => {
        const r = showdown(spec, { hands, board, board2 });
        const awarded = r.sides.filter((s) => s.winners.length > 0);
        if (awarded.length === 1) expect(r.wholePot).toEqual(awarded[0].winners);
        if (r.wholePot) for (const s of awarded) expect([...s.winners].sort()).toEqual([...r.wholePot].sort());
      }),
      params,
    );
  });
});
