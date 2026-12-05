# 다음 세션 프롬프트

새 세션을 같은 저장소(`snosnosno/mixgame`)로 열고 아래 "붙여 넣을 프롬프트"를 그대로 붙여 넣으세요.

- **작업 기준:** Phase 3 PR을 머지했다면 `main`이 기준입니다.
- **머지 전이라면:** 직전 세션 브랜치 `claude/kind-brahmagupta-t1ltdm`을 기준으로 삼습니다. 이 브랜치에는 Phase 0~3이 들어 있습니다.

## (선택) 붙여 넣기 전에 해 둘 것

- **Phase 3 PR 머지.** main 브랜치 보호 규칙을 켜 두는 것을 권장합니다. 필수 체크는 `check`와 `e2e`입니다.
- **Cloudflare Pages 연결 (이슈 #4):**
  1. 대시보드 → Workers & Pages → Create → Pages → Connect to Git에서 `snosnosno/mixgame`을 선택합니다.
  2. 프로덕션 브랜치는 `main`입니다.
  3. 빌드 설정은 다음과 같습니다.
     - Root directory: `web`
     - Build command: `npm run build`
     - Build output: `out`
     - 환경 변수: `NODE_VERSION=22`
  4. 첫 배포가 끝나면 `*.pages.dev` 주소를 알려 주세요.
- **결정 1건:** 숏덱 하우스 룰을 바꿔서 푼 기록을 APT 기록과 따로 저장할지 정해 주세요. 지금은 같은 기록에 합쳐집니다.

---

## 붙여 넣을 프롬프트

```
딜러 마스터(Dealer Master) 확장 작업을 이어서 진행해줘. 한국어로 대화하고, 내가 자리에 없어도 끝까지 진행해.

## 시작
1. 저장소 루트 CLAUDE.md → plan/README.md → plan/01~07, plan/glossary.md, plan/adr/ 를 읽어. 규칙의 단일 기준은 plan/06-house-rules.md, 엔진 API는 plan/07-engine-spec.md, 드릴 구조는 plan/02-architecture.md §4(구현 메모)야.
2. 브랜치: Phase 3 PR이 머지됐으면 main, 아니면 claude/kind-brahmagupta-t1ltdm 위에서 작업해(세션이 다른 브랜치를 주면 그 기준으로 맞춰). main에는 직접 push하지 마.
3. 작업 목록(Task)을 먼저 만들고 진행 상황을 계속 갱신해.

## 이번 세션 목표: Phase 4 (오마하 팩)
plan/04-roadmap.md의 Phase 4 체크리스트와 GitHub 이슈 #15, #16을 끝내.
- PLO5/PLO6/빅O 쇼다운: 쇼다운 드릴은 이미 지원해(src/drills/showdown). 5·6장 핸드가 모바일 390px에서 읽히는지 확인하고, 필요하면 테이블 레이아웃(tableColumns, useCardWidths)을 조정해.
- O8·빅O 하이로 분배 + 쿼터링: poker/betting/payout.ts(순수 함수 + 테스트)로 하이/로우 반쪽, 쿼터, 홀수 칩(06-house-rules §2: O8 홀수 칩은 하이 쪽, 반쪽 안에서는 버튼 왼쪽에 가장 가까운 사람)을 계산하고, 쇼다운 해설에 "누가 얼마"를 보여 줘. 금액 분배 드릴은 Phase 7이지만 엔진은 여기서 만들어도 돼.
- 리뷰 지적 이월: 하이로 리뷰에서 한 타일 색이 두 반쪽 결과를 합쳐 보이는 문제 → 반쪽별(HI/LO) 표시(ShowdownDrill tileState).
- 팟 리밋 POT! 드릴을 프레임워크로 이전(src/drills/potLimit + DrillUI, NumPad 사용). 기존 /pot-limit/ 게임(components/games/PotLimitGame)을 대체하고 옛 URL은 안내 페이지로. 리레이즈(자기 베팅 제외) 시나리오 추가, 06-house-rules의 700/2,400 예시를 테스트로.
- 계산기를 도구 메뉴로 이동(/tools/pot-calculator/)하고 리레이즈 계산 지원. /calculator/는 안내 페이지로.
- (Phase 3에서 남김) 하우스 룰별 기록 분리 여부는 내 결정에 따라. 결정이 없으면 지금대로 둬.

## 참고 (Phase 3 결과)
- 드릴 4종이 프레임워크에 있어: showdown, bestHand, handName, noLimit. 단일 핸드 드릴은 dealOneHand(src/drills/bestHand), 출제 비율은 HOLDEM_MIX, 해설 메모는 poker/showdownNotes.ts.
- DrillOptions에 rules(HouseRules)가 들어가. 하우스 룰은 settings.houseRules → resolveHouseRules, 공유 링크 ?sd=XY.
- NumPad(S7)와 CardPicker는 components/에 있어. DrillUI.points(q, a)는 문제를 함께 받아.
- TDA 원문(pokertda.com)도 읽을 수 있어. 규칙을 새로 쓰면 원문과 대조하고 ADR-0003 "원문 대조 기록"에 남겨.

## 활용할 도구
- 서브에이전트 허용(Explore, Plan, general-purpose 병렬·worktree). 결과는 직접 검토하고 테스트로 확인한 뒤 합쳐.
- 스킬: design:*(design-critique, accessibility-review), simplify, code-review(커밋 전), security-review(PR 전).
- UI를 바꾸니 Playwright로 390px / 1280px 스크린샷을 찍어 확인하고(reducedMotion: "reduce"), e2e(web/e2e)에 새 드릴 시나리오를 추가해.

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
4. 다음 세션 프롬프트 (plan/NEXT_SESSION_PROMPT.md 갱신본, Phase 5부터)
```
