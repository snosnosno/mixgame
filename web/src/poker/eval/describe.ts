import { parseCard, prettyCard, RANK_LABELS } from "../core/cards";
import type { BadugiHand } from "./badugi";
import { HandCategory, type HighHand } from "./high";
import type { Low27Hand } from "./low27";
import { lowLabel, type LowHand } from "./lowA5";
import type { HighRule, LowRule } from "../variants/spec";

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

/** "7-5 로우 · 7-5-4-3-2" / "7-5 low · 7-5-4-3-2" for an unpaired low (values high to low). */
function lowLine(values: readonly number[], lang: Lang): string {
  const head = `${lowLabel(values[0])}-${lowLabel(values[1])}`;
  return `${head} ${lang === "ko" ? "로우" : "low"} · ${values.map(lowLabel).join("-")}`;
}

/** "K 하이 스트레이트" / "K-high Straight", "풀하우스" / "Full House". */
export function highName(hand: HighHand, lang: Lang): string {
  const name = HAND_NAMES[lang][hand.category];
  if (hand.category !== HandCategory.Straight && hand.category !== HandCategory.StraightFlush) return name;
  const top = RANK_LABELS[hand.straightHigh];
  return lang === "ko" ? `${top} 하이 ${name}` : `${top}-high ${name}`;
}

/**
 * A high hand's cards in the order a dealer reads them: the made part first (K K K 7 7, 4 4 A Q 9),
 * a wheel as 5 4 3 2 A.
 */
export function readingOrder(hand: HighHand): string[] {
  const rank = (c: string) => parseCard(c).rank;
  if (hand.category === HandCategory.Straight || hand.category === HandCategory.StraightFlush) {
    // Ace low in a wheel: A-2-3-4-5, or A-6-7-8-9 in short deck (any straight not topped by the ace).
    const value = (c: string) => (rank(c) === 12 && hand.straightHigh !== 12 ? -1 : rank(c));
    return [...hand.cards].sort((a, b) => value(b) - value(a));
  }
  const count = new Map<number, number>();
  for (const c of hand.cards) count.set(rank(c), (count.get(rank(c)) ?? 0) + 1);
  return [...hand.cards].sort((a, b) => count.get(rank(b))! - count.get(rank(a))! || rank(b) - rank(a));
}

/** Any rule's hand in reading order: high hands as readingOrder, lows from the top card down. */
export function cardsInOrder(rule: HighRule | LowRule, hand: HighHand | LowHand | Low27Hand | BadugiHand): string[] {
  if (rule === "standard" || rule === "shortDeck") return readingOrder(hand as HighHand);
  if (rule === "27") return readingOrder((hand as Low27Hand).high);
  // A-5 and badugi: the ace is the lowest card (badeucey's badugi plays it high).
  const value = (c: string) => (parseCard(c).rank === 12 && rule !== "badugiAceHigh" ? -1 : parseCard(c).rank);
  return [...hand.cards].sort((a, b) => value(b) - value(a));
}

/** "풀하우스 · K♠ K♥ K♦ 7♣ 7♦", "원페어 · 4♣ 4♠ A♥ Q♦ 9♦" */
export function describeHigh(hand: HighHand, lang: Lang): string {
  return `${highName(hand, lang)} · ${readingOrder(hand).map(prettyCard).join(" ")}`;
}

/** A-5 low: "7-5 로우 · 7-5-4-3-A"; razz pairs: "원페어 · 9-9-5-3-A". */
export function describeLowA5(low: LowHand, lang: Lang): string {
  if (low.category === HandCategory.HighCard) return lowLine(low.ranks, lang);
  return `${HAND_NAMES[lang][low.category]} · ${low.ranks.map(lowLabel).join("-")}`;
}

/** 2-7: "7-5 로우 · 7-5-4-3-2"; made hands keep their high name: "스트레이트 · 6-5-4-3-2". */
export function describeLow27(low: Low27Hand, lang: Lang): string {
  // 2-7 has no ace-low: values are 2..14, high to low.
  const values = low.cards.map((c) => parseCard(c).rank + 2).sort((a, b) => b - a);
  if (low.high.category === HandCategory.HighCard)
    return values[0] === 14 ? `${lang === "ko" ? "A 하이" : "Ace high"} · ${values.map(lowLabel).join("-")}` : lowLine(values, lang);
  return `${highName(low.high, lang)} · ${values.map(lowLabel).join("-")}`;
}

