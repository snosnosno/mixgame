# ADR-0008: 회원 로그인 (Supabase Auth, 이메일+비밀번호), 구매할 때만 필수

**Status:** Accepted (2026-12-17)
**Date:** 2026-12-17
**Deciders:** 프로젝트 오너(snosnosno), Claude (설계)
**고치는 것:** ADR-0005의 "회원가입 없음, 익명 계정 + 복구 코드". 원장·주문·결제·환불 구조(0005, 0006, 0007)와
크레딧 서버(Cloudflare Worker + D1)는 그대로 쓴다.

## Context
사용자 결정(2026-12-17):
- 로그인은 **Supabase Auth**에 맡긴다. 방식은 **이메일 + 비밀번호** (아이디 없음).
- **구매할 때만 필수**. 게임·무료 크레딧·광고 보상은 지금처럼 가입 없이 쓴다.
- Supabase 프로젝트는 기존 `dealermaster`(서울 `ap-northeast-2`, 무료 플랜)를 복구해 쓴다. 출시할 때 Pro로 올린다.
- 처음 검토한 "직접 구현안"(아이디·PBKDF2·세션 테이블)은 버린다. 비교는 이 문서 끝.

## 목표 / 비목표 / 반목표
- **목표**
  - 결제 전에 이메일+비밀번호로 가입하거나 로그인해야 한다.
  - 가입은 **지금 쓰던 익명 크레딧 계정에 Supabase 사용자를 연결하는 것**이다. 가입 전에 모은 크레딧이 남는다.
  - 다른 기기에서 로그인하면 같은 크레딧·구매 내역을 본다. 비밀번호 재설정은 Supabase 메일로 한다.
- **비목표**: 소셜 로그인, 크레딧 DB를 Supabase로 옮기는 것, 회원 탈퇴 셀프 화면(운영자 페이지에서 삭제). → 2027-01-01부터 직접 탈퇴한다(ADR-0012).
- **반목표** (동작해도 실패인 것)
  - 회원이 된 계정에 예전 복구 코드(익명 토큰)가 계속 통하는 것 (비밀번호를 우회하는 뒷문)
  - 서버가 Supabase 토큰을 **서명 검증 없이** 믿는 것, 또는 service_role 키를 앱에 넣는 것
  - 다른 기기 로그인 때 그 기기의 익명 크레딧을 회원 계정에 합치는 것 (환영 보너스 모으기 통로)
  - 게임을 하려고 가입해야 하는 것

## 설계

### 1. 토큰 두 종류
- **비회원**: 지금처럼 익명 토큰(`accounts.token_hash`).
- **회원**: 모든 API 호출에 **Supabase 액세스 토큰(JWT)** 을 쓴다. 서버는 JWT를 Supabase 공개키(JWKS,
  `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`, 캐시)로 Web Crypto 서명 검증하고 `iss`·`aud`·`exp`를 확인한 뒤
  `sub`(사용자 ID)로 `members`에서 크레딧 계정을 찾는다.
- 그래서 로그아웃·비밀번호 재설정·세션 끊기는 Supabase가 처리한다(액세스 토큰은 최대 1시간 뒤 만료). 서버에 세션 테이블이 없다.
- 프로젝트가 대칭키(HS256, 레거시 JWT secret)를 쓰고 있으면 대시보드에서 비대칭 서명키로 바꾼다(구현 첫 단계에서 확인).

### 2. DB (D1, migrations/0003_members.sql)
```sql
CREATE TABLE members (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id),
  user_id TEXT NOT NULL UNIQUE,   -- Supabase auth.users.id
  email TEXT NOT NULL,            -- 연결 시점의 이메일 (운영자 검색용)
  agreed_at TEXT NOT NULL,        -- 약관·개인정보·만 14세 동의 시각
  linked_at TEXT NOT NULL
);
CREATE INDEX members_email ON members(email);
```

### 3. API
| 경로 | 동작 |
|---|---|
| `POST /v1/auth/link` (익명 토큰 + `X-Supabase-Token` 헤더. 동의는 토큰의 `user_metadata.agreed_at`으로 확인) | JWT 검증 → 그 사용자가 아직 연결 전이면 **지금 익명 계정에 연결**하고 `accounts.token_hash`를 `member:<id>`로 바꿔 익명 토큰을 무효로 만든다(한 배치). 이미 다른 계정에 연결돼 있으면 그 계정을 쓴다(이 기기의 익명 크레딧은 합치지 않음). 응답: `{accountId, linked: "new" | "existing"}` |
| `GET /v1/state` | 회원이면 응답에 `member: {email}` |
| `POST /v1/orders` | 토큰이 **검증된 회원 JWT**가 아니면 `403 loginRequired` |
| 나머지 | 지금과 같다. 토큰이 JWT면 회원 계정, 아니면 익명 계정 |

- 연결은 IP당 `LIMIT_ACCOUNTS`를 같이 쓴다.
- 운영자: `/v1/admin/account`에 이메일 검색 추가, 계정 화면에 연결 이메일 표시. 삭제하면 `members` 행도 지운다
  (Supabase 사용자 삭제는 운영자가 Supabase 대시보드에서 한다).

