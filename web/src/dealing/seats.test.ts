import { describe, expect, it } from "vitest";
import { studLayout, tableLayout } from "./layout";
import { distance } from "./pitch";

/** The least room there was between two neighbours while seats were laid out by angle, for 2 to 9 players. */
const BEFORE = { tall: [41.9, 38.9, 23.5, 21.3, 16, 14.6, 12.1, 11.2], wide: [91.4, 58.1, 38.4, 27.8, 21.6, 17.7, 15, 13.1] };

describe("the seats", () => {
  it.each([["tall", 1], ["tall", 2], ["wide", 1], ["wide", 2]] as const)("stand equally far apart, further than before (%s, boards: %i)", (shape, boards) => {
    BEFORE[shape].forEach((before, i) => {
      const { seats } = tableLayout(i + 2, shape === "tall", -1, boards);
      const gaps = seats.slice(1).map((s, k) => distance(s, seats[k]));
      expect(Math.max(...gaps) / Math.min(...gaps)).toBeLessThan(1.25);
      expect(Math.min(...gaps), `${i + 2} players`).toBeGreaterThan(before);
      // Left and right alike.
      seats.forEach((s, k) => expect(s.x).toBeCloseTo(-seats[seats.length - 1 - k].x));
    });
  });

  it("give stud hands more room the fewer they are", () => {
    const gap = (players: number) => distance(studLayout(players, true).seats[0], studLayout(players, true).seats[1]);
    expect(gap(5)).toBeGreaterThan(gap(7) + 5);
  });
});
