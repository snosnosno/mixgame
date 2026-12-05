# 다음 세션 프롬프트

새 세션을 같은 저장소(`snosnosno/mixgame`)로 열고 아래 "붙여 넣을 프롬프트"를 그대로 붙여 넣으세요.

- **작업 기준:** PR #28(Phase 3 + Phase 4)을 머지했다면 `main`이 기준입니다.
- **머지 전이라면:** 직전 세션 브랜치 `claude/kind-brahmagupta-t1ltdm`을 기준으로 삼습니다. 이 브랜치에는 Phase 0~4가 들어 있습니다.

## (선택) 붙여 넣기 전에 해 둘 것

- **PR #28 머지.** main 브랜치 보호 규칙을 켜 두는 것을 권장합니다. 필수 체크는 `check`와 `e2e`입니다.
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
2. 브랜치: PR #28이 머지됐으면 main, 아니면 claude/kind-brahmagupta-t1ltdm 위에서 작업해(세션이 다른 브랜치를 주면 그 기준으로 맞춰). main에는 직접 push하지 마.
3. 작업 목록(Task)을 먼저 만들고 진행 상황을 계속 갱신해.

## 이번 세션 목표: Phase 5 (스터드 팩)
plan/04-roadmap.md의 Phase 5 체크리스트와 GitHub 이슈 #17, #18, #19를 끝내.
- 스터드 테이블(S5, plan/03-design.md): 업/다운 카드, 스트리트(3rd~7th) 진행. 최대 8명이라 390px에서 7장 핸드가 읽히는지 확인해.
- 세븐 스터드 / Stud8 / 라즈 쇼다운: 엔진(poker/showdown)은 이미 스터드를 평가해(7장 중 아무 5장). showdownDrill.supports는 지금 family "board"만 받으니 스터드 딜(STUD_DEAL)로 문제를 만드는 경로를 추가해. Stud8 분배는 poker/betting/payout.ts(splitPot)에 order로 "승리한 5장 중 가장 높은 카드(무늬 순서)" 규칙을 넘겨(06-house-rules §2).
- 브링인 & 액션 순서 드릴: 3구는 가장 낮은 업카드가 브링인(무늬 순서 ♣<♦<♥<♠), 라즈는 가장 높은 카드, 4구부터는 가장 좋은 업카드가 먼저(라즈는 가장 낮은). 동점 처리는 06 원문과 대조해.
- 리밋 베팅 크기 드릴: 브링인·컴플리트·스몰/빅 벳·캡 5벳(poker/betting/fixedLimit.ts가 있음). 4구 오픈 페어 규칙은 APT 원문을 다시 확인해.
- (선택) 스터드 카드 부족 처리 퀴즈.
- 베스트 핸드 드릴은 사용자 결정으로 뺐어. 다시 넣지 마.

## 참고 (Phase 3·4 결과)
- 프레임워크 드릴: showdown, handName, noLimit, potLimit. 단일 핸드 딜은 src/drills/handName/oneHand.ts.
- 베팅 장면은 공용 컴포넌트로 그려: components/BetTable.tsx(딜러 시점 타원 테이블, 좌석 앞 칩), components/drills/SceneTable.tsx(액션 한 수씩 재생 + "바로 보기", ActionLog). 좌석 상태는 순수 함수 drills/noLimit/table.ts(tableView, seatPositions)에서 계산해. 스터드 액션 순서 드릴도 이 테이블을 재사용하는 게 좋아(좌석 이름 대신 업카드를 보여 주는 식으로 확장).
- 엔진: potRaiseTo(팟 리밋 최대), splitPot(하이로·쿼터·홀수 칩), actionOrder(헤즈업 포스트플랍은 BB 먼저).
- DrillOptions에 rules(HouseRules). 하우스 룰은 settings.houseRules → resolveHouseRules, 공유 링크 ?sd=XY.
- NumPad(S7), CardRow(읽기 전용 카드 줄)는 components/에 있어. DrillUI.points(q, a)는 문제를 함께 받아.
- 계산기는 /tools/pot-calculator/, 옛 /calculator/·/pot-limit/는 안내 페이지.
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
4. 다음 세션 프롬프트 (plan/NEXT_SESSION_PROMPT.md 갱신본, Phase 6부터)
```
