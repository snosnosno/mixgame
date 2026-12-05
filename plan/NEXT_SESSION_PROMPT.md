# 다음 세션 프롬프트

새 세션을 같은 저장소(`snosnosno/mixgame`)로 열고 아래 "붙여 넣을 프롬프트"를 그대로 붙여 넣으세요.
작업 브랜치는 직전 세션 브랜치 `claude/confident-goodall-k4kmil`입니다. 새 세션이 다른 브랜치를 받으면 그 브랜치에서 이 브랜치를 기준으로 작업합니다.

## (선택) 붙여 넣기 전에 해 둘 것

- **플러그인 추가** (Claude Code CLI/데스크톱에서 직접 입력):
  `/plugin marketplace add anthropics/skills` → `frontend-design`, `webapp-testing` 설치.
  클라우드 세션에서 플러그인을 쓸 수 없으면 건너뛰어도 됩니다. 기본 스킬만으로 진행할 수 있습니다.
- **Cloudflare Pages**: 계정이 있으면 대시보드에서 저장소 연결까지만 해 두세요(루트 `web`, 빌드 `npm run build`, 출력 `out`, 환경 변수 `NODE_VERSION=22`). 안 해도 세션이 단계별 안내를 줍니다.

---

## 붙여 넣을 프롬프트

```
딜러 마스터(Dealer Master) 확장 작업을 이어서 진행해줘. 한국어로 대화하고, 내가 자리에 없어도 끝까지 진행해.

## 시작
1. 저장소 루트 CLAUDE.md → plan/README.md → plan/01~06 문서를 모두 읽어. 결정 사항(D1~D7)은 확정됐고, 규칙의 단일 기준은 plan/06-house-rules.md야.
2. 브랜치: claude/confident-goodall-k4kmil 을 fetch해서 그 위에서 작업해(세션이 다른 브랜치를 주면 그 브랜치를 이 커밋 기준으로 맞춰). main에는 직접 push하지 마.
3. 작업 목록(Task)을 먼저 만들고 진행 상황을 계속 갱신해.

## 이번 세션 목표: Phase 0 전부 + Phase 1 (포커 코어 엔진)
plan/04-roadmap.md의 Phase 0, Phase 1 체크리스트를 순서대로 끝내.

### Phase 0
- 현재 브랜치로 main 대상 PR을 만들어(웹 v2 + 디자인 개편 + 기획). PR을 만들면 PR 활동을 구독하고 CI 실패·리뷰 코멘트에 대응해. 머지는 내가 해.
- gh api로 라벨(phase:0~8, type:feat|bug|design|test|docs|infra|quality, variant:holdem|omaha|stud|draw), 마일스톤(Phase 0~8), plan/04-roadmap.md의 이슈 표 전부를 등록해. 이슈 본문에는 관련 plan 문서 링크와 완료 기준을 넣어.
- .github/pull_request_template.md, 이슈 템플릿 2종(판정 오류 신고: 종목·드릴·시드·내 답·기대 답 / 기능 요청)을 추가해.
- 지금 스크래치에만 있는 e2e를 web/e2e/*.spec.ts (@playwright/test)로 저장소에 넣고 CI(.github/workflows/web.yml)에서 돌게 해. Chromium은 /opt/pw-browsers/chromium 에 미리 설치돼 있어. 프로젝트에 @playwright/test 버전을 고정하면 executablePath를 그 경로로 지정하고, --trace off로 돌려.
- plan/adr/0001-evaluators.md, 0002-routing.md, 0003-house-rules.md를 engineering:architecture 스킬로 작성해.
- Cloudflare Pages는 내 계정이 필요하니, 내가 할 일을 단계별로 정리해서 마지막 보고에 넣어줘.

### Phase 1 (포커 코어 엔진) — 정확성이 최우선
- 시작 전에 engineering:testing-strategy 스킬로 테스트 계획을 세우고 plan/adr에 남겨.
- web/src/lib/game → web/src/poker/{core,eval,variants,rules} 구조로 옮기고, 기존 21개 테스트와 기존 4개 게임이 그대로 동작해야 해.
- 시드 RNG, 숏덱, any-5-of-7, n장 오마하(2+3) 조합, 평가기(high + 숏덱 옵션, lowA5(8-or-better/라즈), low27, badugi(+A 하이 배두기 = 배드듀시용), describe 한/영), VariantSpec 레지스트리(P0 9종), 하우스 룰 객체(limitCap 5 등), 일반화된 showdown.
- 규칙 구현 전에는 plan/06-house-rules.md와 APT 원문 페이지(www.theasianpokertour.com/info/poker-rules/...)를 다시 열어 대조해. 이 도메인은 네트워크 허용돼 있어. TDA 원문(pokertda.com) 같은 다른 도메인이 필요하면 환경 허용 요청을 해.
- 테스트: 경계 케이스 단위 테스트 + fast-check 속성 테스트 + handranker(BSD-2, devDependency, 오라클 전용)로 수만 판 교차검증. 불일치는 원문 기준으로 판단하고 근거를 테스트 주석에 남겨. 06-house-rules에 있는 숫자 예시(NL 최소 레이즈 800, PL 700/2400)는 테스트 케이스로 넣어.

## 활용할 도구 (적극적으로)
- 서브에이전트 사용을 허용해:
  - 코드베이스 탐색은 Explore 에이전트.
  - 설계 검토는 Plan 에이전트.
  - 서로 독립적인 평가기(lowA5 / low27 / badugi / shortDeck)는 general-purpose 에이전트를 병렬로 띄워도 돼. 충돌을 막으려고 필요하면 worktree 격리를 써.
  - 에이전트 결과는 반드시 직접 검토하고 테스트로 확인한 뒤 합쳐.
- 스킬:
  - 기획: product-management:write-spec (Phase 1 엔진 스펙)
  - 설계: engineering:architecture, engineering:testing-strategy
  - 코드 정리·리뷰: simplify, code-review (커밋 전)
  - 보안: security-review (PR 전)
  - 설치돼 있으면 webapp-testing
- 웹 조사가 필요하면 web-fetch 에이전트나 WebSearch를 쓰고, 출처를 문서에 남겨.
- UI를 건드리면 Playwright로 390px / 1280px 스크린샷을 찍어 확인해.

## 규칙
- 판정·계산 로직은 React와 분리된 순수 TS + 테스트. 판정 오류는 가장 치명적인 버그야.
- 커밋은 작은 단위로 하고 메시지는 "web: ..." / "plan: ..." / "ci: ..." 형식으로.
- 끝날 때 lint · typecheck · test · build · e2e 를 모두 통과시키고, plan/04-roadmap.md 체크박스와 "진행 기록"을 갱신하고 push해.
- 내 결정이 필요한 건(계정, 결제, 이름 변경 등) 멈추지 말고 문서 기본값으로 진행한 뒤 마지막에 따로 물어봐.

## 마지막 보고 (한국어)
1. 완료한 체크리스트와 PR·이슈 링크
2. 테스트 결과: 테스트 개수, 오라클 교차검증 판 수와 불일치 처리 내역
3. 내가 해야 할 일 (Cloudflare 연결, PR 머지 등)
4. 다음 세션에 붙여 넣을 프롬프트 (plan/NEXT_SESSION_PROMPT.md 갱신본, Phase 2부터)
```
