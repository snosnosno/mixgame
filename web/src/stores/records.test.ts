import { describe, expect, it } from "vitest";
import { progressStats } from "./progress";
import { addTags, applyAnswers, applyDaily, applyResult, dailyKey, joinExams, LATELY, LEGACY_KEY, migrateLegacy, migrateStorage, pruneDaily, recentTag, sanitizePersisted, STORAGE_KEY, TAG_RECENT, type DailyRecord, type DrillRecord } from "./records";

const legacy = JSON.stringify({
  state: { lang: "en", sound: false, highScores: { board: { 3: 12, 4: 7 }, hilo: { 2: 9 }, pot: {} } },
  version: 1,
});

describe("applyResult", () => {
  const at = new Date("2026-12-05T00:00:00Z");
  it("starts a record and tracks the best per player count", () => {
    const first = applyResult(undefined, { players: 3, score: 5, total: 8, at });
    expect(first.isNewBest).toBe(true);
    expect(first.record).toEqual({ best: { 3: 5 }, plays: 1, correct: 5, total: 8, lastPlayed: at.toISOString(), lately: [[5, 8]] });
    const worse = applyResult(first.record, { players: 3, score: 4, total: 6, at });
    expect(worse.isNewBest).toBe(false);
    expect(worse.record.best).toEqual({ 3: 5 });
    expect(worse.record).toMatchObject({ plays: 2, correct: 9, total: 14 });
    const other = applyResult(worse.record, { players: 5, score: 1, total: 3, at });
    expect(other.isNewBest).toBe(true);
    expect(other.record.best).toEqual({ 3: 5, 5: 1 });
  });

  it("a round without the clock counts, but sets no best score", () => {
    const { record, isNewBest } = applyResult({ best: { 4: 7 }, plays: 3, correct: 20, total: 30, lastPlayed: null }, { players: 4, score: 10, total: 10, questions: 10, at: new Date(), unranked: true });
    expect(isNewBest).toBe(false);
    expect(record).toMatchObject({ best: { 4: 7 }, plays: 4, correct: 30, total: 40, perfects: 1 });
  });

  it("keeps the latest plays one by one, without the focus rounds", () => {
    let r: DrillRecord | undefined;
    for (let i = 1; i <= 12; i++) r = applyResult(r, { players: 4, score: i, total: 20, at }).record;
    expect(r!.lately).toEqual(Array.from({ length: LATELY }, (_, i) => [i + 3, 20]));
    expect(applyResult(r, { players: 4, score: 0, total: 20, at, unranked: true, focused: true }).record.lately).toEqual(r!.lately);
    expect(applyResult(r, { players: 4, score: 0, total: 0, at }).record.lately).toEqual(r!.lately);
    expect(sanitizePersisted({ records: { "plo/showdown": r } }).records!["plo/showdown"]).toEqual(r);
    expect(sanitizePersisted({ records: { "plo/showdown": { ...r, lately: [[3, 2], "x", [1], [0, 0], [1, 2]] } } }).records!["plo/showdown"].lately).toEqual([[1, 2]]);
  });

  it("a score of zero is never a new best", () => {
    expect(applyResult(undefined, { players: 2, score: 0, total: 4, at }).isNewBest).toBe(false);
  });
});

describe("mock exams", () => {
  const e = (seed: string, day: number, right = 10) => ({ seed, right, questions: 20, at: `2027-01-0${day}T00:00:00.000Z` });
  it("keeps the first result of each number, and only well-formed ones", () => {
    expect(joinExams([e("AAAAAAAA", 1)], [e("AAAAAAAA", 2, 20), e("BBBBBBBB", 3)])).toEqual([e("AAAAAAAA", 1), e("BBBBBBBB", 3)]);
    expect(sanitizePersisted({ exams: [e("AAAAAAAA", 1), e("bad", 1), e("BBBBBBBB", 1, 21), { ...e("CCCCCCCC", 1), at: "x" }, null] }).exams).toEqual([e("AAAAAAAA", 1)]);
    expect(sanitizePersisted({ exams: "x" })).toEqual({});
  });
});

