import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { boardCards } from "./boards";
import { expectedAction, nextSeat, perform, startDeal, type DealAction, type DealState } from "./deal";
import { dealHand } from "./scenario";
import { betSpot, boardSpot, boardTarget, burnSpot, burnTarget, BUTTON_R, buttonSpot, CARD, CHIP, extraSpot, FRONT_RADIUS, muckTarget, potTarget, seatAt, seatTargets, stackSpot, tableLayout } from "./layout";
import { aimAt, distance, landing, PITCH_SPEED, pitchAt, placeAt, releaseVelocity, slide, slideTime } from "./pitch";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

const until = (s: DealState, step: DealState["step"]) => {
  let at = s;
  while (at.step !== step) at = perform(at, expectedAction(at)!).state;
  return at;
};

const steps = (s: DealState, front: boolean) => {
  const seen: string[] = [];
  let at = s;
  for (let a = expectedAction(at); a; a = expectedAction(at)) {
    if (at.step !== seen.at(-1) && !["bet", "muck", "take", "count", "return", "change", "collect"].includes(at.step)) seen.push(at.step);
    at = perform(at, a.type === "card" ? { ...a, front } : a).state;
  }
  return { seen: seen.join(" "), at };
};

describe("the cards of a hand", () => {
  it("taps and burns before every street, and the turn and river may be opened either way", () => {
    const s = dealHand(HOLDEM, 6, "showdown", "streets");
    const straight = steps(s, false);
    const front = steps(s, true);
    expect(straight.seen).toBe("deal tap burn flop flip spread tap burn turn tap burn river show push sweep button");
    expect(front.seen).toBe("deal tap burn flop flip spread tap burn turn place tap burn river place show push sweep button");
    expect(front.at).toEqual(straight.at);
    expect(straight.at.board).toEqual(boardCards(s));
    expect([straight.at.burns.length, straight.at.stub.length]).toEqual([3, 52 - 12 - 8]);
  });

  it("deals one card at a time from the left of the button, twice round, for every table size", () => {
    for (let players = 2; players <= 9; players++) {
      let s = startDeal(HOLDEM, players, createRng(`deal:${players}`));
      const { button } = s;
      const order: number[] = [];
      while (s.step === "deal") {
        order.push(nextSeat(s)!);
        s = perform(s, expectedAction(s)!).state;
      }
      expect(order[0]).toBe((button + 1) % players);
      expect(order[players - 1]).toBe(button);
      expect(order.slice(players)).toEqual(order.slice(0, players));
      expect(s.hands.every((h) => h.length === 2)).toBe(true);
    }
  });

  it("names the mistake and changes nothing, so dealing goes on", () => {
    const s = dealHand(HOLDEM, 6, "showdown", "x");
    const seat = nextSeat(s)!;
    const cases: [DealState, DealAction, string][] = [
      [s, { type: "card", to: (seat + 1) % 6 }, "wrongSeat"],
      [s, { type: "card", to: "burn" }, "dealFirst"],
      [s, { type: "card", to: "board" }, "dealFirst"],
      [until(s, "tap"), { type: "card", to: "board" }, "tapFirst"],
      [until(s, "burn"), { type: "card", to: "board" }, "burnFirst"],
      [until(s, "turn"), { type: "card", to: "burn" }, "alreadyBurned"],
      [perform(until(s, "turn"), { type: "card", to: "board", front: true }).state, { type: "card", to: "burn" }, "notClosed"],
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
      expect(Math.abs(burnSpot(l, 2).x) + CARD.w / 2).toBeLessThan(l.rx * 0.7);
    }
  });

  it("cards of neighbouring seats, the burn and the board do not lie on each other", () => {
    for (const tall of [true, false]) {
      const l = tableLayout(6, tall);
      const spots = [...l.seats, l.burn, l.deck, l.muck, ...l.board];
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

  it("the button lies in the middle of its seat, clear of the cards, bets, board and pot", () => {
    for (const tall of [true, false])
      for (let players = 2; players <= 8; players++)
        for (let seat = 0; seat < players; seat++) {
          const l = tableLayout(players, tall, seat);
          const b = buttonSpot(l, seat);
          const [p, o] = [l.seats[seat], l.out[seat]];
          expect((b.x - p.x) * o.z - (b.z - p.z) * o.x).toBeCloseTo(0);
          expect(distance(b, p)).toBeGreaterThan(CARD.h / 2 + BUTTON_R);
          for (const q of [betSpot(l, seat), extraSpot(l, seat)]) {
            expect(distance(b, q)).toBeGreaterThan(BUTTON_R + CHIP.r);
            expect(seatAt(l, q)).toBe(seat);
          }
          l.seats.forEach((_, i) => i !== seat && expect(distance(betSpot(l, i), betSpot(l, seat))).toBeGreaterThan(2 * CHIP.r));
          for (const c of l.board) expect(Math.hypot(Math.max(Math.abs(b.x - c.x) - CARD.w / 2, 0), Math.max(Math.abs(b.z - c.z) - CARD.h / 2, 0))).toBeGreaterThan(BUTTON_R);
          expect(distance(b, l.pots[0])).toBeGreaterThan(9);
        }
  });

  it("a pointed finger finds the seat; the pot, the muck and the seats are told apart", () => {
    for (const tall of [true, false])
      for (let players = 2; players <= 8; players++) {
        const l = tableLayout(players, tall);
        l.seats.forEach((p, i) => {
          for (const q of [p, stackSpot(l, i), betSpot(l, i), extraSpot(l, i)]) expect(seatAt(l, q)).toBe(i);
          for (const t of [potTarget(l), muckTarget(l)]) expect(distance(p, t)).toBeGreaterThan(t.radius);
        });
        expect(seatAt(l, l.front)).toBeNull();
        expect(l.pots.every((p) => Math.hypot(p.x / l.rx, p.z / l.rz) < 0.93 && p.x < 0)).toBe(true);
      }
  });

  it("how hard and how straight a card is thrown decides where it stops", () => {
    for (const tall of [true, false]) {
      const l = tableLayout(6, tall);
      for (const to of l.seats) {
        const d = distance(l.deck, to);
        const at = (speed: number, turn = 0) => {
          const a = Math.atan2(to.x - l.deck.x, l.deck.z - to.z) + turn;
          const v = Math.sqrt(600 * d) * (tall ? 1.8 : 1.2) * speed;
          return landing(l.deck, { x: Math.sin(a) * v, z: -Math.cos(a) * v }, to, tall);
        };
        expect(at(1)).toMatchObject({ how: "good" });
        expect(at(1).miss).toBeLessThan(0.01);
        expect(at(0.2).how).toBe("short");
        expect(at(4).how).toBe("long");
        expect(distance(l.deck, at(0.2))).toBeLessThan(distance(l.deck, at(1)));
        expect(at(1, 0.55).how).toBe("wide");
      }
    }
  });

  it("a throw roughly at the seat a card is due at goes there; at another seat or at nobody it is wrong", () => {
    for (const tall of [true, false])
      for (let players = 2; players <= 8; players++) {
        const l = tableLayout(players, tall);
        const line = l.seats.map((p) => Math.atan2(p.x - l.deck.x, l.deck.z - p.z));
        const thrown = (a: number, due: number | null) => pitchAt(l.deck, { x: Math.sin(a) * 900, z: -Math.cos(a) * 900 }, seatTargets(l), due, tall);
        for (let due = 0; due < players; due++) {
          expect(thrown(line[due], due)).toMatchObject({ place: due });
          for (const other of [due - 1, due + 1].filter((i) => i >= 0 && i < players)) {
            // Straight at the neighbour: that is where it goes, and the rules call it a mistake.
            expect(thrown(line[other], due)).toMatchObject({ place: other });
            // Two thirds of the way over is helped back, but not called good.
            if (Math.abs(line[other] - line[due]) < 0.8) expect(thrown(line[due] + (line[other] - line[due]) * 0.66, due)).toMatchObject({ place: due, landing: { how: "wide" } });
          }
        }
        for (const a of [Math.PI, line[0] - 0.7, line[players - 1] + 0.7]) expect(thrown(a, 0)).toEqual({ wild: true });
        expect(thrown(line[0], null)).toMatchObject({ place: 0 });
      }
  });

  it("a card thrown where nobody sits is a mistake, and comes back", () => {
    const s = until(dealHand(HOLDEM, 6, "showdown", "wild"), "deal");
    const seat = (expectedAction(s) as { to: number }).to;
    const r = perform(s, { type: "card", to: seat, wild: true });
    expect(r.mistake).toBe("wrongWay");
    expect(r.state.hands).toEqual(s.hands);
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
