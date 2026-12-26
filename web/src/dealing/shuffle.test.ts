import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { expectedAction, perform, withPrep, type DealAction, type DealState } from "./deal";
import { tableLayout } from "./layout";
import { dealHand, playOut } from "./scenario";
import { ACROSS, DOWN, pilePose, PREP, prepSpots, ribbonPose, riffled, rifflePose, rub, stripSpot, washed, type Pose } from "./shuffle";

const hand = dealHand(6, "showdown", "prep");
const deck = Array.from({ length: 52 }, (_, i) => i);
const at = (n: number): DealState => ({ ...withPrep(hand), prep: n, step: PREP[n] });

describe("getting the deck ready", () => {
  it("goes through every step in order, then deals the same hand", () => {
    let s = withPrep(hand);
    for (const move of PREP) {
      expect(expectedAction(s)).toEqual({ type: "prep", move });
      s = perform(s, { type: "prep", move }).state;
    }
    expect(s).toEqual(hand);
    expect(perform(withPrep(hand), { type: "prep", move: "skip" }).state).toEqual(hand);
    expect(playOut(withPrep(hand))).toEqual(playOut(hand));
  });

  it("names a move out of order and changes nothing", () => {
    const cases: [number, DealAction, string][] = [
      [0, { type: "card", to: 0 }, "shuffleFirst"],
      [4, { type: "prep", move: "strip" }, "riffleNow"],
      [5, { type: "prep", move: "cut" }, "riffleNow"],
      [6, { type: "prep", move: "riffle" }, "stripNow"],
      [8, { type: "prep", move: "riffle" }, "cutNow"],
    ];
    for (const [n, a, mistake] of cases) expect(perform(at(n), a)).toEqual({ state: at(n), mistake });
  });

  it("a riffle keeps all 52 cards and drops the halves in turn", () => {
    const r = riffled(deck);
    expect([...r].sort((a, b) => a - b)).toEqual(deck);
    expect(r.slice(0, 4)).toEqual([0, 26, 1, 27]);
  });

  it("is shuffled lying sideways, the inner ends up, and stripped to the side", () => {
    const s = prepSpots(tableLayout(6, true));
    const [right, left] = [rifflePose(s.base, 51, 1, 1, 0), rifflePose(s.base, 0, 1, 1, 0)];
    for (const p of [right, left, pilePose(s.base, 0)]) expect(p.yaw).toBe(ACROSS);
    expect([Math.sign(right.x), Math.sign(right.pitch), Math.sign(left.x), Math.sign(left.pitch)]).toEqual([1, 1, -1, -1]);
    expect(stripSpot(s, 1)).toEqual({ x: -stripSpot(s, -1).x, z: s.base.z });
  });

  for (const tall of [true, false]) {
    const l = tableLayout(6, tall);
    const s = prepSpots(l);
    const ends = s.row.to;

    it(`the ribbon lies on the table face up and turns over whole (${tall ? "phone" : "wide"})`, () => {
      const up = deck.map((i) => ribbonPose(s, i, ends, -99));
      const down = deck.map((i) => ribbonPose(s, i, ends, 99));
      for (const p of up) expect(Math.hypot(p.x / l.rx, p.z / l.rz)).toBeLessThan(0.9);
      expect(up.every((p) => Math.abs(p.roll) < 0.1)).toBe(true);
      expect(down.every((p) => Math.abs(p.roll - DOWN) < 0.1)).toBe(true);
      // One row, left to right, every card with its own strip showing.
      up.slice(1).forEach((p, i) => expect(p.x - up[i].x).toBeGreaterThan(0.9));
    });

    it(`rubbing all over washes the deck and keeps it on the table; one corner does not (${tall ? "phone" : "wide"})`, () => {
      const noise = createRng("wash");
      const start = deck.map((i) => ribbonPose(s, i, ends, 99));
      const run = (strokes: number, width: number) => {
        let poses: Pose[] = start;
        let moved = deck.map(() => 0);
        let a = { x: -width, z: s.wash.z };
        for (let k = 1; k <= strokes * 20; k++) {
          const b = { x: Math.sin((k / 20) * Math.PI - Math.PI / 2) * width, z: s.wash.z + Math.sin(k / 5) * 9 };
          const r = rub(poses, s.wash, a, b, noise);
          poses = r.poses;
          moved = moved.map((d, i) => d + r.pushed[i]);
          a = b;
        }
        return { poses, moved };
      };
      const all = run(8, s.wash.rx * 0.9);
      expect(washed(all.moved)).toBe(true);
      for (const p of all.poses) expect(Math.hypot((p.x - s.wash.x) / s.wash.rx, (p.z - s.wash.z) / s.wash.rz)).toBeLessThan(1.001);
      expect(washed(run(8, 4).moved)).toBe(false);
    });
  }
});
