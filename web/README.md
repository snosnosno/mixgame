# PL OMAHA 연습 — Next.js 웹 버전

Flutter 앱(`../lib`)을 Next.js + TypeScript로 옮긴 웹 버전입니다. 서버 없이 정적 파일(`out/`)로 빌드되어 어디서든 호스팅할 수 있습니다.

## 게임

| 경로 | 내용 |
|---|---|
| `/board-reading/` | 보드 리딩: 60초 동안 PLO 승자 맞히기 (2~6명) |
| `/hi-low/` | Hi/Low 보드 리딩: 하이·로우 승자 맞히기 |
| `/pot-limit/` | 팟 리밋 계산: 6명이 액션하다 누군가 POT!을 외치면 금액 맞히기 |
| `/calculator/` | 팟 리밋 계산기 (프리플랍/포스트플랍) |

## 기술 구성

- Next.js 16 (App Router, `output: "export"` 정적 빌드), React 19, TypeScript
- Tailwind CSS 4
- Zustand: 언어·소리 설정과 최고 점수를 `localStorage`에 저장
- Vitest: 게임 로직 테스트

```
src/
  app/                 페이지 (라우트별 page.tsx)
  components/          UI (카드, 테이블, 모달 등)
  components/games/    게임 화면 4개
  lib/game/            순수 게임 로직 (UI와 무관, 테스트 대상)
    cards.ts           카드, 덱, 셔플, PLO 조합(홀 2장 + 보드 3장)
    handRank.ts        하이 핸드 판정
    lowHand.ts         8-or-better 로우 판정
    plo.ts             플레이어별 최고 핸드, 승자(스플릿 포함)
    potLimit.ts        팟 리밋 계산식
    potGame.ts         팟 리밋 연습 게임 시뮬레이션
  i18n/                한국어/영어 문구
  stores/settings.ts   설정·최고 점수 저장
```

## 개발

Node.js 20 이상이 필요합니다.

```bash
cd web
npm install
npm run dev        # http://localhost:3000
npm test           # 게임 로직 테스트
npm run lint
npm run build      # out/ 폴더에 정적 사이트 생성
```

## 배포 (Cloudflare Pages 추천)

Cloudflare 대시보드 → Workers & Pages → Create → Pages → Connect to Git에서 이 저장소를 선택하고:

| 항목 | 값 |
|---|---|
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `out` |
| 환경 변수 | `NODE_VERSION` = `22` |

이후 브랜치에 push하면 자동으로 배포됩니다. 상업적 사용(결제)도 무료 플랜에서 허용됩니다.

다른 정적 호스팅(Netlify, GitHub Pages 등)에도 `out/` 폴더를 그대로 올리면 됩니다. 단, 사이트가 도메인 루트(`/`)에서 서비스된다고 가정하고 만들었습니다.

## Flutter 버전과 달라진 점

- **판정 버그 수정**
  - A-2-3-4-5 같은 무늬(5 하이 스트레이트 플러시)를 로열 스트레이트 플러시로 판정하던 문제
  - 동점(스플릿)일 때 첫 번째 플레이어만 정답으로 인정하던 문제 → 공동 승자 모두 정답
  - 보드 리딩 가이드의 "쿼드 보드면 모두 쿼드" 설명 수정 (PLO는 보드 3장만 쓸 수 있음)
- **팟 리밋 게임**: 레이즈가 거부되면 같은 플레이어가 다시 액션하던 문제, 올인 금액 처리 정리
- **추가 기능**: 최고 점수 저장(새로고침해도 유지), 정답률, 라운드 리뷰에서 모든 플레이어의 최고 핸드와 이긴 카드 하이라이트, 4색 덱(무늬 구분), 효과음
- 카드 이미지를 외부 API(deckofcardsapi.com)에서 받지 않고 직접 그림 → 오프라인/느린 네트워크에서도 표시

## 디자인 시스템

- **테마**: "카드룸" — 짙은 에메랄드 펠트(노이즈 그레인) + 브라스/골드 포인트 + 아이보리 카드. 토큰은 `src/app/globals.css`의 `@theme`.
- **폰트**: Pretendard Variable(OFL) 다이내믹 서브셋을 `public/fonts/pretendard/`에 셀프호스팅.
- **카드**: Adrian Kennard의 4색·큰 인덱스 SVG 덱(CC0)을 `public/cards/`에 사용(♠ 검정 · ♥ 빨강 · ♦ 파랑 · ♣ 초록). `PlayingCard`가 겹침·하이라이트·딤·딜 애니메이션을 처리하고, 게임 진입 시 52장을 미리 로드합니다.
- **아이콘**: 이모지 대신 `src/components/Icons.tsx`의 SVG 스트로크 아이콘.
- **버튼**: `btn-primary`(브라스 CTA) · `btn-gold`(골드 아웃라인) · `btn-ghost`.
- **에셋**: `public/logo.svg`, `public/icons/*`(PWA·애플 터치), `public/favicon.png`, `public/og.jpg`(공유 미리보기 1200×630).
- 공유 미리보기 절대 URL을 위해 빌드 시 `NEXT_PUBLIC_SITE_URL=https://your.domain` 을 설정하세요.
