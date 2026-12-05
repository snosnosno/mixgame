import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { highName } from "@/poker/eval/describe";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { bestHandFor } from "@/poker/showdown";
import { chooseName, generateHandName, handNameDrill, isDone, optionLabel, OPTION_COUNT, points, startAttempt } from "./handName";

describe("generateHandName", () => {
  const ids = VARIANTS.filter((v) => handNameDrill.supports(v)).map((v) => v.id);

  it("supports board games with a high hand", () => {
    expect(ids).toEqual(expect.arrayContaining(["nlhe", "plo", "o8", "shortdeck"]));
    expect(handNameDrill.supports(getVariant("razz"))).toBe(false);
  });

  it.each(ids)("%s: four different names, exactly one is the engine's hand", (id) => {
    const spec = getVariant(id);
    for (let i = 0; i < 200; i++) {
      const q = generateHandName(spec, createRng(`hn:${id}:${i}`));
      expect(q.options).toHaveLength(OPTION_COUNT);
      const labels = q.options.map((o) => optionLabel(o, "ko"));
      expect(new Set(labels).size).toBe(OPTION_COUNT);
      // Independent check: re-evaluate and name the hand.
      const best = bestHandFor(spec.high!, spec, q.hole, q.board)!;
      expect(labels[q.answer]).toBe(highName(best, "ko"));
      expect(labels.filter((l) => l === highName(best, "ko"))).toHaveLength(1);
    }
  });

  it("is reproducible and places the answer in every position", () => {
    const nlhe = getVariant("nlhe");
    expect(generateHandName(nlhe, createRng("x"))).toEqual(generateHandName(nlhe, createRng("x")));
    const positions = new Set(Array.from({ length: 100 }, (_, i) => generateHandName(nlhe, createRng(`p${i}`)).answer));
    expect(positions).toEqual(new Set([0, 1, 2, 3]));
  });

  it("omaha offers the 'any five' misread when it differs", () => {
    const plo = getVariant("plo");
    let seen = 0;
    for (let i = 0; i < 300; i++) {
      const q = generateHandName(plo, createRng(`o${i}`));
      const anyFive = bestHandFor("standard", { ...plo, use: "any" }, q.hole, q.board)!;
      if (anyFive.category !== q.best.category) {
        seen++;
        expect(q.options.map((o) => o.category)).toContain(anyFive.category);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it("never offers an ace-high straight flush (that is the royal flush)", () => {
    for (const id of ["nlhe", "plo", "shortdeck"])
      for (let i = 0; i < 400; i++)
        for (const o of generateHandName(getVariant(id), createRng(`r${id}${i}`)).options) if (o.category === 9) expect(o.straightHigh).toBeLessThan(12);
  });

  it("straights in short deck stay between 9-high and A-high", () => {
    const sd = getVariant("shortdeck");
    for (let i = 0; i < 300; i++)
      for (const o of generateHandName(sd, createRng(`s${i}`)).options) if (o.straightHigh >= 0) expect(o.straightHigh).toBeGreaterThanOrEqual(7);
  });
});

describe("answering", () => {
  const q = generateHandName(getVariant("nlhe"), createRng("a"));
  it("scores one point for the right name, and locks the answer", () => {
    const ok = chooseName(q, startAttempt(), q.answer);
    expect(ok.status).toBe("correct");
    expect(points(ok)).toBe(1);
    expect(isDone(q, ok)).toBe(true);
    expect(chooseName(q, ok, (q.answer + 1) % 4)).toBe(ok);
    expect(chooseName(q, startAttempt(), (q.answer + 1) % 4).status).toBe("wrong");
    expect(chooseName(q, startAttempt(), 9).status).toBe("open");
  });
});
