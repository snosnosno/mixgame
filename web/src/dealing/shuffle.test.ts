import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { expectedAction, perform, withPrep, type DealAction, type DealState } from "./deal";
import { tableLayout } from "./layout";
import { along, arcPath, draw, evenGap, follow, judge, movePath, ribbonPose, startPath, type Path } from "./ribbon";
import { dealHand, playOut } from "./scenario";
import { ACROSS, DOWN, pilePose, PREP, prepSpots, riffled, rifflePose, rub, stripSpot, washed, type Pose } from "./shuffle";
import { getVariant } from "@/poker/variants/registry";

const HOLDEM = getVariant("nlhe");

const hand = dealHand(HOLDEM, 6, "showdown", "prep");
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
    const arc = arcPath(s);
    const laid = (wave: number) => deck.map((i) => ribbonPose(arc, i, evenGap(arc), wave));

    it(`the half circle lies on the table face up, tops outward, and turns over whole (${tall ? "phone" : "wide"})`, () => {
      for (const p of laid(-99)) {
        expect(Math.hypot(p.x / l.rx, p.z / l.rz)).toBeLessThan(0.95);
        expect(Math.abs(p.roll)).toBeLessThan(0.1);
        // The top edge of a card points away from the middle of the circle.
        expect(-Math.sin(p.yaw) * p.x - Math.cos(p.yaw) * (p.z - s.arc.z)).toBeGreaterThan(s.arc.r * 0.95);
      }
      expect(laid(999).every((p) => Math.abs(p.roll - DOWN) < 0.1)).toBe(true);
    });

    it(`rubbing all over washes the deck and keeps it on the table; one corner does not (${tall ? "phone" : "wide"})`, () => {
      const noise = createRng("wash");
      const start = laid(999);
      const run = (strokes: number, width: number) => {
        let poses: Pose[] = start;
        let moved = deck.map(() => 0);
        let a = { x: -width, z: s.wash.z };
        for (let k = 1; k <= strokes * 20; k++) {
          const b = { x: Math.sin((k / 20) * Math.PI - Math.PI / 2) * width, z: s.wash.z + Math.sin(k / 5) * s.wash.rz * 0.85 };
          const r = rub(poses, s.wash, a, b, noise);
          poses = r.poses;
          moved = moved.map((d, i) => d + r.pushed[i]);
          a = b;
        }
        return { poses, moved };
      };
      const all = run(8, s.wash.rx * 0.9);
      expect(washed(all.moved)).toBe(true);
      for (const p of all.poses) expect(Math.hypot(p.x / l.rx, p.z / l.rz)).toBeLessThan(0.95);
      expect(washed(run(8, 4).moved)).toBe(false);
    });
  }
});

