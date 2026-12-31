# 출시 체크리스트 — 사용자가 할 일만

> **2026-12-31: 페이앱은 업종 불가로 끝났습니다.** 결제는 포트원(이지페이 KICC)으로 옮깁니다(`plan/adr/0011-portone.md`, 여는 순서는 `web/server/README.md` "포트원으로 받기"). 아래 3·4단계와 6단계의 페이앱 내용은 기록으로만 남깁니다.

아래는 **계정 가입, 신청, 값 붙여 넣기**처럼 사장님만 할 수 있는 일입니다.
순서대로 하면 됩니다. 각 단계의 신청서에 쓸 문장은 `plan/launch/`에 초안이 있습니다.

| 단계 | 할 일 | 걸리는 시간 | 기다림 |
|---|---|---|---|
| 0 | 문의 연락처 넣기 | 5분 | 없음 |
| 1 | Supabase 설정(로그인) | 20분 | 없음 |
| 2 | 메일 발송(SMTP) 연결 | 20분 | DNS 반영 몇 시간 |
| 3 | 페이앱 심사와 업종 승인 | 30분 | **페이앱 심사 기간** |
| 4 | 페이앱으로 전환(변수 → 서버 → 사이트 → 토스 키 삭제) | 30분 | CI 약 5분씩 |
| 5 | 광고 신청(애드핏 제휴 문의, Ad Manager) | 각 20분 | **심사 수일~수주** |
| 6 | 법률 자문 1회 | 1시간 | 예약 |
| 7 | 실제 결제와 환불 확인 | 10분 | 없음 |

3·5·6은 기다리는 시간이 길어서 먼저 신청해 두어도 됩니다. **2와 3이 끝나기 전에는 4로 가지 않습니다.**

---

## 지금 상태 (2026-12-27에 직접 확인)

- [x] 문의 메일, Supabase 주소·키, 크레딧 서버 주소가 GitHub Variables에 있음
- [x] 크레딧 서버가 응답함(`/v1/health`)
- [x] 토스 테스트 결제로 충전된 계정 0개, 남은 충전 크레딧 0, 이용권 0개(2026-12-24 운영 DB 집계). 회수할 것이 없습니다. 4단계 직전에 한 번 더 셉니다
- [x] 문의 전화가 GitHub Variables에 있고 실사이트 첫 화면에 표시됨
- [x] `NEXT_PUBLIC_PAYMENT_PROVIDER`가 `payapp`이고, 서버에 페이앱 네 값(아이디·KEY·VALUE·결제 KEY)이 있음. 실제 결제와 환불도 됨(2026-12-27 사용자 확인)
- [x] 서버에 `TOSS_SECRET_KEY`가 없음 → 토스 테스트 결제로 무료 충전할 수 없음
- [x] 서버에 `ADMIN_TOKEN`(운영자 화면)과 `GOATCOUNTER_TOKEN`(방문 통계)이 있음
- [x] Resend용 DNS 레코드가 있고, 가입 확인 메일이 옴(2026-12-27 사용자 확인)
- [x] Supabase JWT 서명키가 비대칭(ES256)임
- [ ] **자동 배포는 꺼져 있음**: GitHub Secrets가 없어 `deploy` 작업이 "성공"으로 보여도 배포는 건너뜁니다. main에 합친 뒤 4단계의 명령으로 직접 배포합니다
- [ ] 옛 Flutter 사이트(GitHub Pages): 저장소 Settings → Pages에서 끄기
- 확인하지 못함: 페이앱 심사·업종 승인, Supabase 메일 문구, 크레딧을 일부 쓴 뒤의 부분 환불, 광고, 법률 자문

---

## 0. 문의 연락처 (전자상거래법 표시 의무)

GitHub 저장소 → Settings → Secrets and variables → Actions → **Variables** 탭 → New repository variable

| 이름 | 값 |
|---|---|
| `NEXT_PUBLIC_SUPPORT_EMAIL` | 문의 받을 메일 (이미 넣었다면 그대로) |
| `NEXT_PUBLIC_SUPPORT_PHONE` | 문의 전화 |

## 1. Supabase (회원 로그인) — https://supabase.com/dashboard/project/tmktvtyjmaaafnsmyiya

프로젝트 `dealermaster`는 **켜져 있습니다**(2026-12-20 확인, 서울 리전).

1. **JWT 서명키를 비대칭으로 바꾸기** (ADR-0008이 요구. 서버는 공개키로만 토큰을 확인합니다)
   - Project Settings → **JWT Keys** → "Migrate JWT secret"(또는 "Start using JWT signing keys") → 새 키가 **ECC (P-256)** 이 되도록 만들고 → **Rotate keys**
   - 확인: 브라우저로 `https://tmktvtyjmaaafnsmyiya.supabase.co/auth/v1/.well-known/jwks.json` 을 열어 `"keys": [ { … "alg": "ES256" … } ]` 가 보이면 됩니다. `"keys": []` 이면 아직입니다.