/** "4장 바두기 · 8-5-3-A" / "4-card badugi · 8-5-3-A". */
export function describeBadugi(hand: BadugiHand, lang: Lang): string {
  const digits = hand.values.map(lowLabel).join("-");
  const n = hand.cards.length;
  return lang === "ko" ? `${n}장 바두기 · ${digits}` : `${n}-card badugi · ${digits}`;
}

/** Describes a hand evaluated under any showdown rule (see poker/showdown.ts RULES). */
export function describeRuleHand(rule: HighRule | LowRule, hand: HighHand | LowHand | Low27Hand | BadugiHand, lang: Lang): string {
  switch (rule) {
    case "standard":
    case "shortDeck":
      return describeHigh(hand as HighHand, lang);
    case "a5-8":
    case "a5":
      return describeLowA5(hand as LowHand, lang);
    case "27":
      return describeLow27(hand as Low27Hand, lang);
    case "badugi":
    case "badugiAceHigh":
      return describeBadugi(hand as BadugiHand, lang);
  }
}

// ── Hand titles: the name a dealer announces ("K 풀 오브 7", "Queens and Eights", "7-5 로우") ──

/** What a title is made of, so drills can build near-miss names by changing a rank. */
export type TitleParts =
  /** High hands (and 2-7 made hands): category + the ranks that name it (rank index 0 = 2 … 12 = A). */
  | { kind: "high"; category: HandCategory; ranks: number[] }
  /** Unpaired lows: the two top values (A-5: A = 1; 2-7: A = 14), e.g. [7, 5] = "7-5 low". */
  | { kind: "low"; values: [number, number] }
  /** Razz hands with pairs: shape + low values of the groups, e.g. pair of nines. */
  | { kind: "pairedLow"; category: HandCategory; values: number[] }
  | { kind: "badugi"; cards: number; top: number };

const EN_RANK = ["Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Jack", "Queen", "King", "Ace"];
const EN_RANKS = ["Twos", "Threes", "Fours", "Fives", "Sixes", "Sevens", "Eights", "Nines", "Tens", "Jacks", "Queens", "Kings", "Aces"];

/** Ranks in tie-break order: groups first (bigger, then higher), then single cards. */
function groupedRanks(cards: readonly string[]): number[] {
  const counts = new Map<number, number>();
  for (const c of cards) {
    const r = parseCard(c).rank;
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([r]) => r);
}

/** The ranks that name a high hand of this category. */
export function highTitleParts(hand: HighHand): TitleParts {
  const g = groupedRanks(hand.cards);
  const c = hand.category;
  const ranks =
    c === HandCategory.Straight || c === HandCategory.StraightFlush
      ? [hand.straightHigh]
      : c === HandCategory.TwoPair || c === HandCategory.FullHouse
        ? [g[0], g[1]]
        : c === HandCategory.RoyalFlush
          ? []
          : [g[0]];
  return { kind: "high", category: c, ranks };
}

