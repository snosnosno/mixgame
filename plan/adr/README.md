# ADR (Architecture Decision Records)

| # | 제목 | 상태 |
|---|---|---|
| [0001](0001-evaluators.md) | 핸드 평가기: 자체 구현 + 오라클 교차검증 | Accepted |
| [0002](0002-routing.md) | 라우팅: `games/[variant]/[drill]` + 정적 생성 | Accepted |
| [0003](0003-house-rules.md) | 하우스 룰: APT 1순위 + TDA/Robert's, `HouseRules` 객체 주입 | Accepted |
| [0004](0004-testing-strategy.md) | 포커 코어 테스트 전략 | Accepted |
| [0005](0005-credits-server.md) | 크레딧 원장과 결제 서버: 공유 TS 원장 + Cloudflare Worker·D1 + 토스페이먼츠 | Accepted |
| [0006](0006-full-paid-operations.md) | 전 종목 크레딧화와 운영 장치: 환불 순서, 토스 동기화, 횟수 제한, 운영자 화면 | 부분 대체 (§1 → 0007) |
| [0007](0007-per-play-credits.md) | 판당 크레딧, 광고 제거, 30일 이용권 | Accepted |
| [0008](0008-member-login.md) | 회원 로그인 (Supabase Auth, 이메일+비밀번호), 구매할 때만 필수 | Accepted |
| [0009](0009-payapp.md) | 페이앱 결제(2026-12-27부터 페이앱만): 통보로만 충전, 답 없는 환불은 운영자가 확인 | 대체됨 (→ 0011) |
| [0010](0010-welcome-on-signup.md) | 환영 30크레딧은 첫 방문이 아니라 가입할 때 | Accepted |
| [0011](0011-portone.md) | 결제를 포트원(이지페이 KICC)으로 옮기고 페이앱을 지움: 조회로만 충전, 테스트 채널은 운영 서버가 거절 | Accepted |
| [0012](0012-launch-safety.md) | 직접 탈퇴, 결제 기록 백업(KV), 오류 알림(GitHub 이슈) | Accepted |
| [0013](0013-company-channels.md) | 회사별 결제 채널, 충전 크레딧 유효기간 1년, 계좌이체는 하지 않음 | Accepted |
| [0014](0014-google-play-app.md) | 구글 플레이 앱: 웹을 그대로 띄우는 앱(TWA), 앱 안에서는 구글 결제만, 기본은 닫힘 | Accepted |

형식: 상태 · 날짜 · 결정자 → 배경 → 결정 → 검토한 대안 → 트레이드오프 → 결과 → 후속 작업.
