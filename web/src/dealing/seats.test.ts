import { describe, expect, it } from "vitest";
import { betSpot, burnSpot, CARD, CHIP, outness, stackSpot, studLayout, tableLayout } from "./layout";
import { distance } from "./pitch";

/** The least room between two neighbours while the phone had a tall table and nobody sat beside the dealer, for 2 to 8 players. */
const BEFORE = [51, 46, 30, 26, 20, 17, 15];

describe("the seats", () => {
  it.each([["tall", 1], ["tall", 2], ["tall", 0], ["wide", 1], ["wide", 2], ["wide", 0]] as const)("go all round the table, equally far apart (%s, boards: %i)", (shape, boards) => {
    BEFORE.forEach((before, i) => {
      const players = i + 2;
      const l = tableLayout(players, shape === "tall", -1, boards);
      const { seats, out } = l;
      const gaps = seats.slice(1).map((s, k) => distance(s, seats[k]));
      expect(Math.max(...gaps) / Math.min(...gaps), `${players} players`).toBeLessThan(1.3);
      if (players > 4) expect(Math.min(...gaps), `${players} players`).toBeGreaterThan(before);
      seats.forEach((s, k) => {
        // Left and right alike, facing the middle, with the chips on the cloth.
        expect(s.x).toBeCloseTo(-seats[players - 1 - k].x);
        expect(Math.hypot(out[k].x, out[k].z)).toBeCloseTo(1);
        expect(out[k].x * s.x + out[k].z * s.z).toBeGreaterThan(0);
        expect(outness(l, stackSpot(l, k))).toBeLessThan(1);
      });
    });
  });

  it("with eight: four across, one at either side, and one on either side of the dealer", () => {
    for (const tall of [true, false]) {
      const { seats, deck } = tableLayout(8, tall);
      expect(seats.filter((s) => s.z < -15)).toHaveLength(4);
      expect(seats.filter((s) => Math.abs(s.z) < 10)).toHaveLength(2);
      const beside = seats.filter((s) => s.z > 20);
      expect(beside).toHaveLength(2);
      for (const s of beside) expect(Math.abs(s.x - deck.x)).toBeGreaterThan(CARD.w * 3);
    }
  });

  it("with four or fewer nobody sits beside the dealer", () => {
    for (const tall of [true, false]) for (const players of [2, 3, 4]) for (const s of tableLayout(players, tall).seats) expect(s.z).toBeLessThan(10);
  });

  it("the small table is wider than deep for the eye, and stud rows keep off one another", () => {
    const l = tableLayout(8, true);
    expect(l.rx).toBeGreaterThanOrEqual(l.rz);
    for (let players = 2; players <= 7; players++) {
      const { seats } = studLayout(players, true);
      seats.forEach((a, i) => seats.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) > 18.5 || Math.abs(a.z - b.z) > CARD.h).toBe(true)));
    }
  });

  it("bets go from the cards straight to the middle of the table, clear of the cards", () => {
    for (const tall of [true, false])
      for (let players = 2; players <= 8; players++)
        for (const l of [tableLayout(players, tall), tableLayout(players, tall, -1, 2), tableLayout(players, tall, -1, 0), ...(players < 8 ? [studLayout(players, tall)] : [])])
          l.seats.forEach((p, i) => {
            const [b, m, o] = [betSpot(l, i), l.board[2], l.out[i]];
            const at = `${players} players, tall ${tall}, seat ${i}`;
            // The burn cards and the dead cards lie clear of it.
            const clear = (c: { x: number; z: number }, w: number, h: number) => Math.hypot(Math.max(Math.abs(b.x - c.x) - w / 2, 0), Math.max(Math.abs(b.z - c.z) - h / 2, 0));
            for (const k of [0, 1, 2]) expect.soft(clear(burnSpot(l, k), CARD.w, CARD.h), `${at}, stud ${l.stud}, burn ${k}`).toBeGreaterThan(CHIP.r);
            expect.soft(clear(l.muck, 11.5, 9.5), `${at}, stud ${l.stud}, muck`).toBeGreaterThan(CHIP.r);
            if (l.stud && tall && p.z > 20) return;
            // On the line between the two, nearer the middle than the cards.
            expect((b.x - p.x) * (m.z - p.z) - (b.z - p.z) * (m.x - p.x), at).toBeCloseTo(0);
            expect(distance(b, m), at).toBeLessThan(distance(p, m) - CHIP.r);
            if (!l.stud) expect(-(b.x - p.x) * o.x - (b.z - p.z) * o.z, at).toBeGreaterThanOrEqual(CARD.h / 2 + CHIP.r);
          });
  });
});
