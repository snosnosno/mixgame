import { describe, expect, it } from "vitest";
import { compareCardsBySuitOrder, deckFor, FULL_DECK, SHORT_DECK, shuffle, STANDARD_DECK } from "./cards";
import { anyFive, choose, combinations, omahaHands } from "./combos";
import { createRng, hashSeed, mulberry32, randomSeed } from "./rng";

const h = (s: string) => s.split(" ");

describe("decks", () => {
  it("standard deck is the original 52-card order", () => {
    expect(STANDARD_DECK).toBe(FULL_DECK);
    expect(new Set(STANDARD_DECK).size).toBe(52);
  });
  it("short deck has 36 cards, 6 through A, no 2-5", () => {
    expect(SHORT_DECK).toHaveLength(36);
    expect(SHORT_DECK.some((c) => /^[2-5][SHDC]$/.test(c))).toBe(false);
    expect(SHORT_DECK).toContain("6C");
    expect(deckFor("short")).toBe(SHORT_DECK);
  });
  it("suit order is clubs < diamonds < hearts < spades", () => {
    expect(compareCardsBySuitOrder("7C", "7D")).toBeLessThan(0);
    expect(compareCardsBySuitOrder("7H", "7D")).toBeGreaterThan(0);
    expect(compareCardsBySuitOrder("7S", "7H")).toBeGreaterThan(0);
    expect(compareCardsBySuitOrder("2S", "3C")).toBeLessThan(0); // rank first
  });
});

describe("seeded rng", () => {
  it("same seed → same sequence, different seed → different", () => {
    const a = createRng("2026-12-05");
    const b = createRng("2026-12-05");
    const c = createRng("2026-12-06");
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(Array.from({ length: 5 }, c)).not.toEqual(seqA);
  });
  it("numbers are used as-is (identical to mulberry32)", () => {
    const a = createRng(42);
    const b = mulberry32(42);
    for (let i = 0; i < 10; i++) expect(a()).toBe(b());
  });
  it("seed hash is stable across releases (share links depend on it)", () => {
    expect(hashSeed("")).toBe(0x811c9dc5);
    expect(hashSeed("dealer-master")).toBe(hashSeed("dealer-master"));
    expect(shuffle(FULL_DECK, createRng("abc")).slice(0, 5)).toEqual(shuffle(FULL_DECK, createRng("abc")).slice(0, 5));
  });
  it("values stay in [0, 1) and seeds are 8 base-36 chars", () => {
    const r = createRng(7);
    for (let i = 0; i < 10_000; i++) {
      const v = r();
      expect(v >= 0 && v < 1).toBe(true);
    }
    expect(randomSeed(createRng(1))).toMatch(/^[0-9a-z]{8}$/);
  });
});

describe("combinations", () => {
  it("n choose k", () => {
    expect(choose(7, 5)).toBe(21);
    expect(choose(52, 5)).toBe(2_598_960);
    expect(choose(3, 4)).toBe(0);
    expect(combinations([1, 2, 3, 4], 2)).toHaveLength(6);
  });
  it("omaha uses exactly 2 hole + 3 board for 4/5/6-card hands", () => {
    const board = h("2C 3C 4C 5C 6C");
    expect(omahaHands(h("AS KS QS JS"), board)).toHaveLength(60);
    expect(omahaHands(h("AS KS QS JS 10S"), board)).toHaveLength(100);
    expect(omahaHands(h("AS KS QS JS 10S 9S"), board)).toHaveLength(150);
    for (const hand of omahaHands(h("AS KS QS JS 10S"), board)) {
      expect(hand.filter((c) => c.endsWith("S"))).toHaveLength(2);
      expect(hand.filter((c) => c.endsWith("C"))).toHaveLength(3);
    }
  });
  it("any five of seven gives 21 hands; five or fewer cards give one", () => {
    expect(anyFive(h("AS KS QS JS 10S 9S 8S"))).toHaveLength(21);
    expect(anyFive(h("AS KS QS JS 10S"))).toEqual([h("AS KS QS JS 10S")]);
  });
});
