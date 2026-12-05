# 다음 세션 프롬프트

새 세션을 같은 저장소(`snosnosno/mixgame`)로 열고 아래 "붙여 넣을 프롬프트"를 그대로 붙여 넣으세요.

- **작업 기준:** Phase 2 PR을 머지했다면 `main`이 기준입니다.
- **머지 전이라면:** 직전 세션 브랜치 `claude/charming-allen-ihiz6l`을 기준으로 삼습니다. 이 브랜치에는 Phase 0~2가 들어 있습니다.

## (선택) 붙여 넣기 전에 해 둘 것

- **Phase 2 PR 머지:** main 브랜치 보호 규칙도 켜 두는 것을 권장합니다. 필수 체크는 `check`와 `e2e`입니다.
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
1. 저장소 루트 CLAUDE.md → plan/README.md → plan/01~07, plan/glossary.md, plan/adr/ 를 읽어. 규칙의 단일 기준은 plan/06-house-rules.md, 엔진 API는 plan/07-engine-spec.md, 드릴 구조는 plan/02-architecture.md §4(구현 메모)야.
2. 브랜치: Phase 2 PR이 머지됐으면 main, 아니면 claude/charming-allen-ihiz6l 위에서 작업해(세션이 다른 브랜치를 주면 그 기준으로 맞춰). main에는 직접 push하지 마.
3. 작업 목록(Task)을 먼저 만들고 진행 상황을 계속 갱신해.

## 이번 세션 목표: Phase 3 (홀덤 팩)
plan/04-roadmap.md의 Phase 3 체크리스트와 GitHub 이슈 #13, #14를 끝내.
- NLHE 쇼다운 해설 보강: 보드 플레이(보드가 그대로 이기는 경우), 키커, 스플릿을 해설 시트에 명확히. 쇼다운 드릴은 이미 플랍 게임 전체에서 동작하니(src/drills/showdown) 홀덤 특화 문제 비율(보드 플레이·키커 승부)을 조절하는 생성 옵션을 순수 함수 + 테스트로.
- 베스트 핸드 드릴(bestHand): 7장 중 사용하는 5장을 고르기(CardPicker 컴포넌트, plan/03-design.md §4). 오마하는 2+3 제약 표시.
- 핸드 이름 드릴(handName): describe.ts의 이름으로 보기 4지선다.
- NL 최소 레이즈 / 불완전 올인 리오픈 드릴(noLimit): poker/betting/noLimit.ts를 확장하고 06-house-rules의 예시(800)와 TDA 규칙을 테스트로. 숫자 입력은 하단 키패드(NumPad, S7).
- 숏덱 쇼다운: 하우스 룰 옵션(설정 화면 또는 종목 페이지 칩)으로 순위를 바꿀 수 있게. 기본값은 APT 본문(사용자 확정).
- 홀덤 테이블 레이아웃: 2장 홀카드, 최대 9명(현재 드릴은 6명 상한, MAX_TABLE_PLAYERS).
- 리뷰 지적 이월: 하이로 리뷰에서 한 타일 색이 두 반쪽 결과를 합쳐 보이는 문제(하프별 표시)는 Phase 4에서.

## 활용할 도구
- 서브에이전트 허용(Explore, Plan, general-purpose 병렬·worktree). 결과는 직접 검토하고 테스트로 확인한 뒤 합쳐.
- 스킬: product-management:write-spec(필요 시), design:*(design-critique, accessibility-review), simplify, code-review(커밋 전), security-review(PR 전).
- UI를 바꾸니 Playwright로 390px / 1280px 스크린샷을 찍어 확인하고(reducedMotion: "reduce"로 찍으면 애니메이션 중간 프레임이 안 잡혀), e2e(web/e2e)에 새 드릴 시나리오를 추가해.

## 규칙
- 판정·계산 로직은 React와 분리된 순수 TS + 테스트. 판정 오류는 가장 치명적인 버그야. 엔진(web/src/poker) 변경 시 ORACLE_SCALE=5 npm test 로 교차검증도 돌려.
- 드릴 추가 = src/drills/<id>/ 순수 로직 + 테스트, src/drills/registry.ts의 DRILLS, src/components/drills/index.ts의 DRILL_UI. 경로는 레지스트리에서 자동 생성돼.
- 사용자 문구는 web/src/i18n/messages.ts에 한/영 함께(핸드 이름은 poker/eval/describe.ts). 용어는 plan/glossary.md.
- 커밋은 작은 단위, "web: / plan: / ci:" 형식.
- PR을 만들면 PR 활동을 구독하고 CI·리뷰에 대응해. 머지는 내가 해(내가 머지해 달라고 하면 CI 확인 후 머지).
- 끝날 때 lint · typecheck · test · build · e2e 통과, plan/04-roadmap.md 체크박스와 "진행 기록" 갱신, push.
- 내 결정이 필요한 건 문서 기본값으로 진행하고 마지막에 따로 물어봐.

## 마지막 보고 (한국어)
1. 완료한 체크리스트와 PR·이슈 링크
2. 테스트 결과(단위·속성·오라클·e2e)와 스크린샷 확인 내역
3. 내가 해야 할 일
4. 다음 세션 프롬프트 (plan/NEXT_SESSION_PROMPT.md 갱신본, Phase 4부터)
```
