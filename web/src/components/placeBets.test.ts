import { describe, expect, it } from "vitest";
import { placeBets, type Box } from "./placeBets";

/** Covered area in px². */
const cover = (a: Box, b: Box) => Math.max(0, (a.w + b.w) / 2 - Math.abs(a.x - b.x)) * Math.max(0, (a.h + b.h) / 2 - Math.abs(a.y - b.y));
const seat = (x: number, y: number): Box => ({ x, y, w: 80, h: 36 });

describe("placeBets", () => {
  // A 360×640 phone: six seats, the board and the blinds in the middle.
  const table = { w: 336, h: 186, seats: [seat(272, 33), seat(306, 100), seat(232, 160), seat(112, 160), seat(30, 100), seat(64, 33)] };
  const avoid = [
    { x: 168, y: 70, w: 90, h: 14 },
    { x: 168, y: 98, w: 98, h: 36 },
  ];

  it("keeps every bet off the middle on a short table", () => {
    const spots = placeBets(table, table.seats.map(() => 3500), avoid).map((s) => s!);
    spots.forEach((s, i) => avoid.forEach((b) => expect(cover(s, b), `seat ${i}`).toBeLessThan(10)));
  });

  it("leaves the middle readable with eight seats in and four colours of chips", () => {
    const at = [[232, 28], [306, 62], [306, 112], [240, 158], [168, 167], [96, 158], [30, 112], [30, 62]];
    const full = { ...table, seats: at.map(([x, y]) => seat(x, y)) };
    const spots = placeBets(full, full.seats.map(() => 14700), avoid).map((s) => s!);
    spots.forEach((s, i) => avoid.forEach((b) => expect(cover(s, b), `seat ${i}`).toBeLessThan(40)));
  });

  it("leaves the bets already down where they lie when another seat bets", () => {
    const at = [[232, 28], [306, 62], [306, 112], [240, 158], [168, 167], [96, 158], [30, 112], [30, 62]];
    const full = { ...table, seats: at.map(([x, y]) => seat(x, y)) };
    // Wherever they were put before (here a few px off the best spot), they stay.
    const before = placeBets(full, [0, 0, 600, 1800, 1800, 0, 0, 0], avoid).map((b) => b && { ...b, x: b.x + 2, y: b.y - 2 });
    const after = placeBets(full, [5400, 0, 600, 1800, 3600, 0, 0, 0], avoid, before);
    for (const i of [2, 3]) expect([after[i]!.x, after[i]!.y], `seat ${i}`).toEqual([before[i]!.x, before[i]!.y]);
    // A raise is a new pile: it looks for room again.
    expect(after[4]!.amount).toBe(3600);
    expect(after[0]).not.toBeNull();
  });

  it("moves a bet that a grown seat now covers", () => {
    const before = placeBets(table, [0, 500, 0, 0, 0, 0], avoid);
    const grown = { ...table, seats: table.seats.map((s, i) => (i === 1 ? { ...s, w: s.w + 60 } : s)) };
    const after = placeBets(grown, [0, 500, 0, 0, 0, 0], avoid, before);
    expect(cover(after[1]!, grown.seats[1])).toBeLessThan(cover(before[1]!, grown.seats[1]));
  });

  it("places only the seats that bet", () => {
    const spots = placeBets(table, [0, 500, 0, 0, 0, 0], avoid);
    expect(spots.map((s) => s !== null)).toEqual([false, true, false, false, false, false]);
  });

  it("goes straight toward the middle, chips over the amount, when there is room", () => {
    const [spot] = placeBets({ w: 500, h: 400, seats: [seat(250, 360)] }, [500], []);
    expect(spot!.x).toBeCloseTo(250);
    expect(spot!.y).toBeLessThan(360 - 18);
    expect(spot!.row).toBe(false);
  });
});
