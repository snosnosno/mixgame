# 다음 세션 프롬프트 (3.0.0 + P2 바듀시·바데시 이후)

Phase 0~8이 끝났고 웹 앱은 **3.0.0**입니다(출시 노트: [RELEASE_NOTES_3.0.0.md](RELEASE_NOTES_3.0.0.md)). 그 뒤 P2 종목 **바듀시·바데시**를 [PR #32](https://github.com/snosnosno/mixgame/pull/32)로 추가했습니다(2026-12-06). 다음 세션은 아래 "사용자 결정"을 먼저 확인한 뒤, "붙여 넣을 프롬프트"를 새 세션에 붙여 넣어 시작합니다.

- **작업 기준:** PR #32가 머지됐다면 `main`, 아니면 그 PR 브랜치(`claude/eloquent-bell-zvnrg5`)입니다.
- **한국어 표기:** 바두기 · 바듀시 · 바데시(용어집 `plan/glossary.md`). "배두기"로 쓰지 않습니다.

## 붙여 넣기 전에 사용자가 할 일 / 결정할 것

1. **PR 머지**: PR #32(바듀시·바데시). main 보호 규칙의 필수 체크는 `check`, `e2e`입니다.
2. **Cloudflare Pages 연결 (이슈 #4)**: Workers & Pages → Pages → Connect to Git → `snosnosno/mixgame`, 프로덕션 브랜치 `main`, Root `web`, Build `npm run build`, Output `out`, 환경 변수 `NODE_VERSION=22`. 첫 배포 주소(`*.pages.dev`)를 알려 주세요.
3. **사이트 주소**: Pages 주소나 도메인이 정해지면 Pages 환경 변수 `NEXT_PUBLIC_SITE_URL`에 넣습니다. 비워 두면 canonical·OG·사이트맵이 기본값 `https://dealer-master.pages.dev`를 가리킵니다.
4. **분석 사용 여부**: GoatCounter는 예전처럼 `mixgame` 코드로 기본 동작합니다. 다른 코드는 `NEXT_PUBLIC_GOATCOUNTER`로 바꾸고, 끄려면 `off`로 둡니다.
5. **프로덕션 전환**: Netlify 프로덕션은 아직 예전 Flutter 빌드(`docs/`)입니다. Cloudflare로 옮길지, Netlify 프로덕션도 `web/`으로 바꿀지 정해 주세요.
6. **남은 규칙 결정**
   - ~~바데시 홀수 칩~~: A-5 쪽으로 확정(2026-12-06).
   - 숏덱 하우스 룰을 바꿔서 푼 기록을 APT 기록과 따로 저장할지(지금은 합쳐짐).
   - 바데시 싱글 드로우: APT는 싱글·트리플을 모두 운영합니다. 앱은 트리플만 있습니다. 싱글 드로우 종목을 따로 둘지 정해 주세요.
7. **이후 항목(D6, D7)**: 로그인·결제 재검토 시점, Flutter 코드(`lib/`, `docs/`)를 별도 브랜치로 보관하고 main에서 지울 시점.

## 다음에 할 만한 일 (우선순위 제안)

- **P2 종목**: ~~바듀시·바데시~~(2026-12-06 완료), A-5 트리플 드로우, 5카드 드로우(하이), 스터드 하이로 레귤러(자격 조건 없는 하이로).
- **배포 후 점검**: 실제 호스트에서 `_headers`(CSP) 적용 확인, Lighthouse PWA·성능·접근성 점수, 설치·오프라인 동작(안드로이드 크롬, iOS 사파리).
- **유지보수 아이디어**
  - 서비스 워커 업데이트 알림("새 버전이 있습니다 · 새로고침") — 지금은 다음 방문 때 조용히 바뀝니다.
  - 기록 내보내기/가져오기(JSON) — 로그인 전까지 기기 이동 수단.
  - 기록 히트맵 모바일 보기: 지금은 표 안에서 가로 스크롤(첫 열 고정). 종목별 카드형 보기도 검토.
  - 카드 SVG 최적화(J·Q·K가 장당 22~28KB gzip): SVGO로 줄이면 첫 드릴 로딩이 가벼워집니다.
  - Next.js·의존성 업데이트(eslint 10 피어 충돌 해소 시 `.npmrc`의 `legacy-peer-deps` 제거).
  - e2e에 접근성 자동 검사(axe) 추가.

---

## 붙여 넣을 프롬프트

```
딜러 마스터(Dealer Master) 3.0.0 + P2 바듀시·바데시 이후 작업을 이어서 진행해줘. 한국어로 대화하고, 내가 자리에 없어도 끝까지 진행해.

## 시작
1. 저장소 루트 CLAUDE.md → plan/README.md → plan/04-roadmap.md(진행 기록 마지막 줄) → plan/NEXT_SESSION_PROMPT.md(사용자 결정 목록) → plan/RELEASE_NOTES_3.0.0.md 를 읽어. 규칙의 단일 기준은 plan/06-house-rules.md, 엔진 API는 plan/07-engine-spec.md, 드릴 구조는 plan/02-architecture.md §4야.
2. 브랜치: PR #32가 머지됐으면 main에서 새 브랜치를 만들어. main에는 직접 push하지 마.
3. 작업 목록(Task)을 먼저 만들고 진행 상황을 계속 갱신해.

## 이번 세션 목표: (내가 고른 항목을 여기에 적어)
예) P2 종목 A-5 트리플 드로우 · 5카드 드로우 추가
- poker/variants/registry.ts에 종목 스펙(A-5: low "a5", 5장, 드로우 3회, FL / 5카드 드로우: high "standard", 5장, 드로우 1회). 쇼다운 딜은 drills/showdown/drawDeal.ts에 종목별 버리기 전략 추가(하이 게임은 지금 없음).
- 하이 드로우 게임이 처음이라 쇼다운 해설(showdownNotes는 보드 게임용)과 드로우 테이블 배지를 확인해.
- APT 원문 acetofive / 5carddrawhigh 페이지와 대조하고 ADR-0003 "원문 대조 기록"에 남겨.

## 참고
- 스플릿 종목(바듀시·바데시)은 `VariantSpec.badugi`로 두 번째 반쪽을 정의하고, 쇼다운 쪽은 `half: "low" | "badugi"`야. 화면의 반쪽 이름은 `components/drills/halves.ts`(halfTag / halfName).
- 드릴 추가 = src/drills/<id>/ 순수 로직 + 테스트, src/drills/registry.ts의 DRILLS, src/components/drills/index.ts의 DRILL_UI. 경로·사이트맵·메타데이터(src/lib/seo.ts)는 레지스트리에서 자동 생성돼.
- 오프라인: npm run build가 scripts/build-sw.mjs로 out/sw.js에 파일 목록을 넣어. 새 정적 파일 종류를 추가하면 src/lib/pwa/precache.ts 분류를 확인해.
- 저장 데이터는 stores/records.ts의 sanitizePersisted가 검증해. 저장 구조를 바꾸면 여기와 테스트를 함께 고쳐.
- 분석 이벤트는 src/lib/analytics.ts의 track(). NEXT_PUBLIC_GOATCOUNTER가 없으면 아무것도 안 해.
- CSP는 public/_headers(e2e 서버도 적용). 외부 스크립트·이미지를 추가하면 여기에 허용해야 해.

## 활용할 도구
- 서브에이전트 허용(Explore, Plan, general-purpose 병렬·worktree). 결과는 직접 검토하고 테스트로 확인한 뒤 합쳐.
- 스킬: design:*(design-critique, accessibility-review), simplify, code-review(커밋 전), security-review(PR 전).
- UI를 바꾸면 Playwright로 390px / 1280px 스크린샷을 찍어 확인하고, e2e(web/e2e)에 시나리오를 추가해.

## 규칙
- 판정·계산 로직은 React와 분리된 순수 TS + 테스트. 판정 오류는 가장 치명적인 버그야. 엔진(web/src/poker) 변경 시 ORACLE_SCALE=5 npm test 로 교차검증도 돌려.
- 사용자 문구는 web/src/i18n/messages.ts에 한/영 함께(핸드 이름은 poker/eval/describe.ts). 용어는 plan/glossary.md.
- 커밋은 작은 단위, "web: / plan: / ci:" 형식.
- PR을 만들면 PR 활동을 구독하고 CI·리뷰에 대응해. 머지는 내가 해.
- 끝날 때 lint · typecheck · test · build · e2e 통과, plan/04-roadmap.md "진행 기록" 갱신, push.
- 내 결정이 필요한 건 문서 기본값으로 진행하고 마지막에 따로 물어봐.

## 마지막 보고 (한국어)
1. 완료한 항목과 PR·이슈 링크
2. 테스트 결과(단위·속성·오라클·e2e)와 스크린샷 확인 내역
3. 내가 해야 할 일
4. 다음 세션 프롬프트 (plan/NEXT_SESSION_PROMPT.md 갱신본)
```
