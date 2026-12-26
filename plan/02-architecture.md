# 02. 기술 설계

## 1. 원칙

1. **정확성이 제품입니다.** 모든 판정과 계산 로직은 UI와 분리된 순수 TypeScript로 작성하고, 100% 테스트합니다. 독립 오라클과 교차검증하고 속성 기반 테스트(property test)도 돌립니다.
2. **종목 = 데이터, 드릴 = 플러그인.** 종목을 추가할 때는 `VariantSpec` 하나를 쓰고, 드릴은 스펙만 보고 동작해야 합니다.
3. **정적 배포를 유지합니다.** Next.js `output: "export"`라서 서버가 없습니다. 동적 라우트에는 반드시 `generateStaticParams()`를 쓰고 `dynamicParams = false`로 둡니다. 근거는 `web/node_modules/next/dist/docs/app/guides/static-exports.md`의 "Unsupported Features"입니다.
4. **재현 가능한 문제.** 모든 문제 생성은 시드 RNG를 씁니다. 그래서 같은 시드면 같은 문제가 나옵니다. 이걸로 오늘의 믹스, 공유 링크, 버그 재현이 가능합니다.

## 2. 현재 구조 (출발점)

```
web/src/lib/game/   cards.ts handRank.ts lowHand.ts plo.ts potLimit.ts potGame.ts (+ game.test.ts, 21 tests)
web/src/components/ PlayingCard(Kennard SVG) Table Shell GameOver ReviewNav Icons ...
web/src/components/games/  BoardReadingGame HiLowGame PotLimitGame PotCalculator
web/src/stores/settings.ts (zustand persist "plo-practice")
```
카드 표기는 `"AS" "10H"`처럼 랭크와 무늬를 붙여 씁니다. 랭크 인덱스는 2=0 … A=12입니다.

## 3. 목표 구조

```
web/src/poker/                    # 순수 로직 (React 의존 금지)
  core/
    cards.ts        # 기존 cards.ts 이동 + 숏덱(36장) 지원
    rng.ts          # 시드 RNG (mulberry32) + 시드 문자열 해시
    combos.ts       # n choose k, 오마하 2+3, any-5-of-7
  eval/
    high.ts         # 5장 하이 평가 (기존 handRank.ts) + 숏덱 랭킹 옵션
    lowA5.ts        # A-5 로우: 스트레이트/플러시 무시, 페어 허용(라즈), 8-or-better 옵션
    low27.ts        # 2-7 로우: A 하이, 스트레이트/플러시가 불리하게 작용
    badugi.ts       # 4장 이하, 랭크·무늬 중복 제거, 장수 우선 → 높은 카드부터 비교
    describe.ts     # 핸드 이름(한/영) 생성
  variants/
    spec.ts         # VariantSpec 타입
    holdem.ts omaha.ts stud.ts draw.ts   # 종목 정의
    registry.ts     # id → spec, 계열별 목록, 종목끼리 함께 쓰는 드릴의 대표 종목
  showdown.ts       # (spec, 핸드들, 보드) → 하이 승자 / 로우 승자 / 사용 카드 / 팟 몫
  betting/
    potLimit.ts     # 기존 + 리레이즈 시 자기 베팅 제외 계산
    noLimit.ts      # 최소 레이즈, 불완전 레이즈 & 리오픈
    fixedLimit.ts   # 스트리트별 단위, 캡, 브링인/컴플리트
    sidePots.ts     # 올인 금액 → 팟 목록 + 자격자
    payout.ts       # 스플릿·쿼터링·홀수 칩 규칙
  stud/
    actionOrder.ts  # 3구 브링인(무늬 순서), 4구 이후 공개 패 기준 선행자 (라즈는 반대)
  scenarios/        # 드릴용 상황 생성기 (시드 RNG 사용)
web/src/drills/
  types.ts          # DrillDefinition
  showdown/ lowCompare/ handName/ potLimit/ noLimit/ fixedLimit/ sidePot/ payout/ bringIn/
web/src/app/
  page.tsx                          # 홈: 계열 → 종목
  games/[variant]/page.tsx          # 종목 소개 + 드릴 목록 + 기록
  games/[variant]/[drill]/page.tsx  # 드릴 실행
  daily/page.tsx                    # 오늘의 믹스
  tools/pot-calculator/page.tsx     # 기존 계산기
  stats/page.tsx                    # 기록
  board-reading/ hi-low/ pot-limit/ calculator/   # 기존 URL → 새 경로 안내
```

