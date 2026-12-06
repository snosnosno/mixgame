# ADR-0003: 하우스 룰은 APT 1순위 + TDA/Robert's, 코드에는 `HouseRules` 객체로 주입한다

**Status:** Accepted
**Date:** 2026-12-05
**Deciders:** 프로젝트 오너(snosnosno) — 결정 D4, Claude (구현)

## Context

포커 규칙은 하우스마다 다릅니다. 같은 상황에서 "정답"이 달라지는 항목:
- 숏덱 순위(플러시 vs 풀하우스, 트립스 vs 스트레이트)
- 리밋 캡(3레이즈 / 4레이즈 / 헤즈업 무제한)
- 홀수 칩(버튼 게임: 가장 나쁜 포지션 / 스터드: 가장 높은 카드의 무늬)
- 스터드 4구 이후 동점 처리, 라즈 브링인에서 A의 취급

정답이 흔들리면 드릴의 신뢰가 무너집니다. 그래서 **하나의 기준**을 정하고, 해설에 "어떤 룰로 판정했는지"를 표시하며, 일부는 사용자가 바꿀 수 있게 합니다.

## Decision

1. **기준 순서**: Asian Poker Tour(APT) 공개 종목 룰 → (APT에 없는 절차) 토너먼트는 TDA 룰(APT가 2026 TDA 채택), 그 밖은 Robert's Rules of Poker. 요약과 출처는 [06-house-rules.md](../06-house-rules.md)가 단일 기준입니다.
2. **코드 반영**: `web/src/poker/rules/houseRules.ts`의 `HouseRules` 객체. 판정·계산 함수는 전역 상수를 읽지 않고 **이 객체를 인자로 받습니다**(기본값 `APT_HOUSE_RULES`).
   ```ts
   interface HouseRules {
     limitCap: number;                       // 5 = 1벳 + 4레이즈
     shortDeck: { flushBeatsFullHouse: boolean; tripsBeatStraight: boolean };
     oddChip: "apt";                          // 종목별 규칙 표(06 §2)
     razzAceLowForBringIn: boolean;           // true → K가 가장 높은 도어 카드
     suitOrder: readonly Suit[];              // ♣ < ♦ < ♥ < ♠
   }
   ```
3. **해설 표시**: 드릴 해설에 적용 룰(예: "APT · 숏덱: 플러시 > 풀하우스")을 표시합니다(Phase 2 이후).
4. **원문 대조**: 규칙 코드를 쓰기 전에 APT 페이지를 다시 열어 대조하고, 모호한 점은 이 ADR의 "원문 대조 기록"에 남깁니다.

## Options Considered

### Option A: APT + TDA/Robert's, 객체 주입 (선택)
| Dimension | Assessment |
|-----------|------------|
| Complexity | Low — 설정 객체 1개, 함수 인자 1개 |
| Cost | 함수 시그니처에 `rules` 인자 추가 |
| Scalability | 다른 하우스(WSOP 등) 프리셋을 객체로 추가 가능 |
| Team familiarity | 높음 |

**Pros:** 국내 딜러가 실제로 접하는 아시아 투어 기준, 공개 원문이 있어 근거 제시 가능, 테스트에서 룰별 결과를 모두 검증 가능.
**Cons:** APT 원문에 오기·모순이 있음(아래 기록) → 해석을 명시해야 함.

### Option B: Robert's Rules 단일 기준
**Pros:** 가장 널리 인용됨. **Cons:** 숏덱·배드듀시 등 신종목 규칙 없음, 리밋 캡이 하우스 재량.

### Option C: 규칙을 코드 상수로 고정
**Pros:** 단순. **Cons:** 사용자 설정 불가, 테스트에서 대안 룰을 검증 불가.

## Trade-off Analysis

A는 B보다 종목 범위가 넓고 C보다 유연합니다. 원문 오기 위험은 "원문 대조 기록 + 테스트 주석"으로 관리합니다.

## Consequences

