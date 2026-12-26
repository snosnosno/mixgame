import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { GROUPS, groupFor } from "@/lib/groups";
import { getVariant } from "@/poker/variants/registry";
import { drillFor } from "../registry";
import { EXAM_GAMES, EXAM_QUESTIONS, examPlan, examResult, isExamSeed, PASS_PERCENT, randomExamSeed } from "./exam";

const rng = createRng("exam-test");
const seeds = Array.from({ length: 200 }, () => randomExamSeed(rng));

describe("mock exam", () => {
  it("exam numbers are 8 readable characters and round-trip", () => {
    for (const s of seeds) expect(isExamSeed(s)).toBe(true);
    expect(isExamSeed("abc")).toBe(false);
    expect(isExamSeed("K7MQ2XR0")).toBe(false); // 0 is left out: it reads like O
    expect(isExamSeed(null)).toBe(false);
    expect(() => examPlan("nope")).toThrow();
  });

  it("the same number gives the same exam; a different one a different exam", () => {
    expect(examPlan("K7MQ2XRA")).toEqual(examPlan("K7MQ2XRA"));
    expect(examPlan("K7MQ2XRA")).not.toEqual(examPlan("K7MQ2XRB"));
  });

  it("exam numbers already shared keep their exam: a drill added later must not change it", () => {
    const plan = (seed: string) => examPlan(seed).segments.map((x) => `${x.variant}/${x.drill}`).join(" ");
    expect(["K7MQ2XRA", "K7MQ2XRB", "ABCDEFGH", "PLQ8NLHE"].map(plan)).toMatchInlineSnapshot(`
      [
        "shortdeck/showdown plo5/handName stud/bringIn 27td/drawShortage 27sd/noLimit badugi/fixedLimit razz/lowCompare stud8/lowCompare bigo/potLimit badeucey/payout",
        "shortdeck/noLimit nlhe/sidePot 27td/drawShortage 27sd/payout badugi/showdown badacey/fixedLimit plo8/potLimit stud/bringIn badeucey/drawShortage plodb/showdown",
        "plo8/payout plo8db/payout badugi/fixedLimit stud8/lowCompare plo6/potLimit 27sd/noLimit shortdeck/handName nlhe/sidePot badacey/showdown 27td/drawShortage",
        "plodb/payout nlhe/sidePot 27td/fixedLimit 27sd/noLimit razz/lowCompare badeucey/drawShortage plo/potLimit plo8/handName badugi/payout plo5/showdown",
      ]
    `);
  });

  it("every exam has ten different games from every group, 20 questions, a POT! and a showdown block", () => {
    for (const s of seeds) {
      const plan = examPlan(s);
      const games = plan.segments.map((x) => x.variant);
      expect(new Set(games).size).toBe(EXAM_GAMES);
      expect(new Set(games.map((g) => groupFor(g).id)).size).toBe(GROUPS.length);
      expect(plan.segments.reduce((n, x) => n + x.questions, 0)).toBe(EXAM_QUESTIONS);
      const drills = plan.segments.map((x) => x.drill);
      expect(drills, s).toContain("potLimit");
      expect(drills).toContain("showdown");
      expect(drills).not.toContain("showdownOrder");
    }
  });

  it("every question can be dealt with the plan's player count", () => {
    for (const s of seeds.slice(0, 5)) {
      for (const seg of examPlan(s).segments) {
        const spec = getVariant(seg.variant);
        const def = drillFor(spec, seg.drill)!;
        const [min, max] = def.playerRange(spec);
        expect(seg.players).toBeGreaterThanOrEqual(min);
        expect(seg.players).toBeLessThanOrEqual(max);
        for (let n = 1; n <= seg.questions; n++) expect(def.generate(spec, createRng(`${seg.seed}:${n}`), { players: seg.players, rules: APT_HOUSE_RULES })).toBeTruthy();
      }
    }
  });

  it("passes at 80% of the questions with full points; partial points are not right", () => {
    const row = (right: number, of: number) => Array.from({ length: of }, (_, i) => (i < right ? { score: 2, possible: 2 } : { score: 1, possible: 2 }));
    expect(PASS_PERCENT).toBe(80);
    expect(examResult(row(16, 20))).toEqual({ right: 16, questions: 20, percent: 80, passed: true });
    expect(examResult(row(15, 20))).toEqual({ right: 15, questions: 20, percent: 75, passed: false });
    expect(examResult(row(20, 20)).passed).toBe(true);
    expect(examResult([])).toEqual({ right: 0, questions: 0, percent: 0, passed: false });
    expect(examResult([{ score: 0, possible: 0 }]).passed).toBe(false);
  });
});
