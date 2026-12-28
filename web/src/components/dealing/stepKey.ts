import type { MessageKey } from "@/i18n/messages";
import type { DealState } from "@/dealing/deal";
import { live } from "@/dealing/betting";
import { allIn, takesAll } from "@/dealing/deal";

/** What to tell the dealer. Whether the betting is over, and whose chips were not called, is for them to see. */
export function dealStepKey(s: DealState): MessageKey {
  switch (s.step) {
    case "muck":
      return s.front[s.street[s.street.length - 1].seat] > 0 ? "dealStep_muckChips" : "dealStep_muck";
    case "take":
      return takesAll(s) === null ? "dealStep_take" : "dealStep_awardAlone";
    case "return":
    case "collect":
      if (takesAll(s) !== null) return "dealStep_pushEarly";
      if (s.board.length === 5 && s.shown.some(Boolean)) return "dealStep_collectFirst";
      return "dealStep_bet";
    case "pots":
      if (!s.cut) return "dealStep_pots";
      if (s.cut.every((n, i) => n === s.front[i])) return "dealStep_potsRest";
      return s.pots.length > 1 ? "dealStep_potsSide" : "dealStep_potsMain";
    case "show":
      return allIn(s) ? "dealStep_showAll" : s.shown.some(Boolean) ? "dealStep_showNext" : "dealStep_show";
    case "split":
      return s.half ? (s.half === "high" ? "dealStep_splitHigh" : "dealStep_splitLow") : "dealStep_split";
    case "push":
      if (s.sole !== null) return live(s.table).length === 1 ? "dealStep_awardAlone" : "dealStep_award";
      if (live(s.table).length === 1) return "dealStep_pushAlone";
      if (s.payouts[s.payouts.length - 1].half) return "dealStep_pushHalves";
      return s.payouts[s.payouts.length - 1].pot > 0 ? "dealStep_pushSide" : "dealStep_push";
    default:
      return `dealStep_${s.step}`;
  }
}
