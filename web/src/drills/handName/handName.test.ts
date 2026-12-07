import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { evaluateHigh, HandCategory } from "@/poker/eval/high";
import { evaluateLowA5 } from "@/poker/eval/lowA5";
import { formatTitle, handTitle, highTitleParts } from "@/poker/eval/describe";
import { getVariant } from "@/poker/variants/registry";
import { generateHandName, handNameDrill, handNamePoints, nearTitles, OPTION_COUNT, validTitle } from "./handName";

describe("hand titles (describe.ts)", () => {
  const t = (cards: string[], lang: "ko" | "en" = "ko") => handTitle("standard", evaluateHigh(cards), lang);
  it("names hands the way a dealer announces them", () => {
    expect(t(["KS", "KH", "KD", "7C", "7D"])).toBe("K 풀 오브 7");
    expect(t(["KS", "KH", "KD", "7C", "7D"], "en")).toBe("Kings full of Sevens");
    expect(t(["QS", "QH", "8D", "8C", "2D"])).toBe("Q·8 투페어");
    expect(t(["QS", "QH", "8D", "8C", "2D"], "en")).toBe("Queens and Eights");
    expect(t(["JS", "JH", "9D", "4C", "2D"], "en")).toBe("Pair of Jacks");
    expect(t(["AS", "9H", "7D", "4C", "2D"])).toBe("A 하이");
    expect(t(["AS", "2H", "3D", "4C", "5D"])).toBe("5 하이 스트레이트");
    expect(t(["AS", "JS", "9S", "4S", "2S"], "en")).toBe("Ace-high Flush");
    expect(t(["5S", "5H", "5D", "5C", "KD"], "en")).toBe("Four Fives");
    expect(t(["9S", "8S", "7S", "6S", "5S"])).toBe("9 하이 스트레이트 플러시");
    expect(t(["AS", "KS", "QS", "JS", "10S"])).toBe("로열 스트레이트 플러시");
  });
  it("names lows by their top two cards", () => {
    expect(handTitle("a5-8", evaluateLowA5(["7S", "5H", "4D", "3C", "AD"], { qualifier: 8 })!, "ko")).toBe("7-5 로우");
    expect(handTitle("a5", evaluateLowA5(["9S", "9H", "4D", "3C", "AD"], { qualifier: null })!, "en")).toBe("9 One Pair");
  });
  it("title parts keep the naming ranks only", () => {
    expect(highTitleParts(evaluateHigh(["KS", "KH", "KD", "7C", "7D"]))).toEqual({ kind: "high", category: HandCategory.FullHouse, ranks: [11, 5] });
  });
});

describe("validTitle / nearTitles", () => {
  it("rejects names that cannot exist", () => {
    expect(validTitle({ kind: "high", category: HandCategory.TwoPair, ranks: [5, 5] }, false)).toBe(false);
    expect(validTitle({ kind: "high", category: HandCategory.FullHouse, ranks: [5, 5] }, false)).toBe(false);
    expect(validTitle({ kind: "high", category: HandCategory.Straight, ranks: [2] }, false)).toBe(false); // 4-high
    expect(validTitle({ kind: "high", category: HandCategory.StraightFlush, ranks: [12] }, false)).toBe(false); // that is royal
    expect(validTitle({ kind: "high", category: HandCategory.OnePair, ranks: [2] }, true)).toBe(false); // no 4s in short deck
    expect(validTitle({ kind: "low", values: [9, 5] }, false, "a5-8")).toBe(false);
    expect(validTitle({ kind: "low", values: [8, 7] }, false, "a5-8")).toBe(true);
  });
  it("moves one rank or one category", () => {
    const near = nearTitles({ kind: "high", category: HandCategory.OnePair, ranks: [7] }).map((p) => formatTitle(p, "ko"));
    expect(near).toContain("10 원페어");
    expect(near).toContain("9 트리플");
    expect(near).toContain("9 하이");
  });
});

describe("generateHandName", () => {
  it("four distinct, valid options with exactly one right name, for every supported game", () => {
    for (const id of ["nlhe", "shortdeck", "lhe", "plo", "o8", "plo8", "plo5", "plo6", "bigo"]) {
      const spec = getVariant(id);
      expect(handNameDrill.supports(spec)).toBe(true);
      for (let i = 0; i < 120; i++) {
        const q = generateHandName(spec, createRng(`${id}:${i}`));
        const names = q.options.map((p) => formatTitle(p, "en"));
        expect(names).toHaveLength(OPTION_COUNT);
        expect(new Set(names).size).toBe(OPTION_COUNT);
        expect(new Set(q.options.map((p) => formatTitle(p, "ko"))).size).toBe(OPTION_COUNT);
        expect(names[q.answer]).toBe(handTitle(q.rule, q.best, "en"));
        q.options.forEach((p) => expect(validTitle(p, spec.deck === "short", q.rule)).toBe(true));
        // A low question never offers a high hand (it would give the answer away), and vice versa.
        const kind = q.options[q.answer].kind === "low" ? "low" : "notLow";
        q.options.forEach((p) => expect(p.kind === "low" ? "low" : "notLow").toBe(kind));
      }
    }
  });
  it("is reproducible and scores the right choice", () => {
    const nlhe = getVariant("nlhe");
    const q = generateHandName(nlhe, createRng("x"));
    expect(generateHandName(nlhe, createRng("x"))).toEqual(q);
    expect(handNamePoints(q, { choice: q.answer })).toBe(1);
    expect(handNamePoints(q, { choice: (q.answer + 1) % OPTION_COUNT })).toBe(0);
    expect(handNamePoints(q, { choice: null })).toBe(0);
  });
  it("Omaha often offers the 'any five cards' misread as a wrong option", () => {
    const plo = getVariant("plo");
    let misreads = 0;
    for (let i = 0; i < 200; i++) {
      const q = generateHandName(plo, createRng(`m:${i}`));
      if (q.misread) {
        misreads++;
        expect(q.options.map((p) => formatTitle(p, "en"))).toContain(formatTitle(q.misread, "en"));
        expect(formatTitle(q.misread, "en")).not.toBe(handTitle(q.rule, q.best, "en"));
      }
    }
    expect(misreads).toBeGreaterThan(20);
  });
});

describe("hold'em questions spread over the hands (3.1)", () => {
  it("asks made hands as often as pairs, and wrong names stay close", () => {
    const nlhe = getVariant("nlhe");
    const counts = new Map<number, number>();
    let sameCategoryWrong = 0;
    const N = 300;
    for (let i = 0; i < N; i++) {
      const q = generateHandName(nlhe, createRng(`spread:${i}`));
      const cat = (q.best as { category: number }).category;
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
      const right = q.options[q.answer];
      sameCategoryWrong += q.options.filter((o, k) => k !== q.answer && o.kind === "high" && right.kind === "high" && o.category === right.category).length;
    }
    const share = (c: HandCategory) => (counts.get(c) ?? 0) / N;
    expect(share(HandCategory.HighCard) + share(HandCategory.OnePair)).toBeLessThan(0.25);
    for (const c of [HandCategory.TwoPair, HandCategory.Straight, HandCategory.Flush, HandCategory.FullHouse]) expect(share(c)).toBeGreaterThan(0.08);
    expect(counts.get(HandCategory.FourOfAKind) ?? 0).toBeGreaterThan(0);
    // On average more than one of the three wrong names is the same kind of hand, one rank off.
    expect(sameCategoryWrong / N).toBeGreaterThan(1);
  });
});