## 4. 핵심 타입 (초안)

```ts
type Family = "board" | "stud" | "draw";
type Betting = "NL" | "PL" | "FL";
type HighRule = "standard" | "shortDeck";
type LowRule = "a5-8orBetter" | "a5" | "27" | "badugi";

interface VariantSpec {
  id: string;                 // "nlhe" | "plo" | "plo5" | "o8" | "bigo" | "stud" | "stud8" | "razz" | "27td" | "badugi" ...
  family: Family;
  deck: "standard" | "short";
  holeCards: number;          // 홀덤 2, PLO 4, 빅O 5, 스터드 7(다운 3 + 업 4), 드로우 5(바두기 4)
  board?: number[];           // 스트리트별 공개 장수, 홀덤 [3,1,1]
  stud?: { down: number[]; up: number[] };  // 3구 다운2+업1, 4~6구 업1, 7구 다운1
  draws?: number;             // 트리플 3, 싱글 1
  use?: { hole: number; board: number } | "any";  // 오마하 {2,3}, 홀덤/스터드 any-5
  high: HighRule | null;      // 라즈·2-7·바두기는 null
  low: LowRule | null;
  betting: Betting;
  maxPlayers: number;         // 스터드 8, 드로우 6, 홀덤 9
  drills: DrillId[];
}

interface DrillDefinition<Q, A> {
  id: DrillId;
  supports(spec: VariantSpec): boolean;
  generate(spec: VariantSpec, rng: Rng, opts: DrillOptions): Q;   // 순수 함수
  check(q: Q, a: A): { correct: boolean; points: number };
  explain(q: Q, lang: Lang): Explanation;                           // 해설 데이터 (UI가 렌더)
  View: React.ComponentType<DrillViewProps<Q, A>>;                  // 문제 화면
}
```

공통 셸인 `DrillRunner`가 타이머, 점수, 기록, 오답 리뷰, 사운드를 담당합니다. 현재 `BoardReadingGame`과 `HiLowGame`에 중복된 로직을 여기로 흡수합니다.

> **구현 (Phase 2):** 순수 부분(`supports`, `playerRange`, `generate` + 드릴별 답 처리·해설 함수)은 `web/src/drills/`에, React 부분(`DrillUI`: `begin`·`isDone`·`points`·`possible`·`Play`·`Review`)은 `web/src/components/drills/`에 나눴습니다. 순수 로직을 DOM 없이 테스트하기 위해서입니다. 문제 n번은 `createRng("<seed>:<n>")`로 만들고, 시드와 인원은 URL(`?seed=&players=`)에 남아 같은 게임을 다시 열 수 있습니다.

## 5. 규칙 메모 (구현 시 주의)

