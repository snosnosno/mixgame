# 04. 로드맵

각 Phase는 **1~2 세션, PR 1개**를 목표로 합니다. 체크박스는 진행하면서 갱신합니다.
공통 완료 기준(DoD): 린트·타입체크·단위 테스트·e2e 통과, 모바일/데스크톱 스크린샷 확인, 한/영 문구, README·로드맵 갱신, PR 머지.

## Phase 0 — 작업 환경 정비 (1 세션)
- [x] 결정 필요 항목(D1~D7) 사용자 확인 → `01-product.md` 갱신 (2026-12-05)
- [x] 브랜치 전략 확정: Phase별 브랜치 → PR → 사용자 머지 (`main` 보호 규칙 설정은 사용자 몫, 보고 참고)
- [x] 현재 작업 브랜치 PR 생성 — [#1](https://github.com/snosnosno/mixgame/pull/1) (`claude/charming-allen-ihiz6l` = confident-goodall 기준). 머지는 사용자
- [x] GitHub: 라벨 20개, 마일스톤 Phase 0~8, 아래 이슈 #2~#25 등록 (`gh api`)
- [x] PR 템플릿(`.github/pull_request_template.md`)과 이슈 템플릿(판정 오류 신고 / 기능 요청)
- [x] e2e를 저장소로 옮기기: `web/e2e/*.spec.ts` (@playwright/test 1.63.0, 6개 × 390/1280px), CI `e2e` 잡
- [ ] Cloudflare Pages 연결 → PR마다 프리뷰 URL (사용자 계정 필요 — 이슈 #4, 단계 안내는 `NEXT_SESSION_PROMPT.md`)
- [x] `plan/adr/0001-evaluators.md`, `0002-routing.md`, `0003-house-rules.md`, `0004-testing-strategy.md` 작성

## Phase 1 — 포커 코어 엔진 (2 세션)
- [x] `src/poker/` 구조로 이동 (`core`, `eval`, `variants`, `rules`, `betting`), 기존 21개 테스트 유지
- [x] 시드 RNG, 숏덱, any-5-of-7, n장 오마하 조합
- [x] 평가기: high(+숏덱 옵션), lowA5(8-or-better / 라즈), low27, badugi(+A 하이), describe(한/영)
- [x] `VariantSpec` + 레지스트리 (P0 9종 + P1 6종, HORSE·8-Game), `HouseRules`(limitCap 5)
- [x] `showdown.ts` 일반화 (sides[], 사용 카드, 스플릿, wholePot)
- [x] 오라클 교차검증(`handranker` + 독립 브루트포스, 약 14만 판, 불일치 0 / 의도된 차이 1건) + `fast-check` 속성 18개
- [x] 기존 4개 게임이 새 엔진으로 동작 (e2e 12개 통과, UI 변경 없음)

## Phase 2 — 드릴 프레임워크 + 새 내비게이션 (2 세션)
- [x] `DrillDefinition`, `DrillRunner` 셸 (타이머·점수·리뷰·사운드 통합, 시드 URL `?seed=&players=`)
- [x] 라우트: `/games/[variant]/[drill]/` + `generateStaticParams`, 기존 URL 안내 페이지
- [x] 홈(S1)·종목 페이지(S2)·해설 시트(S10)
- [x] 기록 저장소 `mixgame-v2` + 기존 점수 이전
- [x] 쇼다운 판정 드릴을 프레임워크로 옮김 (플랍 게임 9종, PLO·O8 포함) → 기존 게임 대체, `plo.ts` 래퍼 제거
- [x] 브랜딩 반영 (D1): 이름·manifest·OG·로고 문구

## Phase 3 — 홀덤 팩 (1~2 세션)
- [x] NLHE: 쇼다운(보드 플레이·키커·스플릿 해설, 보드 플레이 15%·키커 30% 출제 비율), ~~베스트 핸드~~(2026-12-05 사용자 결정으로 뺌), 핸드 이름(4지선다, `describe.ts` 이름)
- [x] NL 최소 레이즈 / 불완전 올인 리오픈 드릴 (`NumPad`, TDA 45·49-A, 독립 오라클 대조)
- [x] 숏덱: 쇼다운 (하우스 룰 옵션 — 종목 페이지 칩, 공유 링크 `sd=`)
- [x] 홀덤 테이블 레이아웃 (2장 홀카드, 최대 9명, 5명 이상 3열)

## Phase 4 — 오마하 팩 (1~2 세션)
- [x] PLO5/PLO6/빅O 쇼다운 (Phase 2 쇼다운 드릴이 이미 지원, 390px 확인)
- [x] O8·빅O 하이로 분배 + 쿼터링 (`poker/betting/payout.ts`, 쇼다운 해설의 "분배", 하이로 리뷰 타일 반쪽별 표시)
- [x] 팟 리밋 POT! 드릴을 프레임워크로 이전, 리레이즈(자기 베팅 제외)·숏스택 올인 시나리오, 딜러 시점 테이블에서 액션 재생
- [x] 계산기를 도구 메뉴(`/tools/pot-calculator/`)로 이동하고 리레이즈 계산 지원 ("내가 이미 낸 금액")
- [x] (사용자 요청) NL 최소 레이즈도 테이블에서 베팅 재생, 포지션 이름(SB…BTN)

## Phase 5 — 스터드 팩 (2 세션)
- [x] 스터드 테이블(S5): 업/다운 카드, 스트리트 진행 (쇼다운은 다운 2·업 4·다운 1 묶음, 브링인 드릴은 스트리트별 다운 카드 뒷면)
- [x] 세븐 스터드 / Stud8 / 라즈 쇼다운 (홀수 칩: 승리한 5장의 가장 높은 카드)
- [x] 브링인 & 액션 순서 드릴 (무늬 순서, 라즈 반대, 동점 처리, 폴드 좌석)
- [x] 리밋 베팅 크기 드릴 (브링인·컴플리트·스몰/빅 벳·캡 5벳). 홀덤·오마하·드로우 리밋도 함께 지원
- [x] 스터드 카드 부족 처리 상황 퀴즈 (스텁+번 카드 / 커뮤니티 카드)

## Phase 6 — 드로우 팩 (1~2 세션)
- [x] 드로우 테이블(S6): 좌석별 5장(배두기 4장), 드로우 횟수 머리말, 회차별 교체 장수 배지(0장 = 팻). 쇼다운 딜은 실제로 드로우를 진행해 만든 최종 핸드
- [x] 2-7 트리플/싱글, 배두기 쇼다운 (빈 보드 숨김, 홀수 칩은 버튼 왼쪽, 해설에 승부 근거·A 하이·스트레이트/플러시 불리·배두기 빠지는 카드)
- [x] 로우 비교 스피드 드릴 (A-5 8 이하 / 라즈 / 2-7 / 배두기, 동점·"둘 다 로우 없음" 선택지, 오마하·스터드는 로우 5장만 표시)
- [x] 트리플 드로우 리밋 베팅 크기 (Phase 5 리밋 드릴에서 함께 구현)

## Phase 7 — 딜러 툴킷 + 믹스 (2 세션)
- [x] 사이드팟 드릴 + 사이드팟 계산기(S8)
- [x] 팟 분배 드릴: 스플릿, 쿼터, 홀수 칩 (06-house-rules 기준)
- [x] 쇼다운 공개 순서 드릴
- [x] 오늘의 믹스 (날짜 시드, HORSE / 8-Game 로테이션)
- [x] 기록 화면(S12), 약점 분석

## Phase 8 — 품질·출시 (1 세션)
- [x] PWA 오프라인(서비스 워커), 성능 점검
- [x] 접근성 리뷰, 디자인 크리틱, 보안 리뷰
- [x] 종목별 규칙 페이지 SEO(메타·OG), 분석 이벤트(GoatCounter)
- [x] 출시 노트, 버전 3.0.0
- [ ] (이후) 로그인·결제 재검토, Flutter 코드 정리(D7)

## Phase 9 — 사용성 다듬기 3.1 (1 세션)
- [x] 비슷한 종목 6묶음으로 통합(`src/lib/groups.ts`), 종목 페이지 묶음 전환, 사이드팟 연습은 공통 하나
- [x] 게임 흐름: 오답 시 시계 정지·해설 바로 보기, 재생 중 시계 정지, 쇼다운 승자 확인 버튼(스플릿 힌트 제거), 연속 정답, 문제별 결과
- [x] 플레이 테스트 지적 수정(카드 부족 인원, 직전 액션 표시, 읽는 순서, 2-7 A 하이, 브링인 근거, 칩 가림, 키패드 가림)
- [x] 문구 검토(AI 티 제거, 좌석 "n번", 조사, 용어 통일), 보드 리딩 가이드 조합 수
- [x] 공개 순서에 "모두 공개"(올인, TDA 16)·이전 라운드 공격자 함정, 홀덤 핸드 이름 족보 분포·한 끗 차이 오답
- [x] 버전 3.1.0, 출시 노트 `RELEASE_NOTES_3.1.0.md`

## GitHub 이슈 목록 (Phase 0에서 일괄 등록)

| 마일스톤 | 이슈 제목 | 라벨 |
|---|---|---|
| Phase 0 | PR 템플릿·이슈 템플릿 추가 | docs |
| Phase 0 | e2e를 Playwright Test로 저장소에 추가하고 CI에서 실행 | test |
| Phase 0 | Cloudflare Pages 프리뷰 배포 연결 | infra |
| Phase 1 | poker/core 구조 이전 + 시드 RNG | feat |
| Phase 1 | A-5 / 2-7 / 배두기 / 숏덱 평가기 | feat, variant:* |
| Phase 1 | VariantSpec 레지스트리 (P0 9종) | feat |
| Phase 1 | 평가기 오라클 교차검증 + 속성 테스트 | test |
| Phase 2 | DrillRunner 셸 + 드릴 인터페이스 | feat |
| Phase 2 | games/[variant]/[drill] 라우팅 + 기존 URL 안내 | feat |
| Phase 2 | 홈·종목 페이지·해설 시트 디자인/구현 | design |
| Phase 2 | 기록 저장소 v2 + 마이그레이션 | feat |
| Phase 3 | NLHE·숏덱 쇼다운/핸드 이름 | variant:holdem |
| Phase 3 | NL 최소 레이즈 드릴 | feat |
| Phase 4 | PLO5/6·빅O·쿼터링 | variant:omaha |
| Phase 4 | POT! 리레이즈 시나리오 + 계산기 개선 | feat |
| Phase 5 | 스터드 테이블 + 쇼다운 3종 | variant:stud |
| Phase 5 | 브링인·액션 순서 드릴 | variant:stud |
| Phase 5 | 리밋 베팅 크기 드릴 | feat |
| Phase 6 | 드로우 테이블 + 2-7/배두기 쇼다운 | variant:draw |
| Phase 6 | 로우 비교 스피드 드릴 | feat |
| Phase 7 | 사이드팟 드릴 + 계산기 | feat |
| Phase 7 | 팟 분배·홀수 칩 드릴 | feat |
| Phase 7 | 오늘의 믹스 + 기록 화면 | feat |
| Phase 8 | PWA 오프라인 / 접근성 / 출시 | quality |

## 진행 기록

| 날짜 | 세션 내용 | 결과 |
|---|---|---|
| 2026-12-05 | 기획 문서 작성 (이 폴더) | `plan/` 커밋 |
| 2026-12-05 | 결정 D1~D7 확정, APT 룰 반영(06-house-rules), 다음 세션 프롬프트 작성 | `plan/` 커밋 |
| 2026-12-05 | Phase 0(PR #1, 라벨·마일스톤·이슈 #2~#25, 템플릿, e2e+CI, ADR 0001~0004) + Phase 1 엔진(`src/poker`, 평가기 5종, 레지스트리, showdown, 오라클·속성 테스트) | 테스트 Vitest 141개 + e2e 12개 통과. 남은 것: Cloudflare 연결(사용자), PR 머지(사용자) |
| 2026-12-05 | PR #1 머지, 숏덱 순위 본문 기준 확정(사용자). Phase 2: 드릴 프레임워크(`src/drills`), `DrillRunner`, `/games/[variant]/[drill]` 24개 정적 경로, 홈·종목 페이지·해설 시트, `mixgame-v2` 저장소 + 이전, 브랜딩 | Vitest 165개 + e2e 18개 통과. 리뷰 지적 1건(하이로 리뷰 타일 색)은 Phase 4로 |
| 2026-12-05 | Phase 2 PR #26 머지. Phase 3(홀덤 팩): 쇼다운 해설 보강(`poker/showdownNotes.ts`) + 출제 비율, 베스트 핸드·핸드 이름·NL 최소 레이즈 드릴, `NumPad`·`CardPicker`, 숏덱 하우스 룰 옵션, 9인 테이블. TDA 원문(규칙 45·49) 대조 | Vitest 217개(오라클 ×5 포함) + e2e 32개 통과. 남은 것: 하이로 리뷰 타일(Phase 4), 하우스 룰별 기록 분리 여부(사용자 결정) |
| 2026-12-05 | 사용자 요청: 베스트 핸드 드릴 제거, 최소 레이즈를 테이블에서 보기, 계산기를 연습과 분리. Phase 4(오마하 팩): 공용 `BetTable`·`SceneTable`(액션 재생), POT! 드릴(`src/drills/potLimit`, `potRaiseTo`), 계산기 리레이즈, `payout.ts`(하이로·쿼터·홀수 칩), 하이로 리뷰 타일 반쪽별 표시. 헤즈업 포스트플랍 액션 순서 버그 수정 | Vitest 241개(오라클 ×5) + e2e 36개 통과. 같은 PR #28에 합침 |
| 2026-12-05 | Phase 5(스터드 팩): 스터드 쇼다운 3종(`poker/stud.ts`, 스터드 홀수 칩), 브링인·액션 순서 드릴(보이는 패 판정, 무늬 동점, 라즈 반대), 리밋 베팅 크기 드릴(홀덤·오마하·스터드·드로우, 캡 5벳), 카드 부족 퀴즈. APT 스터드·라즈·스터드 하이로 원문 재대조 | Vitest 268개(오라클 ×5) + e2e 44개 통과. 같은 PR #28에 합침 |
| 2026-12-06 | Phase 6(드로우 팩): 드로우 테이블(S6, 회차별 교체 장수 배지), 2-7 TD/SD·배두기 쇼다운(`drills/showdown/drawDeal.ts`, `poker/lowNotes.ts` 승부 근거), 로우 비교 스피드 드릴(`drills/lowCompare`, 출제 초점 12종, 오라클 교차검증). APT 2-7·배두기 순위 예시 재대조(배두기 원문 오기 2건, ADR-0003) | Vitest 286개(오라클 ×5) + e2e 56개 통과. 배드듀시·배드에이시 분배는 종목 추가 때 |
| 2026-12-06 | Phase 7 일부: 쇼다운 공개 순서 드릴(전 종목, 마지막 공격자 / 버튼 왼쪽 / 스터드 보이는 4장·무늬 동점, 라즈 해석은 ADR-0003), 오늘의 믹스 `/daily/`(날짜 시드 8-Game·HORSE 로테이션, 종목마다 3문제, 0.8초 전환 카드, 종목별 소계, 날짜별 최고 기록, 홈 S1 카드), 기록 화면 `/stats/`(종목×드릴 히트맵, 약점 드릴·문제 유형, 최근 플레이), 결과 화면 약점 요약(S9). 저장소 `mixgame-v2`에 선택 필드 `tags`·`daily` 추가(이전 데이터 그대로 읽힘) | Vitest 302개 + e2e 56개 통과 |
| 2026-12-06 | Phase 7 일부(이슈 #22, #23): 사이드팟 엔진(`poker/betting/sidePots.ts`, 죽은 돈·콜되지 않은 벳 반환), 사이드팟 드릴(S8 `PotRow`, 부분 점수), 사이드팟 계산기(`/tools/side-pot-calculator/`), 팟 분배 드릴(버튼·스터드 홀수 칩, 하이로·쿼터, `splitSides`, 배드듀시·배드에이시 `oddChipSideFor`). APT 홀수 칩 원문 재대조 | 전 종목에 두 드릴 추가. 남은 것: 배드에이시 홀수 칩 해석 확인(사용자) |
| 2026-12-06 | Phase 8(품질·출시, 이슈 #25): 오프라인 PWA(`public/sw.js` + 빌드 후 `scripts/build-sw.mjs`가 out/ 전체 목록·해시 버전 주입, 페이지 stale-while-revalidate, 이전 캐시 정리), `_headers`(CSP 등). 접근성·디자인 리뷰(390/1280 스크린샷): 사이드팟 드릴 키패드 가림 수정, 기록 히트맵 짧은 열 이름, 44px 터치 대상, 작은 글자 대비, 공통 초점 테두리. 보안 리뷰: 저장 데이터 검증(`sanitizePersisted`), URL 파라미터·외부 링크·innerHTML 점검(문제 없음). SEO: `NEXT_PUBLIC_SITE_URL` 한 곳, 종목·드릴 메타·OG·canonical, sitemap·robots. GoatCounter는 `NEXT_PUBLIC_GOATCOUNTER` 설정 시만(드릴·데일리 시작/완료 이벤트). 성능: 첫 화면 JS·CSS gzip 약 210KB(React·Next 런타임이 대부분, noModule 폴리필 제외), 앱 전체 JS 20개 파일 합계 약 290KB gzip(드릴 화면은 추가 2개 청크), 카드 52장 약 210KB gzip은 유휴 시간에 낮은 우선순위로 미리 받기로 변경, 글꼴 3MB는 서비스 워커가 선택 캐시. 버전 3.0.0, 출시 노트 `RELEASE_NOTES_3.0.0.md` | Vitest 392개 + e2e 88개 통과. 남은 것: 사이트 주소·GoatCounter 코드 설정(사용자), 로그인·결제·Flutter 정리(이후) |
| 2026-12-06 | Phase 9(3.1 사용성): 에이전트 플레이 테스트(약 60문제 수기 검산, 판정 오류 0)·문구 검토·디자인 크리틱을 반영. 홈 6묶음, 종목 전환, 사이드팟 공통화(종목별 사이드팟 경로 제거), 오답 대기·재생 중 시계 정지·확인 버튼·연속 정답·문제별 결과, 표시 오류 수정, 문구 전면 정리, 드릴 → "연습" | Vitest 406개 + e2e 94개 통과. 이전 종목별 사이드팟 기록은 불러올 때 공통 사이드팟 기록으로 합침(`mergeSidePots`) |
| 2026-12-06 | 3.1 추가(사용자 요청): 쇼다운 공개 순서 "모두 공개"(올인, TDA 16)·이전 라운드 공격자 함정(약점 태그 `allIn`·`earlierBet`), 홀덤·숏덱 핸드 이름 족보 가중 출제(`CATEGORY_WEIGHTS`)·같은 족보 오답 우선 | Vitest 409개(ORACLE_SCALE=5 해당 드릴 통과) + e2e 96개 통과 |