describe("question types (Phase 7)", () => {
  const at = new Date("2026-12-06T00:00:00Z");
  it("a record saved before Phase 7 (no tags) takes a play with tags", () => {
    const old: DrillRecord = { best: { 4: 7 }, plays: 3, correct: 20, total: 30, lastPlayed: "2026-12-05T00:00:00.000Z" };
    const { record } = applyResult(old, { players: 4, score: 1, total: 3, at, tags: [{ tag: "a", correct: true }, { tag: "b", correct: false }, { tag: "b", correct: false }] });
    expect(record.tags).toEqual({ a: { seen: 1, wrong: 0, last: "1" }, b: { seen: 2, wrong: 2, last: "00" } });
    expect(record).toMatchObject({ plays: 4, correct: 21, total: 33 });
  });

  it("a play without tags leaves the record's shape as it was", () => {
    expect("tags" in applyResult(undefined, { players: 2, score: 1, total: 1, at }).record).toBe(false);
    expect(addTags({ a: { seen: 2, wrong: 1 } }, [{ tag: "a", correct: false }])).toEqual({ a: { seen: 3, wrong: 2, last: "0" } });
  });
});

describe("daily records", () => {
  const run = (score: number, ms: number) => ({ date: "2026-12-06", mix: "eightGame", score, total: 24, ms, at: new Date("2026-12-06T10:00:00Z") });
  it("keeps the best run of the day: more points, then less time", () => {
    const first = applyDaily(undefined, run(10, 90_000));
    expect(first.isNewBest).toBe(true);
    const worse = applyDaily(first.record, run(9, 30_000));
    expect(worse.isNewBest).toBe(false);
    expect(worse.record).toMatchObject({ score: 10, ms: 90_000, plays: 2 });
    const faster = applyDaily(worse.record, run(10, 60_000));
    expect(faster.isNewBest).toBe(true);
    expect(faster.record).toMatchObject({ score: 10, ms: 60_000, plays: 3 });
    expect(dailyKey("2026-12-06", "horse")).toBe("2026-12-06/horse");
  });

  it("prunes to the latest dates", () => {
    const rec = (date: string): DailyRecord => ({ date, mix: "horse", score: 1, total: 2, ms: 1, plays: 1, at: "" });
    const daily = { [dailyKey("2026-12-01", "horse")]: rec("2026-12-01"), [dailyKey("2026-12-03", "horse")]: rec("2026-12-03"), [dailyKey("2026-12-02", "horse")]: rec("2026-12-02") };
    expect(Object.keys(pruneDaily(daily, 2)).sort()).toEqual(["2026-12-02/horse", "2026-12-03/horse"]);
  });
});

describe("migrateLegacy", () => {
  it("moves board reading to plo/showdown and Hi/Low to plo8/showdown", () => {
    expect(migrateLegacy(legacy)).toEqual({
      lang: "en",
      sound: false,
      real: false,
      untimed: false,
      records: {
        "plo/showdown": { best: { 3: 12, 4: 7 }, plays: 0, correct: 0, total: 0, lastPlayed: null },
        "plo8/showdown": { best: { 2: 9 }, plays: 0, correct: 0, total: 0, lastPlayed: null },
      },
      daily: {},
      game: null,
      players: {},
    });
  });

  it("skips malformed values instead of trusting them", () => {
    const bad = JSON.stringify({ state: { lang: "fr", sound: "yes", highScores: { board: { x: 3, 2: "9", 3: -1, 4: 6 }, hilo: [1, 2] } } });
    expect(migrateLegacy(bad)).toEqual({ lang: null, sound: true, real: false, untimed: false, records: { "plo/showdown": { best: { 4: 6 }, plays: 0, correct: 0, total: 0, lastPlayed: null } }, daily: {}, game: null, players: {} });
    expect(migrateLegacy("{not json")).toBeNull();
    expect(migrateLegacy("null")).toBeNull();
    expect(migrateLegacy(null)).toBeNull();
  });
});

