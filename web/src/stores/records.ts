/**
 * Saved progress (plan/02-architecture.md §7). Pure functions so migration and scoring are tested
 * without a browser; stores/settings.ts wires them into zustand.
 */

import { isAvatarId, isCardSkinId, isChipSkinId, isThemeId, type AvatarId, type CardSkinId, type ChipSkinId, type ThemeId } from "@/credits/catalog";
import { drillHome } from "@/poker/variants/registry";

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
  /** Most right answers in a row in one play (3.5, optional: older records load unchanged). */
  bestStreak?: number;
  /** Plays with every question right (at least PERFECT_MIN questions). */
  perfects?: number;
  /** Points scored and possible in the latest plays, oldest first, at most LATELY (absent in older records). A focus round is left out: its questions are harder on purpose. */
  lately?: [number, number][];
}

/** How many of the latest plays are kept one by one. */
export const LATELY = 10;

/** A perfect game needs at least this many questions, so one lucky answer does not count. */
export const PERFECT_MIN = 8;

export interface TagCount {
  seen: number;
  wrong: number;
  /** The latest answers, oldest first: "1" right, "0" wrong, at most TAG_RECENT (absent in older records). */
  last?: string;
}

/** A weakness is judged by this many latest answers, so practising it away shows. */
export const TAG_RECENT = 20;

/** Seen and wrong among the latest answers; what older records did not keep in order is filled in at their average. */
export function recentTag({ seen, wrong, last = "" }: TagCount): { seen: number; wrong: number } {
  const missed = [...last].filter((x) => x === "0").length;
  const before = Math.max(0, seen - last.length);
  const fill = Math.min(before, TAG_RECENT - last.length);
  return { seen: last.length + fill, wrong: missed + (before > 0 ? Math.round((fill * Math.min(before, Math.max(0, wrong - missed))) / before) : 0) };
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

/** One mock exam taken: the first result of its number, since the questions are known after that. */
export interface ExamRecord {
  seed: string;
  right: number;
  questions: number;
  /** ISO time it was finished. */
  at: string;
}

/** The latest exams kept. */
export const EXAMS_MAX = 200;

/** Joins exams, oldest first: the first result of each number stands. */
export function joinExams(...lists: (readonly ExamRecord[])[]): ExamRecord[] {
  const first = new Map<string, ExamRecord>();
  for (const e of lists.flat().sort((a, b) => a.at.localeCompare(b.at))) if (!first.has(e.seed)) first.set(e.seed, e);
  return [...first.values()].slice(-EXAMS_MAX);
}

export interface PersistedV2 {
  lang: Lang | null;
  sound: boolean;
  /** 3D dealing as at a real table: nothing is said that a dealer has to see. */
  real: boolean;
  /** Drills without the clock: a fixed number of questions, each with its explanation. */
  untimed: boolean;
  /** Keyed by recordKey(variant, drill), e.g. "plo/showdown". */
  records: Record<string, DrillRecord>;
  /** Keyed by dailyKey(date, mix), e.g. "2026-12-06/eightGame". Absent in states saved before Phase 7. */
  daily: Record<string, DailyRecord>;
  /** Mock exams, oldest first (absent in older states). */
  exams?: ExamRecord[];
  /** The game picked last on the home page or for a hand. */
  game: string | null;
  /** Players picked last, for the drills and for dealing. */
  players: Partial<Record<PlayersFor, number>>;
}
export type PlayersFor = "drill" | "dealing";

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
    out[tag] = { seen: c.seen + 1, wrong: c.wrong + (correct ? 0 : 1), last: `${c.last ?? ""}${correct ? 1 : 0}`.slice(-TAG_RECENT) };
  }
  return out;
}

/** An answer in a run of several games (today's mix, the mock exam). */
export interface GameAnswer extends TaggedAnswer {
  variant: string;
  drill: string;
}

/** Counts a mixed run's answers by type with each game's own practice. Nothing else of the record changes: the run is no play of that practice. */
export function applyAnswers(records: Record<string, DrillRecord>, answers: readonly GameAnswer[]): Record<string, DrillRecord> {
  const out = { ...records };
  for (const a of answers) {
    const key = recordKey(drillHome(a.variant, a.drill), a.drill);
    const r = out[key] ?? emptyRecord();
    out[key] = { ...r, tags: addTags(r.tags, [a]) };
  }
  return out;
}

