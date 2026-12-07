import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { noLimitDrill, generateNoLimit } from "./noLimit/noLimit";
import { potLimitDrill } from "./potLimit/potLimit";
import { sceneBoard } from "./board";

describe("scene board (postflop betting scenes)", () => {
  it("is a flop, turn or river of distinct cards, only postflop in board games", () => {
    const nlhe = getVariant("nlhe");
    expect(sceneBoard(nlhe, "preflop", createRng("b"))).toEqual([]);
    expect(sceneBoard(getVariant("27sd"), "postflop", createRng("b"))).toEqual([]);
    for (let i = 0; i < 200; i++) {
      const board = sceneBoard(nlhe, "postflop", createRng(`b:${i}`));
      expect(board.length).toBeGreaterThanOrEqual(3);
      expect(board.length).toBeLessThanOrEqual(5);
      expect(new Set(board).size).toBe(board.length);
    }
  });

  it("is dealt after the question, so a seed still gives the same betting", () => {
    for (let i = 0; i < 50; i++) {
      const q = noLimitDrill.generate(getVariant("nlhe"), createRng(`nl:${i}`), { players: 6, rules: undefined as never });
      const { board, ...rest } = q;
      expect(rest).toEqual(generateNoLimit(createRng(`nl:${i}`), 6));
      expect(board!.length > 0).toBe(q.street === "postflop");
      const p = potLimitDrill.generate(getVariant("plo"), createRng(`pl:${i}`), { players: 6, rules: undefined as never });
      // POT!: the preflop stage has no board, the flop stage three cards.
      expect(p.stages[0].board).toBeUndefined();
      expect(p.stages[1].board).toHaveLength(3);
    }
  });
});
