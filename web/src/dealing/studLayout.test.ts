import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import type { DealState } from "./deal";
import { betPlace, handSpot, readSpot } from "./handSpots";
import { CARD, CHIP, extraSpot, JUMBO, seatAt, stackSpot, studLayout } from "./layout";
import type { Vec } from "./pitch";
import { dealHand } from "./scenario";

const STUD = getVariant("stud");
const K = [0, 1, 2, 3, 4, 5, 6];
const cardsAt = (l: ReturnType<typeof studLayout>, seat: number, open: boolean, shown: Vec | null = null) => K.map((k) => handSpot(l, seat, k, { cards: 7, shown, folded: false, open }));
const cardsMeet = (a: Vec, b: Vec) => Math.abs(a.x - b.x) < CARD.w && Math.abs(a.z - b.z) < CARD.h;
const chipOn = (p: Vec, c: Vec) => Math.abs(p.x - c.x) < CARD.w / 2 + CHIP.r && Math.abs(p.z - c.z) < CARD.h / 2 + CHIP.r;

describe.each([true, false])("a stud table (upright: %s)", (tall) => {
  const tables = [2, 3, 4, 5, 6, 7].map((players) => ({ players, l: studLayout(players, tall), s: dealHand(STUD, players, "showdown", "room") }));

  it("keeps seven cards of every seat apart, closed or laid open", () => {
    for (const { players, l } of tables)
      for (const open of [false, true]) {
        const rows = l.seats.map((_, i) => cardsAt(l, i, open));
        rows.forEach((row, i) => rows.slice(i + 1).forEach((other, j) => expect(row.some((a) => other.some((b) => cardsMeet(a, b))), `${players}: ${i} and ${i + 1 + j}, open ${open}`).toBe(false)));
      }
  });

  it("keeps bets and stacks off every card", () => {
    for (const { players, l, s } of tables)
      for (const open of [false, true])
        for (let i = 0; i < players; i++)
          for (let j = 0; j < players; j++)
            for (const c of cardsAt(l, j, open)) for (const p of [betPlace(l, s, i), stackSpot(l, i), extraSpot(l, i)]) expect(chipOn(p, c), `${players}: chips ${i} on ${j}, open ${open}`).toBe(false);
  });

  it("leaves the index of every open card in sight, at the seat and in the middle", () => {
    for (const { l, s } of tables) {
      const closed = cardsAt(l, 0, false);
      for (const k of [2, 3, 4, 5]) expect((closed[k + 1]?.x ?? Infinity) - closed[k].x).toBeGreaterThanOrEqual(JUMBO - 1e-9);
      for (const row of [cardsAt(l, 0, true), cardsAt(l, 0, false, readSpot(l, s, 0))]) row.slice(1).forEach((c, i) => expect(c.x - row[i].x).toBeGreaterThanOrEqual(JUMBO - 1e-9));
    }
  });

  it("puts up to four hands side by side in the middle, clear of the pots and the muck", () => {
    for (const { l, s, players } of tables) {
      const seats = s.table.seats.map((t, i) => ({ ...t, folded: i >= 4 }));
      const all: DealState = { ...s, table: { ...s.table, seats } };
      const rows = seats.flatMap((t, i) => (t.folded ? [] : [cardsAt(l, i, false, readSpot(l, all, i))]));
      rows.forEach((row, i) => {
        rows.slice(i + 1).forEach((other) => expect(row.some((a) => other.some((b) => cardsMeet(a, b))), `${players}`).toBe(false));
        for (const c of row) {
          expect(chipOn(l.pots[0], c)).toBe(false);
          expect(cardsMeet(l.muck, c)).toBe(false);
          expect(Math.abs(c.x) + CARD.w / 2).toBeLessThan(l.rx);
        }
      });
    }
  });

  it("knows whose card a finger is on", () => {
    for (const { players, l } of tables) for (let i = 0; i < players; i++) for (const c of cardsAt(l, i, false)) expect(seatAt(l, c), `${players}: ${i}`).toBe(i);
  });
});
