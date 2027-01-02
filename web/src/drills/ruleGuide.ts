import { getVariant } from "@/poker/variants/registry";
import type { DrillId, VariantSpec } from "@/poker/variants/spec";
import { dealNote, type NoteQuestion } from "./notes/notes";
import { payoutType } from "./questionTypes";
import type { PayoutQuestion } from "./payout/payout";

/** The rule guide (/learn/<slug>/, i18n/learn.ts) a drill's questions rest on. */
export function ruleGuide(spec: VariantSpec, drill: DrillId): string {
  const hiLo = spec.high !== null && spec.low !== null;
  switch (drill) {
    case "showdown":
      if (hiLo) return "hi-lo-split";
      if (spec.high === null) return "lowball-ranking";
      return spec.use === "omaha" ? "plo-showdown" : "best-five";
    case "payout":
      return hiLo ? "hi-lo-split" : "odd-chip";
    case "showdownOrder":
      return "showdown-order";
    case "bringIn":
      return "stud-bring-in";
    case "sidePot":
      return "side-pot";
    case "potLimit":
      return "pot-limit-raise";
    case "noLimit":
      return "nl-min-raise";
    case "fixedLimit":
      return "limit-betting";
    case "drawShortage":
      return "draw-shortage";
  }
}

/** The guide for one question: a split that leaves an odd chip rests on that rule, also in a hi-lo game. */
export function questionGuide(note: NoteQuestion): string {
  const q = note.drill === "payout" ? dealNote(note) : null;
  return q && payoutType(q as PayoutQuestion) === "oddChip" ? "odd-chip" : ruleGuide(getVariant(note.variant), note.drill);
}