2. **주소 설정**: Authentication → **URL Configuration**
   - Site URL: `https://dealermaster.site`
   - Redirect URLs에 4개 추가:
     ```
     https://dealermaster.site/**
     https://dealer-master.pages.dev/**
     https://review.dealer-master.pages.dev/**
     http://localhost:3000/**
     ```
3. **메일 문구를 한국어로**: Authentication → **Email Templates** → `plan/launch/supabase-email-templates.md`의 제목·본문을 그대로 붙여 넣기 (Confirm signup, Reset password 두 개)
4. **비밀번호 규칙**: Authentication → Providers → Email (또는 Sign In / Providers)
   - Confirm email: **켜기**
   - Minimum password length: `8`
   - (Pro로 올린 뒤) Leaked password protection: 켜기 — Supabase 보안 점검이 지금 이 항목 하나만 경고합니다
5. **GitHub Variables에 넣기** (공개해도 되는 값입니다)

   | 이름 | 값 |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://tmktvtyjmaaafnsmyiya.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_VBS1xhoxtY7vsztKG3sqWg_QDTeZGmK` |

6. 판매 시작 전에 플랜을 **Pro**로 올립니다(무료 플랜은 1주일 쓰지 않으면 멈춥니다). ADR-0008 결정 사항.

## 2. 메일 발송(SMTP) 연결 — 가입 확인·비밀번호 재설정 메일

Supabase 기본 메일은 **프로젝트 팀원 주소로만, 시간당 몇 통만** 보냅니다. 실제 손님에게 가입 확인 메일이 가려면 SMTP가 꼭 필요합니다.