- 쉬워지는 것: 룰 옵션 UI(Phase 2+), 해설의 근거 표시, 다른 하우스 프리셋.
- 어려워지는 것: 모든 판정 함수가 `rules`를 받아야 함(기본값으로 호출부 부담 최소화).
- 다시 볼 것: TDA 원문(pokertda.com)은 아직 네트워크 허용이 안 되어 있습니다. 절차 규칙 드릴(Phase 7) 전에 허용 후 대조합니다.

## 원문 대조 기록 (2026-12-05, theasianpokertour.com/info/poker-rules/*)

| 항목 | 원문 | 앱 해석 |
|---|---|---|
| 숏덱 순위 | 본문은 "플러시 > 풀하우스, 트립스 > 스트레이트"라고 쓰지만, 같은 페이지의 순위 목록은 홀덤과 같은 순서(풀하우스 > 플러시, 스트레이트 > 트립스)로 적혀 있어 **서로 모순** | 본문(명시적 규칙 문장)을 따름: 기본값 `flushBeatsFullHouse: true`, `tripsBeatStraight: true`. 옵션으로 끌 수 있음. 2026-12-05 사용자 확정 |
| 숏덱 가장 낮은 스트레이트 | "lowest straight is now 9-A" | A-6-7-8-9 = 가장 낮은 스트레이트(9 하이) |
| 리밋 캡 | 홀덤·입문 페이지: 1벳 + 4레이즈 = 5벳("Cap"). 스터드·드로우 페이지에는 별도 언급 없음 | 모든 리밋 종목에 `limitCap: 5` |
| NL 최소 레이즈 | 100/200, 500으로 레이즈(300 증가) → 다음 최소 800 | 테스트 케이스 |
| PL 최대 레이즈 | 100/200, A가 POT → 총 700. B가 POT → 총 2,400 | 테스트 케이스 |
| 2-7 | A는 항상 하이, A-5-4-3-2는 스트레이트 아님(A 하이), 최고 7-5-4-3-2 | `low27`. 6-5-4-3-2는 스트레이트(목록에는 없으나 "스트레이트는 불리" 규칙으로 판단) |
| A-5 | A 로우, 스트레이트·플러시 무시, 최고 5-4-3-2-A | `lowA5` |
| O8 홀수 칩 | 하이 쪽. 하이/로우 안의 동점은 "worst position (left of to button)" — 오기로 보이며 "버튼 왼쪽에 가장 가까운 사람"으로 해석 | 06 §2와 같음 |
| Stud8 홀수 칩 | 하이 쪽. 동점이면 승리한 5장 중 가장 높은 카드(무늬) | 06 §2와 같음 |
| 라즈 브링인 | "가장 높은 도어 카드"가 브링인. A를 하이로 볼지 로우로 볼지 **명시 없음** | A는 로우(라즈는 A 로우 게임) → K가 가장 높음. `razzAceLowForBringIn: true`, Robert's Rules 관행과 같음 |
| 스터드 4구 동점 | "highest high card by suit" | 무늬 포함 가장 높은 카드를 가진 사람 |
| 배두기 | A 로우, 중복 랭크·무늬 무시, 높은 카드부터 비교, 최고 4-3-2-A, 4장 > 3장 > 2장 | `badugi` |
| 배드듀시 | 배두기 쪽은 **A 하이**(최고 5-4-3-2). 반반 사이 홀수 칩은 2-7 쪽, 각 쪽 안에서는 버튼 시계 방향 첫 활성 플레이어 | `badugi(aceHigh)` |
| 배드에이시 | 홀수 칩을 "2-7 쪽"이라고 씀 — 배드에이시에는 2-7이 없으므로 **복사 오기**로 판단 | A-5 쪽으로 해석(06 §2), 확인 필요 |
| 스터드 카드 부족 | 스텁 + 번 카드를 섞어 딜, 그래도 부족하면 번 1장 후 커뮤니티 카드 1장 | Phase 5 퀴즈 |
| NL 불완전 올인 (TDA, pokertda.com 2026-12-05 확인) | 45-A: 레이즈는 이번 라운드의 가장 큰 풀 벳·레이즈 이상. 49-A: 풀 벳·레이즈보다 적은 올인(여러 개 합산 포함)은 이미 액션한 사람에게 다시 열지 않음, 재개돼도 최소 레이즈는 마지막 풀 벳·레이즈 | `noLimit.ts` + 독립 오라클 테스트. 오프닝 올인이 빅 블라인드보다 적은 경우는 드릴에서 출제하지 않음 |
| 숏덱 순위 옵션 (Phase 3) | — | 종목 페이지 칩으로 두 쌍(플러시/풀하우스, 트리플/스트레이트)을 각각 홀덤 순서로 바꿀 수 있음. `resolveHouseRules`, id `apt+sdXY`, 공유 링크 `?sd=XY` |