- **오마하**: 홀카드 정확히 2장 + 보드 정확히 3장. 로우도 같은 규칙입니다(보드에 8 이하 서로 다른 랭크 3장이 있어야 로우 가능).
- **홀덤·스터드**: 7장 중 아무 5장. 보드가 그대로 이길 수 있습니다(board plays).
- **A-5 로우**: A는 1. 스트레이트·플러시는 무시합니다. 8-or-better면 8 이하 5장이 서로 달라야 합니다. **라즈**는 조건이 없고 페어도 허용하지만 페어가 있으면 불리합니다.
- **2-7 로우**: A는 하이. 스트레이트·플러시는 하이 핸드로 쳐서 나쁩니다. 최고 핸드는 7-5-4-3-2 레인보우입니다.
- **바두기**: 4장 중 랭크·무늬가 겹치지 않는 최대 부분집합을 씁니다. 장수가 많을수록 이기고, 장수가 같으면 가장 높은 카드부터 비교합니다(낮을수록 좋음). A는 로우입니다.
- **숏덱**: 6~A 36장. A-6-7-8-9 스트레이트, 플러시 > 풀하우스, 트립스 > 스트레이트(APT). 하우스 룰 옵션으로 바꿀 수 있게 둡니다.
- **스터드·라즈 브링인, 4구 이후 선행, 홀수 칩, 리밋 캡(5벳), 쇼다운 공개 순서**: [06-house-rules.md](06-house-rules.md)를 단일 기준으로 삼습니다. 구현 전에 APT 원문 페이지를 다시 열어 대조합니다.
- **팟 리밋 최대 레이즈**: `poker/betting/potLimit.ts`의 `potRaiseTo(table, seat, deadPot)`. 먼저 콜하고 그 뒤 팟만큼 레이즈합니다. 자기 칩은 콜에 들어가므로 두 번 세지 않습니다(06의 700 / 2,400, 리레이즈 7,500).
- **분배**: `poker/betting/payout.ts`의 `splitPot`. 하이로는 반으로 나누고 남는 칩은 하이 쪽, 반쪽 안에서는 버튼 왼쪽에 가까운 순서(`order`)로 줍니다. 쇼다운 드릴은 마지막 플레이어 앞에 버튼이 있다고 봅니다(Player 1 = 버튼 바로 왼쪽).
- **액션 순서**: 프리플랍은 BB 다음 사람부터(헤즈업은 SB = 버튼부터), 포스트플랍은 SB부터(헤즈업은 BB부터). 좌석 이름은 `drills/noLimit/table.ts`의 `seatPositions`(SB, BB, UTG … CO, BTN).
- 하우스 룰은 `poker/rules/houseRules.ts`의 설정 객체(`{ limitCap: 5, shortDeckTripsBeatStraight: true, oddChip: "apt" ... }`)로 두고, 모든 계산 함수가 이 객체를 인자로 받습니다.

## 6. 테스트 전략

| 층 | 도구 | 내용 |
|---|---|---|
| 평가기 단위 | Vitest | 종목별 고정 케이스(경계: 휠, 보드 플레이, 카운터피트 로우, 라즈 페어, 2-7 A 처리, 바두기 3카드 vs 4카드) |
| 교차검증 오라클 | `handranker` (BSD-2, devDependency) | 무작위 수만 판을 돌려 우리 평가기와 결과 비교 (오마하/O8/스터드/Stud8/라즈/2-7). 바두기는 손으로 짠 브루트포스로 비교 |
| 속성 테스트 | `fast-check` (MIT) | "승자는 항상 존재", "카드 순서를 바꿔도 결과 동일", "팟 분배 합계 = 팟", "사이드팟 합계 = 총 베팅" |
| 시나리오 | Vitest | 시드 고정 스냅샷 (생성기 회귀 방지) |
| E2E | Playwright (`web/e2e/`, CI 실행) | 각 종목 × 드릴 1판 완주, 언어 전환, 기록 저장, 오프라인 |
| 시각 회귀 | Playwright 스크린샷 | 핵심 화면 모바일/데스크톱 |

`handranker`는 2022년 이후 업데이트가 없습니다. 그래서 오라클로만 씁니다(번들에는 포함하지 않음). 불일치가 나오면 Robert's Rules로 판단합니다.

## 7. 상태와 저장

- `zustand` persist로 저장합니다. 키 `mixgame-v2`에 `{ lang, sound, houseRules, records[variant][drill] = { best, plays, correct, total, lastPlayed } }`를 넣습니다.
- 첫 실행 때 기존 `plo-practice`의 highScores를 `plo/showdown`, `o8/showdown`으로 옮깁니다.
- 나중에 로그인을 붙이면 같은 구조를 서버에 동기화합니다.

## 8. 성능·번들

- 평가기는 문제 생성 시에만 돌고 최대 9명 × 60조합 수준이라 부담이 없습니다. 빅O는 5C2×10 = 100조합입니다.
- 카드 SVG 52장은 약 550KB이고 이미 사전 로드합니다. 서비스 워커로 캐시하면 오프라인에서도 쓸 수 있습니다.
- 드릴 View는 라우트별 코드 분할이 자동으로 됩니다.

## 9. ADR로 남길 결정 (Phase 0~1에서 작성: `plan/adr/`)

1. 평가기: 라이브러리 사용 대신 자체 구현 + 오라클 교차검증. 이유: JS 라이브러리 중 전 종목(특히 바두기, 숏덱)을 지원하는 것이 없고, 해설에 필요한 "사용 카드" 정보가 필요하기 때문입니다.
2. 라우팅: `games/[variant]/[drill]` + `generateStaticParams`.
3. 저장소 키 이전 방식.