### 4. 앱
- `@supabase/supabase-js` 추가. 키는 **publishable 키**만 (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
- `stores/credits.ts`: Supabase 세션이 있으면 API에 그 액세스 토큰을, 없으면 익명 토큰을 쓴다. 로그인 직후 `/v1/auth/link` → `refresh()`.
  로그아웃하면 Supabase 로그아웃 후 새 익명 계정을 만든다.
- 상점(`Store.tsx`): 구매 버튼에서 비회원이면 **가입/로그인 창**(이메일, 비밀번호, 동의 체크 1개)을 먼저 띄운다.
  위쪽에 "로그인: 이메일 / 로그아웃". 다른 기기 로그인 안내: "이 기기에서 가입 없이 모은 크레딧은 옮겨지지 않습니다".
- 복구 코드는 비회원에게만 보인다.
- 새 페이지 `/account/reset/`: Supabase 재설정 링크가 돌아오는 곳. 새 비밀번호 입력. 광고 없음, `no-referrer`.
- `_headers` CSP의 `connect-src`에 `https://<ref>.supabase.co` 추가.
- 모든 문구는 `i18n/messages.ts`에 한/영.

### 5. Supabase 설정 (대시보드, 사용자)
- Authentication → URL Configuration: Site URL `https://dealermaster.site`, Redirect URL `https://dealermaster.site/account/reset/`.
- 이메일 확인(Confirm email) **켬**: 남의 이메일로 가입하는 것을 막는다.
- **Custom SMTP** 연결: 기본 메일은 체험용이라 시간당 한도가 있다. 보내는 주소 `no-reply@dealermaster.site`.
- 메일 템플릿을 한국어로.
- 출시 때 Pro로 올린다. 무료 플랜이 정지되면 **로그인과 구매만** 멈추고, 비회원 게임은 계속된다.

### 6. 약관·개인정보처리방침
- "회원가입이 없다" 문장을 "구매할 때만 이메일로 가입한다"로 고친다.
- 수집 항목: 이메일, 비밀번호(Supabase가 복원할 수 없는 해시로 보관), 로그인 기록. 목적: 로그인, 구매자 확인, 비밀번호 재설정.
- 위탁처에 **Supabase, Inc.** (데이터 저장 위치: 서울 리전) 추가.

### 7. 테스트
- 서버 `index.test.ts` (테스트용 키쌍으로 JWT를 직접 서명):
  연결(크레딧 유지, 익명 토큰 무효), 이미 연결된 사용자의 다른 기기 로그인(합치지 않음), 서명·만료·iss/aud가 틀린 JWT 거절,
  비회원 주문 403, 회원 주문 성공, 운영자 이메일 검색·삭제.
- 앱 e2e: 비회원 구매 → 로그인 창이 뜨는지 (Supabase·토스 호출은 가로챈다).

## 배포 순서
Supabase 복구·설정(§5) → D1 생성 → 마이그레이션 0001~0003 → 비밀값(`TOSS_SECRET_KEY`, `ADMIN_TOKEN`) + `SUPABASE_URL` →
Worker 배포 → 앱을 `NEXT_PUBLIC_CREDITS_API`, `NEXT_PUBLIC_TOSS_CLIENT_KEY`, Supabase 값으로 빌드·배포.

## 직접 구현안과 비교 (기각 이유)
- 직접 구현: 업체 하나, 비용 0~$5, 아이디 로그인 가능. 대신 비밀번호 해시·세션·재설정·횟수 제한을 직접 만들고 지켜야 한다.
- Supabase: 보안 핵심을 검증된 서비스에 맡긴다. 대신 업체가 하나 늘고(위탁처·장애 지점), 실서비스에는 Pro와 Custom SMTP가 필요하다.
- 사용자가 Supabase를 골랐다(2026-12-17).

## Consequences
- (+) 비밀번호 저장·재설정·세션 관리를 직접 만들지 않는다. 결제한 사용자는 이메일로 언제든 되찾는다.
- (−) 개인정보(이메일)를 받기 시작한다. 방침을 고치고 위탁처가 늘어난다.
- (−) Supabase 무료 플랜 정지 위험(출시 전 Pro), Custom SMTP 설정이 사용자 몫으로 생긴다.

## 보안 검토 반영 (2026-12-17)
- 앱의 Supabase 클라이언트는 PKCE(`flowType: "pkce"`)를 쓴다. 남이 만든 `#access_token=` 링크로 세션을 심을 수 없다.
- 확인 메일 링크로 돌아와 로그인된 상태라도 자동으로 연결하지 않는다. "이 기기의 크레딧을 이 계정에 연결할까요?" 확인 후에만 `/v1/auth/link`를 부른다.
- Supabase는 이메일 확인을 강제한다(`mailer_autoconfirm: false`). 확인하지 않은 이메일로는 토큰이 나오지 않으므로 운영자 이메일 조회를 믿을 수 있다. 이 설정을 끄지 말 것.
- 서버의 JWKS 조회는 3초 타임아웃, 실패 시 1분 동안 다시 시도하지 않고 이전 키를 쓴다.
- 남은 한계: 운영자가 계정을 지워도 같은 Supabase 사용자가 다시 로그인하면 새 익명 계정으로 연결된다(옛 크레딧에는 접근 불가). 완전히 막으려면 Supabase 대시보드에서 사용자도 지운다. 로그아웃 뒤에도 액세스 토큰은 만료(기본 1시간)까지 유효하다.
