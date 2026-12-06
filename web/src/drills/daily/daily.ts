import { createRng, randomInt, type Rng } from "@/poker/core/rng";
import { getVariant, MIXES } from "@/poker/variants/registry";
import type { DrillId, VariantSpec } from "@/poker/variants/spec";
import { drillFor, playableDrills } from "../registry";

/**
 * Today's mix (plan/01-product.md §4, S11): the date picks the questions, so everyone playing the
 * same rotation on the same day gets the same games, drills and deals.
 * - The rotation keeps the mix's own order (H-O-R-S-E …) but starts at a different game each day.
 * - Each game is a short block of one of its playable drills (showdown half the time when it has one).
 * - Questions come from `daily:<date>:<mix>:<variant>:<n>` and are judged by the default APT rules
 *   with a fixed player count, so a saved house-rule option cannot change anyone's questions.
 */
export type MixId = keyof typeof MIXES;
export const MIX_IDS: readonly MixId[] = ["eightGame", "horse"];
export const DEFAULT_MIX: MixId = "eightGame";
export const QUESTIONS_PER_GAME = 3;
export const DAILY_PLAYERS = 4;
/** Share of games that use the showdown drill when the game has one. */
export const SHOWDOWN_SHARE = 0.5;

export interface DailySegment {
  variant: string;
  drill: DrillId;
  players: number;
  /** Question n (1-based) uses createRng(`${seed}:${n}`). */
  seed: string;
  questions: number;
}

export interface DailyPlan {
  date: string;
  mix: MixId;
  segments: DailySegment[];
}

/** "2026-12-06" in the player's own time zone (the day they see on their calendar). */
export function localDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/** Days since 1970-01-01 for a date string (time zone free). */
export function dayNumber(date: string): number {
  if (!isDateString(date)) throw new Error(`Bad date: ${date}`);
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

export const isMixId = (s: string | null | undefined): s is MixId => !!s && (MIX_IDS as readonly string[]).includes(s);

function pickDrill(spec: VariantSpec, rng: Rng): DrillId {
  const drills = playableDrills(spec);
  if (drills.length === 0) throw new Error(`No playable drill for ${spec.id}`);
  if (drills.includes("showdown") && rng() < SHOWDOWN_SHARE) return "showdown";
  return drills[randomInt(rng, drills.length)];
}

/** The day's rotation for a mix: games in order, each with its drill, players and question seed. */
export function dailyPlan(date: string, mix: MixId = DEFAULT_MIX): DailyPlan {
  const games = MIXES[mix];
  const start = dayNumber(date) % games.length;
  const order = [...games.slice(start), ...games.slice(0, start)];
  const rng = createRng(`daily:${date}:${mix}`);
  const segments = order.map((variant): DailySegment => {
    const spec = getVariant(variant);
    const drill = pickDrill(spec, rng);
    const [min, max] = drillFor(spec, drill)!.playerRange(spec);
    return { variant, drill, players: Math.max(min, Math.min(max, DAILY_PLAYERS)), seed: `daily:${date}:${mix}:${variant}`, questions: QUESTIONS_PER_GAME };
  });
  return { date, mix, segments };
}

export const totalQuestions = (plan: DailyPlan) => plan.segments.reduce((n, s) => n + s.questions, 0);

/** Points per game of a finished run (S11 subtotals). */
export interface Subtotal {
  segment: number;
  score: number;
  possible: number;
}

export function subtotals(plan: DailyPlan, answers: readonly { segment: number; score: number; possible: number }[]): Subtotal[] {
  return plan.segments.map((_, segment) => {
    const mine = answers.filter((a) => a.segment === segment);
    return { segment, score: mine.reduce((s, a) => s + a.score, 0), possible: mine.reduce((s, a) => s + a.possible, 0) };
  });
}

/** The game with the lowest share of points (ties: the earlier one); null when every game was perfect. */
export function weakestSegment(subs: readonly Subtotal[]): number | null {
  let worst: Subtotal | null = null;
  for (const s of subs) {
    if (s.possible === 0 || s.score === s.possible) continue;
    if (!worst || s.score / s.possible < worst.score / worst.possible) worst = s;
  }
  return worst?.segment ?? null;
}
