import { describe, expect, it } from "vitest";
import { applyResult, emptyRecord, PERFECT_MIN, sanitizePersisted, type DailyRecord, type DrillRecord } from "./records";
import { BADGES, badgeStates, dailyStreak, experience, gradeFor, longestDailyStreak, newBadges, progressStats, RANKS, rankFor, streakHeat } from "./progress";

const day = (date: string, score = 10): DailyRecord => ({ date, mix: "eightGame", score, total: 21, ms: 60_000, plays: 1, at: `${date}T10:00:00.000Z` });
const dailyOf = (...dates: string[]) => Object.fromEntries(dates.map((d) => [`${d}/eightGame`, day(d)]));
const rec = (over: Partial<DrillRecord> = {}): DrillRecord => ({ ...emptyRecord(), plays: 1, correct: 10, total: 12, ...over });

describe("ranks", () => {
  it("start at trainee and climb at each threshold", () => {
    expect(rankFor(0)).toMatchObject({ rank: "trainee", index: 0, progress: 0 });
    for (const [i, r] of RANKS.entries()) {
      expect(rankFor(r.min).index).toBe(i);
      if (r.min > 0) expect(rankFor(r.min - 1).index).toBe(i - 1);
    }
  });
  it("report the way to the next rank and stop at the top", () => {
    const half = rankFor((RANKS[1].min + RANKS[2].min) / 2);
    expect(half.next?.rank).toBe(RANKS[2].id);
    expect(half.progress).toBeCloseTo(0.5, 1);
    const top = rankFor(RANKS.at(-1)!.min + 999);
    expect(top.next).toBeNull();
    expect(top.progress).toBe(1);
  });
  it("ignores negative or fractional experience", () => {
    expect(rankFor(-5).xp).toBe(0);
    expect(rankFor(24.9).rank).toBe("trainee");
  });
});

describe("experience", () => {
  it("adds every point scored and each daily best", () => {
    expect(experience({ records: { "plo/showdown": rec({ correct: 30 }), "nlhe/noLimit": rec({ correct: 5 }) }, daily: dailyOf("2026-12-01") })).toBe(45);
  });
});

describe("grade", () => {
  it("needs enough questions for S and A", () => {
    expect(gradeFor(10, 10)).toBe("S");
    expect(gradeFor(5, 5)).toBe("B");
    expect(gradeFor(6, 6)).toBe("A");
    expect(gradeFor(19, 20)).toBe("S");
    expect(gradeFor(18, 20)).toBe("A");
    expect(gradeFor(7, 10)).toBe("B");
    expect(gradeFor(5, 10)).toBe("C");
    expect(gradeFor(4, 10)).toBe("D");
    expect(gradeFor(0, 0)).toBe("D");
  });
});

describe("daily streak", () => {
  it("counts days in a row ending today or yesterday", () => {
    const d = dailyOf("2026-12-07", "2026-12-08", "2026-12-09");
    expect(dailyStreak(d, "2026-12-09")).toBe(3);
    expect(dailyStreak(d, "2026-12-10")).toBe(3); // today not played yet: still alive
    expect(dailyStreak(d, "2026-12-11")).toBe(0);
    expect(dailyStreak({}, "2026-12-11")).toBe(0);
  });
  it("crosses month ends and finds the longest run", () => {
    const d = dailyOf("2026-11-29", "2026-11-30", "2026-12-01", "2026-12-05", "2026-12-06");
    expect(dailyStreak(d, "2026-12-01")).toBe(3);
    expect(longestDailyStreak(d)).toBe(3);
    expect(longestDailyStreak({})).toBe(0);
  });
  it("counts a day once when two rotations were played", () => {
    const d = { ...dailyOf("2026-12-01"), "2026-12-01/horse": { ...day("2026-12-01"), mix: "horse" } };
    expect(longestDailyStreak(d)).toBe(1);
  });
});

describe("badges", () => {
  it("none before the first play", () => {
    expect(badgeStates(progressStats({ records: {}, daily: {} })).filter((b) => b.earned)).toEqual([]);
  });
  it("first play, streak, perfect and the game groups", () => {
    const before = progressStats({ records: {}, daily: {} });
    const after = progressStats({
      records: {
        "nlhe/showdown": rec({ bestStreak: 12, perfects: 1 }),
        "plo/showdown": rec(),
        "plo8/showdown": rec(),
        "stud/showdown": rec(),
        "27td/showdown": rec(),
        "badugi/showdown": rec(),
      },
      daily: {},
    });
    const ids = newBadges(before, after).map((b) => b.id);
    expect(ids).toEqual(["firstShift", "streak10", "perfect", "allGroups"]);
    expect(newBadges(after, after)).toEqual([]);
  });
  it("each badge has a reachable goal and a unique id", () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
    for (const b of BADGES) expect(b.goal).toBeGreaterThan(0);
  });
  it("progress is capped at the goal", () => {
    const s = badgeStates(progressStats({ records: { "plo/showdown": rec({ plays: 500, correct: 5000 }) }, daily: {} }));
    for (const b of s) expect(b.value).toBeLessThanOrEqual(b.goal);
  });
});

describe("streak heat", () => {
  it("warms at 3, 5 and 10", () => {
    expect([0, 2, 3, 4, 5, 9, 10, 40].map(streakHeat)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
});

describe("records keep the best streak and perfect games", () => {
  const at = new Date("2026-12-10T00:00:00Z");
  it("best streak is the highest ever, perfects count full-score games", () => {
    let { record } = applyResult(undefined, { players: 4, score: 9, total: 9, at, streak: 9, questions: 9 });
    expect(record).toMatchObject({ bestStreak: 9, perfects: 1 });
    ({ record } = applyResult(record, { players: 4, score: 5, total: 7, at, streak: 4, questions: 7 }));
    expect(record).toMatchObject({ bestStreak: 9, perfects: 1 });
  });
  it("a short perfect game does not count", () => {
    const { record } = applyResult(undefined, { players: 4, score: 3, total: 3, at, streak: 3, questions: PERFECT_MIN - 1 });
    expect(record.perfects).toBeUndefined();
  });
  it("older records without the fields load, bad values are dropped", () => {
    const out = sanitizePersisted({ records: { "plo/showdown": { best: {}, plays: 1, correct: 1, total: 2, lastPlayed: null, bestStreak: -3, perfects: "x" }, "nlhe/showdown": { ...rec(), bestStreak: 7, perfects: 2 } } });
    expect(out.records?.["plo/showdown"]).not.toHaveProperty("bestStreak");
    expect(out.records?.["plo/showdown"]).not.toHaveProperty("perfects");
    expect(out.records?.["nlhe/showdown"]).toMatchObject({ bestStreak: 7, perfects: 2 });
  });
});
