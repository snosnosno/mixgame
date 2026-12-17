import { describe, expect, it } from "vitest";
import { deckFor } from "../core/cards";
import { getVariant, MIXES, P0_VARIANTS, VARIANTS } from "./registry";

describe("variant registry", () => {
  it("defines the eight P0 variants (O8 removed in 3.2)", () => {
    expect(P0_VARIANTS.map((v) => v.id).sort()).toEqual(["27td", "badugi", "nlhe", "plo", "plo8", "razz", "stud", "stud8"]);
  });
  it("table sizes: 8 at most, 7 for stud and limit hold'em (mixed games)", () => {
    for (const v of VARIANTS) expect(v.maxPlayers, v.id).toBeLessThanOrEqual(8);
    for (const id of ["stud", "stud8", "razz"]) expect(getVariant(id).maxPlayers, id).toBe(7);
    for (const id of ["nlhe", "plo", "plo8"]) expect(getVariant(id).maxPlayers, id).toBe(8);
  });
  it("ids are unique and resolvable", () => {
    expect(new Set(VARIANTS.map((v) => v.id)).size).toBe(VARIANTS.length);
    for (const v of VARIANTS) expect(getVariant(v.id)).toBe(v);
    expect(() => getVariant("nope")).toThrow();
  });
  it("every variant has something to judge and a showdown drill", () => {
    for (const v of VARIANTS) {
      expect(v.high !== null || v.low !== null).toBe(true);
      expect(v.drills).toContain("showdown");
      expect(new Set(v.drills).size).toBe(v.drills.length);
    }
  });
  it("the deck can deal a full table", () => {
    for (const v of VARIANTS) {
      const boardCards = (v.board ?? []).reduce((a, b) => a + b, 0) * (v.boards ?? 1);
      // Stud may need a community 7th card at a full table (APT), so allow one shared card.
      const needed = v.maxPlayers * v.holeCards + boardCards - (v.family === "stud" ? v.maxPlayers - 1 : 0);
      expect(needed, v.id).toBeLessThanOrEqual(deckFor(v.deck).length);
    }
  });
  it("structure matches the family", () => {
    for (const v of VARIANTS) {
      if (v.family === "board") expect(v.board, v.id).toEqual([3, 1, 1]);
      if (v.family === "stud") expect(v.holeCards).toBe(7);
      if (v.family === "draw") expect(v.draws).toBeGreaterThan(0);
      if (v.use === "omaha") expect(v.holeCards).toBeGreaterThanOrEqual(4);
      if (v.drills.includes("potLimit")) expect(v.betting).toBe("PL");
      if (v.drills.includes("noLimit")) expect(v.betting).toBe("NL");
      if (v.drills.includes("fixedLimit")) expect(v.betting).toBe("FL");
      if (v.drills.includes("bringIn")) expect(v.family).toBe("stud");
    }
  });
  it("split draw games pair a 2-7 or A-5 low with a badugi half (badeucey aces high)", () => {
    for (const v of VARIANTS.filter((x) => x.badugi)) {
      expect(v.family, v.id).toBe("draw");
      expect(v.holeCards, v.id).toBe(5);
      expect(v.high, v.id).toBeNull();
      expect(v.badugi, v.id).toBe(v.low === "27" ? "badugiAceHigh" : "badugi");
    }
    expect(getVariant("badeucey")).toMatchObject({ low: "27", badugi: "badugiAceHigh", betting: "FL", draws: 3 });
    expect(getVariant("badacey")).toMatchObject({ low: "a5", badugi: "badugi", betting: "FL", draws: 3 });
  });
  it("mixed rotations only reference known variants (HORSE, 8-Game)", () => {
    for (const ids of Object.values(MIXES)) for (const id of ids) expect(() => getVariant(id)).not.toThrow();
    expect(MIXES.horse.map((id) => getVariant(id).short)).toEqual(["PLO8", "Razz", "Stud", "Stud8"]);
  });
});
