import { expect, it } from "vitest";
import { VARIANTS } from "@/poker/variants/registry";
import { deckFor } from "@/poker/core/cards";
import { homeCards } from "./homeCards";
import { DOWN } from "./spread";

it("shows every game with its own cards, none twice, and the same ones every time", () => {
  for (const spec of VARIANTS) {
    const c = homeCards(spec);
    const open = [...c.hands.flatMap((h) => h ?? []), ...c.boards.flat()].filter((x) => x !== DOWN);
    expect(new Set(open).size).toBe(open.length);
    for (const x of open) expect(deckFor(spec.deck)).toContain(x);
    expect(c.boards.length).toBe(spec.family === "board" ? (spec.boards ?? 1) : 0);
    expect(c.stud).toBe(spec.family === "stud");
    expect(homeCards(spec)).toEqual(c);
  }
});
