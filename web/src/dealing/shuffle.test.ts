import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { expectedAction, perform, withPrep, type DealAction, type DealState } from "./deal";
import { tableLayout } from "./layout";
import { dealHand, playOut } from "./scenario";
import { DOWN, PREP, prepSpots, ribbonPose, riffled, rub, washed, type Pose } from "./shuffle";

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

  for (const tall of [true, false]) {
    const l = tableLayout(6, tall);
    const s = prepSpots(l);
    const ends = s.rows.map((r) => r.to);

    it(`the ribbon lies on the table face up and turns over whole (${tall ? "phone" : "wide"})`, () => {
      const up = deck.map((i) => ribbonPose(s, i, ends, -99));
      const down = deck.map((i) => ribbonPose(s, i, ends, 99));
      for (const p of up) expect(Math.hypot(p.x / l.rx, p.z / l.rz)).toBeLessThan(0.9);
      expect(up.every((p) => Math.abs(p.roll) < 0.1)).toBe(true);
      expect(down.every((p) => Math.abs(p.roll - DOWN) < 0.1)).toBe(true);
      expect(new Set(up.map((p) => `${p.x.toFixed(2)}:${p.z.toFixed(1)}`)).size).toBe(52);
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
