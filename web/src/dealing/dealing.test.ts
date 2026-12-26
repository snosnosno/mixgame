import { describe, expect, it } from "vitest";
import { FULL_DECK } from "@/poker/core/cards";
import { createRng } from "@/poker/core/rng";
import { expectedAction, nextSeat, perform, startFirstBoard, type DealAction, type FirstBoard } from "./firstBoard";
import { betSpot, boardTarget, burnTarget, CARD, CHIP, seatTargets, tableLayout } from "./layout";
import { aimAt, distance, PITCH_SPEED, placeAt, releaseVelocity, slide, slideTime } from "./pitch";

const cards = (s: FirstBoard) => [...s.stub, ...s.hands.flat(), ...s.burns, ...s.board];
const until = (s: FirstBoard, step: FirstBoard["step"]) => {
  let at = s;
  while (at.step !== step) at = perform(at, expectedAction(at)!).state;
  return at;
};

describe("first card to flop", () => {
  it("runs to the flop for every table size, with 52 different cards throughout", () => {
    for (let players = 2; players <= 9; players++) {
      let s = startFirstBoard(players, createRng(`deal:${players}`));
      const order: number[] = [];
      for (let a = expectedAction(s); a; a = expectedAction(s)) {
        if (a.type === "card" && typeof a.to === "number") order.push(a.to);
        const next = perform(s, a);
        expect(next.mistake).toBeNull();
        s = next.state;
        expect([...cards(s)].sort()).toEqual([...FULL_DECK].sort());
      }
      expect(order[0]).toBe((s.button + 1) % players);
      expect(order[players - 1]).toBe(s.button);
      expect(order.slice(players)).toEqual(order.slice(0, players));
      expect(s.hands.every((h) => h.length === 2)).toBe(true);
      expect([s.burns.length, s.board.length, s.stub.length]).toEqual([1, 3, 52 - players * 2 - 4]);
    }
  });

  it("names the mistake and changes nothing, so dealing goes on", () => {
    const s = startFirstBoard(6, createRng("x"));
    const seat = nextSeat(s)!;
    const cases: [FirstBoard, DealAction, string][] = [
      [s, { type: "card", to: (seat + 1) % 6 }, "wrongSeat"],
      [s, { type: "card", to: "burn" }, "dealFirst"],
      [s, { type: "card", to: "board" }, "dealFirst"],
      [until(s, "burn"), { type: "card", to: "board" }, "burnFirst"],
      [until(s, "burn"), { type: "card", to: 0 }, "dealtAlready"],
      [until(s, "flop"), { type: "card", to: "burn" }, "alreadyBurned"],
      [until(s, "flop"), { type: "flip" }, "flopFirst"],
      [until(s, "flip"), { type: "card", to: "board" }, "boardFull"],
      [until(s, "flip"), { type: "spread" }, "flipFirst"],
    ];
    for (const [state, action, mistake] of cases) {
      const r = perform(state, action);
      expect(r.mistake).toBe(mistake);
      expect(r.state).toBe(state);
      expect(perform(r.state, expectedAction(r.state)!).mistake).toBeNull();
    }
  });
});

describe("pitching", () => {
  it("a throw straight at any seat reaches that seat, on both table shapes", () => {
    for (const tall of [true, false])
      for (let players = 2; players <= 9; players++) {
        const l = tableLayout(players, tall);
        l.seats.forEach((p, i) => {
          const v = { x: (p.x - l.deck.x) * 5, z: (p.z - l.deck.z) * 5 };
          expect(aimAt(l.deck, v, seatTargets(l))?.place).toBe(i);
          expect(placeAt(p, [...seatTargets(l), burnTarget(l), boardTarget(l)])?.place).toBe(i);
        });
      }
  });

  it("cards of neighbouring seats, the burn and the board do not lie on each other", () => {
    for (const tall of [true, false]) {
      const l = tableLayout(6, tall);
      const spots = [...l.seats, l.burn, l.deck, ...l.board];
      spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(distance(a, b)).toBeGreaterThan(CARD.w)));
    }
  });

  it("bets do not cover the board, on both table shapes", () => {
    for (const tall of [true, false]) {
      const l = tableLayout(6, tall);
      for (const c of l.board)
        l.seats.forEach((_, i) => {
          const b = betSpot(l, i);
          expect(Math.abs(b.x - c.x) > CARD.w / 2 + CHIP.r || Math.abs(b.z - c.z) > CARD.h / 2 + CHIP.r).toBe(true);
        });
    }
  });

  it("throwing back towards the dealer is aimed at nobody", () => {
    const l = tableLayout(6, false);
    expect(aimAt(l.deck, { x: 0, z: 200 }, seatTargets(l))).toBeNull();
  });

  it("reads the flick from the last moment, and nothing from a hand that stopped", () => {
    const samples = [0, 20, 40, 60].map((t) => ({ t, x: 0, z: -t / 5 }));
    expect(releaseVelocity(samples, 60).z).toBeCloseTo(-200);
    expect(releaseVelocity(samples, 400)).toEqual({ x: 0, z: 0 });
  });

  it("still reads a flick when a busy phone reports the finger only now and then", () => {
    const v = releaseVelocity([{ t: 0, x: 0, z: 0 }, { t: 90, x: 9, z: 0 }], 95);
    expect(v.x).toBeGreaterThan(PITCH_SPEED);
    expect(releaseVelocity([{ t: 0, x: 0, z: 0 }], 5)).toEqual({ x: 0, z: 0 });
  });

  it("slides under steady friction: leaves at the thrown speed, ends at rest", () => {
    const [d, speed] = [60, 240];
    const time = slideTime(d, speed);
    expect((slide(0.001) * d) / (0.001 * time)).toBeCloseTo(speed, -1);
    expect(slide(1)).toBe(1);
    expect(slide(1) - slide(0.99)).toBeLessThan(0.001);
  });
});
