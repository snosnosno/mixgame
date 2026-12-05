# 05. 도구·스킬·워크플로우

## 1. 단계별로 쓸 스킬

Claude Code에서 쓸 수 있는 스킬입니다. 세션에서 `/스킬이름`으로 부르거나, Claude가 작업에 맞춰 호출합니다.

| 단계 | 스킬 / 도구 | 용도 |
|---|---|---|
| 기획 | `product-management:write-spec` | 팩(종목 묶음)별 상세 스펙 작성 |
| | `product-management:product-brainstorming` | 드릴 아이디어 확장, 우선순위 검증 |
| | `product-management:competitive-brief` | 경쟁 앱 비교 (Mixed Nuts, All-In Poker, Mixed Poker Coaching) |
| | `design:user-research` | 딜러 인터뷰 질문지 (현장 딜러 2~3명 피드백) |
| | `product-management:sprint-planning` | Phase를 세션 단위로 쪼개기 |
| 설계 | `engineering:architecture` | ADR 작성 (평가기, 라우팅, 저장) |
| | `engineering:testing-strategy` | 오라클·속성 테스트 계획 |
| 디자인 | `design:design-system` | 토큰·컴포넌트 감사, 계열 보조 색 추가 |
| | `frontend-design` (선택 설치) | 새 화면 시안. `anthropics/skills`에서 설치: `/plugin marketplace add anthropics/skills` |
| | `design:ux-copy` | 한/영 문구, 용어 통일 |
| | `design:design-critique` | 스크린샷 기반 리뷰 |
| | `design:accessibility-review` | WCAG AA 점검 |
| | `claude-artifacts` (발행) | 와이어프레임·기획을 공유 페이지로 발행해 의견 받기 |
| 개발 | Vitest, `fast-check`, `handranker`(오라클) | 로직 테스트 |
| | Playwright (설치됨) / `webapp-testing` 스킬(선택) | e2e, 스크린샷 |
| | `simplify` | PR 전 코드 정리 |
| | `code-review` | PR 전 버그 리뷰 |
| | `security-review` | 출시 전 보안 점검 |
| 출시 | `engineering:deploy-checklist` | 배포 체크리스트 |
| | `marketing:seo-audit` (선택) | 규칙 페이지 SEO |

## 1-1. 에이전트·플러그인

| 도구 | 언제 |
|---|---|
| Explore 에이전트 | 여러 파일을 훑어 위치만 찾을 때 (예: 기존 게임에서 엔진 호출부 찾기) |
| Plan 에이전트 | Phase 시작 전에 구현 계획과 트레이드오프 검토 |
| general-purpose 에이전트 (병렬, 필요 시 worktree 격리) | 서로 독립적인 평가기·드릴을 동시에 구현. 결과는 메인 세션이 직접 리뷰하고 테스트로 확인한 뒤 합침 |
| web-fetch 에이전트 | APT·TDA 룰 원문 확인 (네트워크 허용 필요: theasianpokertour.com 허용됨, pokertda.com은 미허용) |
| 플러그인 `anthropics/skills` | `frontend-design`(시안), `webapp-testing`(Playwright 테스트). CLI에서 `/plugin marketplace add anthropics/skills`로 추가 |
| 예약 작업 / PR 구독 | PR CI·리뷰 대응은 PR 구독으로, 장기 점검은 예약 작업으로 |

## 2. GitHub 워크플로우

- **이슈·마일스톤**: `gh api`로 생성합니다(04-roadmap의 표 기준). 세션마다 이슈 하나 이상을 닫는 것이 목표입니다.
- **브랜치**: `feat/phase-N-주제`. 커밋 메시지는 `web: ...` / `plan: ...` 접두어를 씁니다.
- **PR**: Phase마다 1개입니다. 템플릿에 변경 요약, 스크린샷, 테스트 결과, 체크리스트를 넣습니다. PR을 만들면 Claude가 PR 활동을 구독해 CI 실패와 리뷰 코멘트에 대응합니다.
- **CI** (`.github/workflows/web.yml`): 지금은 lint → typecheck → test → build입니다. Phase 0에서 e2e를 추가합니다.
- **프리뷰 배포**: Cloudflare Pages Git 연동으로 PR마다 프리뷰 URL이 생깁니다. 루트 `web`, 빌드 `npm run build`, 출력 `out`, `NODE_VERSION=22`.
- **판정 오류 신고**: 앱의 리뷰 화면에 "오류 신고" 링크를 넣습니다. 미리 채운 GitHub 이슈(시드·종목·드릴·내 답)로 연결합니다.

## 3. 세션 운영 규칙

1. 시작: `CLAUDE.md` → `plan/README.md` → 로드맵에서 다음 작업 확인.
2. 큰 작업은 작업 목록으로 쪼갭니다. 로직 → 테스트 → UI → 스크린샷 → 리뷰 순서입니다.
3. 끝: 테스트 전부 통과, 로드맵 체크·진행 기록 갱신, 커밋·푸시. PR은 사용자가 요청하거나 Phase가 끝났을 때 만듭니다.
4. 사용자 결정이 필요한 것(계정, 결제, 이름, 하우스 룰)은 문서의 기본값으로 진행하고 보고 때 따로 묻습니다.
5. 규칙이 애매하면 Robert's Rules of Poker 원문을 확인하고 출처를 해설·ADR에 남깁니다.

## 4. 참고 자료

- Robert's Rules of Poker (TDA 규칙과 함께 하우스 룰 기준)
- 오라클: handranker (npm, BSD-2-Clause) — 오마하·O8·스터드·Stud8·라즈·2-7 지원
- 경쟁/참고 앱: Mixed Nuts (딜러 쇼다운 연습, iOS, 2021년 이후 업데이트 없음), All-In Poker, Mixed Poker Coaching
- 카드 그림: Adrian Kennard SVG 덱 (CC0) — `web/public/cards/`
