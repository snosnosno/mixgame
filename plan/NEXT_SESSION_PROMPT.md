# 다음 세션 프롬프트

새 세션을 같은 저장소(`snosnosno/mixgame`)로 열고 아래 "붙여 넣을 프롬프트"를 그대로 붙여 넣으세요.

- **작업 기준:** PR [#1](https://github.com/snosnosno/mixgame/pull/1)을 머지했다면 `main`이 기준입니다.
- **머지 전이라면:** 직전 세션 브랜치 `claude/charming-allen-ihiz6l`을 기준으로 삼습니다. 이 브랜치에는 Phase 0과 Phase 1(포커 코어 엔진)이 들어 있습니다.

## (선택) 붙여 넣기 전에 해 둘 것

- **PR #1 머지:** 머지한 뒤 main 브랜치 보호 규칙도 켜 두는 것을 권장합니다. 필수 체크는 `check`와 `e2e`입니다.
- **Cloudflare Pages 연결 (이슈 #4):**
  1. 대시보드 → Workers & Pages → Create → Pages → Connect to Git에서 `snosnosno/mixgame`을 선택합니다.
  2. 프로덕션 브랜치는 `main`입니다.
  3. 빌드 설정은 다음과 같습니다.
     - Root directory: `web`
     - Build command: `npm run build`
     - Build output: `out`
     - 환경 변수: `NODE_VERSION=22`
  4. 첫 배포가 끝나면 `*.pages.dev` 주소를 알려 주세요.
- **Netlify `plomaha` 프리뷰:** 저장소 밖의 계정 설정이라 PR에서 실패로 표시됩니다. 쓰지 않는다면 Netlify에서 연결을 끊거나 deploy preview를 끄세요.

---

## 붙여 넣을 프롬프트

```
딜러 마스터(Dealer Master) 확장 작업을 이어서 진행해줘. 한국어로 대화하고, 내가 자리에 없어도 끝까지 진행해.

## 시작
1. 저장소 루트 CLAUDE.md → plan/README.md → plan/01~07, plan/adr/ 를 읽어. 규칙의 단일 기준은 plan/06-house-rules.md, 엔진 API는 plan/07-engine-spec.md야.
2. 브랜치: PR #1이 머지됐으면 main, 아니면 claude/charming-allen-ihiz6l 위에서 작업해(세션이 다른 브랜치를 주면 그 기준으로 맞춰). main에는 직접 push하지 마.
3. 작업 목록(Task)을 먼저 만들고 진행 상황을 계속 갱신해.

## 이번 세션 목표: Phase 2 (드릴 프레임워크 + 새 내비게이션)
plan/04-roadmap.md의 Phase 2 체크리스트와 GitHub 이슈(마일스톤 Phase 2)를 순서대로 끝내.
- DrillDefinition / DrillRunner 셸: 타이머·점수·리뷰·사운드를 한곳에서 처리. 드릴 로직(문제 생성·채점)은 순수 TS + 테스트, 문제 생성은 시드 RNG(poker/core/rng)로 재현 가능하게.
- 라우트 /games/[variant]/[drill]/ + generateStaticParams(VARIANTS × drills, dynamicParams = false). 기존 URL(/board-reading 등)은 안내 페이지로.
- 홈(S1)·종목 페이지(S2)·해설 시트(S10): plan/03-design.md 기준. design:design-critique / accessibility-review 스킬로 점검.
- 기록 저장소 mixgame-v2 + 기존 localStorage 점수 이전(마이그레이션 테스트 포함).
- 쇼다운 판정 드릴을 프레임워크로 옮겨 PLO, O8부터(엔진의 showdown() 사용) → 기존 보드 리딩/Hi-Low 게임 대체. 이후 poker/plo.ts 레거시 래퍼를 제거.
- 브랜딩(D1): 이름·manifest·OG·로고 문구.

## 활용할 도구
- 서브에이전트 허용(Explore, Plan, general-purpose 병렬·worktree). 결과는 직접 검토하고 테스트로 확인한 뒤 합쳐.
- 스킬: product-management:write-spec(드릴 프레임워크 스펙), engineering:architecture(필요 시 ADR), design:*, simplify, code-review(커밋 전), security-review(PR 전).
- UI를 바꾸니 Playwright로 390px / 1280px 스크린샷을 찍어 확인하고, e2e(web/e2e)에 새 라우트 테스트를 추가해.

## 규칙
- 판정·계산 로직은 React와 분리된 순수 TS + 테스트. 판정 오류는 가장 치명적인 버그야. 엔진(web/src/poker) 변경 시 ORACLE_SCALE=5 npm test 로 교차검증도 돌려.
- 사용자 문구는 web/src/i18n/messages.ts에 한/영 함께(핸드 이름은 poker/eval/describe.ts).
- 커밋은 작은 단위, "web: / plan: / ci:" 형식.
- 새 PR을 만들면(또는 #1이 아직 열려 있으면 같은 브랜치에) PR 활동을 구독하고 CI·리뷰에 대응해. 머지는 내가 해.
- 끝날 때 lint · typecheck · test · build · e2e 통과, plan/04-roadmap.md 체크박스와 "진행 기록" 갱신, push.
- 내 결정이 필요한 건 문서 기본값으로 진행하고 마지막에 따로 물어봐.

## 마지막 보고 (한국어)
1. 완료한 체크리스트와 PR·이슈 링크
2. 테스트 결과(단위·속성·오라클·e2e)와 스크린샷 확인 내역
3. 내가 해야 할 일
4. 다음 세션 프롬프트 (plan/NEXT_SESSION_PROMPT.md 갱신본, Phase 3부터)
```