### Phase 5 스터드 재대조 (2026-12-05, sevencardstud · razz · sevencardstudhilo)
- 3구 브링인 동점: 원문 예시(3♣·3♥ → 3♣) 그대로. 테스트 `poker/stud.test.ts`.
- 4구 이후 동점: "the player with the highest high card by suit"(스터드), "the lowest low-card by suit"(라즈). 같은 랭크 묶음 중 무늬 포함 가장 높은(라즈: 낮은) 카드로 구현.
- 라즈 3구 브링인 동점: **원문에 없음.** 스터드의 반대로 무늬가 높은 쪽이 브링인(해설에 "원문에 없어 스터드와 반대로 적용" 표시).
- 4구 오픈 페어 더블 벳: **원문에 없음.** 적용하지 않음(4구는 스몰 벳).
- 카드 부족: "stub and the burns … scramble, burn a card, deal"; 부족하면 "burn a card and turn a single community card". 폴드 카드는 쓰지 않음.
- 스터드 하이로 홀수 칩: 하이 쪽, 같은 쪽 안에서는 "highest high card in their winning five-card hand".

### Phase 6 드로우 재대조 (2026-12-06, deucetoseven · badugi)
- 2-7 순위 예시 12개(#1 7-5-4-3-2 … #12 J 하이 플러시)를 원문 순서 그대로 테스트(`drills/lowCompare/lowCompare.test.ts`). A-5-4-3-2는 "not a straight - ace-high", 7-6-5-4-3은 "a lower straight".
- 배두기 순위 예시 18개를 원문 순서로 테스트. **원문 오기 2건**: #12 K♠ J♠ 8♣ 6♦의 설명이 "[J-T-6-x] (the Qs is ignored)"로 #11을 복사함(실제는 J-8-6, K♠ 제외). #18 "가장 좋은 배두기" 4♥ 3♣ 2♠ A♣는 클럽이 두 장이라 3장 핸드 → A♦의 오기로 보고 테스트에는 A♦로 둠(A♣ 그대로는 K-Q-J-10 배두기에 진다는 것도 테스트).
- 드로우 순서·드로우 후 베팅: 버튼 왼쪽부터("clockwise from the button"). 스탠드 팻 허용, 말한 장수는 바꿀 수 없음. 카드가 모자라면 "the cards are reshuffled" — 앱 쇼다운 딜은 그 전까지 버린 카드(지금 버리는 사람 것 제외)를 섞어 스텁 뒤에 붙임.
- 동점 홀수 칩: 두 페이지 모두 "odd chip awarded to player(s) in the worst position" → 버튼 게임 규칙(버튼 왼쪽에 가장 가까운 승자, 06 §2). 쇼다운 드릴은 Player 1이 버튼 바로 왼쪽.
- 배드듀시·배드에이시는 아직 종목 목록에 없어 이번에는 분배를 구현하지 않음(06 §2 해석 유지).
### P2 배드듀시·배드에이시 대조 (2026-12-06, badeucey · badacey)
- 배드듀시: "the best 2-7 hand and the best 2-5 Badugi hand splits the pot", "Aces are considered high-cards", 최고 배두기 "5,4,3,2 of different suits". 2-7은 "five-card", 배두기는 "four-card" → 5장 중 2-7은 5장 전부, 배두기는 가장 좋은 4장 이하. 홀수 칩 문장은 Phase 7 대조와 같음.
- 배드에이시: "the best A-5 hand and the best Badugi hands split the pot", "both Single and Triple draw structures". 홀수 칩 문장은 여전히 "2-7 portion" / "either the 2-7 or the Badugi side" → A-5 쪽 해석 유지(사용자 확인 대기). 앱은 트리플 드로우.
- 두 페이지 모두 자격 조건(8 or better 등)이 없음 → 두 쪽 모두 항상 승자가 있고, "로우 없음" 선택지를 두지 않음. A-5 쪽은 라즈와 같은 `a5`(페어 허용·불리, 스트레이트·플러시 무시).
- 구현: `VariantSpec.badugi`(배두기 반의 규칙), 쇼다운 쪽 `half: "badugi"`, 분배는 `oddChipSideFor`. 오라클: 각 반쪽 8,000판(`bruteForce.test.ts`).
### Phase 7 쇼다운 공개 순서 대조 (2026-12-06, texasholdem · sevencardstud · razz · deucetoseven)
- 홀덤: "the player who made the last bet or raise in the final round … show their cards first"; 벳이 없으면 "the player closest to the button (clockwise)". 드로우 페이지에는 쇼다운 순서 문장이 없어 홀덤과 같게 봅니다(버튼 게임 공통). 헤즈업은 버튼이 SB이므로 BB가 먼저입니다.
- 세븐 스터드: "the player with the last aggressive action on 7th Street shows their cards first. If there was no bet on the final round, the player who is showing the highest ranking 4-card hand shows their cards first." 보이는 패가 같을 때는 원문에 없어 4구 이후 액션 순서와 같은 동점 규칙(무늬 포함 가장 높은 카드)을 씁니다.
- 라즈: **원문에 쇼다운 순서 문장이 없음.** 7구에 먼저 액션하는 사람(보이는 패가 가장 낮은 사람, 동점이면 무늬 포함 가장 낮은 카드)이 먼저 보여 준다고 해석합니다. 해설에 표시. `drills/showdownOrder` + 독립 오라클 테스트.
### Phase 7 사이드팟·분배 재대조 (2026-12-06, texasholdem · omahahilo · sevencardstud · razz · badeucey · badacey)
- 홀덤: "odd chip … to the player in the worst position (the player closest to the button clockwise)". 버튼 게임 기본 순서와 같음.
- O8: 하이로 사이 홀수 칩은 하이, 같은 쪽 동점은 버튼 기준. 기존 해석 유지.
- 스터드·라즈: "odd chip awarded to player with the highest high card in their five-card hand". 라즈는 A를 가장 낮은 카드로 봄(동점 승자는 숫자가 같아 실제로는 무늬가 정함).
- 배드듀시: "awarded to the hand that wins the 2-7 portion", 각 쪽 안에서는 "first active player immediately clockwise from the button". `oddChipSideFor` → `"27"`.
- 배드에이시: 원문이 아직도 "2-7 portion"과 "either the 2-7 or the Badugi side"라고 씀(배드듀시 문장 복사로 보임). **A-5 쪽으로 해석** 유지(`oddChipSideFor` → `"a5"`), 사용자 확인 대기.
- 사이드팟·콜되지 않은 벳: APT 종목 페이지에는 계산 절차가 없음. 표준 절차(Robert's Rules: 콜되지 않은 금액은 돌려주고, 올인 금액마다 팟을 나눔)로 구현하고 06 §1에 앱 해석을 적음. TDA 원문 페이지는 이번 세션에서 본문을 읽지 못해(내장 문서) 대조하지 못함.
