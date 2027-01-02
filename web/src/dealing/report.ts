import type { Chore, DealAction, DealMistake, DealState } from "./deal";
import type { Landing } from "./pitch";
import type { Spread } from "./ribbon";
import { cardsOut } from "./boards";
import { PREP } from "./shuffle";
import { isStud, studRound } from "./stud";

/** Stud streets are named by the cards each player has. */
const STREETS = ["street3", "street4", "street5", "street6", "street7"] as const;
const DRAWS = ["draw1", "draw2", "draw3"] as const;
export type Stage = "shuffle" | "ante" | "deal" | (typeof STREETS)[number] | "preflop" | "flop" | "turn" | "river" | "predraw" | (typeof DRAWS)[number] | "showdown" | "pot" | "cleanup";
/** One thing the dealer did: at which stage, and whether it was wrong, done by the app, or skipped. */
export interface Note {
  stage: Stage;
  why?: DealMistake;
  /** A chore that was put off: a mistake too, but the hand went on. */
  left?: Chore;
  helped?: boolean;
  /** Real table: the dealer looked up what comes next. */
  peeked?: boolean;
  skipped?: boolean;
  spread?: Spread;
  landing?: Landing;
}
export interface StageReport {
  stage: Stage;
  /** Each kind of mistake once, with how often it was made. */
  mistakes: { why: DealMistake; count: number }[];
  /** Each chore that was put off, with how often. */
  left?: { chore: Chore; count: number }[];
  helped: boolean;
  peeked?: boolean;
  skipped: boolean;
  /** How the deck was spread, when it was done by hand. */
  spread?: Spread;
  /** Cards pitched by hand, and how many of them stopped in front of the player. */
  pitched?: { all: number; good: number };
}

const ROUNDS = ["preflop", "flop", "turn", "river"] as const;

/** The part of the hand it is in. Tapping, burning and opening belong to the street they open. */
export function stageOf(s: DealState): Stage {
  if (s.prep < PREP.length) return "shuffle";
  switch (s.step) {
    case "ante":
      return "ante";
    case "deal":
    case "flash":
    case "redo":
    case "swap":
      return "deal";
    case "show":
    case "read":
    case "kill":
      return "showdown";
    case "halve":
    case "split":
    case "push":
      return "pot";
    case "sweep":
    case "button":
    case "done":
      return "cleanup";
    case "tap":
    case "burn":
      if (isStud(s.spec)) return STREETS[studRound(s) + 1];
      // Tapped for the next draw; the burn belongs to the one that is on.
      if (s.draw) return DRAWS[s.draw.round - (s.step === "tap" ? 0 : 1)];
      return ROUNDS[s.board.length === 0 ? 1 : s.board.length - 1];
    case "turn":
      return "turn";
    case "river":
      return "river";
    case "flop":
    case "flip":
    case "spread":
      return "flop";
    default:
      // The hands were shown before the bets came in.
      if (cardsOut(s) && s.shown.some(Boolean)) return "showdown";
      if (isStud(s.spec)) return STREETS[studRound(s)];
      if (s.draw) return s.draw.round === 0 ? "predraw" : DRAWS[s.draw.round - 1];
      return ROUNDS[s.board.length === 0 ? 0 : s.board.length - 2];
  }
}

export const noteOf = (before: DealState, a: DealAction, why: DealMistake | null): Note => ({ stage: !why && (a.type === "push" || a.type === "award") ? "pot" : !why && a.type === "show" ? "showdown" : stageOf(before), ...(why && { why }), ...(a.type === "prep" && a.move === "skip" && { skipped: true }), ...(a.type === "prep" && a.spread && { spread: a.spread }), ...(a.type === "card" && !why && a.landing && { landing: a.landing }) });

/** The hand stage by stage, in the order it was dealt. */
export function report(notes: readonly Note[]): StageReport[] {
  const dealt = notes.findIndex((n) => n.stage !== "shuffle");
  // Only the shuffle before the deal can be left out of the score, not a second one in the middle of a hand, unless that is the only one there was.
  const skipped = (dealt < 0 ? notes : notes.slice(0, dealt)).some((n) => n.skipped) || notes.filter((n) => n.stage === "shuffle").every((n) => n.skipped);
  return [...new Set(notes.map((n) => n.stage))].map((stage) => {
    const here = notes.filter((n) => n.stage === stage);
    const spread = here.find((n) => n.spread)?.spread;
    const throws = here.flatMap((n) => (n.landing ? [n.landing] : []));
    const whys = here.flatMap((n) => (n.why ? [n.why] : []));
    const left = here.flatMap((n) => (n.left ? [n.left] : []));
    return {
      stage,
      mistakes: [...new Set(whys)].map((why) => ({ why, count: whys.filter((w) => w === why).length })),
      ...(left.length > 0 && { left: [...new Set(left)].map((chore) => ({ chore, count: left.filter((c) => c === chore).length })) }),
      helped: here.some((n) => n.helped),
      ...(here.some((n) => n.peeked) && { peeked: true }),
      skipped: stage === "shuffle" && skipped,
      ...(spread && { spread }),
      ...(throws.length > 0 && { pitched: { all: throws.length, good: throws.filter((p) => p.how === "good").length } }),
    };
  });
}

/** Wrong moves, and chores put off. */
export const mistakesIn = ({ mistakes, left = [] }: StageReport) => [...mistakes, ...left].reduce((n, m) => n + m.count, 0);

const clean = (s: StageReport) => !s.helped && !s.peeked && mistakesIn(s) === 0;

/** The hand as a score: a point for each stage done by hand without a mistake. Skipped stages don't count. */
export function handScore(stages: readonly StageReport[]): { score: number; total: number } {
  const done = stages.filter((s) => !s.skipped);
  return { score: done.filter(clean).length, total: done.length };
}

/** The stages as answers by type, to find the one that goes wrong most over many hands. */
export const stageAnswers = (stages: readonly StageReport[]) => stages.filter((s) => !s.skipped).map((s) => ({ tag: s.stage, correct: clean(s) }));

export const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** Whether the dealer made any right move of their own. A move of the app's in the shuffle is noted when it ends, besides the help: those are taken off. */
export function byHand(notes: readonly Note[]): boolean {
  const right = notes.filter((n) => !n.why && !n.left && !n.helped && !n.peeked && !n.skipped);
  const shuffled = right.filter((n) => n.stage === "shuffle").length;
  return right.length > shuffled || shuffled > notes.filter((n) => n.stage === "shuffle" && n.helped).length;
}
