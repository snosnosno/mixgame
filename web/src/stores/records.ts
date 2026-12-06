/**
 * Saved progress (plan/02-architecture.md §7). Pure functions so migration and scoring are tested
 * without a browser; stores/settings.ts wires them into zustand.
 */

export type Lang = "ko" | "en";

export interface DrillRecord {
  /** Best score per player count, e.g. best[4]. */
  best: Record<number, number>;
  plays: number;
  /** Points scored and points possible over every play (accuracy = correct / total). */
  correct: number;
  total: number;
  /** ISO time of the last finished play; null for records carried over from the old app. */
  lastPlayed: string | null;
  /**
   * Answers by question type (DrillUI.tag), for the weakness analysis. Added in Phase 7 and
   * optional, so records saved before it load unchanged.
   */
  tags?: Record<string, TagCount>;
}

export interface TagCount {
  seen: number;
  wrong: number;
}

/** One finished "today's mix" run: the best per date and rotation is kept (S11). */
export interface DailyRecord {
  date: string;
  mix: string;
  score: number;
  total: number;
  /** Time taken in milliseconds (a tie on score goes to the faster run). */
  ms: number;
  plays: number;
  /** ISO time of the last finished run. */
  at: string;
}

export interface PersistedV2 {
  lang: Lang | null;
  sound: boolean;
  /** Keyed by recordKey(variant, drill), e.g. "plo/showdown". */
  records: Record<string, DrillRecord>;
  /** Keyed by dailyKey(date, mix), e.g. "2026-12-06/eightGame". Absent in states saved before Phase 7. */
  daily: Record<string, DailyRecord>;
}

export const STORAGE_KEY = "mixgame-v2";
export const LEGACY_KEY = "plo-practice";

export const recordKey = (variant: string, drill: string) => `${variant}/${drill}`;

export const emptyRecord = (): DrillRecord => ({ best: {}, plays: 0, correct: 0, total: 0, lastPlayed: null });

/** One answered question's type and whether it was right (DrillUI.tag). */
export interface TaggedAnswer {
  tag: string;
  correct: boolean;
}

/** Adds answers to the per-type counts. */
export function addTags(prev: Record<string, TagCount> | undefined, answers: readonly TaggedAnswer[]): Record<string, TagCount> {
  const out: Record<string, TagCount> = { ...prev };
  for (const { tag, correct } of answers) {
    const c = out[tag] ?? { seen: 0, wrong: 0 };
    out[tag] = { seen: c.seen + 1, wrong: c.wrong + (correct ? 0 : 1) };
  }
  return out;
}

/** Adds one finished play. Returns the new record and whether the score beat the saved best. */
export function applyResult(
  record: DrillRecord | undefined,
  play: { players: number; score: number; total: number; at: Date; tags?: readonly TaggedAnswer[] },
): { record: DrillRecord; isNewBest: boolean } {
  const prev = record ?? emptyRecord();
  const isNewBest = play.score > (prev.best[play.players] ?? 0);
  const tags = play.tags && play.tags.length > 0 ? addTags(prev.tags, play.tags) : prev.tags;
  return {
    isNewBest,
    record: {
      best: isNewBest ? { ...prev.best, [play.players]: play.score } : prev.best,
      plays: prev.plays + 1,
      correct: prev.correct + play.score,
      total: prev.total + play.total,
      lastPlayed: play.at.toISOString(),
      ...(tags ? { tags } : {}),
    },
  };
}

export const dailyKey = (date: string, mix: string) => `${date}/${mix}`;

/** Better run: more points, then less time. */
const beats = (a: { score: number; ms: number }, b: { score: number; ms: number }) => a.score > b.score || (a.score === b.score && a.ms < b.ms);

/** Adds a finished daily run; the record keeps the best run of that date and rotation. */
export function applyDaily(
  prev: DailyRecord | undefined,
  run: { date: string; mix: string; score: number; total: number; ms: number; at: Date },
): { record: DailyRecord; isNewBest: boolean } {
  const isNewBest = !prev || beats(run, prev);
  const best = isNewBest ? run : prev;
  return {
    isNewBest,
    record: { date: run.date, mix: run.mix, score: best.score, total: best.total, ms: best.ms, plays: (prev?.plays ?? 0) + 1, at: run.at.toISOString() },
  };
}

/** Keeps the daily records of the latest `keep` dates (the store would otherwise grow by a key a day). */
export function pruneDaily(daily: Record<string, DailyRecord>, keep = 90): Record<string, DailyRecord> {
  const dates = [...new Set(Object.values(daily).map((d) => d.date))].sort().reverse().slice(0, keep);
  const kept = new Set(dates);
  return Object.fromEntries(Object.entries(daily).filter(([, d]) => kept.has(d.date)));
}

/** Old games → new drills: board reading was PLO high, Hi/Low was Omaha hi-lo. */
const LEGACY_GAMES = { board: recordKey("plo", "showdown"), hilo: recordKey("o8", "showdown") } as const;

const isScoreMap = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Converts the old "plo-practice" saved state ({ state: { lang, sound, highScores } }) to v2.
 * Anything malformed is skipped rather than trusted; returns null when nothing is usable.
 */
export function migrateLegacy(raw: string | null): PersistedV2 | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const state = isScoreMap(parsed) && isScoreMap(parsed.state) ? parsed.state : null;
  if (!state) return null;
  const records: Record<string, DrillRecord> = {};
  const highScores = isScoreMap(state.highScores) ? state.highScores : {};
  for (const [game, key] of Object.entries(LEGACY_GAMES)) {
    const scores = highScores[game];
    if (!isScoreMap(scores)) continue;
    const best: Record<number, number> = {};
    for (const [players, score] of Object.entries(scores)) {
      const n = Number(players);
      if (Number.isInteger(n) && n > 0 && typeof score === "number" && Number.isFinite(score) && score > 0) best[n] = score;
    }
    if (Object.keys(best).length > 0) records[key] = { ...emptyRecord(), best };
  }
  return {
    lang: state.lang === "ko" || state.lang === "en" ? state.lang : null,
    sound: typeof state.sound === "boolean" ? state.sound : true,
    records,
    daily: {},
  };
}

/** Writes the migrated v2 state once, before the store first loads. The old key is left in place. */
export function migrateStorage(storage: Pick<Storage, "getItem" | "setItem">, version: number): boolean {
  if (storage.getItem(STORAGE_KEY) !== null) return false;
  const migrated = migrateLegacy(storage.getItem(LEGACY_KEY));
  if (!migrated) return false;
  storage.setItem(STORAGE_KEY, JSON.stringify({ state: migrated, version }));
  return true;
}
