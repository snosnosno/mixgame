import type { MessageKey } from "@/i18n/messages";
import type { DealState } from "@/dealing/deal";
import { live } from "@/dealing/betting";
import { allIn } from "@/dealing/deal";

/** What to tell the dealer. Whether the betting is over, and whose chips were not called, is for them to see. */
export function dealStepKey(s: DealState): MessageKey {
  switch (s.step) {
    case "return":
    case "collect":
      return "dealStep_bet";
    case "show":
      return allIn(s) ? "dealStep_showAll" : s.shown.some(Boolean) ? "dealStep_showNext" : "dealStep_show";
    case "split":
      return s.half ? (s.half === "high" ? "dealStep_splitHigh" : "dealStep_splitLow") : "dealStep_split";
    case "push":
      if (live(s.table).length === 1) return "dealStep_pushAlone";
      if (s.payouts[s.payouts.length - 1].half) return "dealStep_pushHalves";
      return s.payouts[s.payouts.length - 1].pot > 0 ? "dealStep_pushSide" : "dealStep_push";
    default:
      return `dealStep_${s.step}`;
  }
}
