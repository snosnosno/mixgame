import type { DrillId } from "@/poker/variants/spec";
import { bringInUI } from "./BringInDrill";
import { cardShortageUI } from "./CardShortageDrill";
import { drawShortageUI } from "./DrawShortageDrill";
import { fixedLimitUI } from "./FixedLimitDrill";
import { handNameUI } from "./HandDrills";
import { noLimitUI } from "./NoLimitDrill";
import { potLimitUI } from "./PotLimitDrill";
import { showdownUI } from "./ShowdownDrill";
import { lowCompareUI } from "./LowCompareDrill";
import { showdownOrderUI } from "./ShowdownOrderDrill";
import type { DrillUI } from "./types";
import { sidePotUI } from "./SidePotDrill";
import { payoutUI } from "./PayoutDrill";

/** React views for the drills in src/drills/registry.ts (same ids). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill pairs its own question/answer types
export const DRILL_UI: Partial<Record<DrillId, DrillUI<any, any>>> = {
  showdown: showdownUI,
  handName: handNameUI,
  noLimit: noLimitUI,
  potLimit: potLimitUI,
  bringIn: bringInUI,
  fixedLimit: fixedLimitUI,
  cardShortage: cardShortageUI,
  drawShortage: drawShortageUI,
  lowCompare: lowCompareUI,
  showdownOrder: showdownOrderUI,
  sidePot: sidePotUI,
  payout: payoutUI,
};
