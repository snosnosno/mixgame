# 출시 체크리스트 — 사용자가 할 일만

코드·문서·스크립트는 모두 준비돼 있습니다(2026-12-20). 아래는 **계정 가입, 신청, 값 붙여 넣기**처럼 사장님만 할 수 있는 일입니다.
순서대로 하면 됩니다. 각 단계의 신청서에 쓸 문장은 `plan/launch/`에 초안이 있습니다.

| 단계 | 할 일 | 걸리는 시간 | 기다림 |
|---|---|---|---|
| 0 | 문의 연락처 넣기 | 5분 | 없음 |
| 1 | Supabase 설정(로그인) | 20분 | 없음 |
| 2 | 메일 발송(SMTP) 연결 | 20분 | DNS 반영 몇 시간 |
| 3 | 크레딧 서버 배포 | 10분 | 없음 |
| 4 | 토스페이먼츠 가맹 신청 | 30분 | **심사 수일~2주** |
| 5 | 광고 신청(애드핏, Ad Manager) | 각 20분 | **심사 수일~수주** |
| 6 | 법률 자문 1회 | 1시간 | 예약 |
| 7 | 시작일 공지 → 판매 시작 | 10분 | 공지 후 7일 |

4·5·6은 기다리는 시간이 길어서 **0~3을 끝내기 전에 먼저 신청해 두어도 됩니다.**

---

## 지금 상태 (2026-12-22에 직접 확인)

- [x] 문의 메일, Supabase 주소·키, 크레딧 서버 주소, 토스 테스트 클라이언트 키가 GitHub Variables에 있음
- [x] Supabase JWT 서명키가 ES256(1단계의 1번)
- [x] 크레딧 서버가 응답함(`/v1/health`). 3.13.0에서 상품과 보상이 바뀌었으니 `npm run server:setup`으로 **다시 배포해야** 합니다
- [ ] 문의 전화 `NEXT_PUBLIC_SUPPORT_PHONE`이 없음 (표시 의무)
- [ ] **실사이트 상점은 테스트 결제로 열어 둠**(2026-12-22 사용자 결정, `NEXT_PUBLIC_CREDITS_ENABLED=1`). 상점에 테스트 결제 안내가 나옵니다. 정식 판매 때 서버와 GitHub 변수의 토스 키를 함께 라이브로 바꿉니다(7단계)
- [ ] 옛 Flutter 사이트(GitHub Pages)가 아직 열림: 저장소 Settings → Pages에서 끄기
- 확인하지 못함: Supabase 주소 설정·메일 문구, SMTP, 토스 심사, 광고, 법률 자문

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

## 3. 크레딧 서버 배포 — 명령 하나

PC에서 `web/` 폴더를 열고:
```bash
npm ci
npm run server:setup
```
스크립트가 순서대로 합니다: Cloudflare 로그인(브라우저 창) → 데이터베이스 생성 → 테이블 생성 → 배포 → 운영자 토큰 생성(**한 번만 보여 줌, 비밀번호 관리자에 저장**) → 토스 시크릿 키(있으면 붙여 넣기, 없으면 건너뛰기) → 상태 확인.

끝나면 화면에 나온 값을 넣습니다:
- GitHub Variables: `NEXT_PUBLIC_CREDITS_API` = 나온 Worker 주소
- `server/wrangler.jsonc`에 데이터베이스 id가 적힙니다. 커밋해서 올려 주세요(공개해도 되는 값).

토스 키를 나중에 받으면 같은 명령을 다시 실행하면 그 단계만 합니다. 서버 코드가 바뀐 뒤에도 같은 명령을 실행합니다.

## 4. 토스페이먼츠 가맹 신청 — https://www.tosspayments.com