describe("migrateStorage", () => {
  const memory = (init: Record<string, string>) => {
    const data = { ...init };
    return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
  };

  it("writes v2 once from the old key and keeps the old key", () => {
    const s = memory({ [LEGACY_KEY]: legacy });
    expect(migrateStorage(s, 2)).toBe(true);
    const v2 = JSON.parse(s.data[STORAGE_KEY]);
    expect(v2.version).toBe(2);
    expect(v2.state.records["plo/showdown"].best[3]).toBe(12);
    expect(s.data[LEGACY_KEY]).toBe(legacy);
    expect(migrateStorage(s, 2)).toBe(false);
  });

  it("never overwrites existing v2 data", () => {
    const s = memory({ [LEGACY_KEY]: legacy, [STORAGE_KEY]: "{}" });
    expect(migrateStorage(s, 2)).toBe(false);
    expect(s.data[STORAGE_KEY]).toBe("{}");
  });

  it("does nothing for a first visit", () => {
    const s = memory({});
    expect(migrateStorage(s, 2)).toBe(false);
    expect(s.data).toEqual({});
  });
});

describe("sanitizePersisted (damaged or hand-edited storage)", () => {
  it("keeps the game and the players picked last", () => {
    expect(sanitizePersisted({ game: "plo5", players: { drill: 3, dealing: 8, other: 4 } })).toEqual({ game: "plo5", players: { drill: 3, dealing: 8 } });
  });

  const good: DrillRecord = { best: { 4: 7 }, plays: 3, correct: 20, total: 30, lastPlayed: "2026-12-05T00:00:00.000Z", tags: { a: { seen: 2, wrong: 1 } } };
  const day: DailyRecord = { date: "2026-12-06", mix: "horse", score: 9, total: 15, ms: 90_000, plays: 1, at: "2026-12-06T09:00:00.000Z" };

  it("keeps a well-formed state as it is", () => {
    const state = {
      lang: "en",
      sound: false,
      theme: "navy",
      cardSkin: "royal-card",
      chipSkin: "midnight-chip",
      avatar: "midnight-owl",
      records: { "plo/showdown": good },
      daily: { [dailyKey(day.date, day.mix)]: day },
      houseRules: { shortDeck: { flushBeatsFullHouse: false, tripsBeatStraight: true } },
    };
    expect(sanitizePersisted(state)).toEqual(state);
  });

  it("anything that is not an object gives nothing (the store keeps its defaults)", () => {
    for (const raw of [null, undefined, "x", 3, [], true]) expect(sanitizePersisted(raw)).toEqual({});
  });

  it("drops fields of the wrong type instead of crashing the screens", () => {
    expect(sanitizePersisted({ real: true })).toMatchObject({ real: true });
    expect(sanitizePersisted({ real: 1 }).real).toBeUndefined();
    expect(sanitizePersisted({ untimed: true })).toMatchObject({ untimed: true });
    expect(sanitizePersisted({ untimed: "yes" }).untimed).toBeUndefined();
    expect(sanitizePersisted({ lang: "fr", sound: "yes", theme: "neon", cardSkin: "royal-table", chipSkin: "royal-card", avatar: "royal-card", game: "../x", players: { drill: 99, dealing: "6" }, records: null, daily: 5, houseRules: { shortDeck: "11" } })).toEqual({ players: {}, records: {}, daily: {} });
  });

  it("drops malformed records and keeps the rest", () => {
    const out = sanitizePersisted({
      records: {
        "plo/showdown": good,
        "nlhe/showdown": { ...good, plays: "3" },
        "o8/payout": { ...good, correct: Number.NaN },
        "stud/sidePot": { ...good, lastPlayed: "not a date" },
        "bad key with spaces": good,
        razz: good,
        "lhe/fixedLimit": { ...good, best: { 0: 4, 3: -1, 11: 2, x: 1, 5: 6 }, tags: { a: { seen: 1, wrong: 4 }, b: { seen: 3, wrong: 1 }, c: null } },
      },
    });
    expect(Object.keys(out.records!)).toEqual(["plo/showdown", "lhe/fixedLimit"]);
    expect(out.records!["lhe/fixedLimit"].best).toEqual({ 5: 6 });
    expect(out.records!["lhe/fixedLimit"].tags).toEqual({ b: { seen: 3, wrong: 1 } });
  });

  it("O8 records fold into PLO8 and removed drills are dropped (3.2)", () => {
    const r = (plays: number, best: number, lastPlayed: string | null = null) => ({ best: { 4: best }, plays, correct: plays, total: plays, lastPlayed });
    const out = sanitizePersisted({
      records: {
        "o8/showdown": r(2, 9, "2026-12-01T00:00:00.000Z"),
        "plo8/showdown": r(3, 5, "2026-12-02T00:00:00.000Z"),
        "o8/payout": r(1, 4),
        "o8/fixedLimit": r(5, 7),
        "27td/lowCompare": r(4, 6),
        "badugi/lowCompare": r(4, 6),
        "stud8/lowCompare": r(1, 3),
      },
    }).records!;
    expect(Object.keys(out).sort()).toEqual(["plo8/payout", "plo8/showdown", "stud8/lowCompare"]);
    expect(out["plo8/showdown"]).toEqual({ best: { 4: 9 }, plays: 5, correct: 5, total: 5, lastPlayed: "2026-12-02T00:00:00.000Z" });
  });

  it("a record carried over from the old app (no tags, lastPlayed null) loads unchanged", () => {
    const old = { best: { 3: 12 }, plays: 0, correct: 0, total: 0, lastPlayed: null };
    expect(sanitizePersisted({ records: { "plo/showdown": old } }).records).toEqual({ "plo/showdown": old });
  });

  it("daily runs must match their key and have sane values", () => {
    const out = sanitizePersisted({
      daily: {
        "2026-12-06/horse": day,
        "2026-12-07/horse": day,
        "2026-12-06/eightGame": { ...day, mix: "eightGame", ms: -1 },
        "x/horse": { ...day, date: "x" },
      },
    });
    expect(out.daily).toEqual({ "2026-12-06/horse": day });
  });

  it("never copies __proto__ keys from parsed JSON", () => {
    const raw = JSON.parse('{"records":{"__proto__":{"plays":1,"correct":1,"total":1,"best":{}}},"daily":{"__proto__":{}}}');
    const out = sanitizePersisted(raw);
    expect(Object.keys(out.records!)).toEqual([]);
    expect(({} as Record<string, unknown>).plays).toBeUndefined();
  });
});

