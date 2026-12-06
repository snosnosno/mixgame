# 07. Phase 1 스펙 — 포커 코어 엔진

> 작성: 2026-12-05 · 관련: [02-architecture.md](02-architecture.md), [06-house-rules.md](06-house-rules.md), ADR [0001](adr/0001-evaluators.md) · [0003](adr/0003-house-rules.md) · [0004](adr/0004-testing-strategy.md) · 이슈 #5 #6 #7 #8

## 문제

지금 엔진(`web/src/lib/game`)은 PLO 하이와 O8 로우만 판정합니다. 딜러 마스터의 P0 종목(홀덤·오마하·스터드·드로우 9종)을 다루려면 종목 독립적인 엔진이 필요합니다. 엔진이 틀리면 모든 드릴이 틀리므로, 이번 Phase는 **화면 없이 정확성만** 다룹니다.

## 목표

1. P0 9종목의 쇼다운(하이·로우 승자, 사용 카드, 스플릿)을 하나의 함수로 판정한다.
2. 평가기 5종(high·숏덱, A-5, 2-7, 배두기 A 로우/A 하이)이 독립 오라클과 **수만 판에서 불일치 0건**(원문 근거가 있는 의도된 차이 제외).
3. 같은 시드 → 같은 문제(시드 RNG).
4. 기존 21개 테스트, 기존 4개 게임(e2e 12개)이 그대로 통과한다.
5. 하우스 룰(06)의 숫자 예시(NL 800, PL 700/2,400, 리밋 캡 5벳)가 테스트로 고정된다.

## 비목표

- UI 변경 없음(드릴 프레임워크·라우팅은 Phase 2).
- 사이드팟·홀수 칩 분배 계산(Phase 7). 이번에는 하우스 룰 객체에 기준만 둡니다.
- 스터드 브링인·액션 순서 계산(Phase 5). 무늬 순서 상수만 둡니다.
- 성능 최적화(룩업 테이블 등) — ADR-0001.

## 사용자 스토리

- 딜러로서, PLO 외 종목(라즈, 2-7, 배두기)도 쇼다운 문제를 풀고 싶다. 그래서 실무에서 판정 실수를 줄이고 싶다. → 이번 Phase는 이것을 가능하게 하는 엔진.
- 딜러로서, 오류를 신고할 때 시드를 함께 보내고 싶다. 그래서 개발자가 같은 문제를 그대로 재현할 수 있게 하고 싶다.
- 플레이어로서, 판정 해설에서 "어떤 5장을 썼는지"와 핸드 이름을 한국어로 보고 싶다.

## 요구 사항

### P0 (필수)

| ID | 모듈 | 동작 | 완료 기준 |
|---|---|---|---|
| E1 | `poker/core/cards.ts` | 기존 카드 코드("AS", "10H") 유지 + `STANDARD_DECK`(52), `SHORT_DECK`(36, 6~A), `SUIT_ORDER`(♣<♦<♥<♠) | 숏덱에 2~5 없음 |
| E2 | `poker/core/rng.ts` | `createRng(seed: string \| number)` → `() => number` (mulberry32 + 문자열 해시), `randomSeed()` | 같은 시드 같은 순열 |
| E3 | `poker/core/combos.ts` | `combinations`, `omahaHands(hole, board)`(정확히 2+3, 홀 4~6장), `bestOf`(any-5-of-n) | PLO 60, PLO5 100, PLO6 150, 7장 21조합 |
| E4 | `poker/eval/high.ts` | 5장 하이. 옵션 `shortDeck`: A-6-7-8-9 스트레이트, 플러시/풀하우스·트립스/스트레이트 순위 교체(하우스 룰) | 기존 테스트 + 숏덱 경계 |
| E5 | `poker/eval/lowA5.ts` | A-5 로우. `qualifier: 8 \| null`. 8/b는 페어 불가, 라즈는 페어 허용(불리) | 오라클(O8, Stud8, 라즈) 일치 |
| E6 | `poker/eval/low27.ts` | 2-7 로우. A 하이, 휠 없음, 스트레이트·플러시 불리 | 오라클(2-7) 일치 |
| E7 | `poker/eval/badugi.ts` | 4장(또는 5장 중 최적 4장). `aceHigh` 옵션(배드듀시) | 브루트포스 오라클 일치 |
| E8 | `poker/eval/describe.ts` | 핸드 이름 한/영: "K 하이 스트레이트", "7-5 로우", "3장 배두기" | 단위 테스트 |
| E9 | `poker/variants/` | `VariantSpec` 타입 + P0 9종(nlhe, plo, o8, plo8, stud, stud8, razz, 27td, badugi) + 계열별 목록 + 믹스 로테이션(HORSE, 8-Game) | 레지스트리 무결성 테스트 |
| E10 | `poker/rules/houseRules.ts` | `HouseRules`, `APT_HOUSE_RULES`(limitCap 5 등) | ADR-0003 |
| E11 | `poker/showdown.ts` | `showdown(spec, { hands, board }, rules)` → `{ high?, low?, scoop }`. 각 쪽: 승자 목록, 플레이어별 최고 핸드(사용 카드 포함) | 오라클·속성 테스트 |
| E12 | `poker/betting/` | 기존 `potLimit`/`potGame` 이동 + `noLimit.minRaiseTo`, `fixedLimit.raisesLeft` | NL 800, PL 700/2,400, 캡 5벳 |
| E13 | 이전 | `lib/game` 제거, 기존 4개 게임 import 경로 교체 | 21 테스트 + e2e 12 통과 |