describe("the spread follows the hand", () => {
  const s = prepSpots(tableLayout(6, true));
  const drawn = (n: number, at: (u: number) => { x: number; z: number }) => Array.from({ length: n }, (_, i) => at((i + 1) / n)).reduce<Path>(draw, startPath(at(0)));
  const bow = (u: number, wobble = 0) => ({ x: -Math.cos(u * Math.PI) * s.arc.r + Math.sin(u * 90) * wobble, z: s.arc.z - Math.sin(u * Math.PI) * s.arc.r });
  const line = (u: number, width: number) => ({ x: (u - 0.5) * width, z: 24 });

  it("any shape is taken, and all 52 cards end up along it", () => {
    const zigzag = drawn(80, (u) => ({ x: (u - 0.5) * 50, z: 24 + Math.sin(u * 12) * 6 }));
    const poses = deck.map((i) => ribbonPose(zigzag, i, evenGap(zigzag), -99));
    expect(poses[51]).toMatchObject(along(zigzag, zigzag.length));
    poses.slice(1).forEach((p, i) => expect(Math.hypot(p.x - poses[i].x, p.z - poses[i].z)).toBeLessThan(evenGap(zigzag) + 0.01));
  });

  it("an even half circle scores best, by hand too; flat, cramped, hollow and crossed ones score less", () => {
    const model = judge(arcPath(s));
    expect(model).toEqual({ seen: 52, of: 52, score: 100 });
    const hand = judge(drawn(90, (u) => bow(u, 0.3)));
    const flat = judge(drawn(60, (u) => line(u, 56)));
    const cramped = judge(drawn(40, (u) => line(u, 26)));
    const hollow = judge(drawn(90, (u) => ({ ...bow(u), z: 12 + Math.sin(u * Math.PI) * s.arc.r })));
    const loop = judge(drawn(120, (u) => ({ x: -Math.cos(u * 4 * Math.PI) * 12, z: 24 - Math.sin(u * 4 * Math.PI) * 12 })));
    expect(hand.score).toBeGreaterThanOrEqual(90);
    expect(flat.score).toBeLessThan(85);
    expect(flat.score).toBeGreaterThan(cramped.score);
    expect(cramped.seen).toBeLessThan(10);
    expect(hollow.score).toBeLessThan(flat.score);
    expect(loop.seen).toBeLessThan(40);
  });

  it("a bow drawn far beyond the wash is washed by rubbing the middle", () => {
    const deep = drawn(90, (u) => ({ x: bow(u).x, z: s.arc.z - Math.sin(u * Math.PI) * 42 }));
    let poses = deck.map((i) => ribbonPose(deep, i, evenGap(deep), 999));
    let moved = deck.map(() => 0);
    let from = { x: -20, z: s.wash.z };
    for (let k = 1; k <= 400 && !washed(moved); k++) {
      const to = { x: -Math.cos(k / 9) * 20, z: s.wash.z + Math.sin(k / 2.3) * 8 };
      const r = rub(poses, s.wash, from, to, () => 0.5);
      [poses, moved, from] = [r.poses, moved.map((d, i) => d + r.pushed[i]), to];
    }
    expect(washed(moved)).toBe(true);
  });

  it("a jerk of the finger at the start costs little", () => {
    for (const [x, z] of [[-3, 1], [2, 3], [0, 3]]) {
      const jerk = drawn(90, (u) => (u < 0.03 ? { x: -s.arc.r + x, z: s.arc.z + z } : bow(u)));
      expect(judge(jerk).score).toBeGreaterThan(80);
    }
  });

  it("a wide spread stays on the cloth when the screen is turned, and can still be followed; so can a loop", () => {
    const wide = prepSpots(tableLayout(6, false));
    const tall = tableLayout(6, true);
    const moved = movePath(drawn(60, (u) => ({ x: -wide.arc.r + u * 80, z: wide.arc.z - u * 8 })), wide.arc, s.arc, tall);
    for (const p of moved.points) expect(Math.hypot(p.x / tall.rx, p.z / tall.rz)).toBeLessThan(0.861);
    expect(deck.every((i) => Number.isFinite(ribbonPose(moved, i, evenGap(moved), 9).x))).toBe(true);
    const loop = drawn(90, (u) => ({ x: -Math.cos(u * 2 * Math.PI) * 18, z: 24 - Math.sin(u * 2 * Math.PI) * 18 }));
    expect(follow(loop, { x: -6, z: 24 }, 0)).toBeLessThan(26);
  });

  it("turning over goes on with the hand, along the cards or straight across", () => {
    // A half circle drawn on the screen is a deeper bow on the table.
    for (const deep of [1, 1.5]) {
      const over = (u: number) => ({ x: bow(u).x, z: s.arc.z - Math.sin(u * Math.PI) * s.arc.r * deep });
      const arc = drawn(90, over);
      for (const way of [over, (u: number) => ({ x: (2 * u - 1) * s.arc.r, z: s.arc.z - 2 * u })]) {
        let at = 0;
        for (let i = 0; i <= 16; i++) {
          const next = follow(arc, way(i / 16), at);
          expect(next).toBeGreaterThanOrEqual(at);
          at = next;
          // The cards keep up with the hand all the way.
          expect(Math.abs(at / arc.length - i / 16)).toBeLessThan(0.17);
        }
        expect(at).toBeGreaterThan(arc.length - 2);
      }
    }
  });
});