/** Adds one finished play. Returns the new record and whether the score beat the saved best. */
export function applyResult(
  record: DrillRecord | undefined,
  play: { players: number; score: number; total: number; at: Date; tags?: readonly TaggedAnswer[]; streak?: number; questions?: number; /** No best score: that one is for 60 seconds of every type of question. */ unranked?: boolean; /** More questions of one type than usual. */ focused?: boolean },
): { record: DrillRecord; isNewBest: boolean } {
  const prev = record ?? emptyRecord();
  const isNewBest = !play.unranked && play.score > (prev.best[play.players] ?? 0);
  const tags = play.tags && play.tags.length > 0 ? addTags(prev.tags, play.tags) : prev.tags;
  const bestStreak = Math.max(prev.bestStreak ?? 0, play.streak ?? 0);
  const perfect = (play.questions ?? 0) >= PERFECT_MIN && play.total > 0 && play.score === play.total;
  const perfects = (prev.perfects ?? 0) + (perfect ? 1 : 0);
  const lately: [number, number][] = play.focused || play.total <= 0 ? (prev.lately ?? []) : [...(prev.lately ?? []), [play.score, play.total] as [number, number]].slice(-LATELY);
  return {
    isNewBest,
    record: {
      best: isNewBest ? { ...prev.best, [play.players]: play.score } : prev.best,
      plays: prev.plays + 1,
      correct: prev.correct + play.score,
      total: prev.total + play.total,
      lastPlayed: play.at.toISOString(),
      ...(tags ? { tags } : {}),
      ...(bestStreak > 0 ? { bestStreak } : {}),
      ...(perfects > 0 ? { perfects } : {}),
      ...(lately.length > 0 ? { lately } : {}),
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

/** Old games → new drills: board reading was PLO high, Hi/Low was Omaha hi-lo (PLO8 since O8 left in 3.2). */
const LEGACY_GAMES = { board: recordKey("plo", "showdown"), hilo: recordKey("plo8", "showdown") } as const;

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
    real: false,
    untimed: false,
    records,
    daily: {},
    game: null,
    players: {},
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

const isCount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const isIso = (v: unknown): v is string => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));
/** Own keys only, and none that could reach Object.prototype when copied. */
const entries = (v: unknown): [string, unknown][] =>
  isScoreMap(v) ? Object.entries(v).filter(([k]) => k !== "__proto__" && k !== "constructor" && k !== "prototype") : [];

function sanitizeRecord(v: unknown): DrillRecord | null {
  if (!isScoreMap(v) || !isCount(v.plays) || !isCount(v.correct) || !isCount(v.total)) return null;
  const lastPlayed = v.lastPlayed ?? null;
  if (lastPlayed !== null && !isIso(lastPlayed)) return null;
  const best: Record<number, number> = {};
  for (const [players, score] of entries(v.best)) {
    const n = Number(players);
    if (Number.isInteger(n) && n > 0 && n <= 10 && isCount(score)) best[n] = score;
  }
  const record: DrillRecord = { best, plays: v.plays, correct: v.correct, total: v.total, lastPlayed };
  if (v.tags !== undefined) {
    const tags: Record<string, TagCount> = {};
    for (const [tag, c] of entries(v.tags)) if (isScoreMap(c) && isCount(c.seen) && isCount(c.wrong) && c.wrong <= c.seen) tags[tag] = { seen: c.seen, wrong: c.wrong, ...(typeof c.last === "string" && /^[01]+$/.test(c.last) && { last: c.last.slice(-TAG_RECENT) }) };
    record.tags = tags;
  }
  if (isCount(v.bestStreak) && Number.isInteger(v.bestStreak) && v.bestStreak > 0) record.bestStreak = v.bestStreak;
  if (isCount(v.perfects) && Number.isInteger(v.perfects) && v.perfects > 0) record.perfects = v.perfects;
  if (Array.isArray(v.lately)) {
    const lately = v.lately.filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && isCount(x[0]) && isCount(x[1]) && x[1] > 0 && x[0] <= x[1]).slice(-LATELY);
    if (lately.length > 0) record.lately = lately;
  }
  return record;
}

