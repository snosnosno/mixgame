import { describe, expect, it } from "vitest";
import { FULL_DECK } from "@/poker/core/cards";
import { createRng } from "@/poker/core/rng";
import { boardCards, expectedAction, nextSeat, perform, startDeal, type DealAction, type DealState } from "./deal";
import { betSpot, boardSpot, boardTarget, burnSpot, burnTarget, CARD, CHIP, FRONT_RADIUS, seatTargets, tableLayout } from "./layout";
import { aimAt, distance, PITCH_SPEED, placeAt, releaseVelocity, slide, slideTime } from "./pitch";

const cards = (s: DealState) => [...s.stub, ...s.hands.flat(), ...s.burns, ...s.board];
const until = (s: DealState, step: DealState["step"]) => {
  let at = s;
  while (at.step !== step) at = perform(at, expectedAction(at)!).state;
  return at;
};

const steps = (s: DealState, front: boolean) => {
  const seen: string[] = [];
  let at = s;
  for (let a = expectedAction(at); a; a = expectedAction(at)) {
    if (at.step !== seen.at(-1)) seen.push(at.step);
    at = perform(at, a.type === "card" ? { ...a, front } : a).state;
  }
  return { seen: seen.join(" "), at };
};

describe("first card to river", () => {
  it("taps and burns before every street, and the turn and river may be opened either way", () => {
    const s = startDeal(6, createRng("streets"));
    const straight = steps(s, false);
    const front = steps(s, true);
    expect(straight.seen).toBe("deal tap burn flop flip spread tap burn turn tap burn river");
    expect(front.seen).toBe("deal tap burn flop flip spread tap burn turn place tap burn river place");
    expect(front.at).toEqual(straight.at);
    expect(straight.at.board).toEqual(boardCards(s));
  });

  it("runs to the river for every table size, with 52 different cards throughout", () => {
    for (let players = 2; players <= 9; players++) {
      let s = startDeal(players, createRng(`deal:${players}`));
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
      expect([s.burns.length, s.board.length, s.stub.length]).toEqual([3, 5, 52 - players * 2 - 8]);
    }
  });

  it("names the mistake and changes nothing, so dealing goes on", () => {
    const s = startDeal(6, createRng("x"));
    const seat = nextSeat(s)!;
    const cases: [DealState, DealAction, string][] = [
      [s, { type: "card", to: (seat + 1) % 6 }, "wrongSeat"],
      [s, { type: "card", to: "burn" }, "dealFirst"],
      [s, { type: "card", to: "board" }, "dealFirst"],
      [until(s, "tap"), { type: "card", to: "burn" }, "tapFirst"],
      [until(s, "tap"), { type: "card", to: "board" }, "tapFirst"],
      [until(s, "burn"), { type: "card", to: "board" }, "burnFirst"],
      [until(s, "turn"), { type: "card", to: "burn" }, "alreadyBurned"],
      [perform(until(s, "turn"), { type: "card", to: "board", front: true }).state, { type: "card", to: "burn" }, "placeFirst"],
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

  it("burn, turn, river and the cloth in front are told apart, thrown or set down", () => {
    for (const tall of [true, false]) {
      const l = tableLayout(6, tall);
      for (const out of [0, 3, 4]) {
        const thrown = [burnTarget(l), boardTarget(l, out)];
        for (const t of thrown) {
          expect(aimAt(l.deck, { x: t.x - l.deck.x, z: t.z - l.deck.z }, thrown)?.place).toBe(t.place);
          expect(placeAt(t, thrown)?.place).toBe(t.place);
          expect(distance(t, l.front)).toBeGreaterThan(t.radius);
        }
      }
      expect(distance(l.front, l.deck)).toBeGreaterThan(FRONT_RADIUS + CARD.h / 2);
      expect(boardSpot(l, 9)).toEqual(l.board[4]);
      expect(burnSpot(l, 2).x + CARD.w / 2).toBeLessThan(l.rx * 0.7);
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
