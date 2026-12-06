import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant, MIXES } from "@/poker/variants/registry";
import { drillFor } from "../registry";
import { dailyPlan, dayNumber, isDateString, isMixId, localDateString, MIX_IDS, subtotals, totalQuestions, weakestSegment } from "./daily";

describe("today's mix schedule", () => {
  it("is the same for everyone on the same date and rotation", () => {
    expect(dailyPlan("2026-12-06", "eightGame")).toEqual(dailyPlan("2026-12-06", "eightGame"));
    expect(dailyPlan("2026-12-06", "horse")).toEqual(dailyPlan("2026-12-06", "horse"));
  });

  it("plays every game of the mix once, in the mix's order, starting at a game set by the date", () => {
    for (const mix of MIX_IDS) {
      const games = MIXES[mix];
      for (let d = 0; d < 20; d++) {
        const date = `2026-12-${String(d + 1).padStart(2, "0")}`;
        const order = dailyPlan(date, mix).segments.map((s) => s.variant);
        const start = games.indexOf(order[0] as never);
        expect(order).toEqual([...games.slice(start), ...games.slice(0, start)]);
        expect(start).toBe(dayNumber(date) % games.length);
      }
    }
  });

  it("the next day starts one game later", () => {
    const a = dailyPlan("2026-12-06", "horse").segments[1].variant;
    expect(dailyPlan("2026-12-07", "horse").segments[0].variant).toBe(a);
  });

  it("each game gets a playable drill, a player count it allows and its own seed", () => {
    for (const mix of MIX_IDS) {
      for (let d = 1; d <= 28; d++) {
        const plan = dailyPlan(`2027-02-${String(d).padStart(2, "0")}`, mix);
        const seeds = new Set(plan.segments.map((s) => s.seed));
        expect(seeds.size).toBe(plan.segments.length);
        for (const s of plan.segments) {
          const spec = getVariant(s.variant);
          const def = drillFor(spec, s.drill);
          expect(def).not.toBeNull();
          const [min, max] = def!.playerRange(spec);
          expect(s.players).toBeGreaterThanOrEqual(min);
          expect(s.players).toBeLessThanOrEqual(max);
          expect(s.seed).toBe(`daily:${plan.date}:${mix}:${s.variant}`);
          // The questions themselves are reproducible from the seed alone.
          const q = (n: number) => def!.generate(spec, createRng(`${s.seed}:${n}`), { players: s.players, rules: APT_HOUSE_RULES });
          expect(q(1)).toEqual(q(1));
        }
        expect(totalQuestions(plan)).toBe(plan.segments.length * 3);
      }
    }
  });

  it("uses more than one drill over a month", () => {
    const drills = new Set<string>();
    for (let d = 1; d <= 30; d++) dailyPlan(`2026-11-${String(d).padStart(2, "0")}`).segments.forEach((s) => drills.add(s.drill));
    expect(drills.size).toBeGreaterThan(1);
  });

  it("reads dates in the player's time zone and checks them", () => {
    expect(localDateString(new Date(2026, 11, 6, 23, 59))).toBe("2026-12-06");
    expect(localDateString(new Date(2027, 0, 1, 0, 0))).toBe("2027-01-01");
    expect(isDateString("2026-12-06")).toBe(true);
    expect(isDateString("2026-13-40")).toBe(false);
    expect(isDateString("2026-02-30")).toBe(false);
    expect(isDateString("daily")).toBe(false);
    expect(() => dailyPlan("nope")).toThrow();
    expect(isMixId("horse")).toBe(true);
    expect(isMixId("9game")).toBe(false);
    expect(isMixId(null)).toBe(false);
  });
});

describe("subtotals", () => {
  const plan = dailyPlan("2026-12-06", "horse");
  it("adds up points per game and finds the weakest", () => {
    const answers = [
      { segment: 0, score: 1, possible: 1 },
      { segment: 0, score: 1, possible: 1 },
      { segment: 1, score: 0, possible: 2 },
      { segment: 2, score: 1, possible: 2 },
    ];
    const subs = subtotals(plan, answers);
    expect(subs).toHaveLength(5);
    expect(subs[0]).toEqual({ segment: 0, score: 2, possible: 2 });
    expect(subs[1]).toEqual({ segment: 1, score: 0, possible: 2 });
    expect(subs[4]).toEqual({ segment: 4, score: 0, possible: 0 });
    expect(weakestSegment(subs)).toBe(1);
    expect(weakestSegment(subtotals(plan, answers.slice(0, 2)))).toBeNull();
  });
});
