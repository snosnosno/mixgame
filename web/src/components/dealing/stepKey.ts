import type { MessageKey } from "@/i18n/messages";
import type { Chore, DealMistake, DealState } from "@/dealing/deal";
import { live } from "@/dealing/betting";
import { allIn, byBoard, heldUp, takesAll } from "@/dealing/deal";
import { cardsOut, lastBoard, nextBoard, type BoardNo } from "@/dealing/boards";
import type { Stage } from "@/dealing/report";
import { isDraw } from "@/dealing/draw";
import { directionOf, isStud, studRound } from "@/dealing/stud";
import type { VariantSpec } from "@/poker/variants/spec";
import { nextParts } from "@/dealing/showdown";

const both = (s: DealState) => new Set(nextParts(s.payouts).map((p) => p.board)).size > 1;

/** Double board: the board the step is about, when it is about one. */
export function stepBoard(s: DealState): BoardNo | null {
  if (s.spec.boards !== 2) return null;
  switch (s.step) {
    case "flop":
    case "turn":
    case "river":
      return nextBoard(s) === "board2" ? 2 : 1;
    case "flip":
    case "spread":
    case "place":
      return lastBoard(s) === "board2" ? 2 : 1;
    case "halve":
    case "split":
      return s.boardOn;
    case "push":
      return s.payouts.length === 0 || both(s) ? null : (nextParts(s.payouts)[0].board ?? null);
    default:
      return null;
  }
}

/** Mistakes that are explained by the button or the board elsewhere. */
const STUD_WHY: readonly DealMistake[] = ["wrongShow", "wrongSeat", "wrongOdd", "alreadyBurned"];
const DRAW_WHY: readonly DealMistake[] = ["alreadyBurned", "wrongOddHalf", "notHalfWinner"];
const RAZZ_WHY: readonly DealMistake[] = ["wrongBringIn", "wrongFirst"];
/** Why a move was wrong, in the words of the game. */
export function mistakeKey(why: DealMistake, spec: VariantSpec): MessageKey {
  if (isStud(spec) && STUD_WHY.includes(why)) return `dealMistake_${why}Stud` as MessageKey;
  if (isDraw(spec) && DRAW_WHY.includes(why)) return `dealMistake_${why}Draw` as MessageKey;
  return `dealMistake_${why}${RAZZ_WHY.includes(why) && directionOf(spec) === "low" ? "Razz" : ""}` as MessageKey;
}

/** What the dealer is told off with for putting a chore off. */
export const choreKey = (chore: Chore): MessageKey => `dealWarn_${chore}`;

/** The same chore in the list of what is still to be done. */
export const undoneKey = (chore: Chore) => `dealLeft_${chore}` as MessageKey;

const isStreet = (stage: Stage): stage is Extract<Stage, `street${number}`> => stage.startsWith("street");
export const stageKey = (stage: Stage): MessageKey => (isStreet(stage) ? stage : `dealStage_${stage}`);

/** What to tell the dealer. Whether the betting is over, and whose chips were not called, is for them to see. */
export function dealStepKey(s: DealState): MessageKey {
  if (heldUp(s).length > 0) return "dealStep_left";
  switch (s.step) {
    case "bet":
      return !isStud(s.spec) || s.street.length > 0 ? "dealStep_bet" : studRound(s) === 0 ? "dealStep_bringIn" : "dealStep_first";
    case "muck":
      return s.front[s.street[s.street.length - 1].seat] > 0 ? "dealStep_muckChips" : "dealStep_muck";
    case "take":
      return takesAll(s) === null ? "dealStep_take" : "dealStep_awardAlone";
    case "return":
    case "collect":
      if (takesAll(s) !== null) return "dealStep_pushEarly";
      if (cardsOut(s) && s.shown.some(Boolean)) return "dealStep_collectFirst";
      return "dealStep_bet";
    case "pots":
      if (!s.cut) return "dealStep_pots";
      if (s.cut.every((n, i) => n === s.front[i])) return "dealStep_potsRest";
      return s.pots.length > 1 ? "dealStep_potsSide" : "dealStep_potsMain";
    case "show":
      if (s.laidOpen) return "dealStep_showLast";
      return allIn(s) ? "dealStep_showAll" : s.shown.some(Boolean) ? "dealStep_showNext" : "dealStep_show";
    case "cards":
      return s.draw ? "dealStep_lay" : "dealStep_cards";
    case "burn":
      return !s.draw ? "dealStep_burn" : s.burns.length > 0 ? "dealStep_burnDraw" : "dealStep_burnDrawMuck";
    case "halve":
      return byBoard(s) ? "dealStep_halveBoards" : s.draw ? "dealStep_halveDraw" : "dealStep_halve";
    case "split":
      return s.half ? (`dealStep_split${s.half === "high" ? "High" : "Low"}${s.draw ? "Draw" : ""}` as const) : "dealStep_split";
    case "push":
      if (s.sole !== null) return live(s.table).length === 1 ? "dealStep_awardAlone" : "dealStep_award";
      if (live(s.table).length === 1) return "dealStep_pushAlone";
      if (nextParts(s.payouts)[0].half) return s.draw ? "dealStep_pushHalvesDraw" : "dealStep_pushHalves";
      if (both(s)) return "dealStep_pushBoards";
      return s.payouts[s.payouts.length - 1].pot > 0 ? "dealStep_pushSide" : "dealStep_push";
    default:
      return `dealStep_${s.step}`;
  }
}
