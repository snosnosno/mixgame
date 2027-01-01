import type { ComponentType } from "react";
import type { DrillId } from "@/poker/variants/spec";
import { IconBet, IconFirst, IconOrder, IconShortage, IconShowdown, IconSidePots, IconSplit } from "./Icons";

/** The picture of each practice, the same wherever it is listed. */
export const DRILL_ICONS: Record<DrillId, ComponentType<{ className?: string }>> = {
  showdown: IconShowdown,
  noLimit: IconBet,
  potLimit: IconBet,
  fixedLimit: IconBet,
  payout: IconSplit,
  sidePot: IconSidePots,
  showdownOrder: IconOrder,
  bringIn: IconFirst,
  drawShortage: IconShortage,
};
