import { playableDrills } from "@/drills/registry";
import { drillHome, getVariant } from "@/poker/variants/registry";
import type { DrillId, VariantSpec } from "@/poker/variants/spec";

/**
 * Games that differ only in deck size, hole cards or betting are one entry on the home page; the
 * game page switches between them. Each variant keeps its own routes and records.
 */
export interface GameGroup {
  id: string;
  name: { ko: string; en: string };
  variants: readonly string[];
}

export const GROUPS: readonly GameGroup[] = [
  { id: "holdem", name: { ko: "홀덤", en: "Hold'em" }, variants: ["nlhe", "shortdeck", "nlhedb"] },
  { id: "omaha", name: { ko: "오마하", en: "Omaha" }, variants: ["plo", "plo5", "plo6", "plodb"] },
  { id: "omaha8", name: { ko: "오마하 HI/LO", en: "Omaha HI/LO" }, variants: ["plo8", "bigo", "plo8db"] },
  { id: "stud", name: { ko: "스터드", en: "Stud" }, variants: ["stud", "stud8", "razz"] },
  { id: "27", name: { ko: "2-7 드로우", en: "2-7 Draw" }, variants: ["27td", "27sd"] },
  { id: "badugi", name: { ko: "바두기", en: "Badugi" }, variants: ["badugi", "badeucey", "badacey"] },
];

const groupOf = new Map(GROUPS.flatMap((g) => g.variants.map((v) => [v, g] as const)));

export function groupFor(variant: string): GameGroup {
  const g = groupOf.get(variant);
  if (!g) throw new Error(`No group for variant ${variant}`);
  return g;
}

export const groupVariants = (g: GameGroup): VariantSpec[] => g.variants.map(getVariant);

/**
 * Drills that do not depend on the game (the side-pot split is the same everywhere) live once, on
 * the home page, under one host variant. Stud decides the showdown order by the cards showing, so
 * Seven Card Stud keeps its own.
 */
export const COMMON_DRILLS: readonly { drill: DrillId; variant: string }[] = [
  { drill: "sidePot", variant: "nlhe" },
  { drill: "showdownOrder", variant: "nlhe" },
];

export const isCommonDrill = (variant: string, drill: DrillId) => COMMON_DRILLS.some((c) => c.variant === variant && c.drill === drill);

/** The game the home page starts with, until another is picked. */
export const FIRST_GAME = "nlhe";
export const isGame = (id: string | null | undefined): id is string => !!id && groupOf.has(id);

/** What can be practised for a game from the home page, and the game whose page each drill is on. */
export function homeDrills(spec: VariantSpec): { drill: DrillId; host: string }[] {
  const own = playableDrills(spec)
    .filter((d) => !isCommonDrill(spec.id, d))
    .map((drill) => ({ drill, host: drillHome(spec.id, drill) }));
  const shared = COMMON_DRILLS.filter((c) => !own.some((o) => o.drill === c.drill)).map(({ drill, variant }) => ({
    drill,
    // In stud the cards showing decide who opens first.
    host: drill === "showdownOrder" && spec.family === "stud" ? "stud" : variant,
  }));
  return [...own, ...shared];
}
