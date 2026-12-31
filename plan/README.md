# 딜러 마스터 기획 (Dealer Master)

현재의 "PL OMAHA 연습"(웹: `web/`)을 **홀덤 · 오마하 · 스터드 · 드로우** 전 종목을 연습할 수 있는 트레이너로 확장하는 계획입니다.
다음 세션은 이 폴더만 읽고 바로 이어서 진행할 수 있도록 작성했습니다.

| 문서 | 내용 |
|---|---|
| [01-product.md](01-product.md) | 제품 기획(PRD): 대상 사용자, 종목 카탈로그, 연습 모드(드릴), 범위·우선순위, **결정 사항(D1~D7)** |
| [02-architecture.md](02-architecture.md) | 기술 설계: 포커 코어 엔진, 핸드 평가기, 종목 정의, 드릴 프레임워크, 라우팅, 저장, 테스트 전략 |
| [03-design.md](03-design.md) | 디자인: 정보 구조(IA), 화면 목록, 컴포넌트, 디자인 시스템 확장 |
| [04-roadmap.md](04-roadmap.md) | 단계별 로드맵: 세션 단위 작업, 완료 기준(DoD), GitHub 이슈 목록 |
| [05-tooling.md](05-tooling.md) | 사용할 스킬·도구·GitHub 워크플로우, 세션 운영 방식 |
| [06-house-rules.md](06-house-rules.md) | 하우스 룰 기준 (APT 룰 요약, 홀수 칩·브링인·리밋 캡) |
| [07-engine-spec.md](07-engine-spec.md) | Phase 1 포커 코어 엔진 스펙 |
| [08-business.md](08-business.md) | 사업 기획: 수익 모델(무료·Pro·팀), 결제·계정 설계, 규제 위험, 홍보·마케팅 채널, 실행 로드맵 M0~M5, **사용자 결정(B1~B8)** |
| [2026-12-26-holdem-dealing-design.md](2026-12-26-holdem-dealing-design.md) | 3D 홀덤 딜링·칩 카운트 설계 (배포됨) |
| [2026-12-27-dealing-variants-design.md](2026-12-27-dealing-variants-design.md) | 딜링 보완과 오마하(PLO·PLO5·PLO6) 확장 설계 (배포됨, 실제 휴대폰 확인은 남음) |
| [2026-12-30-full-3d-design.md](2026-12-30-full-3d-design.md) | 전체를 3D 테이블로 합치는 설계와 단계 (1단계 쇼다운 판정) |
| [2026-12-31-dealing-real-table-design.md](2026-12-31-dealing-real-table-design.md) | 3D 딜링을 더 현실처럼: 실전 모드와 레이즈 금액 부르기, 다음 후보 |
| [adr/](adr/README.md) | 설계 결정 기록 (평가기, 라우팅, 하우스 룰, 테스트 전략) |
| [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) | 판매를 켜기까지 사용자가 할 신청·설정(0~7단계). 신청서 초안은 [launch/](launch/) |
| [NEXT_SESSION_PROMPT.md](NEXT_SESSION_PROMPT.md) | 다음 세션에 붙여 넣을 프롬프트 |

## 한눈에 보기

- **목표**: 딜러와 플레이어가 믹스게임(HORSE, 8-Game 등) 전 종목의 *쇼다운 판정 · 팟/베팅 계산 · 진행 규칙*을 빠르고 정확하게 익히는 무료 웹앱(PWA). 한국어 우선, 영어 지원.
- **차별점**: 시중 앱은 홀덤 위주이거나 플레이어 전략용입니다. 딜러용 쇼다운 판정 앱(Mixed Nuts)은 2021년 이후 업데이트가 없고 바두기를 다루지 않습니다. 이 앱은 *딜러 실무*(사이드팟, 홀수 칩, 브링인, 리밋 베팅 크기)까지 다룹니다.
- **방식**: 기존 Next.js 정적 웹앱을 유지합니다. 게임 로직을 종목 독립적인 "포커 코어"로 일반화하고, 종목 × 드릴 조합으로 화면을 찍어냅니다.
- **진행 단위**: 단계(Phase)마다 브랜치 → PR → CI(린트·타입·테스트·e2e) → 프리뷰 배포 → 머지.

## 다음 세션 시작 방법

1. 이 저장소 루트의 `CLAUDE.md`와 이 폴더를 읽습니다.
2. 결정 사항은 [01-product.md](01-product.md#결정-사항-2026-12-05-확정)에 확정되어 있습니다.
3. [04-roadmap.md](04-roadmap.md)에서 체크되지 않은 첫 작업부터 진행합니다. Phase 0이 첫 작업입니다.
4. 작업이 끝나면 로드맵 체크박스와 "진행 기록"을 갱신하고 커밋합니다.