describe("side pots become one drill (3.1)", () => {
  it("adds the old per-game side-pot records into the shared one", () => {
    const rec = (over: Partial<DrillRecord>): DrillRecord => ({ best: {}, plays: 0, correct: 0, total: 0, lastPlayed: null, ...over });
    const out = sanitizePersisted({
      records: {
        "nlhe/sidePot": rec({ best: { 4: 5 }, plays: 1, correct: 5, total: 6, lastPlayed: "2026-12-01T00:00:00.000Z" }),
        "plo/sidePot": rec({ best: { 4: 7, 5: 3 }, plays: 2, correct: 10, total: 12, lastPlayed: "2026-12-03T00:00:00.000Z", tags: { layers: { seen: 2, wrong: 1 } } }),
        "razz/showdown": rec({ plays: 1, correct: 1, total: 1 }),
      },
    });
    expect(Object.keys(out.records!).sort()).toEqual(["nlhe/sidePot", "razz/showdown"]);
    expect(out.records!["nlhe/sidePot"]).toEqual({
      best: { 4: 7, 5: 3 },
      plays: 3,
      correct: 15,
      total: 18,
      lastPlayed: "2026-12-03T00:00:00.000Z",
      tags: { layers: { seen: 2, wrong: 1 } },
    });
  });
});

