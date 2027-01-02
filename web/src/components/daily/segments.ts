import type { MessageKey } from "@/i18n/messages";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant } from "@/poker/variants/registry";
import { drillFor } from "@/drills/registry";
import type { DailySegment } from "@/drills/daily/daily";
import type { GameAnswer } from "@/stores/records";
import { useNotes } from "@/stores/notes";
import type { NoteQuestion } from "@/drills/notes/notes";
import { DRILL_UI } from "../drills/index";

/** A run made of game segments (today's mix, the mock exam): each question dealt from its segment's seed. */
export interface SegmentPlan {
  segments: readonly DailySegment[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill has its own question/answer types
export type Played = { segment: number; n: number; q: any; a: any };

export const drillName = (t: (k: MessageKey) => string, drill: string) => t(`drill_${drill}` as MessageKey);

export const uiOf = (plan: SegmentPlan, segment: number) => DRILL_UI[plan.segments[segment].drill]!;

/** Question n (1-based) of a segment, judged by the default rules with the segment's player count. */
export function makeQuestion(plan: SegmentPlan, segment: number, n: number): Played {
  const s = plan.segments[segment];
  const spec = getVariant(s.variant);
  const q = drillFor(spec, s.drill)!.generate(spec, createRng(`${s.seed}:${n}`), { players: s.players, rules: APT_HOUSE_RULES });
  return { segment, n, q, a: uiOf(plan, segment).begin(q) };
}

export const scoreOf = (plan: SegmentPlan, p: Played) => uiOf(plan, p.segment).points(p.q, p.a);
export const possibleOf = (plan: SegmentPlan, p: Played) => uiOf(plan, p.segment).possible(p.q);

/** Points per answer, for subtotals and pass marks. */
export const marks = (plan: SegmentPlan, log: readonly Played[]) => log.map((p) => ({ segment: p.segment, score: scoreOf(plan, p), possible: possibleOf(plan, p) }));

/** The answers by question type, for the weakness analysis. */
export const gameAnswers = (plan: SegmentPlan, log: readonly Played[]): GameAnswer[] =>
  log.flatMap((p) => {
    const { variant, drill } = plan.segments[p.segment];
    const tag = uiOf(plan, p.segment).tag?.(p.q);
    return tag ? [{ variant, drill, tag, correct: scoreOf(plan, p) === possibleOf(plan, p) }] : [];
  });

/** What deals this question again (the notebook, ruling reports). */
export function noteQuestion(plan: SegmentPlan, p: Played): NoteQuestion {
  const s = plan.segments[p.segment];
  return { variant: s.variant, drill: s.drill, seed: `${s.seed}:${p.n}`, players: s.players };
}

/** Keeps a missed question in the notebook (drills/notes), dealt the same way as here. */
export const noteMiss = (plan: SegmentPlan, p: Played) => useNotes.getState().miss(noteQuestion(plan, p));

/** The i-th question of a mix or an exam (0-based), or null after the last one. */
export function questionAt(plan: SegmentPlan, i: number): Played | null {
  for (const [segment, s] of plan.segments.entries()) {
    if (i < s.questions) return makeQuestion(plan, segment, i + 1);
    i -= s.questions;
  }
  return null;
}
