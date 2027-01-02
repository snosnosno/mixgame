import { createRng } from "@/poker/core/rng";
import { getVariant } from "@/poker/variants/registry";
import { drillFor, playableDrills } from "../registry";
import { DAILY_PLAYERS, dealersChoiceGames, pickDrills, type DailySegment } from "../daily/daily";

/**
 * Mock exam: a dealer's-choice mix of every group, a few questions per game, and a pass mark.
 * - The seed picks the games, drills and deals, so an exam number replays the same exam.
 * - Questions use the default APT rules and a fixed player count, like today's mix.
 * - A question counts as right only with full points; passing needs PASS_PERCENT of the questions.
 */
export const EXAM_GAMES = 10;
export const EXAM_QUESTIONS_PER_GAME = 2;
export const EXAM_QUESTIONS = EXAM_GAMES * EXAM_QUESTIONS_PER_GAME;
export const PASS_PERCENT = 80;

export interface ExamPlan {
  seed: string;
  segments: DailySegment[];
}

const SEED_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const EXAM_SEED_LENGTH = 8;

/** An exam number such as "K7MQ2XRA": short enough to read out and type. */
export function isExamSeed(s: string | null | undefined): s is string {
  return !!s && s.length === EXAM_SEED_LENGTH && [...s].every((c) => SEED_CHARS.includes(c));
}

export function randomExamSeed(random: () => number = Math.random): string {
  return Array.from({ length: EXAM_SEED_LENGTH }, () => SEED_CHARS[Math.floor(random() * SEED_CHARS.length)]).join("");
}

export function examPlan(seed: string): ExamPlan {
  if (!isExamSeed(seed)) throw new Error(`Bad exam seed: ${seed}`);
  const rng = createRng(`exam:${seed}`);
  // Every exam has a POT! block: draw again in the rare case no game drawn is pot-limit.
  let games = dealersChoiceGames(rng, EXAM_GAMES);
  while (!games.some((g) => playableDrills(getVariant(g)).includes("potLimit"))) games = dealersChoiceGames(rng, EXAM_GAMES);
  const drills = pickDrills(games, rng);
  const segments = games.map((variant, i): DailySegment => {
    const spec = getVariant(variant);
    const [min, max] = drillFor(spec, drills[i])!.playerRange(spec);
    return { variant, drill: drills[i], players: Math.max(min, Math.min(max, DAILY_PLAYERS)), seed: `exam:${seed}:${variant}`, questions: EXAM_QUESTIONS_PER_GAME };
  });
  return { seed, segments };
}

export interface ExamResult {
  right: number;
  questions: number;
  percent: number;
  passed: boolean;
}

/** Right answers (full points only) out of the questions answered, against the pass mark. */
export function examResult(answers: readonly { score: number; possible: number }[]): ExamResult {
  const questions = answers.length;
  const right = answers.filter((a) => a.possible > 0 && a.score === a.possible).length;
  const percent = questions > 0 ? Math.floor((right / questions) * 100) : 0;
  return { right, questions, percent, passed: isPass({ right, questions }) };
}


export const isPass = ({ right, questions }: { right: number; questions: number }) => questions > 0 && right * 100 >= PASS_PERCENT * questions;

/** Exams so far: how many, how many passed, and the last one's percentage. */
export function examsTaken(exams: readonly { right: number; questions: number }[]): { taken: number; passed: number; last: number } {
  const last = exams.at(-1);
  return { taken: exams.length, passed: exams.filter(isPass).length, last: last ? Math.floor((last.right / last.questions) * 100) : 0 };
}
