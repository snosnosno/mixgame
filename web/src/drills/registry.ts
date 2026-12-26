import { drillHome, VARIANTS } from "@/poker/variants/registry";
import type { DrillId, VariantSpec } from "@/poker/variants/spec";
import { bringInDrill } from "./bringIn/bringIn";
import { drawShortageDrill } from "./drawShortage/drawShortage";
import { fixedLimitDrill } from "./fixedLimit/fixedLimit";
import { handNameDrill } from "./handName/handName";
import { noLimitDrill } from "./noLimit/noLimit";
import { potLimitDrill } from "./potLimit/potLimit";
import { showdownDrill } from "./showdown/showdown";
import { lowCompareDrill } from "./lowCompare/lowCompare";
import { showdownOrderDrill } from "./showdownOrder/showdownOrder";
import type { DrillDefinition } from "./types";
import { sidePotDrill } from "./sidePot/sidePot";
import { payoutDrill } from "./payout/payout";

export const DRILLS: Record<DrillId, DrillDefinition<unknown>> = {
  showdown: showdownDrill as DrillDefinition<unknown>,
  handName: handNameDrill as DrillDefinition<unknown>,
  noLimit: noLimitDrill as DrillDefinition<unknown>,
  potLimit: potLimitDrill as DrillDefinition<unknown>,
  bringIn: bringInDrill as DrillDefinition<unknown>,
  fixedLimit: fixedLimitDrill as DrillDefinition<unknown>,
  drawShortage: drawShortageDrill as DrillDefinition<unknown>,
  lowCompare: lowCompareDrill as DrillDefinition<unknown>,
  showdownOrder: showdownOrderDrill as DrillDefinition<unknown>,
  sidePot: sidePotDrill as DrillDefinition<unknown>,
  payout: payoutDrill as DrillDefinition<unknown>,
};

export function drillFor(spec: VariantSpec, id: DrillId): DrillDefinition<unknown> | null {
  const def = DRILLS[id];
  return spec.drills.includes(id) && def.supports(spec) ? def : null;
}

/** Playable drills of a variant, in the variant's own order. */
export const playableDrills = (spec: VariantSpec): DrillId[] => spec.drills.filter((d) => drillFor(spec, d));

/** The playable drills this variant hosts: a shared drill counts only for its home game. */
export const hostedDrills = (spec: VariantSpec): DrillId[] => playableDrills(spec).filter((d) => drillHome(spec.id, d) === spec.id);

const routes = (drillsOf: (spec: VariantSpec) => DrillId[]) => VARIANTS.flatMap((spec) => drillsOf(spec).map((drill) => ({ variant: spec.id, drill })));

/** Every /games/[variant]/[drill]/ practice page (ADR-0002). */
export const drillRoutes = () => routes(hostedDrills);
/** Every game and drill the mix and the exam can draw. Those that are not a route forward to their home game. */
export const drillPairs = () => routes(playableDrills);

/** Seeds from a URL (?seed=...): letters, digits, "-" and "_" only, at most 32 characters. */
export function parseSeed(value: string | null | undefined): string | null {
  return value && /^[\w-]{1,32}$/.test(value) ? value : null;
}
