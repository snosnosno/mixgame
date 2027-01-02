/**
 * Rule guides (/learn/): long-form text for search, one page each, ending in the practice that
 * drills it. Kept out of messages.ts only because of its length; same Korean/English pairing.
 * The rules follow plan/06-house-rules.md, and every worked number here is checked against the
 * engine by learn.test.ts: change a number in the text and that test tells you whether it is still right.
 */
import type { GuideSection } from "./guides";

type Lang = "ko" | "en";

export interface LearnArticle {
  slug: string;
  title: Record<Lang, string>;
  /** One or two sentences: the search snippet and the card on the index. */
  summary: Record<Lang, string>;
  sections: Record<Lang, GuideSection[]>;
  /** The practice pages that drill it (paths the static export builds). */
  practice: { href: string; label: Record<Lang, string> }[];
}

export const LEARN_ARTICLES: LearnArticle[] = [
  {
    slug: "plo-showdown",
    title: { ko: "PLO 쇼다운 판정법: 홀카드 2장 + 보드 3장", en: "Reading a PLO showdown: two hole cards and three from the board" },
    summary: {
      ko: "오마하는 홀카드를 정확히 2장, 보드를 정확히 3장 씁니다. 딜러가 자주 틀리는 플러시·스트레이트·보드 페어 사례로 판정 순서를 정리했습니다.",
      en: "Omaha plays exactly two hole cards and exactly three board cards. The flush, straight and paired-board cases dealers most often misread, and the order to read them in.",
    },
    sections: {
      ko: [
        {
          title: "기본 규칙",
          points: [
            "홀카드가 4장(PLO), 5장(PLO5), 6장(PLO6)이어도 쓰는 것은 언제나 홀카드 정확히 2장과 보드 정확히 3장입니다.",
            "홀덤처럼 보드 5장을 그대로 쓰거나(보드 플레이), 홀카드를 1장이나 3장 쓰는 핸드는 없습니다.",
            "홀카드에 같은 랭크가 3장 있어도(예: A♠ A♥ A♦ K♣) 쓸 수 있는 A는 2장뿐입니다.",
          ],
        },
        {
          title: "자주 틀리는 경우",
          points: [
            "보드에 같은 무늬 4장(A♠ 9♠ 6♠ 3♠ K♦)이 깔려도 홀카드에 그 무늬가 1장(Q♠)뿐이면 플러시가 아닙니다. 플러시는 홀카드에 같은 무늬 2장이 있어야 합니다.",
            "보드 5장이 스트레이트여도 그 스트레이트는 아무도 갖지 못합니다. 홀카드 2장을 섞어 다시 만들어야 합니다.",
            "보드에 페어가 있으면 풀하우스가 가능합니다. 보드 트립스 + 홀카드 포켓 페어도 풀하우스입니다(보드 3장 + 홀카드 2장).",
            "키커도 같은 규칙 안에서 비교합니다. 홀카드에서 쓰지 못하는 카드는 키커가 되지 않습니다.",
          ],
        },
        {
          title: "딜러의 판정 순서",
          points: [
            "① 보드부터 봅니다: 같은 무늬 3장 이상(플러시 가능), 연결된 카드(스트레이트 가능), 보드 페어(풀하우스·포카드 가능).",
            "② 각 플레이어의 홀카드에서 보드에 맞는 2장 조합을 찾습니다. 위의 가능성이 높은 족보부터 확인합니다.",
            "③ 같은 족보라면 5장을 높은 순서로 늘어놓고 비교합니다. 완전히 같으면 팟을 나눕니다(홀수 칩 규칙 적용).",
          ],
        },
      ],
      en: [
        {
          title: "The rule",
          points: [
            "With 4 (PLO), 5 (PLO5) or 6 (PLO6) hole cards, a hand always uses exactly two hole cards and exactly three board cards.",
            "There is no playing the board as in hold'em, and no hand with one or three hole cards.",
            "Holding three of a rank (A♠ A♥ A♦ K♣) still lets you use only two of them.",
          ],
        },
        {
          title: "Common misreads",
          points: [
            "Four of a suit on the board (A♠ 9♠ 6♠ 3♠ K♦) with one spade in hand (Q♠) is not a flush. A flush needs two hole cards of the suit.",
            "A straight on all five board cards belongs to nobody: it has to be rebuilt with two hole cards.",
            "A paired board makes full houses possible. Board trips plus a pocket pair is a full house (three board cards, two hole cards).",
            "Kickers follow the same rule: a hole card you cannot use is not a kicker.",
          ],
        },
        {
          title: "The dealer's order",
          points: [
            "1. Read the board first: three or more of a suit (flush), connected cards (straight), a pair (full house, quads).",
            "2. Find each player's two hole cards that fit, starting from the strongest possibility.",
            "3. Same category: line up the five cards high to low and compare. Identical hands split the pot (odd chip rule).",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/plo/showdown/", label: { ko: "PLO 쇼다운 판정 연습", en: "PLO showdown practice" } },
      { href: "/games/plo5/showdown/", label: { ko: "PLO5 쇼다운 판정 연습", en: "PLO5 showdown practice" } },
    ],
  },
  {
    slug: "pot-limit-raise",
    title: { ko: "팟 리밋 POT 계산법: PLO 최대 레이즈 금액", en: "Pot-limit math: the most a PLO player can raise" },
    summary: {
      ko: "\"POT\"이라고 하면 얼마까지 올릴 수 있을까요? 먼저 콜하고 그 팟만큼 레이즈하는 원리와 프리플랍·리레이즈 예시로 계산법을 설명합니다.",
      en: "How much is \"pot\"? Call first, then raise the whole pot: the rule with preflop and re-raise examples.",
    },
    sections: {
      ko: [
        {
          title: "공식",
          points: [
            "최대 레이즈 = 먼저 콜한 뒤, 콜까지 들어간 팟 전체만큼 레이즈한 금액입니다.",
            "빠른 계산: (지금 팟 + 테이블 위 모든 베팅, 내 칩은 빼고) + 콜 금액 × 2.",
            "이미 이번 라운드에 낸 내 칩은 콜 금액 안에 들어 있으므로 두 번 세지 않습니다.",
            "최소 벳은 빅 블라인드이고, 팟 리밋에는 레이즈 횟수 제한(캡)이 없습니다.",
          ],
        },
        {
          title: "예시 1: 프리플랍 100/200",
          points: [
            "첫 사람의 POT은 700입니다: 200을 콜하면 팟 500, 500을 레이즈해 700.",
            "다음 사람의 POT은 2,400입니다: 700을 콜하면 팟 1,700, 1,700을 레이즈해 2,400.",
          ],
        },
        {
          title: "예시 2: 플랍 이후와 리레이즈",
          points: [
            "팟 1,000에서 A가 500을 벳하면, B의 POT은 2,500입니다(500 콜 → 팟 2,000 → 2,000 레이즈).",
            "A가 다시 POT을 하면 8,500입니다. A는 2,000만 더 내면 콜이 되고(팟 6,000), 6,000을 레이즈합니다.",
          ],
        },
      ],
      en: [
        {
          title: "The formula",
          points: [
            "The maximum raise: call first, then raise by the whole pot including that call.",
            "Shortcut: (pot + every bet on the table, not your own) + the call amount × 2.",
            "Chips you already put in this round are part of your call; do not count them twice.",
            "The smallest bet is the big blind, and pot limit has no cap on raises.",
          ],
        },
        {
          title: "Example 1: preflop 100/200",
          points: [
            "The first player's pot is 700: call 200 (pot 500), raise 500, total 700.",
            "The next player's pot is 2,400: call 700 (pot 1,700), raise 1,700, total 2,400.",
          ],
        },
        {
          title: "Example 2: after the flop, and a re-raise",
          points: [
            "Pot 1,000, A bets 500: B's pot is 2,500 (call 500 → pot 2,000 → raise 2,000).",
            "A pots again: 8,500. A needs 2,000 more to call (pot 6,000) and raises 6,000.",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/plo/potLimit/", label: { ko: "POT! 계산 연습", en: "POT! practice" } },
      { href: "/tools/pot-calculator/", label: { ko: "팟 리밋 계산기", en: "Pot-limit calculator" } },
    ],
  },
  {
    slug: "side-pot",
    title: { ko: "사이드팟 계산 방법: 올인이 여러 명일 때", en: "Side pots: building them when several players are all in" },
    summary: {
      ko: "올인한 사람은 자기가 낸 만큼만 이길 수 있습니다. 콜되지 않은 벳 돌려주기부터 층을 나눠 메인팟·사이드팟을 만드는 순서를 예시로 보여 줍니다.",
      en: "An all-in player can only win what they matched. Return the uncalled bet, then slice the chips into a main pot and side pots.",
    },
    sections: {
      ko: [
        {
          title: "원칙",
          points: [
            "올인한 사람은 자기가 낸 금액까지만 다른 사람에게서 받을 수 있습니다. 그 위로 오간 칩은 사이드팟이 됩니다.",
            "올인한 사람이 여러 명이면 금액마다 사이드팟이 하나씩 생깁니다.",
          ],
        },
        {
          title: "만드는 순서",
          points: [
            "① 가장 많이 낸 한 사람이 두 번째로 많이 낸 사람(폴드 포함)보다 더 낸 부분은 아무도 콜하지 않은 벳이므로 먼저 돌려줍니다.",
            "② 남아 있는 사람들이 낸 금액을 낮은 순서로 늘어놓아 층을 나눕니다.",
            "③ 층마다 (층 높이 × 그 층까지 낸 사람 수)가 팟 하나입니다. 폴드한 사람의 칩도 닿은 층의 팟에 들어가지만, 그 사람은 받을 자격이 없습니다.",
          ],
        },
        {
          title: "예시",
          points: [
            "A 1,000 올인, B 3,000 올인, C 5,000, D는 500을 내고 폴드했습니다.",
            "C가 B보다 더 낸 2,000은 콜되지 않았으므로 C에게 돌려줍니다.",
            "메인팟 3,500: A·B·C가 1,000씩 + D의 500. A·B·C가 겨룹니다.",
            "사이드팟 4,000: B·C가 2,000씩. B와 C만 겨룹니다.",
            "판정은 팟마다 따로 합니다. A의 패가 가장 좋으면 A는 메인팟만 받고, 사이드팟은 B와 C 중 나은 사람이 받습니다.",
          ],
        },
      ],
      en: [
        {
          title: "The principle",
          points: [
            "An all-in player can win from each opponent only up to what they put in. Chips beyond that form a side pot.",
            "Several all-ins at different amounts make one side pot per amount.",
          ],
        },
        {
          title: "Building the pots",
          points: [
            "1. Whatever the biggest contributor put in beyond the second biggest (folded players included) was never called: give it back first.",
            "2. Line up the amounts of the players still in, lowest first: these are the layers.",
            "3. Each layer is a pot: layer height × players who reached it. Folded players' chips fill the layers they reach, but they win nothing.",
          ],
        },
        {
          title: "Example",
          points: [
            "A is all in for 1,000, B all in for 3,000, C puts in 5,000, D puts in 500 and folds.",
            "C's 2,000 above B was never called: it goes back to C.",
            "Main pot 3,500: 1,000 each from A, B and C plus D's 500. A, B and C play for it.",
            "Side pot 4,000: 2,000 each from B and C. Only B and C play for it.",
            "Each pot is judged on its own: if A has the best hand, A takes the main pot and the better of B and C takes the side pot.",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/nlhe/sidePot/", label: { ko: "사이드팟 연습", en: "Side pot practice" } },
      { href: "/tools/side-pot-calculator/", label: { ko: "사이드팟 계산기", en: "Side pot calculator" } },
    ],
  },
  {
    slug: "odd-chip",
    title: { ko: "홀수 칩은 누가 받나: 스플릿 팟 규칙", en: "Who gets the odd chip in a split pot" },
    summary: {
      ko: "팟을 똑같이 나눌 수 없을 때 남는 칩의 주인은 종목마다 다릅니다. 버튼 게임, 하이로, 스터드, 바듀시·바데시, 더블보드를 한 번에 정리했습니다.",
      en: "When a pot does not divide evenly, the leftover chip goes to a different player in each game family: button games, hi-lo, stud, badeucey and badacey, double board.",
    },
    sections: {
      ko: [
        {
          title: "먼저 칩 단위",
          points: [
            "팟은 테이블에서 쓰는 가장 작은 칩 단위로 나눕니다. 나누고 남는 그 단위의 칩이 홀수 칩입니다.",
            "예: 팟 1,100을 두 명이 나누고 가장 작은 칩이 100이면 600과 500이 됩니다. 600을 받을 사람을 정하는 것이 홀수 칩 규칙입니다.",
          ],
        },
        {
          title: "버튼 게임 (홀덤·오마하·드로우)",
          points: [
            "버튼 왼쪽에서 가장 가까운 승자, 즉 가장 나쁜 포지션의 승자가 홀수 칩을 받습니다.",
            "하이로 게임은 하이 쪽 반이 홀수 칩을 받습니다. 하이나 로우 안에서 다시 나눌 때는 버튼 왼쪽에 가까운 사람이 받습니다.",
          ],
        },
        {
          title: "스터드·라즈",
          points: [
            "비긴 승자들은 5장 숫자가 모두 같으므로 최고 카드의 무늬로 정합니다: ♣ < ♦ < ♥ < ♠. 하이는 높은 무늬가 받습니다.",
            "라즈와 스터드 로우는 반대로 낮은 무늬가 받습니다. A는 가장 낮은 카드로 봅니다. 스터드 하이로에서 반반 사이의 홀수 칩은 하이 쪽이 받습니다.",
          ],
        },
        {
          title: "특수한 종목",
          points: [
            "바듀시: 2-7 쪽이 받습니다. 바데시: A-5 쪽이 받습니다. 각 쪽 안에서는 버튼 왼쪽에 가까운 사람입니다.",
            "더블보드: 팟을 보드마다 반으로 나눈 뒤, 보드 사이의 홀수 칩은 버튼 왼쪽에 가장 가까운 하이 승자가 있는 보드가 받습니다.",
          ],
        },
      ],
      en: [
        {
          title: "First, the chip unit",
          points: [
            "A pot is split in the smallest chip in play. The unit left over after the split is the odd chip.",
            "Example: a pot of 1,100 split two ways with 100 as the smallest chip is 600 and 500. The odd chip rule decides who gets the 600.",
          ],
        },
        {
          title: "Button games (hold'em, Omaha, draw)",
          points: [
            "The winner closest to the button's left, the worst position, gets the odd chip.",
            "In hi-lo the high half gets it. Splitting again inside the high or the low, the player closest to the button's left gets it.",
          ],
        },
        {
          title: "Stud and razz",
          points: [
            "Tied winners hold the same five ranks, so the suit of the top card decides: ♣ < ♦ < ♥ < ♠. In a high hand the higher suit gets it.",
            "Razz and the stud low are the reverse: the lower suit gets it, and the ace is the lowest card. In stud hi-lo the odd chip between halves goes to the high.",
          ],
        },
        {
          title: "Special games",
          points: [
            "Badeucey: the 2-7 half. Badacey: the A-5 half. Inside a half, the player closest to the button's left.",
            "Double board: half the pot per board; the odd chip between boards goes to the board whose high winner sits closest to the button's left.",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/nlhe/payout/", label: { ko: "팟 분배 연습 (홀덤)", en: "Pot payout practice (hold'em)" } },
      { href: "/games/plo8/payout/", label: { ko: "팟 분배 연습 (PLO8)", en: "Pot payout practice (PLO8)" } },
    ],
  },
  {
    slug: "stud-bring-in",
    title: { ko: "세븐 카드 스터드 브링인 규칙과 액션 순서", en: "Seven card stud: the bring-in and who acts first" },
    summary: {
      ko: "3번째 딜의 브링인은 누가 하고, 4번째 딜부터는 누가 먼저 말할까요? 무늬 순서로 동점을 가르는 법과 라즈의 반대 규칙까지 정리했습니다.",
      en: "Who brings it in on third street, and who acts first from fourth street on? Breaking ties by suit, and razz's mirror rules.",
    },
    sections: {
      ko: [
        {
          title: "3번째 딜: 브링인",
          points: [
            "보이는 카드(도어 카드)가 가장 낮은 사람이 브링인을 냅니다. 스터드에서 A는 높은 카드입니다.",
            "도어 카드 숫자가 같으면 무늬가 낮은 사람이 브링인합니다: ♣ < ♦ < ♥ < ♠. 예를 들어 2♣와 2♥가 있으면 2♣가 브링인합니다.",
            "브링인하는 사람은 브링인 금액만 내거나 바로 컴플리트(스몰 벳 전체)할 수 있습니다. 브링인만 냈다면 다음에 컴플리트하는 사람이 첫 벳입니다.",
            "브링인은 벳으로 세지 않습니다. 리밋 캡(5벳)은 컴플리트부터 셉니다.",
          ],
        },
        {
          title: "4번째 딜부터: 먼저 말하는 사람",
          points: [
            "보이는 카드로 만든 패가 가장 좋은 사람이 먼저 말합니다. 페어·투페어·트리플·포카드만 보고, 보이는 스트레이트·플러시는 치지 않습니다.",
            "보이는 패가 같으면 무늬까지 포함해 가장 높은 카드를 가진 사람이 먼저입니다.",
            "이 앱의 기준에는 4번째 딜 오픈 페어 더블 벳이 없어, 4번째 딜은 항상 스몰 벳입니다.",
          ],
        },
        {
          title: "라즈는 반대",
          points: [
            "도어 카드가 가장 높은 사람이 브링인합니다. K가 가장 높고 A가 가장 낮습니다.",
            "숫자가 같으면 무늬가 높은 쪽(♠)이 브링인합니다.",
            "4번째 딜부터는 보이는 패가 가장 낮은 사람이 먼저 말합니다.",
          ],
        },
      ],
      en: [
        {
          title: "Third street: the bring-in",
          points: [
            "The lowest face-up (door) card brings it in. In stud the ace is high.",
            "Equal door cards go by suit, the lower suit bringing it in: ♣ < ♦ < ♥ < ♠. With 2♣ and 2♥ showing, 2♣ brings it in.",
            "The bring-in may pay just the bring-in or complete to the full small bet. If only the bring-in was paid, the next completion is the first bet.",
            "The bring-in is not a bet: the five-bet cap counts from the completion.",
          ],
        },
        {
          title: "From fourth street: who acts first",
          points: [
            "The best hand showing acts first. Only pairs, two pairs, trips and quads count; straights and flushes showing do not.",
            "Equal hands showing: the highest card, suit included, acts first.",
            "The app's rules have no double bet for an open pair on fourth street: fourth street is always a small bet.",
          ],
        },
        {
          title: "Razz is the mirror",
          points: [
            "The highest door card brings it in. The king is highest and the ace lowest.",
            "Equal ranks: the higher suit (♠) brings it in.",
            "From fourth street the lowest hand showing acts first.",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/stud/bringIn/", label: { ko: "스터드 브링인 연습", en: "Stud bring-in practice" } },
      { href: "/games/razz/bringIn/", label: { ko: "라즈 브링인 연습", en: "Razz bring-in practice" } },
    ],
  },
  {
    slug: "hi-lo-split",
    title: { ko: "하이로(8 or better) 팟 나누기와 쿼터", en: "Hi-lo (8 or better): splitting the pot and getting quartered" },
    summary: {
      ko: "로우가 되려면 무엇이 필요하고, 로우가 없거나 동점이면 팟은 어떻게 나눌까요? PLO8·스터드 하이로의 분배와 쿼터 계산을 예시로 설명합니다.",
      en: "What makes a qualifying low, and how is the pot split when there is no low or a tie? PLO8 and stud hi-lo payouts, quartering included.",
    },
    sections: {
      ko: [
        {
          title: "로우 조건",
          points: [
            "8 이하의 서로 다른 숫자 5장이어야 로우가 됩니다. A는 가장 낮은 카드이고, 스트레이트와 플러시는 무시합니다.",
            "가장 좋은 로우는 5-4-3-2-A입니다. 로우끼리는 가장 높은 카드부터 비교합니다(7-5-4-3-2가 8-4-3-2-A를 이깁니다).",
            "오마하 하이로는 하이와 로우에 서로 다른 홀카드 2장 조합을 쓸 수 있습니다. 로우에도 보드 3장이 필요하므로, 보드에 8 이하의 서로 다른 카드가 3장 미만이면 로우가 나올 수 없습니다.",
          ],
        },
        {
          title: "나누는 법",
          points: [
            "팟을 하이 반, 로우 반으로 나눕니다. 로우 자격이 있는 사람이 없으면 하이가 팟 전부를 가져갑니다.",
            "한 사람이 하이와 로우를 모두 이기면 팟 전부를 가져갑니다(스쿠프).",
            "홀수 칩은 하이 쪽이 받습니다.",
          ],
        },
        {
          title: "쿼터 예시",
          points: [
            "팟 1,200에서 A가 하이를 혼자 이기고, 로우는 A와 B가 똑같습니다.",
            "하이 반 600은 A, 로우 반 600은 A와 B가 300씩 나눕니다. A는 900, B는 300을 받습니다.",
            "B처럼 팟의 4분의 1만 받는 것을 \"쿼터당했다\"고 합니다.",
          ],
        },
      ],
      en: [
        {
          title: "What makes a low",
          points: [
            "Five different ranks of 8 or lower. The ace is the lowest card; straights and flushes are ignored.",
            "The best low is 5-4-3-2-A. Lows compare from the highest card down (7-5-4-3-2 beats 8-4-3-2-A).",
            "Omaha hi-lo may use different two hole cards for high and low. The low also needs three board cards, so a board with fewer than three different ranks of 8 or lower makes no low.",
          ],
        },
        {
          title: "Splitting",
          points: [
            "Half the pot to the high, half to the low. No qualifying low: the high takes it all.",
            "One player winning both halves takes the whole pot (a scoop).",
            "The odd chip goes to the high half.",
          ],
        },
        {
          title: "Quartering example",
          points: [
            "Pot 1,200: A wins the high alone, and A and B tie for the low.",
            "The high half, 600, goes to A; the low half, 600, is split 300 each. A gets 900, B 300.",
            "Taking a quarter of the pot like B is being \"quartered\".",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/plo8/payout/", label: { ko: "PLO8 팟 분배 연습", en: "PLO8 payout practice" } },
      { href: "/games/plo8/showdown/", label: { ko: "PLO8 쇼다운 연습", en: "PLO8 showdown practice" } },
      { href: "/games/stud8/showdown/", label: { ko: "스터드 하이로 쇼다운 연습", en: "Stud hi-lo showdown practice" } },
    ],
  },
  {
    slug: "nl-min-raise",
    title: { ko: "노리밋 최소 레이즈와 불완전 올인", en: "No-limit minimum raise and short all-ins" },
    summary: {
      ko: "다음 레이즈는 최소 얼마부터일까요? 직전 증가분 규칙과, 풀 레이즈보다 적은 올인이 베팅을 다시 열지 않는 경우를 설명합니다.",
      en: "What is the smallest next raise? The last-increment rule, and when an all-in below a full raise does not reopen the betting.",
    },
    sections: {
      ko: [
        {
          title: "최소 레이즈",
          points: [
            "레이즈는 직전 벳이나 레이즈의 증가분 이상이어야 합니다. 첫 벳은 최소 빅 블라인드입니다.",
            "예: 100/200에서 누가 500으로 레이즈하면 증가분은 300입니다. 다음 레이즈는 최소 800(500 + 300)입니다.",
            "플랍 이후 1,000을 벳하면 다음 레이즈는 최소 2,000입니다.",
          ],
        },
        {
          title: "불완전 올인",
          points: [
            "풀 레이즈보다 적은 올인은 최소 레이즈 기준을 바꾸지 않습니다.",
            "예: A가 1,000을 벳하고 B가 1,400 올인(증가분 400)을 하면, C가 레이즈하려면 최소 2,400(1,400 + 1,000)입니다.",
            "C가 콜만 하면 A는 다시 레이즈할 수 없고 콜이나 폴드만 합니다. A는 이미 액션했고 풀 레이즈를 받지 않았기 때문입니다.",
            "여러 명의 짧은 올인이 합쳐서 풀 레이즈 이상이 되면 베팅이 다시 열립니다. 이때도 최소 레이즈는 마지막 풀 벳·레이즈 크기입니다.",
          ],
        },
      ],
      en: [
        {
          title: "The minimum raise",
          points: [
            "A raise must be at least the size of the last bet or raise. The first bet is at least the big blind.",
            "Example: at 100/200 someone raises to 500, an increase of 300. The next raise is at least to 800 (500 + 300).",
            "After the flop, a 1,000 bet makes the next raise at least to 2,000.",
          ],
        },
        {
          title: "Short all-ins",
          points: [
            "An all-in smaller than a full raise does not change the minimum raise.",
            "Example: A bets 1,000 and B goes all in for 1,400 (an increase of 400). C's smallest raise is to 2,400 (1,400 + 1,000).",
            "If C only calls, A cannot raise again, only call or fold: A has acted and has not faced a full raise.",
            "Several short all-ins that add up to a full raise do reopen the betting; the minimum raise is still the last full bet or raise.",
          ],
        },
      ],
    },
    practice: [{ href: "/games/nlhe/noLimit/", label: { ko: "NL 최소 레이즈 연습", en: "No-limit minimum raise practice" } }],
  },
  {
    slug: "showdown-order",
    title: { ko: "쇼다운 순서: 누가 먼저 패를 보여 주나", en: "Showdown order: who shows first" },
    summary: {
      ko: "마지막 공격자가 먼저일까요, 버튼 왼쪽이 먼저일까요? 베팅이 없을 때, 올인이 있을 때, 스터드일 때의 공개 순서를 정리했습니다.",
      en: "Last aggressor or the button's left? Who shows first with no bet, with an all-in, and in stud.",
    },
    sections: {
      ko: [
        {
          title: "기본",
          points: [
            "마지막 베팅 라운드에서 마지막으로 벳이나 레이즈를 한 사람(마지막 공격자)이 먼저 보여 줍니다.",
            "이전 라운드에서 누가 공격했는지는 상관없습니다. 마지막 라운드만 봅니다.",
            "혼자 남은 사람은 패를 보여 주지 않고 팟을 가져갑니다.",
          ],
        },
        {
          title: "마지막 라운드에 베팅이 없었다면",
          points: [
            "플랍 게임과 드로우 게임: 버튼 왼쪽에서 가장 가까운 사람부터 시계 방향으로 보여 줍니다. 헤즈업은 빅 블라인드가 먼저입니다.",
            "스터드: 보이는 4장이 가장 높은 사람부터입니다(동점은 무늬 포함 가장 높은 카드). 라즈는 보이는 패가 가장 낮은 사람부터로 봅니다.",
          ],
        },
        {
          title: "올인이 있을 때",
          points: [
            "올인한 사람이 있고 모든 베팅이 끝났으면 남은 사람 모두가 한꺼번에 패를 공개합니다. 순서가 없습니다.",
          ],
        },
      ],
      en: [
        {
          title: "The rule",
          points: [
            "The last player to bet or raise in the final betting round (the last aggressor) shows first.",
            "Who was aggressive on earlier rounds does not matter; only the last round counts.",
            "A player left alone takes the pot without showing.",
          ],
        },
        {
          title: "No bet on the last round",
          points: [
            "Flop and draw games: from the player closest to the button's left, clockwise. Heads-up, the big blind shows first.",
            "Stud: the highest four cards showing first (ties by the highest card, suit included). Razz: the lowest hand showing first.",
          ],
        },
        {
          title: "With an all-in",
          points: ["Once a player is all in and all betting is over, every remaining hand is tabled at once, in no order."],
        },
      ],
    },
    practice: [
      { href: "/games/nlhe/showdownOrder/", label: { ko: "쇼다운 순서 연습", en: "Showdown order practice" } },
      { href: "/games/stud/showdownOrder/", label: { ko: "스터드 쇼다운 순서 연습", en: "Stud showdown order practice" } },
    ],
  },
  {
    slug: "lowball-ranking",
    title: { ko: "로우볼 핸드 순위: A-5, 2-7, 바두기의 차이", en: "Lowball hand rankings: A-5, 2-7 and badugi" },
    summary: {
      ko: "같은 다섯 장이 A-5에서는 지고 2-7에서는 이깁니다. A의 취급, 스트레이트·플러시, 바두기의 장수 규칙을 비교해 정리했습니다.",
      en: "The same five cards can lose at A-5 and win at 2-7. How each game treats the ace, straights and flushes, and badugi's card count.",
    },
    sections: {
      ko: [
        {
          title: "A-5 로우 (라즈, 하이로의 로우)",
          points: [
            "A는 가장 낮은 카드입니다. 스트레이트와 플러시는 무시합니다.",
            "가장 좋은 패는 5-4-3-2-A입니다. 가장 높은 카드부터 비교합니다.",
          ],
        },
        {
          title: "2-7 로우 (2-7 트리플·싱글 드로우)",
          points: [
            "A는 항상 높은 카드입니다. 스트레이트와 플러시는 하이 핸드로 쳐서 불리합니다.",
            "가장 좋은 패는 무늬가 섞인 7-5-4-3-2입니다.",
          ],
        },
        {
          title: "같은 패, 다른 결과",
          points: [
            "8-5-4-3-2와 7-6-5-4-3을 비교해 봅니다(무늬는 섞임).",
            "A-5에서는 7-6-5-4-3이 이깁니다. 가장 높은 카드가 7로 8보다 낮기 때문입니다.",
            "2-7에서는 8-5-4-3-2가 이깁니다. 7-6-5-4-3은 스트레이트라 로우로서 매우 나쁩니다.",
          ],
        },
        {
          title: "바두기",
          points: [
            "4장으로 겨룹니다. A는 낮은 카드이고, 숫자나 무늬가 겹치는 카드는 빼고 셉니다.",
            "남은 장수가 많은 쪽이 이깁니다: 4장 바두기 > 3장 > 2장 > 1장. 그래서 K-Q-J-10 4장 바두기도 3-2-A 3장보다 좋습니다.",
            "같은 장수라면 가장 높은 카드부터 비교합니다. 가장 좋은 패는 무늬가 모두 다른 4-3-2-A입니다.",
          ],
        },
      ],
      en: [
        {
          title: "A-5 low (razz, the low half of hi-lo)",
          points: ["The ace is the lowest card. Straights and flushes are ignored.", "The best hand is 5-4-3-2-A. Compare from the highest card down."],
        },
        {
          title: "2-7 low (2-7 triple and single draw)",
          points: ["The ace is always high. Straights and flushes count against you.", "The best hand is 7-5-4-3-2 of mixed suits."],
        },
        {
          title: "Same cards, different winner",
          points: [
            "Compare 8-5-4-3-2 with 7-6-5-4-3 (mixed suits).",
            "At A-5, 7-6-5-4-3 wins: its top card, 7, is lower than 8.",
            "At 2-7, 8-5-4-3-2 wins: 7-6-5-4-3 is a straight, a very bad low.",
          ],
        },
        {
          title: "Badugi",
          points: [
            "Four cards. The ace is low, and cards that repeat a rank or a suit do not count.",
            "More cards left wins: a four-card badugi beats three cards, three beats two. So K-Q-J-10 as a four-card badugi beats 3-2-A with three.",
            "Same count: compare from the highest card. The best hand is 4-3-2-A in four suits.",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/razz/showdown/", label: { ko: "라즈 쇼다운 연습", en: "Razz showdown practice" } },
      { href: "/games/27td/showdown/", label: { ko: "2-7 트리플 드로우 쇼다운 연습", en: "2-7 triple draw showdown practice" } },
      { href: "/games/badugi/showdown/", label: { ko: "바두기 쇼다운 연습", en: "Badugi showdown practice" } },
    ],
  },
  {
    slug: "limit-betting",
    title: { ko: "리밋 베팅: 스몰 벳·빅 벳과 캡(5벳)", en: "Limit betting: small bets, big bets and the five-bet cap" },
    summary: {
      ko: "리밋 게임에서 벳 크기는 라운드마다 정해져 있고, 한 라운드의 베팅은 5벳에서 멈춥니다. 홀덤·오마하·스터드·드로우의 벳 단위와 캡을 예시로 정리했습니다.",
      en: "In limit games the bet size is fixed for each round and betting stops at five bets. Units and caps for board games, stud and draw.",
    },
    sections: {
      ko: [
        {
          title: "벳 단위",
          points: [
            "플랍 게임: 프리플랍과 플랍은 스몰 벳(= 빅 블라인드), 턴과 리버는 빅 벳(스몰 벳의 2배)입니다.",
            "스터드: 3번째·4번째 딜은 스몰 벳, 5번째 딜부터는 빅 벳입니다.",
            "트리플 드로우: 앞의 두 라운드는 스몰 벳, 뒤의 두 라운드는 빅 벳입니다.",
          ],
        },
        {
          title: "캡: 1벳 + 4레이즈 = 5벳",
          points: [
            "한 라운드에 벳 1번과 레이즈 4번까지 할 수 있습니다. 다섯 번째 벳이 나오면 그 라운드는 콜이나 폴드만 남습니다.",
            "프리플랍은 빅 블라인드가 첫 번째 벳입니다. 스터드의 브링인은 벳이 아니고, 컴플리트가 첫 번째 벳입니다.",
            "예: 200/400 리밋에서 프리플랍 캡은 1,000(200 × 5), 턴 캡은 2,000(400 × 5)입니다.",
          ],
        },
        {
          title: "참고",
          points: [
            "룸에 따라 헤즈업에서 캡을 풀기도 합니다. 이 앱은 5벳 캡만 연습합니다.",
          ],
        },
      ],
      en: [
        {
          title: "Bet sizes",
          points: [
            "Flop games: the small bet (= the big blind) preflop and on the flop, the big bet (twice that) on the turn and river.",
            "Stud: small bets on third and fourth street, big bets from fifth street.",
            "Triple draw: small bets for the first two rounds, big bets for the last two.",
          ],
        },
        {
          title: "The cap: one bet + four raises = five bets",
          points: [
            "A round allows one bet and four raises. After the fifth bet, players may only call or fold.",
            "Preflop the big blind is the first bet. In stud the bring-in is not a bet; the completion is the first bet.",
            "Example: at 200/400 limit, the preflop cap is 1,000 (200 × 5) and the turn cap is 2,000 (400 × 5).",
          ],
        },
        {
          title: "Note",
          points: ["Some rooms lift the cap heads-up. The app practises the five-bet cap only."],
        },
      ],
    },
    practice: [
      { href: "/games/stud/fixedLimit/", label: { ko: "스터드 리밋 베팅 연습", en: "Stud limit betting practice" } },
      { href: "/games/27td/fixedLimit/", label: { ko: "2-7 트리플 드로우 리밋 베팅 연습", en: "2-7 triple draw limit practice" } },
    ],
  },
  {
    slug: "best-five",
    title: { ko: "홀덤·스터드 쇼다운 판정법: 7장 중 가장 좋은 5장", en: "Reading hold'em and stud: the best five of seven" },
    summary: {
      ko: "홀덤과 스터드는 7장 가운데 가장 좋은 5장으로 겨룹니다. 딜러가 자주 틀리는 키커, 보드 플레이, 사라진 페어를 예시로 정리했습니다.",
      en: "Hold'em and stud play the best five of seven cards. Kickers, playing the board and counterfeited pairs, with examples.",
    },
    sections: {
      ko: [
        {
          title: "기본 규칙",
          points: [
            "7장 중 아무 5장이나 씁니다. 홀덤은 홀카드를 2장, 1장만 써도 되고 한 장도 쓰지 않아도 됩니다.",
            "비교는 언제나 5장입니다. 6번째, 7번째 카드는 승부에 쓰지 않습니다.",
            "무늬에는 높고 낮음이 없습니다. 5장의 숫자가 모두 같으면 팟을 나눕니다.",
          ],
        },
        {
          title: "자주 틀리는 경우",
          points: [
            "키커: 보드 A♥ K♦ 9♣ 6♠ 4♥에서 A-Q는 A-3을 이깁니다. 5장이 A-A-K-Q-9와 A-A-K-9-6이기 때문입니다.",
            "쓰이지 않는 키커: 같은 보드에서 A-3과 A-2는 비깁니다. 둘 다 A-A-K-9-6입니다.",
            "사라진 페어: 보드 A♠ A♦ 9♣ 9♥ K♣에서 8-8과 Q-J는 비깁니다. 둘 다 A-A-9-9-K라서 포켓 페어가 쓰이지 않습니다.",
            "보드 플레이: 보드 10-J-Q-K-A에 플러시가 없으면 남은 사람 모두가 같은 스트레이트로 팟을 나눕니다.",
          ],
        },
        {
          title: "딜러의 판정 순서",
          points: [
            "① 보드(스터드는 보이는 카드)에서 플러시와 스트레이트, 페어가 가능한지 봅니다.",
            "② 사람마다 족보를 먼저 정합니다.",
            "③ 족보가 같으면 5장을 높은 것부터 한 장씩 비교합니다.",
            "④ 5장이 모두 같으면 비긴 것입니다. 남은 카드를 더 보지 않습니다.",
          ],
        },
        {
          title: "다른 종목",
          points: [
            "숏덱: 이 앱의 기본은 플러시가 풀하우스를, 트리플이 스트레이트를 이깁니다. 매장마다 다르니 시작 전에 확인합니다.",
            "더블 보드: 보드마다 따로 판정하고 팟을 반씩 나눕니다.",
          ],
        },
      ],
      en: [
        {
          title: "The rule",
          points: [
            "Any five of the seven cards play. In hold'em that may be two hole cards, one, or none.",
            "Hands are always compared on five cards. The sixth and seventh never decide anything.",
            "Suits are not ranked. Five cards of the same ranks split the pot.",
          ],
        },
        {
          title: "Common misreads",
          points: [
            "The kicker: on A♥ K♦ 9♣ 6♠ 4♥, A-Q beats A-3. The five cards are A-A-K-Q-9 against A-A-K-9-6.",
            "A kicker that does not play: on the same board A-3 and A-2 split. Both hold A-A-K-9-6.",
            "A counterfeited pair: on A♠ A♦ 9♣ 9♥ K♣, 8-8 and Q-J split. Both hold A-A-9-9-K, and the pocket pair does not play.",
            "Playing the board: with 10-J-Q-K-A out and no flush, everyone left splits with the same straight.",
          ],
        },
        {
          title: "The dealer's order",
          points: [
            "① See whether the board (in stud, the cards showing) allows a flush, a straight or a pair.",
            "② Name each player's hand first.",
            "③ With the same kind of hand, compare the five cards one by one from the top.",
            "④ If all five match, it is a tie. Look no further.",
          ],
        },
        {
          title: "Other games",
          points: [
            "Short deck: by default here a flush beats a full house, and trips beat a straight. Rooms differ, so check before the game.",
            "Double board: judge each board on its own; each takes half the pot.",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/nlhe/showdown/", label: { ko: "홀덤 쇼다운 판정 연습", en: "Hold'em showdown practice" } },
      { href: "/games/stud/showdown/", label: { ko: "스터드 쇼다운 판정 연습", en: "Stud showdown practice" } },
    ],
  },
  {
    slug: "draw-shortage",
    title: { ko: "드로우 게임에서 카드가 모자랄 때", en: "Running out of cards in a draw game" },
    summary: {
      ko: "교체할 카드가 덱보다 많으면 무엇부터 섞을까요? 나누기 전에 세는 법과, 번 카드와 먹을 넣는 순서를 정리했습니다. 이 앱이 쓰는 진행 기준입니다.",
      en: "When players ask for more cards than the deck holds: how to count before dealing, and what goes back in first. This is the procedure the app uses.",
    },
    sections: {
      ko: [
        {
          title: "나누기 전에 세기",
          points: [
            "필요한 카드는 번 1장에 모두가 바꾸는 장수를 더한 만큼입니다.",
            "남은 덱이 그만큼 있으면 평소대로 번 1장 뒤에 나눕니다.",
            "모자라면 나누기 전에 섞습니다. 나누다가 중간에 섞지 않습니다.",
          ],
        },
        {
          title: "섞는 순서",
          points: [
            "① 남은 덱에 번 카드를 먼저 넣어 셉니다.",
            "② 그래도 모자랄 때만 먹을 넣습니다. 먹은 폴드한 카드와 이전 드로우에서 버린 카드입니다.",
            "③ 섞은 뒤 번 1장을 하고 나눕니다.",
            "이번 드로우에서 방금 버린 카드는 넣지 않습니다. 자기가 버린 카드를 다시 받지 않게 하기 위해서입니다.",
          ],
        },
        {
          title: "예시: 2-7 트리플 드로우, 6명",
          points: [
            "5장씩 30장을 나누면 덱은 22장입니다. 첫 드로우에 12장을 바꾸면 번 1장까지 13장이 나가 9장이 남습니다.",
            "두 번째 드로우에 8장이면 번 1장까지 9장이라 그대로 나눕니다.",
            "9장이면 10장이 필요합니다. 번 카드 1장을 넣으면 10장이 되어 딱 맞습니다.",
            "10장이면 11장이 필요해 번 카드로도 모자랍니다. 먹까지 넣습니다.",
          ],
        },
      ],
      en: [
        {
          title: "Count before dealing",
          points: [
            "You need one burn plus every card asked for.",
            "If the deck has that many, burn one and deal as usual.",
            "If not, shuffle before dealing, not halfway through.",
          ],
        },
        {
          title: "What goes in first",
          points: [
            "① Add the burn cards to what is left of the deck, and count again.",
            "② Only if that is still short, add the muck: folded hands and the discards of earlier draws.",
            "③ Shuffle, burn one and deal.",
            "Cards thrown away for this very draw stay out, so that nobody is dealt their own discard.",
          ],
        },
        {
          title: "Example: 2-7 triple draw, six players",
          points: [
            "Five cards each is 30, which leaves 22. If 12 are drawn first, 13 go with the burn and 9 are left.",
            "On the second draw, 8 cards and a burn make 9: deal as usual.",
            "For 9 cards you need 10. The one burn card makes it exactly 10.",
            "For 10 cards you need 11, too many even with the burn. The muck goes in as well.",
          ],
        },
      ],
    },
    practice: [
      { href: "/games/27td/drawShortage/", label: { ko: "카드 부족 연습", en: "Card shortage practice" } },
    ],
  },
];

export const learnArticle = (slug: string) => LEARN_ARTICLES.find((a) => a.slug === slug);
