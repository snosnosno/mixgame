import { randomInt, type Rng } from "@/poker/core/rng";
import { CHIP_DENOMINATIONS } from "@/poker/core/chips";
import { oddChipSideFor, splitSides } from "@/poker/betting/payout";
import { APT_HOUSE_RULES, type HouseRules } from "@/poker/rules/houseRules";
import { showdownAmong } from "@/poker/showdown";
import type { VariantSpec } from "@/poker/variants/spec";
import { buttonOrder, changedUp, payoutPoints, payoutPossible, startPayout, type PayoutAnswer, type PayoutQuestion } from "../payout/payout";
import { dealShowdown, isDone as winnersDone, points as winnerPoints, possiblePoints as winnersPossible, startAttempt, type ShowdownAttempt, type ShowdownQuestion } from "../showdown/showdown";
import { filledRows, generateSidePot, sidePotPoints, sidePotPossible, SP_MAX_PLAYERS, SP_MIN_PLAYERS, SP_UNIT, startSidePot, type SidePotAnswer, type SidePotQuestion } from "../sidePot/sidePot";
import type { DrillDefinition, DrillOptions } from "../types";

/**
 * All-in hand (plan/2026-12-25-all-in-hand-design.md): one all-in hand from the bets to the last chip.
 * The dealer builds the pots, then awards them in any order (the last side pot is offered first): picks the
 * winners and, when two or more seats get chips, cuts the pot. Every step is marked and the next one
 * starts from the right answer, so one slip does not spoil the rest.
 *
 * Scoring, 4 points a hand whatever the number of pots: pot amounts, eligible players, winners, final chips.
 */
export interface AllInHandQuestion {
  variant: string;
  players: number;
  button: number;
  bets: SidePotQuestion;
  /** Per pot, main pot first: the showdown among its eligible seats (seat numbers are the table's). */
  showdowns: ShowdownQuestion[];
  /** Per pot, main pot first: how it is cut. */
  payouts: PayoutQuestion[];
  /** What every seat ends up with: the pots won and the uncalled chips handed back. */
  finals: number[];
}

export interface AwardAnswer {
  winners: ShowdownAttempt;
  /** null until the pot has to be cut (a split pot, after its winners were seen). */
  payout: PayoutAnswer | null;
  /** The result was read and the dealer went on. */
  seen: boolean;
}

export interface AllInHandAnswer {
  /** "done": the settlement was read too. */
  stage: "pots" | "award" | "settle" | "done";
  pots: SidePotAnswer;
  /** Per pot, main pot first; answered in any order. */
  awards: AwardAnswer[];
  /** The pot the dealer chose to award next; without one, the last still open. */
  pot?: number;
}

export const AH_QUESTIONS = 3;
export const AH_POINTS = 4;
const MIN_POTS = 2;
const MAX_POTS = 3;
/** Share of hands asked to have pots going to different seats / a pot that is split (chance adds more). */
const DIFFERENT_SHARE = 0.6;
const SPLIT_SHARE = 0.4;
const TRIES = 200;
/** The largest chip in a pot: with 100s in play, four colours fit the felt on a phone. */
const TOP_CHIP = 5000;

export const allInHandDrill: DrillDefinition<AllInHandQuestion> = {
  id: "allInHand",
  supports: (spec) => spec.drills.includes("allInHand"),
  playerRange: (spec) => [SP_MIN_PLAYERS, Math.min(SP_MAX_PLAYERS, spec.maxPlayers)],
  questions: AH_QUESTIONS,
  generate: (spec, rng, opts) => generateAllInHand(spec, rng, opts, opts.rules),
};

function payoutFor(q: ShowdownQuestion, pot: number, button: number): PayoutQuestion {
  const players = q.hands.length;
  const sides = q.result.sides.map(({ half, rule, winners }) => ({ half, rule, winners }));
  const order = buttonOrder(players, button);
  const split = splitSides(sides, players, pot, SP_UNIT, order, { oddChipTo: oddChipSideFor(sides) });
  const winners = split.amounts.flatMap((a, seat) => (a > 0 ? [seat] : []));
  const top = Math.max(...CHIP_DENOMINATIONS.filter((d) => d <= Math.min(TOP_CHIP, pot)));
  // Always with 100s in the pot: changedUp drops what is finer than the smallest colour it is given.
  const colours = [
    { denomination: top, count: 1 },
    { denomination: SP_UNIT, count: 1 },
  ];
  const stacks = changedUp(colours, winners.map((w) => split.amounts[w]));
  return { variant: q.variant, kind: "button", players, pot, unit: SP_UNIT, stacks, button, orders: sides.map(() => order), sides, split, winners };
}

/** The whole hand worked out from the bets, the button and the cards. */
export function buildAllInHand(bets: SidePotQuestion, button: number, deal: ShowdownQuestion): AllInHandQuestion {
  const { pots, returned } = bets.result;
  const showdowns = pots.map((p) => ({ ...deal, result: showdownAmong(deal.result, p.eligible) }));
  const payouts = pots.map((p, k) => payoutFor(showdowns[k], p.amount, button));
  const finals = bets.seats.map((_, seat) => payouts.reduce((s, p) => s + p.split.amounts[seat], returned?.seat === seat ? returned.amount : 0));
  return { variant: deal.variant, players: bets.players, button, bets, showdowns, payouts, finals };
}

/** Two or more seats get chips from this pot (PLO8: a high and a low winner too): it has to be cut. */
export const isSplit = (q: AllInHandQuestion, pot: number) => q.payouts[pot].winners.length > 1;

