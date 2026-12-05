import type { ShortDeckPreset } from "@/poker/rules/houseRules";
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
}

export interface PersistedV2 {
  lang: Lang | null;
  sound: boolean;
  /** Keyed by recordKey(variant, drill), e.g. "plo/showdown". */
  records: Record<string, DrillRecord>;
  /** House-rule option: short-deck ranking (absent = APT text, the default). */
  shortDeck?: ShortDeckPreset;
}

export const STORAGE_KEY = "mixgame-v2";
export const LEGACY_KEY = "plo-practice";

export const recordKey = (variant: string, drill: string) => `${variant}/${drill}`;

export const emptyRecord = (): DrillRecord => ({ best: {}, plays: 0, correct: 0, total: 0, lastPlayed: null });

/** Adds one finished play. Returns the new record and whether the score beat the saved best. */
export function applyResult(
  record: DrillRecord | undefined,
  play: { players: number; score: number; total: number; at: Date },
): { record: DrillRecord; isNewBest: boolean } {
  const prev = record ?? emptyRecord();
  const isNewBest = play.score > (prev.best[play.players] ?? 0);
  return {
    isNewBest,
    record: {
      best: isNewBest ? { ...prev.best, [play.players]: play.score } : prev.best,
      plays: prev.plays + 1,
      correct: prev.correct + play.score,
      total: prev.total + play.total,
      lastPlayed: play.at.toISOString(),
    },
  };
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