function sanitizeDaily(v: unknown): DailyRecord | null {
  if (!isScoreMap(v)) return null;
  const { date, mix, score, total, ms, plays, at } = v;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof mix !== "string" || !/^[\w-]{1,32}$/.test(mix)) return null;
  if (!isCount(score) || !isCount(total) || !isCount(ms) || !isCount(plays) || !isIso(at)) return null;
  return { date, mix, score, total, ms, plays, at };
}

function sanitizeExam(v: unknown): ExamRecord | null {
  if (!isScoreMap(v)) return null;
  const { seed, right, questions, at } = v;
  if (typeof seed !== "string" || !/^[A-Z2-9]{8}$/.test(seed) || !isCount(right) || !isCount(questions) || questions < 1 || right > questions || !isIso(at)) return null;
  return { seed, right, questions, at };
}

/** Where the one side-pot drill keeps its record (3.1: it no longer exists per game). */
export const SIDE_POT_KEY = recordKey("nlhe", "sidePot");

/** Adds record `r` into `into`: plays, points and tags add up, the best per player count is kept. */
function addRecord(into: DrillRecord, r: DrillRecord): DrillRecord {
  const best = { ...into.best };
  for (const [n, v] of Object.entries(r.best)) best[Number(n)] = Math.max(best[Number(n)] ?? 0, v);
  const tags = { ...(into.tags ?? {}) };
  for (const [t, c] of Object.entries(r.tags ?? {})) {
    const last = `${tags[t]?.last ?? ""}${c.last ?? ""}`.slice(-TAG_RECENT);
    tags[t] = { seen: (tags[t]?.seen ?? 0) + c.seen, wrong: (tags[t]?.wrong ?? 0) + c.wrong, ...(last && { last }) };
  }
  const last = [into.lastPlayed, r.lastPlayed].filter((x): x is string => !!x).sort().at(-1) ?? null;
  const bestStreak = Math.max(into.bestStreak ?? 0, r.bestStreak ?? 0);
  const perfects = (into.perfects ?? 0) + (r.perfects ?? 0);
  const lately = [...(into.lately ?? []), ...(r.lately ?? [])].slice(-LATELY);
  return {
    best,
    plays: into.plays + r.plays,
    correct: into.correct + r.correct,
    total: into.total + r.total,
    lastPlayed: last,
    ...(Object.keys(tags).length ? { tags } : {}),
    ...(bestStreak > 0 ? { bestStreak } : {}),
    ...(perfects > 0 ? { perfects } : {}),
    ...(lately.length > 0 ? { lately } : {}),
  };
}

/** Moves every record whose key `target` maps somewhere else into that key (null: the record is dropped). */
function moveRecords(records: Record<string, DrillRecord>, target: (key: string) => string | null | undefined): Record<string, DrillRecord> {
  const moving = Object.keys(records).filter((k) => target(k) !== undefined && target(k) !== k);
  if (moving.length === 0) return records;
  const out = { ...records };
  for (const k of moving) {
    const r = out[k];
    delete out[k];
    const to = target(k);
    if (to) out[to] = addRecord(out[to] ?? emptyRecord(), r);
  }
  return out;
}

/**
 * Before 3.1 every game had its own side-pot drill. Those records are added into the shared one,
 * so earlier plays still count.
 */
export const mergeSidePots = (records: Record<string, DrillRecord>) => moveRecords(records, (k) => (k.endsWith("/sidePot") ? SIDE_POT_KEY : undefined));

/** Drills that no longer exist in 3.2: limit Omaha hi-lo (folded into PLO8) and low compare in the draw games. */
const RETIRED_TO: Record<string, string | null> = {
  "o8/fixedLimit": null,
  "o8/lowCompare": recordKey("plo8", "lowCompare"),
  "27td/lowCompare": null,
  "27sd/lowCompare": null,
  "badugi/lowCompare": null,
};

/** O8 records move to PLO8 (same showdown, hands and split); drills that were removed are dropped. */
export const retireRecords = (records: Record<string, DrillRecord>) =>
  moveRecords(records, (k) => (k in RETIRED_TO ? RETIRED_TO[k] : k.startsWith("o8/") ? `plo8/${k.slice(3)}` : undefined));

