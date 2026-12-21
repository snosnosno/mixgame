/** Long guide text shown in sheets, ko/en side by side. */

export interface GuideSection {
  title: string;
  points: string[];
}

/**
 * Omaha board reading guide. `{n}` is the number of hole cards, `{pairs}` the ways to pick two of them,
 * `{combos}` the hands to check ({pairs} × 10 ways to pick three of the five board cards).
 */
export const boardReadingGuide: Record<"ko" | "en", GuideSection[]> = {
  ko: [
    {
      title: "기본 규칙",
      points: [
        "홀카드 {n}장, 보드 5장.",
        "반드시 홀카드 2장 + 보드 3장을 씁니다.",
        "홀카드를 1장만 쓰거나 3장 이상 쓸 수 없습니다.",
      ],
    },
    {
      title: "판정",
      points: [
        "조합 {combos}개 (홀카드 {pairs} × 보드 10).",
        "선언과 달라도 카드대로 판정합니다 (카드 스피크).",
        "플러시는 그 무늬 홀카드 2장이 있어야 합니다.",
        "스트레이트에도 홀카드 2장이 들어갑니다.",
      ],
    },
    {
      title: "헷갈리는 보드",
      points: [
        "포플러시 보드: 그 무늬 홀카드 2장이 없으면 플러시가 아닙니다.",
        "원페어 보드: 누구나 그 페어를 쓸 수 있으므로 나머지 카드로 갈립니다.",
        "쿼드 보드: 보드는 3장만 쓰므로 쿼드가 저절로 되지 않습니다.",
        "투페어 보드: 풀하우스부터 확인합니다.",
        "HI/LO: 최고 로우는 A-2-3-4-5 (휠).",
      ],
    },
  ],
  en: [
    {
      title: "Basics",
      points: [
        "{n} hole cards, a five-card board.",
        "A hand uses exactly 2 hole cards and 3 board cards.",
        "Never 1 hole card, never 3 or more.",
      ],
    },
    {
      title: "Reading hands",
      points: [
        "{combos} combinations ({pairs} hole-card pairs × 10 board triples).",
        "Cards speak: the best hand counts, whatever the player declares.",
        "A flush needs two hole cards of that suit.",
        "A straight also needs two hole cards in it.",
      ],
    },
    {
      title: "Tricky boards",
      points: [
        "Four-flush board: no flush without two hole cards of that suit.",
        "Paired board: everyone can use the pair, so the other cards decide.",
        "Quads on board: only 3 board cards play, so nobody has quads automatically.",
        "Two-pair board: check for full houses first.",
        "HI/LO: the best low is A-2-3-4-5 (the wheel).",
      ],
    },
  ],
};