1. 가입 → **전자결제 신청**. 결제수단은 카드·간편결제(토스페이·카카오페이·네이버페이) 정도면 충분합니다. 정기결제(빌링)는 필요 없습니다.
2. 신청서의 서비스 설명·판매 상품·환불 규정은 `plan/launch/toss-application.md`를 복사해 씁니다.
3. 서류는 토스가 요청하는 대로 올립니다(개인사업자는 보통 사업자등록증, 대표자 신분증, 정산 계좌 사본).
4. **심사용 사이트 주소**: 실사이트를 무료로 두면 상점이 닫혀 있습니다. 심사관에게는 상점이 열린 사이트를 보여 줍니다.
   - main CI 실행의 `web-out-review` 묶음을 받아 `review` 브랜치로 올리면 `https://review.dealer-master.pages.dev` 가 됩니다:
     ```bash
     gh run download <main CI 실행 번호> --repo snosnosno/mixgame -n web-out-review -D review-out
     npx wrangler pages deploy review-out --project-name=dealer-master --branch=review
     ```
   - 신청서의 "사이트 URL"에는 `https://dealermaster.site`, 상품 확인 경로에는 `https://review.dealer-master.pages.dev/store/` 를 적습니다.
5. 테스트 키가 나오면(개발자센터 → API 키 → **API 개별 연동 키**):
   - `test_sk_…` → `npm run server:setup` 다시 실행해 6단계에서 붙여 넣기
   - `test_ck_…` → GitHub Variables `NEXT_PUBLIC_TOSS_CLIENT_KEY`
   - 개발자센터 → 웹훅 → URL `https://<Worker 주소>/v1/webhooks/toss`, 이벤트 `PAYMENT_STATUS_CHANGED`
6. 심사 사이트에서 **테스트 결제 한 번**: 가입 → 상점 → 100크레딧 → 결제(테스트라 돈이 나가지 않음) → 잔액 확인 → `https://<Worker 주소>/admin`에서 그 주문 환불. 이게 되면 결제 경로 전체가 확인된 것입니다.

## 5. 광고 신청 (`plan/launch/ads-application.md`)

- **카카오 애드핏** (배너, 홈·결과 화면): https://adfit.kakao.com → 매체 등록 → 승인 후 광고 단위 ID → Variables `NEXT_PUBLIC_ADFIT_UNIT`
- **Google Ad Manager** (보상형 광고, 크레딧 +2): https://admanager.google.com → 광고 단위(보상형) → 경로(`/12345678/dealer-master-rewarded` 모양) → Variables `NEXT_PUBLIC_REWARDED_AD_UNIT`
- 둘 다 없어도 앱은 동작합니다.

## 6. 법률 자문 1회 (결정 B8)

`plan/launch/legal-review-questions.md` 질문지와 약관·환불 규정 주소를 보내고 1회 상담합니다. 바꿀 문구가 나오면 다음 세션에 알려 주세요. 약관·환불 화면에 반영합니다.

## 7. 시작일 공지 → 판매 시작

1. Variables `NEXT_PUBLIC_CREDITS_FROM` = 시작일(예: `2027-01-15`, **오늘부터 7일 넘게 뒤**) → CI 다시 실행 → `web-out` 배포. 홈에 안내가 나옵니다.
2. 시작일에:
   - `npm run server:setup` → 토스 키를 `live_sk_…`로 바꾸기 (`npx wrangler secret put TOSS_SECRET_KEY -c server/wrangler.jsonc`)
   - Variables `NEXT_PUBLIC_TOSS_CLIENT_KEY` = `live_ck_…`, `NEXT_PUBLIC_CREDITS_ENABLED` = `1`
   - CI 다시 실행 → `web-out` 배포 (`plan/NEXT_SESSION_PROMPT.md`의 배포 순서)
3. 실사이트에서 실제로 3,900원 결제 → 관리자 화면에서 환불까지 한 번 해 봅니다.

---

### 값이 들어가는 곳 한눈에

| 값 | 어디에 | 공개 여부 |
|---|---|---|
| Supabase URL·publishable 키, Worker 주소, 토스 `…_ck_…`, 광고 단위, 연락처 | GitHub **Variables** | 공개(페이지에 실림) |
| 토스 `…_sk_…`, ADMIN_TOKEN | Cloudflare Worker secret (`npm run server:setup`) | **비밀** — 채팅·파일·GitHub에 쓰지 않기 |
| Resend API 키 | Supabase SMTP 설정 | **비밀** |
