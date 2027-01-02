import type { DrillId, VariantSpec } from "@/poker/variants/spec";

/** The rule guide (/learn/<slug>/, i18n/learn.ts) a drill's questions rest on; null where none is written. */
export function ruleGuide(spec: VariantSpec, drill: DrillId): string | null {
  const hiLo = spec.high !== null && spec.low !== null;
  switch (drill) {
    case "showdown":
      if (hiLo) return "hi-lo-split";
      if (spec.high === null) return "lowball-ranking";
      return spec.use === "omaha" ? "plo-showdown" : null;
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
    default:
      return null;
  }
}
