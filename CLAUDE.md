# mixgame — 작업 안내

**딜러 마스터 (Dealer Master)** — 포커 딜러 우선 연습 앱입니다. 현재 PLO 중심이고, 홀덤·오마하·스터드·드로우 전 종목으로 확장하는 중입니다.

## 먼저 읽을 것
- `plan/README.md`: 확장 기획과 로드맵. 다음 작업은 `plan/04-roadmap.md`의 체크되지 않은 첫 항목입니다.
- `plan/06-house-rules.md`: 판정·분배·베팅 규칙의 단일 기준(APT 룰 + TDA/Robert's Rules, 리밋 캡 5벳). 규칙 관련 코드는 이 문서와 원문을 대조한 뒤 작성합니다.
- `web/AGENTS.md`: Next.js 16은 학습 데이터와 다릅니다. Next 관련 코드를 쓰기 전에 `web/node_modules/next/dist/docs/`를 확인합니다.

## 구조
- `web/src/drills/`: 드릴의 순수 로직(문제 생성·채점·해설, 시드 RNG). 화면은 `web/src/components/drills/`(`DrillRunner` 셸 + 드릴별 View), 라우트는 `app/games/[variant]/[drill]/`. 오늘의 믹스·모의 시험은 `components/daily/segments.ts`를 함께 쓰고, 오답 노트는 `drills/notes/`, 판을 시작할 때의 크레딧 처리는 모든 화면이 `components/credits/usePaidStart.ts`를 씁니다. 끝내지 않은 연습과 시험은 시드와 답만 기기에 남겨 이어서 합니다(`drills/savedRound.ts`, 같은 시드에서 문제가 달라지게 고치면 `VERSION`을 올림). 자주 틀리는 유형을 더 내는 집중 연습은 `drills/focus.ts`(`?focus=<유형>`), 문제의 유형은 `drills/questionTypes.ts`(이름은 `messages.ts`의 `tag_<연습>_<유형>`)
- `web/src/dealing/`: 3D 홀덤 딜링(`/dealing/`)의 순수 로직. 화면은 `web/src/components/dealing/`(Three.js), 설계는 `plan/2026-12-26-holdem-dealing-design.md`, 실전 모드는 `plan/2026-12-31-dealing-real-table-design.md`
- `web/src/dealing/quiz/`, `web/src/components/quiz/`: 3D 테이블에서 푸는 문제의 카드 배치(순수 TS)와 화면(쇼다운 판정, 쇼다운 순서, 첫 액션, 카드 부족, 벳 금액, 사이드팟, 팟 분배). 칩 자리는 `lots.ts`, 칩 움직임은 `components/quiz/chipFlock.ts`. 설계와 단계는 `plan/2026-12-30-full-3d-design.md`
- `web/src/components/home/`: 홈(3D 테이블, 종목 고르기, 구간 연습)과 도전 화면. 메뉴 4개는 `components/TabBar.tsx`이고, `PageShell`에 `tab`을 주면 뒤로 가기 대신 메뉴가 나온다. 홈의 첫 그림은 `public/home-table.webp`
- `web/src/stores/records.ts`: 저장 구조 `mixgame-v2`와 이전 키 `plo-practice` 마이그레이션(순수 함수). 기록을 파일로 저장하고 합치는 것은 `stores/backup.ts`
- `web/src/credits/`: 크레딧 원장·가격표(순수 TS, 앱과 서버가 공유). 상태 `web/src/stores/credits.ts`, 화면 `web/src/components/credits/`, 광고 `web/src/ads/`, 서버 `web/server/`(Cloudflare Worker+D1, 포트원·이지페이(KICC), `web/server/README.md`), 결정 `plan/adr/0005-credits-server.md`, `0006-full-paid-operations.md`, `0011-portone.md`, `0007-per-play-credits.md`(판당 1크레딧, 하루 무료 3판, 30일 이용권). 크레딧을 켜면(`NEXT_PUBLIC_CREDITS_ENABLED=1`) 무료 판 뒤의 판마다 크레딧을 쓰므로 e2e는 크레딧이 넉넉한 `e2e/unlocked.json` 저장 상태로 돈다(`e2e/credits.spec.ts`만 빈 상태에서 시작)
- `android/`: 구글 플레이 앱. dealermaster.site를 그대로 띄우는 껍데기(TWA)라 사이트를 배포하면 앱도 바뀐다. 앱 안에서는 구글 결제만 쓴다(`web/src/credits/play.ts`, `web/server/src/play.ts`, `components/credits/useShop.ts`). `NEXT_PUBLIC_PLAY_BILLING=1`일 때만 팔고, 결정은 `plan/adr/0014-google-play-app.md`, 빌드는 `android/README.md`
- 스킨(돈으로 사는 카드 뒷면·테이블·칩·아바타의 1일·7일·30일권, 정해진 크레딧을 함께 줌): 상품 `web/src/credits/catalog.ts`, 화면 `components/credits/Skins.tsx`, 그림 `public/skins/`, 카드 뒷면 `components/dealing/cardBackArt.ts`, 설계와 여는 순서 `plan/2027-01-01-skin-shop-design.md`. `NEXT_PUBLIC_SKINS_ENABLED=1`일 때만 보인다
- `web/src/poker/`: 순수 TS 포커 엔진 (core, eval, variants, rules, betting, showdown). 스펙 `plan/07-engine-spec.md`, 결정 `plan/adr/`
- `web/`: 현재 앱 (Next.js 16 정적 export, React 19, TypeScript, Tailwind 4, zustand, Vitest)
- `plan/`: 기획·설계·로드맵 문서

## 명령 (web/ 에서)
```bash
npm ci
npm run dev        # http://localhost:3000
npm run lint && npm run typecheck && npm test && npm run build   # out/ 생성
npm run e2e        # Playwright, out/을 서빙하므로 build 뒤에 실행
ORACLE_SCALE=10 npm test   # 오라클 교차검증 판 수 10배
```
CI(`.github/workflows/web.yml`)는 이미 통과한 화면 테스트를 다시 돌리지 않습니다. 무엇을 돌릴지는 `.github/scripts/e2e-plan.sh`가 정합니다.
- 같은 PR에 새로 push하면 이전 검사는 취소됩니다. 고친 것은 모아서 한 번에 push합니다.
- 파일 내용이 같으면 PR에서 통과한 e2e를 main에서 건너뜁니다. `web/server/`와 `.md`는 내용 비교에서 뺍니다.
- 3D 딜링 e2e(`dealing.spec.ts`, 전체 시간의 약 3/4)는 PR이 딜링 관련 파일을 바꿨을 때만 PR에서 돌고, 아니면 병합 뒤 main에서 돕니다. 딜링이 쓰는 폴더가 늘면 `e2e-plan.sh`의 경로도 늘립니다.

`.npmrc`의 `legacy-peer-deps=true`는 eslint 10 피어 충돌 때문에 필요합니다.

## 규칙
- 게임 판정·계산 로직은 React와 분리된 순수 TS로 쓰고, 반드시 테스트를 붙입니다. 판정 오류는 이 앱에서 가장 치명적인 버그입니다.
- 크레딧 가격·보상량은 `web/src/credits/catalog.ts` 한 곳에만 둡니다. 보상은 고정값만 주고, 현금화·양도·확률형 보상은 만들지 않습니다(사행성). 결제 시크릿 키는 Worker secret에만 둡니다.
- 정적 export이므로 동적 라우트에는 `generateStaticParams()`를 쓰고 `dynamicParams = false`로 둡니다. 서버 기능(쿠키, 라우트 핸들러)은 쓰지 않습니다(크레딧 서버는 별도 Worker, ADR 0005).
- Tailwind 4에서 재사용 클래스는 `@utility`로 정의합니다(`globals.css`). CSS는 `next.config.ts`의 `@tailwindcss/turbopack` 로더로 처리됩니다.
- 카드 그림은 `web/public/cards/*.svg`(Kennard 4색 덱, CC0)이고, `PlayingCard`로만 렌더합니다.
- 사용자에게 보이는 문구는 `web/src/i18n/messages.ts`에 한/영을 함께 추가합니다. 예외: 핸드 이름(풀하우스, 7-5 로우, 3장 바두기 …)은 엔진이 만들므로 `web/src/poker/eval/describe.ts`에 한/영을 둡니다(엔진은 i18n에 의존하지 않음). 규칙 가이드(`/learn/`)의 긴 글은 `web/src/i18n/learn.ts`에 한/영을 함께 두고, 글 속 계산 예시는 `learn.test.ts`가 엔진으로 검증합니다. 약관·환불·개인정보 처리방침은 `web/src/i18n/legal.ts`, 보드 리딩 가이드는 `web/src/i18n/guides.ts`에 둡니다. 문구의 `{이름}` 자리는 `web/src/i18n/fill.ts`의 `fill`로 채웁니다.
- UI를 바꿨다면 Playwright로 모바일 390px와 데스크톱 1280px 스크린샷을 찍어 확인합니다(Chromium 사전 설치됨).
- 사용자와는 한국어로 대화합니다.

## 정리 규칙
- 작업 폴더(git worktree)는 저장소 폴더의 `.claude/worktrees/` 안에만 만듭니다. 바탕 화면이나 저장소 밖에는 만들지 않습니다.
- PR이 병합되고 배포가 필요하면 배포 확인까지 끝난 뒤, 그 작업 폴더와 로컬 브랜치를 바로 지웁니다.
- 스크린샷, 로그, 임시 스크립트는 임시 폴더에만 두고, 남길 것만 저장소에 넣습니다.
- 지우기 전에 main 반영 여부, 커밋 안 된 수정, 다른 작업에서 쓰는지를 확인합니다. 하나라도 걸리면 지우지 않고 사용자에게 묻습니다.
- 배포용으로 받은 빌드(`web-out`)는 배포를 확인한 뒤 지웁니다.
- `gh-pages` 브랜치는 옛 주소를 dealermaster.site로 보내므로 지우지 않습니다. `archive/flutter-app`은 옛 Flutter 코드 보관용입니다.