/**
 * Adds records of drills that several games share into the one kept under their home game. The old key
 * stays as an empty record with its date, so the game still counts as played for the badges.
 */
export function shareRecords(records: Record<string, DrillRecord>): Record<string, DrillRecord> {
  const homeOf = (k: string) => {
    const [variant, drill] = k.split("/");
    return recordKey(drillHome(variant, drill), drill);
  };
  const traces = Object.entries(records).filter(([k, r]) => homeOf(k) !== k && r.lastPlayed);
  const moved = moveRecords(records, homeOf);
  return { ...moved, ...Object.fromEntries(traces.map(([k, r]) => [k, { ...emptyRecord(), lastPlayed: r.lastPlayed }])) };
}

/** Saved settings and records as read back from storage, house rule options included. */
export interface PersistedState extends PersistedV2 {
  /** The table theme picked in the store; null = the default felt. */
  theme: ThemeId | null;
  /** The card back, the chips and the avatar picked in the store; null = the default ones, no avatar. */
  cardSkin: CardSkinId | null;
  chipSkin: ChipSkinId | null;
  avatar: AvatarId | null;
  houseRules: { shortDeck?: { flushBeatsFullHouse: boolean; tripsBeatStraight: boolean } | null };
}

/**
 * Keeps only the well-formed parts of a saved state, so a hand-edited or damaged `mixgame-v2` value
 * (wrong types, null where a map belongs) cannot crash the screens that read it. Missing or
 * malformed fields are left out, and the store keeps its defaults for them.
 */
const isPlayers = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 2 && (n as number) <= 10;

export function sanitizePersisted(raw: unknown): Partial<PersistedState> {
  if (!isScoreMap(raw)) return {};
  const out: Partial<PersistedState> = {};
  if (raw.lang === "ko" || raw.lang === "en" || raw.lang === null) out.lang = raw.lang;
  if (typeof raw.sound === "boolean") out.sound = raw.sound;
  if (typeof raw.real === "boolean") out.real = raw.real;
  if (typeof raw.untimed === "boolean") out.untimed = raw.untimed;
  if (raw.theme === null || isThemeId(raw.theme)) out.theme = raw.theme;
  if (raw.cardSkin === null || isCardSkinId(raw.cardSkin)) out.cardSkin = raw.cardSkin;
  if (raw.chipSkin === null || isChipSkinId(raw.chipSkin)) out.chipSkin = raw.chipSkin;
  if (raw.avatar === null || isAvatarId(raw.avatar)) out.avatar = raw.avatar;
  if (typeof raw.game === "string" && /^\w{1,24}$/.test(raw.game)) out.game = raw.game;
  if (isScoreMap(raw.players)) {
    const { drill, dealing } = raw.players;
    out.players = { ...(isPlayers(drill) && { drill }), ...(isPlayers(dealing) && { dealing }) };
  }
  if (raw.records !== undefined) {
    const records: Record<string, DrillRecord> = {};
    for (const [key, r] of entries(raw.records)) {
      const record = /^[\w-]{1,24}\/[\w-]{1,32}$/.test(key) ? sanitizeRecord(r) : null;
      if (record) records[key] = record;
    }
    out.records = shareRecords(retireRecords(mergeSidePots(records)));
  }
  if (raw.daily !== undefined) {
    const daily: Record<string, DailyRecord> = {};
    for (const [key, d] of entries(raw.daily)) {
      const record = sanitizeDaily(d);
      if (record && key === dailyKey(record.date, record.mix)) daily[key] = record;
    }
    out.daily = daily;
  }
  if (Array.isArray(raw.exams)) out.exams = joinExams(raw.exams.map(sanitizeExam).filter((e) => e !== null));
  if (isScoreMap(raw.houseRules)) {
    const sd = raw.houseRules.shortDeck;
    if (sd === null || sd === undefined) out.houseRules = {};
    else if (isScoreMap(sd) && typeof sd.flushBeatsFullHouse === "boolean" && typeof sd.tripsBeatStraight === "boolean")
      out.houseRules = { shortDeck: { flushBeatsFullHouse: sd.flushBeatsFullHouse, tripsBeatStraight: sd.tripsBeatStraight } };
  }
  return out;
}
