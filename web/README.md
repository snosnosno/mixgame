# 딜러 마스터 — 웹 앱

Next.js 16 정적 export 앱입니다. 서버 없이 `out/` 폴더를 어디서든 호스팅할 수 있습니다. 제품·규칙 문서는 [../plan/](../plan/README.md)에 있습니다.

## 화면과 경로

| 경로 | 내용 |
|---|---|
| `/` | 홈: 오늘의 믹스 카드, 게임 6묶음(홀덤·오마하·오마하 하이로·스터드·2-7·바두기, `src/lib/groups.ts`), 공통(사이드팟 연습·계산기) |
| `/games/[variant]/` | 종목 페이지: 같은 묶음 종목 전환, 연습 목록과 내 기록, 규칙 요약·하우스 룰 (18개) |
| `/games/[variant]/[drill]/` | 드릴 (60초, 틀리면 시계가 멈추고 해설을 바로 볼 수 있음, 문제별 결과·리뷰). 사이드팟은 종목과 무관해 `/games/nlhe/sidePot/` 하나. `?seed=abc&players=4`로 같은 문제 재현, 숏덱은 `&sd=10` |
| `/daily/` | 오늘의 믹스 (`?mix=horse`) |
| `/dealing/` | 홀덤 딜링: 3D 테이블에서 한 핸드를 직접 진행, 칩 카운트 연습 |
| `/stats/` | 기록: 종목 × 드릴 히트맵, 약점, 최근 플레이 |
| `/tools/pot-calculator/`, `/tools/side-pot-calculator/` | 계산기 |
| `/board-reading/`, `/hi-low/`, `/pot-limit/`, `/calculator/` | 이전 주소. `public/_redirects`가 새 주소로 보냄 |

## 구조

```
src/
  app/            라우트(page.tsx), sitemap.ts, robots.ts
  poker/          순수 TS 포커 엔진: core, eval(하이·A-5·2-7·바두기·숏덱), variants, rules, betting, showdown
  drills/         드릴 로직(문제 생성·채점·해설, 시드 RNG) + registry
  dealing/        홀덤 딜링 한 핸드의 순수 로직(대본, 순서 판정, 칩 끊기)
  components/     DrillRunner 셸, 3D 딜링(dealing/, Three.js), 드릴별 화면(drills/), 테이블·카드·키패드
  stats/          기록 화면 계산
  stores/         zustand 설정·기록(mixgame-v2), 이전 키 마이그레이션, 저장 데이터 검증
  i18n/           한/영 문구
  lib/            seo(사이트 URL·메타데이터), analytics(GoatCounter), pwa/precache, ruleLines
public/           카드 SVG, 글꼴, 아이콘, manifest, sw.js(서비스 워커 템플릿), _headers
scripts/          build-sw.mjs: 빌드 후 out/sw.js에 오프라인 목록과 캐시 버전을 기록
e2e/              Playwright 테스트 (out/을 서빙)
```

## 개발

Node.js 22 이상이 필요합니다(빌드 스크립트가 TypeScript 파일을 Node로 바로 실행합니다).

```bash
npm ci
npm run dev        # http://localhost:3000 (서비스 워커는 등록하지 않음)
npm run lint && npm run typecheck && npm test
npm run build      # next build + scripts/build-sw.mjs → out/
npm run e2e        # Playwright, build 뒤에 실행
ORACLE_SCALE=10 npm test   # 평가기 오라클 교차검증 판 수 10배
```

## 빌드 환경 변수

| 변수 | 기본값 | 용도 |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://dealermaster.site` | canonical 링크, 공유 미리보기(OG), `sitemap.xml`, `robots.txt`의 절대 주소. 실제 도메인으로 바꾸세요 |
| `NEXT_PUBLIC_GOATCOUNTER` | `mixgame` | GoatCounter 사이트 코드(`mixgame` → `https://mixgame.goatcounter.com`). `off` 또는 빈 값이면 분석 스크립트를 넣지 않습니다 |

### 분석 (GoatCounter, 선택)

쿠키와 개인 정보를 쓰지 않는 [GoatCounter](https://www.goatcounter.com/)를 씁니다. 기본으로 켜져 있고(`mixgame`), `NEXT_PUBLIC_GOATCOUNTER=off`로 끌 수 있습니다. 켜져 있으면:

- 페이지 조회: 첫 로드는 `count.js`가, 이후 화면 이동은 `components/Analytics.tsx`가 셉니다.
- 이벤트: `drill-start/<종목>/<드릴>`, `drill-finish/<종목>/<드릴>`, `daily-start/<로테이션>`, `daily-finish/<로테이션>` (`src/lib/analytics.ts`의 `track()`).

CSP(`public/_headers`)는 `gc.zgo.at`와 `*.goatcounter.com`만 허용합니다.

## 오프라인 (PWA)

- `npm run build`가 끝나면 `scripts/build-sw.mjs`가 `out/`의 파일 목록과 내용 해시로 `out/sw.js`의 `PRECACHE` 줄을 채웁니다. 캐시 이름은 `dm-<해시 12자>`라서 배포마다 바뀌고, 새 서비스 워커가 활성화되면 이전 캐시를 지웁니다.
- 필수(core): 모든 HTML, RSC 페이로드(`*.txt`), JS·CSS, 카드 SVG, 아이콘·manifest. 선택(extra, 실패해도 설치 계속): Pretendard 글꼴 조각, 512px 아이콘.
- 페이지는 stale-while-revalidate(캐시로 즉시 열고 백그라운드 갱신), 나머지는 cache-first.
- 서비스 워커는 프로덕션 빌드에서만 등록합니다. e2e는 기본으로 막고(`serviceWorkers: "block"`), `e2e/offline.spec.ts`만 허용합니다.

## 배포 (Cloudflare Pages)

Cloudflare 대시보드 → Workers & Pages → Create → Pages → Connect to Git에서 이 저장소를 선택하고:

| 항목 | 값 |
|---|---|
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `out` |
| 환경 변수 | `NODE_VERSION=22`, `NEXT_PUBLIC_SITE_URL=https://<도메인>` (설정하지 않으면 `https://dealermaster.site`), (선택) `NEXT_PUBLIC_GOATCOUNTER` |

`public/_headers`(CSP, `sw.js` no-cache, `_next/static` 장기 캐시)는 Cloudflare Pages와 Netlify가 그대로 읽습니다. 다른 정적 호스팅에 올릴 때는 같은 헤더를 직접 설정하세요. 사이트가 도메인 루트(`/`)에서 서비스된다고 가정합니다.

## 디자인 시스템

- **테마**: "카드룸" — 짙은 에메랄드 펠트 + 브라스/골드 포인트 + 아이보리 카드. 토큰은 `src/app/globals.css`의 `@theme`, 재사용 클래스는 `@utility`.
- **접근성**: 대비 WCAG AA, 터치 대상 44px, 골드 `:focus-visible` 테두리, 카드 `aria-label`, `prefers-reduced-motion` 존중(plan/03-design.md §6).
- **폰트**: Pretendard Variable(OFL) 다이내믹 서브셋을 `public/fonts/pretendard/`에 셀프호스팅.
- **카드**: Adrian Kennard의 4색·큰 인덱스 SVG 덱(CC0), `PlayingCard`로만 렌더. 드릴 진입 후 유휴 시간에 52장을 낮은 우선순위로 미리 받습니다.
- **에셋**: `public/logo.svg`, `public/icons/*`(PWA·애플 터치), `public/favicon.png`, `public/og.jpg`(공유 미리보기 1200×630).
