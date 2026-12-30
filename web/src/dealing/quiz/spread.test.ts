import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { VARIANTS } from "@/poker/variants/registry";
import { generateShowdown, maxTablePlayers } from "@/drills/showdown/showdown";
import { CARD, JUMBO, tableLayout } from "../layout";
import { spread, type QuizCards } from "./spread";
import { showdownCards } from "./showdownCards";

/** Phone upright, small phone, tablet, desktop, phone on its side. */
const SHAPES = [0.62, 0.95, 1.3, 1.9, 3.4];
const cases = VARIANTS.flatMap((spec) => Array.from({ length: maxTablePlayers(spec) - 1 }, (_, i) => ({ spec, players: i + 2 })));

describe("spread", () => {
  it("shows exactly the cards of the question, for every game and table size", () => {
    for (const { spec, players } of cases) {
      const q = generateShowdown(spec, createRng(`${spec.id}:${players}`), { players });
      const cards = showdownCards(q);
      expect(cards.hands).toEqual(q.hands);
      expect(cards.boards).toEqual([q.board, q.board2].filter((b) => b && b.length > 0));
      const all = [...cards.hands, ...cards.boards].flat();
      expect(new Set(all).size).toBe(all.length);
      const at = spread(cards, 1);
      expect(at.hands.map((h) => h.length)).toEqual(q.hands.map((h) => h.length));
      expect(at.boards.map((b) => b.length)).toEqual(cards.boards.map((b) => b.length));
    }
  });

  it("keeps every index in sight, hands off one another and all of it on the cloth", () => {
    const l = tableLayout(6, false);
    for (const { spec, players } of cases) {
      const cards = showdownCards(generateShowdown(spec, createRng("s"), { players }));
      for (const aspect of SHAPES) {
        const at = spread(cards, aspect);
        const where = `${spec.id} ${players} ${aspect}`;
        for (const row of [...at.hands, ...at.boards]) row.slice(1).forEach((p, k) => expect(p.x - row[k].x, where).toBeGreaterThanOrEqual(JUMBO - 1e-9));
        const boxes = [...at.hands, ...at.boards].map((r) => ({ l: r[0].x - CARD.w / 2, r: r[r.length - 1].x + CARD.w / 2, t: r[0].z - CARD.h / 2, b: r[0].z + CARD.h / 2 }));
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, where).toBe(true)));
        for (const b of boxes) for (const x of [b.l, b.r]) for (const z of [b.t, b.b]) expect((x / l.rx) ** 2 + (z / l.rz) ** 2, where).toBeLessThan(1);
      }
    }
  });

  it("puts the seats in reading order from the far left, the board nearest the dealer", () => {
    const cards: QuizCards = { hands: Array.from({ length: 6 }, (_, i) => [`${i}a`, `${i}b`]), boards: [["1", "2", "3", "4", "5"]], stud: false };
    const at = spread(cards, 0.7);
    at.hands.slice(1).forEach((h, i) => expect(h[0].z > at.hands[i][0].z || h[0].x > at.hands[i][0].x).toBe(true));
    expect(at.boards[0][0].z).toBeGreaterThan(Math.max(...at.hands.map((h) => h[0].z)));
  });
});