/** Title parts of a hand evaluated under any showdown rule. */
export function titleParts(rule: HighRule | LowRule, hand: HighHand | LowHand | Low27Hand | BadugiHand): TitleParts {
  switch (rule) {
    case "standard":
    case "shortDeck":
      return highTitleParts(hand as HighHand);
    case "a5-8":
    case "a5": {
      const low = hand as LowHand;
      if (low.category === HandCategory.HighCard) return { kind: "low", values: [low.ranks[0], low.ranks[1]] };
      const counts = new Map<number, number>();
      for (const v of low.ranks) counts.set(v, (counts.get(v) ?? 0) + 1);
      const groups = [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
      return { kind: "pairedLow", category: low.category, values: groups.map(([v]) => v) };
    }
    case "27": {
      const low = hand as Low27Hand;
      if (low.high.category !== HandCategory.HighCard) return highTitleParts(low.high);
      const values = low.cards.map((c) => parseCard(c).rank + 2).sort((a, b) => b - a);
      return { kind: "low", values: [values[0], values[1]] };
    }
    case "badugi":
    case "badugiAceHigh": {
      const b = hand as BadugiHand;
      return { kind: "badugi", cards: b.cards.length, top: b.values[0] };
    }
  }
}

/** Formats title parts: "K 풀 오브 7" / "Kings full of Sevens". */
export function formatTitle(p: TitleParts, lang: Lang): string {
  const ko = lang === "ko";
  switch (p.kind) {
    case "low":
      // 2-7: an ace is high, so A-x-x-x-x is announced as "ace high", not as a low.
      if (p.values[0] === 14) return ko ? "A 하이" : "Ace high";
      return `${lowLabel(p.values[0])}-${lowLabel(p.values[1])} ${ko ? "로우" : "low"}`;
    case "pairedLow":
      return `${p.values.map(lowLabel).join("·")} ${HAND_NAMES[lang][p.category]}`;
    case "badugi":
      return ko ? `${p.cards}장 바두기 (${lowLabel(p.top)} 하이)` : `${p.cards}-card badugi, ${lowLabel(p.top)} high`;
    case "high": {
      const [a, b] = p.ranks;
      const L = (r: number) => RANK_LABELS[r];
      switch (p.category) {
        case HandCategory.HighCard:
          return ko ? `${L(a)} 하이` : `${EN_RANK[a]} high`;
        case HandCategory.OnePair:
          return ko ? `${L(a)} 원페어` : `Pair of ${EN_RANKS[a]}`;
        case HandCategory.TwoPair:
          return ko ? `${L(a)}·${L(b)} 투페어` : `${EN_RANKS[a]} and ${EN_RANKS[b]}`;
        case HandCategory.ThreeOfAKind:
          return ko ? `${L(a)} 트리플` : `Three ${EN_RANKS[a]}`;
        case HandCategory.Straight:
          return ko ? `${L(a)} 하이 스트레이트` : `${EN_RANK[a]}-high Straight`;
        case HandCategory.Flush:
          return ko ? `${L(a)} 하이 플러시` : `${EN_RANK[a]}-high Flush`;
        case HandCategory.FullHouse:
          return ko ? `${L(a)} 풀 오브 ${L(b)}` : `${EN_RANKS[a]} full of ${EN_RANKS[b]}`;
        case HandCategory.FourOfAKind:
          return ko ? `${L(a)} 포카드` : `Four ${EN_RANKS[a]}`;
        case HandCategory.StraightFlush:
          return ko ? `${L(a)} 하이 스트레이트 플러시` : `${EN_RANK[a]}-high Straight Flush`;
        case HandCategory.RoyalFlush:
          return HAND_NAMES[lang][HandCategory.RoyalFlush];
      }
    }
  }
}

/** The announced name of a hand under a rule. */
export const handTitle = (rule: HighRule | LowRule, hand: HighHand | LowHand | Low27Hand | BadugiHand, lang: Lang) => formatTitle(titleParts(rule, hand), lang);

/** A stud rank as read off the face-up cards (razz keeps A low as -1). */
const showRank = (r: number) => (r === -1 ? "A" : RANK_LABELS[r]);

/**
 * The face-up hand in stud, as a dealer calls it: "9 원페어" / "Pair of 9s", "K·9 투페어", "7 트리플",
 * or the high cards "K-7 하이" / "K-7 high" (razz: "7-4 로우" / "7-4 low").
 */
export function describeShowing(s: { kind: number; ranks: readonly number[] }, low: boolean, lang: Lang): string {
  const r = s.ranks.map(showRank);
  // English plurals: "Pair of Aces", "Three Kings" (an ace low in razz is index -1).
  const en = s.ranks.map((x) => EN_RANKS[x === -1 ? 12 : x]);
  const ko = lang === "ko";
  switch (s.kind) {
    case 4:
      return ko ? `${r[0]} 포카드` : `Four ${en[0]}`;
    case 3:
      return ko ? `${r[0]} 트리플` : `Three ${en[0]}`;
    case 2:
      return ko ? `${r[0]}·${r[1]} 투페어` : `Two pair, ${en[0]} and ${en[1]}`;
    case 1:
      return ko ? `${r[0]} 원페어` : `Pair of ${en[0]}`;
    default: {
      const word = low ? (ko ? "로우" : "low") : ko ? "하이" : "high";
      return `${r.join("-")} ${word}`;
    }
  }
}

/** What is compared before any card in a low: "노페어" / "No pair", "스트레이트", "3장 바두기" / "3-card badugi". */
export function lowShapeName(shape: { kind: "category"; category: HandCategory } | { kind: "badugi"; cards: number }, lang: Lang): string {
  if (shape.kind === "badugi") return lang === "ko" ? `${shape.cards}장 바두기` : `${shape.cards}-card badugi`;
  if (shape.category === HandCategory.HighCard) return lang === "ko" ? "노페어" : "No pair";
  return HAND_NAMES[lang][shape.category];
}