추천: **Resend** (https://resend.com, 무료 월 3,000통·하루 100통)
1. Resend 가입 → Domains → Add domain → `dealermaster.site`
2. 화면에 나오는 DNS 레코드(TXT·MX 몇 개)를 **도메인 DNS를 관리하는 곳**(Cloudflare 또는 가비아)에 그대로 추가 → Verify
3. API Keys → Create (권한 Sending access)
4. Supabase → Project Settings → Authentication → **SMTP Settings** → Enable custom SMTP
   - Sender email `no-reply@dealermaster.site`, Sender name `딜러 마스터`
   - Host `smtp.resend.com`, Port `465`, Username `resend`, Password = 3의 API 키
5. Authentication → Rate Limits → "emails sent per hour"를 `30` 정도로 올립니다.

확인: **팀원이 아닌 이메일**로 실사이트에서 가입해 확인 메일이 오는지 봅니다. 구매는 로그인해야 하므로 메일이 오지 않으면 손님이 살 수 없습니다.

## 3. 페이앱 심사와 업종 승인

1. 판매자 가입 뒤 심사와 업종 승인이 **모두 끝났는지** 페이앱에서 확인합니다.
2. 서비스 설명·판매 상품·환불 규정을 물으면 `plan/launch/payment-application.md`의 문장을 씁니다. 토스 전용 내용(결제창 연동, 심사용 주소, 테스트 결제)은 뺍니다. 페이앱에는 테스트 결제가 없습니다.
3. 판매자 관리 → 설정 → 연동정보에 네 값이 있는지 확인합니다: 판매자 아이디, 연동 KEY, 연동 VALUE, 결제 KEY. **채팅·파일·GitHub에 적지 않고** 4단계에서 터미널에만 붙여 넣습니다.

통보 주소는 주문마다 서버가 보내므로 페이앱에 따로 등록하지 않습니다.

## 4. 페이앱으로 전환

서버만 새 버전인 시간을 줄이려고 PR의 CI 통과를 먼저 확인하고 이어서 진행합니다.

1. **GitHub Variables**: `NEXT_PUBLIC_PAYMENT_PROVIDER` = `payapp`, `NEXT_PUBLIC_SUPPORT_PHONE` = 문의 전화. 변수는 빌드할 때 들어가므로 병합 **전에** 넣습니다.
2. **서버 배포**: PR 브랜치의 `web/` 폴더에서
   ```bash
   npm run server:setup
   ```
   Cloudflare 로그인 → 마이그레이션(`0004_payapp.sql`) → 배포 → 운영자 토큰 생성(**한 번만 보여 줌, 비밀번호 관리자에 저장**) → 6단계에서 `y`를 누르고 페이앱 네 값을 하나씩 붙여 넣기 → 상태 확인.
   비밀값은 **이름**만 확인합니다: `npx wrangler secret list -c server/wrangler.jsonc` → `PAYAPP_USERID`, `PAYAPP_LINKKEY`, `PAYAPP_LINKVAL`, `PAYAPP_REQUESTKEY`
3. **PR 병합 → 사이트 배포**: main CI의 check·e2e가 통과하면 그 실행의 `web-out`을 올립니다(Windows에서 만든 `out/`은 올리지 않습니다).
   ```bash
   gh run download <main CI 실행 번호> --repo snosnosno/mixgame -n web-out -D <새 폴더>
   npx wrangler pages deploy <새 폴더> --project-name=dealer-master --branch=main
   ```
4. **실사이트 확인**: `/store/`에 테스트 결제 안내가 없고, 로그인한 뒤 상품을 누르면 휴대폰 번호 입력 → 페이앱 결제 화면으로 이어지는지 봅니다.
5. **토스 키 삭제**(2026-12-24 완료, 이름 목록에 없는지만 확인): 남아 있으면 옛 화면이나 API로 토스 테스트 결제를 해 무료로 충전할 수 있습니다.
   ```bash
   npx wrangler secret delete TOSS_SECRET_KEY -c server/wrangler.jsonc
   ```
   GitHub Variables의 `NEXT_PUBLIC_TOSS_CLIENT_KEY`도 지웁니다.

### 문제가 생기면
- **새 결제 막기**: `npx wrangler secret delete PAYAPP_USERID -c server/wrangler.jsonc`. 페이앱 구매가 막힙니다. 이미 결제한 손님의 통보와 환불도 함께 멈추므로, 통보가 다시 오는 동안(5분 간격 10번) 원인을 고치고 `npx wrangler secret put PAYAPP_USERID -c server/wrangler.jsonc`로 되돌립니다.
- **사이트 되돌리기**: Cloudflare Pages에서 이전 배포로 되돌립니다. 토스 결제는 2026-12-27에 서버 코드까지 지워, 토스를 쓰던 옛 화면으로 되돌리면 구매가 되지 않습니다.
- 마이그레이션은 열만 추가하고 옛 서버 코드도 그대로 동작하므로 되돌리지 않습니다.

## 5. 광고 신청 (`plan/launch/ads-application.md`)

- **카카오 애드핏** (배너, 홈·결과 화면): 바로 가입할 수 없습니다. [제휴 문의](https://with.kakao.com/proposition?type=service&page=adfit) → 승인 → **인증코드** → 가입 → 매체 등록 → 광고 단위 ID → Variables `NEXT_PUBLIC_ADFIT_UNIT`. 사행성 콘텐츠 제한으로 반려될 수 있고, 반려된 매체는 재심사를 받을 수 없습니다.
- **Google Ad Manager** (보상형 광고, 크레딧 +3): https://admanager.google.com → 광고 단위(보상형) → 경로(`/12345678/dealer-master-rewarded` 모양) → Variables `NEXT_PUBLIC_REWARDED_AD_UNIT`
- 둘 다 없어도 앱은 동작합니다. 변수를 넣은 뒤에는 main CI를 다시 실행하고 4단계 3번처럼 배포합니다.

## 6. 법률 자문 1회 (결정 B8)

`plan/launch/legal-review-questions.md` 질문지와 약관·환불 규정 주소를 보내고 1회 상담합니다. 바꿀 문구가 나오면 다음 세션에 알려 주세요. 약관·환불 화면에 반영합니다.

## 7. 실제 결제와 환불 확인

페이앱에는 테스트 모드가 없어 실제로 결제해 확인합니다.

1. 실사이트에서 로그인 → 100크레딧(3,900원) 결제 → 결과 화면과 잔액에 100크레딧이 들어왔는지 확인
2. `https://<Worker 주소>/admin` → 그 주문 환불 → 크레딧 회수와 환불 상태, 페이앱 관리자의 취소 확인
3. 환불의 답을 받지 못했다고 나오면 페이앱 관리자에서 취소 여부를 먼저 봅니다(`web/server/README.md` "페이앱으로 받기")
4. 크레딧을 일부 쓴 뒤의 **부분 환불**은 첫 사례 때 페이앱의 취소 금액과 크레딧 회수가 맞는지 따로 확인합니다(ADR-0009 Consequences)

---

### 값이 들어가는 곳 한눈에

| 값 | 어디에 | 공개 여부 |
|---|---|---|
| Supabase URL·publishable 키, Worker 주소, 결제사 이름(`payapp`), 광고 단위, 연락처 | GitHub **Variables** | 공개(페이지에 실림) |
| 페이앱 네 값, ADMIN_TOKEN | Cloudflare Worker secret (`npm run server:setup`) | **비밀** — 채팅·파일·GitHub에 쓰지 않기 |
| Resend API 키 | Supabase SMTP 설정 | **비밀** |
