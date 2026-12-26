/**
 * Progress that makes practice feel like a career: dealer ranks from points earned, badges, the
 * daily-mix day streak and a letter grade per game. Pure functions over the saved records
 * (stores/records.ts), so nothing new has to be trusted from storage and every rule is tested.
 */
import { GROUPS } from "@/lib/groups";
import { VARIANTS } from "@/poker/variants/registry";
import type { DailyRecord, DrillRecord } from "./records";

export interface ProgressSource {
  records: Record<string, DrillRecord>;
  daily: Record<string, DailyRecord>;
}

/** Dealer ranks, lowest first. `min` is the experience (points ever scored) the rank needs. */
export const RANKS = [
  { id: "trainee", min: 0 },
  { id: "rookie", min: 25 },
  { id: "dealer", min: 75 },
  { id: "senior", min: 200 },
  { id: "mixDealer", min: 450 },
  { id: "floor", min: 900 },
  { id: "director", min: 1600 },
  { id: "legend", min: 3000 },
] as const;

export type RankId = (typeof RANKS)[number]["id"];

/** Experience: every point scored in a drill plus the best score of each daily mix played. */
export function experience({ records, daily }: ProgressSource): number {
  let xp = 0;
  for (const r of Object.values(records)) xp += r.correct;
  for (const d of Object.values(daily)) xp += d.score;
  return xp;
}

export interface RankInfo {
  rank: RankId;
  /** 0-based position in RANKS (level = index + 1). */
  index: number;
  xp: number;
  /** The next rank and the experience it needs; null at the top. */
  next: { rank: RankId; min: number } | null;
  /** Share of the way from this rank to the next, 0..1 (1 at the top). */
  progress: number;
}

export function rankFor(xp: number): RankInfo {
  const points = Math.max(0, Math.floor(xp));
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) if (points >= RANKS[i].min) index = i;
  const cur = RANKS[index];
  const nxt = RANKS[index + 1] ?? null;
  return {
    rank: cur.id,
    index,
    xp: points,
    next: nxt ? { rank: nxt.id, min: nxt.min } : null,
    progress: nxt ? (points - cur.min) / (nxt.min - cur.min) : 1,
  };
}

/** Letter grade of one game: accuracy, with the top grades needing enough questions to mean something. */
export type Grade = "S" | "A" | "B" | "C" | "D";

export function gradeFor(score: number, total: number): Grade {
  if (total <= 0) return "D";
  const acc = score / total;
  if (acc >= 0.95 && total >= 10) return "S";
  if (acc >= 0.85 && total >= 6) return "A";
  if (acc >= 0.7) return "B";
  if (acc >= 0.5) return "C";
  return "D";
}

const dayIndex = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** Distinct days with a daily mix run, as day numbers in ascending order. */
function dailyDays(daily: Record<string, DailyRecord>): number[] {
  return [...new Set(Object.values(daily).map((d) => dayIndex(d.date)))].filter(Number.isFinite).sort((a, b) => a - b);
}

/**
 * Days in a row with a daily mix run, ending today, or yesterday when today is not played yet (the
 * streak is still alive until the day is over).
 */
export function dailyStreak(daily: Record<string, DailyRecord>, today: string): number {
  const days = new Set(dailyDays(daily));
  let d = dayIndex(today);
  if (!days.has(d)) d -= 1;
  let n = 0;
  while (days.has(d)) {
    n++;
    d--;
  }
  return n;
}

/** The longest run of consecutive daily mix days ever. */
export function longestDailyStreak(daily: Record<string, DailyRecord>): number {
  let best = 0;
  let run = 0;
  let prev = Number.NaN;
  for (const d of dailyDays(daily)) {
    run = d === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Figures the badges are checked against. */
export interface ProgressStats {
  xp: number;
  plays: number;
  bestStreak: number;
  perfects: number;
  bestScore: number;
  groupsPlayed: number;
  variantsPlayed: number;
  dailyDays: number;
  longestDaily: number;
}

export function progressStats(src: ProgressSource): ProgressStats {
  const recs = Object.entries(src.records);
  const playedVariants = new Set(recs.filter(([, r]) => r.plays > 0 || r.lastPlayed).map(([k]) => k.split("/")[0]));
  return {
    xp: experience(src),
    plays: recs.reduce((s, [, r]) => s + r.plays, 0) + Object.values(src.daily).reduce((s, d) => s + d.plays, 0),
    bestStreak: Math.max(0, ...recs.map(([, r]) => r.bestStreak ?? 0)),
    perfects: recs.reduce((s, [, r]) => s + (r.perfects ?? 0), 0),
    bestScore: Math.max(0, ...recs.flatMap(([, r]) => Object.values(r.best))),
    groupsPlayed: GROUPS.filter((g) => g.variants.some((v) => playedVariants.has(v))).length,
    variantsPlayed: VARIANTS.filter((v) => playedVariants.has(v.id)).length,
    dailyDays: dailyDays(src.daily).length,
    longestDaily: longestDailyStreak(src.daily),
  };
}

export interface BadgeDef {
  id: string;
  /** Emoji shown on the badge. */
  icon: string;
  /** The figure the badge counts and the value that earns it. */
  stat: keyof ProgressStats;
  goal: number;
}

export const BADGES: readonly BadgeDef[] = [
  { id: "firstShift", icon: "🎴", stat: "plays", goal: 1 },
  { id: "regular", icon: "🪑", stat: "plays", goal: 20 },
  { id: "ironDealer", icon: "🏋️", stat: "plays", goal: 100 },
  { id: "points100", icon: "🪙", stat: "xp", goal: 100 },
  { id: "points1000", icon: "💰", stat: "xp", goal: 1000 },
  { id: "streak10", icon: "🔥", stat: "bestStreak", goal: 10 },
  { id: "streak25", icon: "☄️", stat: "bestStreak", goal: 25 },
  { id: "perfect", icon: "💎", stat: "perfects", goal: 1 },
  { id: "speed20", icon: "⚡", stat: "bestScore", goal: 20 },
  { id: "allGroups", icon: "🧭", stat: "groupsPlayed", goal: GROUPS.length },
  { id: "allGames", icon: "🃏", stat: "variantsPlayed", goal: VARIANTS.length },
  { id: "daily3", icon: "📅", stat: "longestDaily", goal: 3 },
  { id: "daily7", icon: "🗓️", stat: "longestDaily", goal: 7 },
  { id: "daily30", icon: "🏆", stat: "dailyDays", goal: 30 },
];

export interface BadgeState extends BadgeDef {
  earned: boolean;
  /** Progress toward the goal, capped at the goal. */
  value: number;
}

export function badgeStates(stats: ProgressStats): BadgeState[] {
  return BADGES.map((b) => ({ ...b, value: Math.min(b.goal, stats[b.stat]), earned: stats[b.stat] >= b.goal }));
}

/** Badges earned in `after` that were not earned in `before`, in BADGES order. */
export function newBadges(before: ProgressStats, after: ProgressStats): BadgeDef[] {
  return BADGES.filter((b) => before[b.stat] < b.goal && after[b.stat] >= b.goal);
}

/** Streak milestones celebrated during a game. */
export const STREAK_MILESTONES = [3, 5, 10, 15, 20, 30] as const;

/** Heat of a streak: 0 = none, 1 = warm (3+), 2 = hot (5+), 3 = on fire (10+). */
export const streakHeat = (streak: number): 0 | 1 | 2 | 3 => (streak >= 10 ? 3 : streak >= 5 ? 2 : streak >= 3 ? 1 : 0);