### P1 (가능하면)
- 하이 5장 카테고리 빈도 전수 검사(느린 테스트, `SLOW=1`).
- 오라클 판 수를 환경 변수로 늘리기(`ORACLE_ROUNDS`).

### P2 (설계만 고려)
- ~~배드듀시/배드에이시 스플릿~~ → 2026-12-06 완료: `VariantSpec.badugi` + 쇼다운 `half: "badugi"`(ADR-0003 P2 대조).
- 하우스 룰 프리셋 추가(WSOP 등).

## 핵심 API (요약)

```ts
// 모든 평가 결과는 score(사전식 비교, 클수록 좋음)와 사용 카드를 가진다.
interface Ranked { score: readonly number[]; cards: string[] }
compareScore(a.score, b.score): number    // >0 이면 a가 더 좋음
best(hands): Ranked | null                // 점수가 가장 큰 것 (동점이면 먼저 나온 것)

evaluateHigh(cards5, opts?)  → HighHand  (category, straightHigh, ...Ranked)
evaluateLowA5(cards5, { qualifier }) → LowA5Hand | null
evaluateLow27(cards5)        → Low27Hand
evaluateBadugi(cards, { aceHigh }) → BadugiHand (1~4장 사용)

showdown(spec, deal, rules = APT_HOUSE_RULES): ShowdownResult
// ShowdownResult = { sides: Side[], high?, low?, wholePot: number[] | null }
// Side = { rule, half: "high" | "low", winners, best, perPlayer }
// 규칙 → 평가기는 showdown.ts의 RULES 표 하나로 연결 (종목별 분기 없음)
```

## 성공 지표

- 선행: 오라클 교차검증 불일치 0건(의도된 차이는 ADR-0004에 기록), 전체 테스트 30초 이내.
- 후행(출시 후): "판정 오류 신고" 0건.

## 열린 질문

| 질문 | 누가 | 막는가 |
|---|---|---|
| 숏덱 순위: APT 페이지의 본문과 목록이 모순. 본문(플러시 > 풀하우스, 트립스 > 스트레이트)을 기본값으로 함 | 오너 | 아니요(옵션 제공) |
| 배드에이시 홀수 칩 원문 오기 → A-5 쪽으로 해석 | 오너 / APT 확인 | 아니요(Phase 7) |
| 라즈 브링인에서 A 취급(원문 미명시) → A 로우(K가 가장 높음) | 오너 | 아니요(Phase 5) |

## 일정

Phase 1 = 1~2 세션. 의존: 없음(Phase 0 CI 위에서 진행). 다음: Phase 2 드릴 프레임워크가 `showdown`과 `VariantSpec`을 그대로 씁니다.