export function generateAllInHand(spec: VariantSpec, rng: Rng, { players }: Pick<DrillOptions, "players">, rules: HouseRules = APT_HOUSE_RULES): AllInHandQuestion {
  const wantDifferent = rng() < DIFFERENT_SHARE;
  const wantSplit = rng() < SPLIT_SHARE;
  let last: AllInHandQuestion | null = null;
  for (let i = 0; i < TRIES; i++) {
    const bets = generateSidePot(spec.id, rng, { players });
    if (bets.result.pots.length < MIN_POTS || bets.result.pots.length > MAX_POTS) continue;
    const button = randomInt(rng, bets.players);
    const q = buildAllInHand(bets, button, dealShowdown(spec, rng, { players: bets.players }, rules));
    const different = new Set(q.payouts.map((p) => p.winners.join())).size > 1;
    if ((!wantDifferent || different) && (!wantSplit || q.payouts.some((_, k) => isSplit(q, k)))) return q;
    last = q;
  }
  if (!last) throw new Error("Could not deal an all-in hand");
  return last;
}

export const startAllInHand = (q: AllInHandQuestion): AllInHandAnswer => ({
  stage: "pots",
  pots: startSidePot(),
  awards: q.showdowns.map((s) => ({ winners: startAttempt(s), payout: null, seen: false })),
});

/** The pot being awarded: the one chosen, or else the last still open (-1 once all are done). */
export const potAt = (a: AllInHandAnswer) => (a.pot !== undefined && !a.awards[a.pot].seen ? a.pot : a.awards.findLastIndex((w) => !w.seen));

/** Another pot can be taken up now: not while a result is on screen or a pot is being cut. */
export const canChoosePot = (q: AllInHandQuestion, a: AllInHandAnswer) => a.stage === "award" && !stepAnswered(q, a) && !a.awards[potAt(a)].payout;

/** Takes up another open pot first; what was picked in this one is kept. */
export const choosePot = (q: AllInHandQuestion, a: AllInHandAnswer, pot: number): AllInHandAnswer => (canChoosePot(q, a) && !a.awards[pot].seen ? { ...a, pot } : a);

/** The step on screen has been answered: its result shows until the dealer goes on. */
export function stepAnswered(q: AllInHandQuestion, a: AllInHandAnswer): boolean {
  if (a.stage === "pots") return a.pots.submitted;
  if (a.stage !== "award") return a.stage === "settle";
  const pot = potAt(a);
  const { winners, payout } = a.awards[pot];
  return payout ? payout.submitted : winnersDone(q.showdowns[pot], winners);
}

/** Whether the step just answered is right. */
export function stepRight(q: AllInHandQuestion, a: AllInHandAnswer): boolean {
  if (a.stage === "pots") return sidePotPoints(q.bets, a.pots) === sidePotPossible(q.bets);
  if (a.stage !== "award") return allInHandPoints(q, a) === AH_POINTS;
  const pot = potAt(a);
  const { winners, payout } = a.awards[pot];
  return payout ? payoutPoints(q.payouts[pot], payout) === payoutPossible(q.payouts[pot]) : winnerPoints(winners) === winnersPossible(q.showdowns[pot]);
}

/** "Continue": from a result to the next step. The same answer while the step is still open. */
export function advance(q: AllInHandQuestion, a: AllInHandAnswer): AllInHandAnswer {
  if (!stepAnswered(q, a)) return a;
  if (a.stage === "pots") return { ...a, stage: "award" };
  if (a.stage === "settle") return { ...a, stage: "done" };
  const pot = potAt(a);
  const cut = isSplit(q, pot) && !a.awards[pot].payout;
  const awards = a.awards.map((w, k) => (k !== pot ? w : cut ? { ...w, payout: startPayout(q.payouts[k]) } : { ...w, seen: true }));
  return { ...a, awards, stage: awards.some((w) => !w.seen) ? "award" : "settle" };
}

/** The same values the same number of times, in any order. */
const sameList = (a: readonly (string | number)[], b: readonly (string | number)[]) => a.length === b.length && [...a].sort().join("|") === [...b].sort().join("|");

export interface AllInHandMarks {
  amounts: boolean;
  eligible: boolean;
  winners: boolean;
  chips: boolean;
}

export function allInHandMarks(q: AllInHandQuestion, a: AllInHandAnswer): AllInHandMarks {
  const { pots } = q.bets.result;
  const rows = filledRows(a.pots);
  const seats = (xs: readonly number[]) => [...xs].sort((x, y) => x - y).join();
  const amounts = sameList(rows.map((r) => Number(r.amount)), pots.map((p) => p.amount));
  const groups = sameList(rows.map((r) => seats(r.eligible)), pots.map((p) => seats(p.eligible)));
  // The right groups, but swapped between pots: a row with a pot's amount needs the players of such a pot.
  const paired = rows.every((r) => {
    const same = pots.filter((p) => p.amount === Number(r.amount));
    return same.length === 0 || same.some((p) => seats(p.eligible) === seats(r.eligible));
  });
  const winners = a.awards.every((w, k) => winnerPoints(w.winners) === winnersPossible(q.showdowns[k]));
  const cuts = a.awards.every((w, k) => !isSplit(q, k) || (w.payout !== null && payoutPoints(q.payouts[k], w.payout) === payoutPossible(q.payouts[k])));
  return { amounts, eligible: groups && paired, winners, chips: winners && cuts };
}

export const allInHandPoints = (q: AllInHandQuestion, a: AllInHandAnswer) => Object.values(allInHandMarks(q, a)).filter(Boolean).length;
