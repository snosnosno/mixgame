# ADR-0002: 라우팅은 `games/[variant]/[drill]` + `generateStaticParams`

**Status:** Accepted
**Date:** 2026-12-05
**Deciders:** 프로젝트 오너(snosnosno), Claude (구현)

## Context

화면은 "종목 × 드릴" 조합입니다(P0만 9종목 × 최대 10드릴). 앱은 Next.js 16 `output: "export"` 정적 사이트이고 Cloudflare Pages에 올립니다([01-product.md](../01-product.md) D5). 정적 export에서는 서버 기능이 없고, 동적 라우트는 빌드 때 모든 경로를 알아야 합니다(`web/node_modules/next/dist/docs/app/guides/static-exports.md`의 Unsupported Features: `generateStaticParams` 없는 동적 라우트, `dynamicParams: true` 불가).

기존 URL(`/board-reading/`, `/hi-low/`, `/pot-limit/`, `/calculator/`)은 이미 공유·북마크되어 있어 깨지면 안 됩니다.

## Decision

- `app/games/[variant]/page.tsx`, `app/games/[variant]/[drill]/page.tsx` 동적 세그먼트를 쓰고, **`generateStaticParams()`는 VariantSpec 레지스트리에서 만든다**(종목의 `drills` 목록 = 생성할 경로). `export const dynamicParams = false`.
- 드릴 실행 상태(시드, 인원 등)는 **쿼리 문자열**(`?seed=...&players=...`)로 두고 클라이언트에서 읽습니다. 경로 수를 늘리지 않습니다.
- 기존 4개 URL은 정적 페이지로 남겨 새 경로로 안내(클라이언트 `router.replace` + 링크)합니다. 정적 호스트에서 서버 리다이렉트를 쓰지 않아도 됩니다. Cloudflare `_redirects`는 선택 사항으로 추가할 수 있습니다.

## Options Considered

### Option A: 동적 세그먼트 + generateStaticParams (선택)
| Dimension | Assessment |
|-----------|------------|
| Complexity | Low — 페이지 파일 2개 |
| Cost | 빌드 시간: 경로 약 60~90개, 문제 없음 |
| Scalability | 레지스트리에 종목·드릴을 추가하면 경로가 자동 생성 |
| Team familiarity | Next 문서의 정적 export 가이드 그대로 |

**Pros:** 레지스트리가 단일 기준, 공유 가능한 URL, 페이지별 코드 분할.
**Cons:** 레지스트리와 드릴 구현이 어긋나면 빌드는 되지만 빈 화면 → 테스트로 "레지스트리의 모든 (variant, drill)에 드릴 정의가 있다"를 검증.

### Option B: 종목마다 정적 폴더(`app/plo/showdown/page.tsx` …)
**Pros:** 단순. **Cons:** 파일 수십 개, 중복, 종목 추가 때마다 손으로 추가.

### Option C: 단일 페이지 + 쿼리(`/play?variant=plo&drill=showdown`)
**Pros:** 경로 1개. **Cons:** 페이지별 메타·OG·SEO 불가(Phase 8 규칙 페이지 SEO와 충돌), 코드 분할 약함.

## Trade-off Analysis

B는 단순하지만 레지스트리 중복이 생기고, C는 SEO·공유 링크 품질을 잃습니다. A는 정적 export 제약 안에서 레지스트리를 단일 기준으로 유지합니다.

## Consequences

- 쉬워지는 것: 종목·드릴 추가, 종목별 메타데이터.
- 어려워지는 것: 서버 리다이렉트 불가 → 기존 URL은 안내 페이지로 유지.
- 다시 볼 것: 경로가 수백 개를 넘거나 다국어 경로(`/en/...`)가 필요해지면 재검토.

## Action Items
1. [x] Phase 2: 동적 라우트 + `generateStaticParams` + `dynamicParams = false` (드릴 경로는 자식이 두 세그먼트를 모두 반환: 드릴이 없는 종목에 빈 배열이 생기면 export 빌드가 실패하기 때문)
2. [x] Phase 2: 기존 URL 안내 페이지, e2e로 확인
3. [x] Phase 2: 레지스트리-드릴 일치 테스트 (`src/drills/registry.test.ts`)
