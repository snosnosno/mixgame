import type { MessageKey } from "@/i18n/messages";
import type { EvalRule } from "@/poker/showdown";

/** A half of the pot as the drills describe it (showdown side, payout side). */
export interface HalfLike {
  half: "high" | "low" | "badugi";
  rule?: EvalRule;
}

const splitGame = (sides: readonly HalfLike[]) => sides.some((s) => s.half === "badugi");

/**
 * Short tag for badges: HI / LO in hi-lo games, LOW in lowball-only games, and in split draw games
 * (badeucey, badacey) the rule itself: 2-7 or A-5, and BADUGI.
 */
export function halfTag(s: HalfLike, sides: readonly HalfLike[]): string {
  if (s.half === "high") return "HI";
  if (s.half === "badugi") return "BADUGI";
  if (splitGame(sides)) return s.rule === "27" ? "2-7" : "A-5";
  return sides.length === 1 ? "LOW" : "LO";
}

/** The half's name in a sentence: 하이 / 로우, or 2-7 / A-5 / 바두기 in split draw games. */
export function halfName(t: (key: MessageKey) => string, s: HalfLike, sides: readonly HalfLike[]): string {
  if (s.half === "high") return t("halfHigh");
  if (s.half === "badugi") return t("halfBadugi");
  return splitGame(sides) ? halfTag(s, sides) : t("halfLow");
}