describe("drills shared between games keep one record", () => {
  const rec = (over: Partial<DrillRecord>): DrillRecord => ({ best: {}, plays: 0, correct: 0, total: 0, lastPlayed: null, ...over });
  const old = {
    "plo/potLimit": rec({ best: { 4: 5 }, plays: 1, correct: 5, total: 6, lastPlayed: "2026-12-01T00:00:00.000Z" }),
    "plo5/potLimit": rec({ best: { 4: 7 }, plays: 2, correct: 10, total: 12, lastPlayed: "2026-12-03T00:00:00.000Z" }),
    "badugi/fixedLimit": rec({ best: { 4: 3 }, plays: 1, correct: 3, total: 4, lastPlayed: "2026-12-02T00:00:00.000Z" }),
    "stud/fixedLimit": rec({ plays: 1, correct: 1, total: 1 }),
  };
  const out = sanitizePersisted({ records: old }).records!;

  it("adds them up under the home game", () => {
    expect(out["plo/potLimit"]).toEqual({ best: { 4: 7 }, plays: 3, correct: 15, total: 18, lastPlayed: "2026-12-03T00:00:00.000Z" });
    expect(out["27td/fixedLimit"]).toMatchObject({ plays: 1, correct: 3 });
    expect(out["stud/fixedLimit"]).toEqual(old["stud/fixedLimit"]);
  });

  it("no point or play is lost or doubled, however often it loads", () => {
    const sums = (r: Record<string, DrillRecord>) => Object.values(r).reduce((n, x) => [n[0] + x.plays, n[1] + x.correct, n[2] + x.total], [0, 0, 0]);
    expect(sums(out)).toEqual(sums(old));
    expect(sanitizePersisted({ records: out }).records).toEqual(out);
  });

  it("the games they were played in still count for the badges", () => {
    expect(progressStats({ records: out, daily: {} }).variantsPlayed).toBe(5); // plo, plo5, badugi, 27td, stud
    expect(out["plo5/potLimit"]).toEqual(rec({ lastPlayed: "2026-12-03T00:00:00.000Z" }));
  });
});

describe("latest answers by type", () => {
  const answers = (bits: string) => [...bits].map((b) => ({ tag: "a", correct: b === "1" }));

  it("keeps the latest answers, so practising a weakness away shows", () => {
    const c = addTags(addTags(undefined, answers("0".repeat(15))), answers("1".repeat(TAG_RECENT))).a;
    expect(c).toEqual({ seen: 15 + TAG_RECENT, wrong: 15, last: "1".repeat(TAG_RECENT) });
    expect(recentTag(c)).toEqual({ seen: TAG_RECENT, wrong: 0 });
  });

  it("fills in older counts at their average", () => {
    expect(recentTag({ seen: 8, wrong: 4 })).toEqual({ seen: 8, wrong: 4 });
    expect(recentTag({ seen: 40, wrong: 20 })).toEqual({ seen: 20, wrong: 10 });
    expect(recentTag(addTags({ a: { seen: 40, wrong: 20 } }, answers("1111110111")).a)).toEqual({ seen: 20, wrong: 6 });
  });

  it("counts a mixed run by type with each game's own practice, and as nothing else", () => {
    const answer = { variant: "plo", drill: "showdown", tag: "kicker", correct: false };
    const before: Record<string, DrillRecord> = { "plo/showdown": { best: { 4: 3 }, plays: 1, correct: 3, total: 4, lastPlayed: null } };
    const after = applyAnswers(before, [answer, { ...answer, variant: "razz", drill: "bringIn", tag: "bringIn", correct: true }]);
    expect(after["plo/showdown"]).toEqual({ ...before["plo/showdown"], tags: { kicker: { seen: 1, wrong: 1, last: "0" } } });
    expect(Object.keys(after)).toHaveLength(2);
    const stats = (records: Record<string, DrillRecord>) => progressStats({ records, daily: {} });
    expect(stats(after)).toEqual(stats(before));
    // Saved and read back unchanged.
    expect(sanitizePersisted({ records: after }).records).toEqual(after);
  });

  it("drops a damaged list of answers and keeps the counts", () => {
    const rec = (last: unknown) => ({ best: {}, plays: 1, correct: 1, total: 2, lastPlayed: null, tags: { a: { seen: 2, wrong: 1, last } } });
    for (const last of [5, "", "01x"]) expect(sanitizePersisted({ records: { "plo/showdown": rec(last) } }).records!["plo/showdown"].tags).toEqual({ a: { seen: 2, wrong: 1 } });
  });
});
