import { describeCards, RANK_LABELS } from "../core/cards";
import type { BadugiHand } from "./badugi";
import { HandCategory, type HighHand } from "./high";
import type { Low27Hand } from "./low27";
import type { LowHand } from "./lowA5";

/** Hand names in Korean and English. Pure data so drills, tests and the UI share it. */
export type Lang = "ko" | "en";

export const HAND_NAMES: Record<Lang, Record<HandCategory, string>> = {
  ko: {
    1: "하이카드",
    2: "원페어",
    3: "투페어",
    4: "트리플",
    5: "스트레이트",
    6: "플러시",
    7: "풀하우스",
    8: "포카드",
    9: "스트레이트 플러시",
    10: "로열 스트레이트 플러시",
  },
  en: {
    1: "High Card",
    2: "One Pair",
    3: "Two Pair",
    4: "Three of a Kind",
    5: "Straight",
    6: "Flush",
    7: "Full House",
    8: "Four of a Kind",
    9: "Straight Flush",
    10: "Royal Flush",
  },
};

const lowLabel = (v: number) => (v === 1 || v === 14 ? "A" : v <= 10 ? String(v) : RANK_LABELS[v - 2]);

/** "K 하이 스트레이트" / "K-high Straight", "풀하우스" / "Full House". */
export function highName(hand: HighHand, lang: Lang): string {
  const name = HAND_NAMES[lang][hand.category];
  if (hand.category !== HandCategory.Straight && hand.category !== HandCategory.StraightFlush) return name;
  const top = RANK_LABELS[hand.straightHigh];
  return lang === "ko" ? `${top} 하이 ${name}` : `${top}-high ${name}`;
}

/** "풀하우스 · K♠ K♥ K♦ 7♣ 7♦" */
export function describeHigh(hand: HighHand, lang: Lang): string {
  return `${highName(hand, lang)} · ${describeCards(hand.cards)}`;
}

/** A-5 low: "7-5 로우 · 7-5-4-3-A"; razz pairs: "원페어 · 9-9-5-3-A". */
export function describeLowA5(low: LowHand, lang: Lang): string {
  const digits = low.ranks.map(lowLabel).join("-");
  if (low.pattern > 0) {
    const category = [0, HandCategory.OnePair, HandCategory.TwoPair, HandCategory.ThreeOfAKind, HandCategory.FullHouse, HandCategory.FourOfAKind][low.pattern];
    return `${HAND_NAMES[lang][category as HandCategory]} · ${digits}`;
  }
  const head = `${lowLabel(low.ranks[0])}-${lowLabel(low.ranks[1])}`;
  return lang === "ko" ? `${head} 로우 · ${digits}` : `${head} low · ${digits}`;
}

/** 2-7: "7-5 로우 · 7-5-4-3-2"; made hands keep their high name: "스트레이트 · 6-5-4-3-2". */
export function describeLow27(low: Low27Hand, lang: Lang): string {
  const values = [...low.cards].map((c) => RANK_LABELS.indexOf(c.slice(0, -1) as (typeof RANK_LABELS)[number]) + 2).sort((a, b) => b - a);
  const digits = values.map(lowLabel).join("-");
  if (low.high.category !== HandCategory.HighCard) return `${highName(low.high, lang)} · ${digits}`;
  const head = `${lowLabel(values[0])}-${lowLabel(values[1])}`;
  return lang === "ko" ? `${head} 로우 · ${digits}` : `${head} low · ${digits}`;
}

/** "4장 배두기 · 8-5-3-A" / "4-card badugi · 8-5-3-A". */
export function describeBadugi(hand: BadugiHand, lang: Lang): string {
  const digits = hand.values.map(lowLabel).join("-");
  const n = hand.cards.length;
  return lang === "ko" ? `${n}장 배두기 · ${digits}` : `${n}-card badugi · ${digits}`;
}
