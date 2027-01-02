# 크레딧 서버 (Cloudflare Worker + D1)

딜러 마스터의 크레딧 원장, 결제 승인, 환불, 운영자 화면을 맡습니다. 설계: `plan/adr/0005-credits-server.md`, `0006-full-paid-operations.md`.
앱은 이 서버 없이도 동작합니다(로컬 모드: 기기 원장, 구매 불가).

## 구조
- `src/index.ts`: 라우트(`handle`). 원장 규칙은 `../src/credits/`의 앱 코드를 그대로 씁니다.
- `src/store.ts`: D1 접근(계정·원장·주문·환불)
- `src/portone.ts`: 포트원 V2 조회·취소 (`plan/adr/0011-portone.md`)
- `src/play.ts`: 구글 플레이 구매 확인·지급·취소 회수 (`plan/adr/0014-google-play-app.md`)
- `src/payments.ts`: 환불(크레딧을 먼저 잡고 취소 요청)
- `src/admin.ts`, `src/adminPage.ts`: 운영자 API와 화면
- `src/supabaseAuth.ts`: 회원 로그인 토큰(Supabase JWT, ES256/RS256)을 공개키(JWKS)로 검증 (`plan/adr/0008-member-login.md`)
- `src/withdraw.ts`, `supabase/`: 회원 탈퇴와 Supabase에 한 번 적용하는 함수(`plan/adr/0012-launch-safety.md`)
- `src/backup.ts`, `src/alerts.ts`: 결제 기록 백업과 운영자 알림
- `migrations/`: 테이블. 적용한 파일은 고치지 않고 새 번호로 추가합니다
- 테스트: `web/`에서 `npm test`(node:sqlite로 실제 마이그레이션을 실행하고, 포트원은 모킹)

## API
| 메서드 | 경로 | 인증 | 내용 |
|---|---|---|---|
| GET | `/v1/health` | - | 상태 확인 |
| GET | `/v1/status` | - | 확인할 문제가 있는지 `{ok, problems}`. 종류만 답합니다(`payment`, `portone`, `server`, `backup`, `supabase`, `play`) |
| POST | `/v1/accounts` | - | 익명 계정 생성(환영 크레딧은 가입할 때) → `{accountId, token, entries}` |
| GET | `/v1/state` | Bearer 토큰 | `{accountId, member, entries}`. `member`는 회원이면 `{email}`, 아니면 `null` |
| POST | `/v1/auth/link` | Bearer 익명 토큰 + `X-Supabase-Token` | 로그인한 Supabase 사용자를 이 기기의 익명 계정에 연결(`linked: "new"`, 익명 토큰은 무효가 되고 환영 크레딧 30을 한 번 줌)하거나, 이미 연결된 계정을 알려 줍니다(`"existing"`). 새로 연결하려면 토큰의 `user_metadata.agreed_at`(가입 동의)이 있어야 합니다 |
| POST | `/v1/account/delete` | Bearer 회원 토큰 | `{giveUp?}` 회원 탈퇴. Supabase 로그인, 회원 정보, 원장을 지웁니다(주문·환불 기록은 보관). 산 것이 남아 있으면 `hasPaidCredits`·`hasPurchase`로 거절하고 `giveUp: true`면 지웁니다. 처리 중인 환불이 있으면 `refundPending` |
| POST | `/v1/earn` | Bearer 토큰 | `{source, key}` 보상 적립(규칙·상한은 서버가 판정) |
| POST | `/v1/spend` | Bearer 토큰 | `{sink: "play" 또는 "untimed", target: 판 ID}` 한 판 시작. 이용권 → 오늘 무료 판(한국 날짜로 3판) → 1크레딧(`untimed`는 2) 순서로 내고, 같은 판 ID는 한 번만 셉니다 |
| POST | `/v1/orders` | Bearer 회원 토큰 | `{productId}` → `{orderId, amount, credits}` (가격은 서버 기준). 회원이 아니면 `403 loginRequired` |
| GET | `/v1/orders` | Bearer 토큰 | 내 결제 내역(주문 번호, 환불액) |
| POST | `/v1/payments/confirm` | Bearer 토큰 | `{orderId}` 포트원에서 결제를 조회해 충전. 결제되지 않았으면 `402 paymentFailed`, 금액·통화가 다르거나 테스트 결제면 `code: "mismatch"`, 답을 못 받았으면 `502 waiting`(다시 물어도 한 번만 충전). 주문한 계정이 아니면 `{elsewhere: true}`만 답합니다 |
| POST | `/v1/webhooks/portone` | - | 포트원 웹훅. 본문은 믿지 않고 주문 번호로 포트원에 조회해 맞춥니다 |
| GET | `/v1/play` | - | 안드로이드 앱에서 팔 준비가 됐는지 `{ready}` |
| POST | `/v1/play/purchases` | Bearer 회원 토큰 | `{purchaseToken}` 구글에 구매를 조회해 충전하고 소비. 같은 구매는 한 번만 충전 |
| POST | `/v1/admin/sync` | Bearer ADMIN_TOKEN | `{orderId}` 주문을 포트원의 결제 상태와 맞추기(구글 주문이면 구글의 취소 내역 읽기) → `{result}` |
| GET | `/admin` | - | 운영자 화면(토큰은 화면에서 입력) |
| POST | `/v1/admin/stats` | Bearer ADMIN_TOKEN | `{days?}` 한국 날짜별 매출·환불·적립·사용, 최근 주문, 확인할 문제 |
| POST | `/v1/admin/clear-alert` | Bearer ADMIN_TOKEN | `{kind}` 확인한 문제 지우기 |
| POST | `/v1/admin/export` | Bearer ADMIN_TOKEN | 백업과 같은 결제 기록 SQL `{name, sql}` |
| POST | `/v1/admin/visits` | Bearer ADMIN_TOKEN | `{days?}` GoatCounter에서 읽은 조회·유입·인기 페이지·이벤트·방문 환경 합계. 키가 없으면 `visitsOff` |
| POST | `/v1/admin/account` | Bearer ADMIN_TOKEN | `{q}` 계정 번호, 회원 이메일 또는 주문 번호로 잔액·주문·내역 조회 |
| POST | `/v1/admin/refund` | Bearer ADMIN_TOKEN | `{orderId, reason?}` 크레딧 팩: 크레딧을 먼저 회수하고 남은 충전분 비율로 포트원 취소. 이용권: 0크레딧 `refund` 항목을 넣어 효과를 멈추고(대기 중에도 멈춤) 환불 규정의 금액으로 포트원 취소 |
| POST | `/v1/admin/delete-account` | Bearer ADMIN_TOKEN | `{accountId}` 크레딧 내역 삭제(주문·환불 기록은 보관). 충전 크레딧이나 대기 중인 환불이 있으면 `hasPaidCredits`, 기간이 남은 이용권이나 스킨이 있으면 `hasPurchase`로 거절 |
| POST | `/v1/admin/grant` | Bearer ADMIN_TOKEN | `{accountId, ref, credits}` 수동 지급(오류 신고 보상 등, 1~1000. 같은 ref는 한 번만) |

## 배포 순서
`web/`에서 **`npm run server:setup`** 하나로 아래를 모두 합니다(`setup.mjs`: 로그인 → D1 생성과 id 기록 → 마이그레이션 → 배포 → ADMIN_TOKEN 생성 → 포트원 시크릿 입력 → 상태 확인). 이미 끝난 단계는 건너뛰므로 서버 코드를 고친 뒤에도 같은 명령을 씁니다. 손으로 할 때의 명령은 다음과 같습니다.

```bash
npx wrangler login
npx wrangler d1 create dealer-master-credits        # 출력된 database_id를 server/wrangler.jsonc에 넣기
npx wrangler d1 migrations apply dealer-master-credits --remote -c server/wrangler.jsonc
# server/wrangler.jsonc의 ALLOWED_ORIGINS를 실제 앱 주소로 바꾼 뒤
npx wrangler deploy -c server/wrangler.jsonc
npx wrangler secret put PORTONE_API_SECRET -c server/wrangler.jsonc
npx wrangler secret put ADMIN_TOKEN -c server/wrangler.jsonc       # 긴 무작위 문자열 (예: openssl rand -hex 32). 16자보다 짧으면 운영자 기능이 열리지 않습니다
```

서버 코드를 고쳐 다시 배포할 때는 `d1 migrations apply`를 먼저 실행합니다.

회원 탈퇴는 `supabase/0001_delete_own_account.sql`을 Supabase 프로젝트의 SQL Editor에서 한 번 실행해야 됩니다. 결제 백업을 담는 KV(`BACKUPS`)는 첫 배포 때 저절로 생기고, 다음 배포부터는 Worker에 연결된 것을 그대로 씁니다.

시크릿 키와 ADMIN_TOKEN은 저장소나 앱 코드에 넣지 않습니다. 앱 빌드 설정은 GitHub 저장소의 Actions **Variables**에 넣습니다(배포 워크플로가 읽음, `web/DEPLOY.md`):

| 변수 | 값 | 없으면 |
|---|---|---|
| `NEXT_PUBLIC_CREDITS_API` | Worker 주소 (예: `https://dealer-master-credits.<계정>.workers.dev`) | 로컬 모드(구매 불가) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://tmktvtyjmaaafnsmyiya.supabase.co` | 로그인 없음 → 구매 불가 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase의 publishable 키(`sb_publishable_…`, 공개용) | 로그인 없음 → 구매 불가 |
| `NEXT_PUBLIC_PAYMENT_PROVIDER` | `portone`이면 결제를 엽니다 | 구매 버튼 비활성 |
| `NEXT_PUBLIC_PORTONE_STORE_ID`, `NEXT_PUBLIC_PORTONE_CHANNEL_KEY` | 포트원 상점 아이디와 채널 키(공개용) | 구매 버튼 비활성 |
| `NEXT_PUBLIC_PORTONE_METHODS` | KICC와 계약된 결제 수단. `card`, `kakaopay`, `naverpay`, `tosspay`, `samsungpay`를 보여 줄 순서대로 쉼표로 적습니다. KICC 카드 창에는 간편결제가 나오지 않아 하나씩 따로 엽니다. 카카오페이나 토스페이와 직접 계약했으면 `kakaopay=<채널 키>`처럼 그 회사의 채널 키를 붙입니다(카드 채널 키가 없어도 됩니다) | `card`만 |
| `NEXT_PUBLIC_PORTONE_PG` | 카드 채널이 이니시스면 `inicis` | 약관에 이지페이(KICC)로 적음 |
| `NEXT_PUBLIC_PORTONE_TEST` | 채널 키가 테스트 채널이면 `1`. 상점에 테스트 결제라고 표시합니다 | 표시 없음 |
| `NEXT_PUBLIC_PLAY_BILLING` | `1`이면 안드로이드 앱에서 구글 플레이 결제를 엽니다. 웹의 결제와는 상관없습니다 | 앱 안의 구매 닫힘 |
| `NEXT_PUBLIC_ADFIT_UNIT` | 카카오 애드핏 광고 단위 ID | 배너 광고 없음 |
| `NEXT_PUBLIC_REWARDED_AD_UNIT` | Google Ad Manager 보상형 광고 단위 경로 (예: `/12345678/dealer-master-rewarded`) | 보상형 광고 없음. 설정하면 빌드가 GPT 도메인을 CSP에 넣습니다 |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | 문의 메일 (전자상거래법상 표시 의무) | 사업자 정보에 이메일 줄 없음 |
| `NEXT_PUBLIC_SUPPORT_PHONE` | 문의 전화 (전자상거래법상 표시 의무) | 사업자 정보에 전화 줄 없음 |

사업자 정보(상호·대표자·사업자등록번호·통신판매업 신고번호·주소)는 `src/lib/business.ts`에 있습니다.

`NEXT_PUBLIC_CREDITS_API`를 넣으면 빌드가 그 출처를 CSP `connect-src`에 자동으로 넣습니다(`scripts/build-sw.mjs`).

## 포트원으로 받기
1. 서버를 배포하고 포트원 관리자 콘솔의 V2 API 시크릿을 넣습니다: `npx wrangler secret put PORTONE_API_SECRET -c server/wrangler.jsonc`
2. 콘솔의 결제 연동 → 웹훅(V2)에 `<Worker 주소>/v1/webhooks/portone`을 등록합니다.
3. **심사 중**: GitHub Variables에 상점 아이디, 이지페이(KICC) **테스트** 채널 키, `NEXT_PUBLIC_PORTONE_TEST` = `1`, `NEXT_PUBLIC_PAYMENT_PROVIDER` = `portone`을 넣고 앱을 다시 빌드해 배포합니다. 결제창은 뜨지만 돈도 크레딧도 움직이지 않습니다.
4. **계약 뒤**: `NEXT_PUBLIC_PORTONE_METHODS`에 계약된 결제 수단만 적고, 채널 키를 실연동 채널로 바꾸고 `NEXT_PUBLIC_PORTONE_TEST`를 지운 뒤 다시 빌드해 배포합니다. 가장 싼 상품을 실제로 결제하고 운영자 화면에서 환불해 확인합니다.
5. 구매를 닫을 때는 `NEXT_PUBLIC_PAYMENT_PROVIDER`를 `off`로 바꿔 다시 배포합니다.

- **테스트 결제는 운영 서버가 받지 않습니다.** 로컬에서 시험할 때만 `npx wrangler dev -c server/wrangler.jsonc --var PORTONE_ALLOW_TEST:1`로 켭니다.
- **결제했는데 크레딧이 없다는 문의**: 운영자 화면에서 주문을 찾아 "포트원과 맞추기"를 누릅니다.
- **환불 답을 받지 못했을 때**: "환불 다시 요청"을 누릅니다. 두 번 환불되지 않습니다.
- **전에 페이앱으로 받은 주문**은 여기서 환불되지 않습니다. 페이앱 판매자 관리에서 처리합니다.

## 구글 플레이로 받기
안드로이드 앱(`android/`) 안에서만 쓰는 결제입니다. 아래가 모두 끝나야 구매 버튼이 열립니다.
1. 서버를 먼저, 사이트를 다음에 배포합니다.
2. Play Console에 앱을 만들고 AAB를 올린 뒤, 앱 서명 키의 SHA-256을 `public/.well-known/assetlinks.json`에 더해 사이트를 다시 배포합니다(`android/README.md`).
3. 일회성 제품 `c100`, `c270`, `pass30`을 `src/credits/catalog.ts`와 같은 가격으로 등록하고 활성화합니다. 스킨은 상품 번호의 `-`를 `_`로 바꿔 등록합니다.
4. Google Cloud에서 Google Play Android Developer API를 켜고 서비스 계정을 만든 뒤, Play Console의 사용자 및 권한에서 그 이메일을 초대해 재무 데이터·주문 보기와 주문 관리 권한을 줍니다.
5. 서비스 계정의 JSON 키를 넣습니다: `npx wrangler secret put PLAY_SERVICE_ACCOUNT -c server/wrangler.jsonc < 키파일.json`
6. GitHub Variables에 `NEXT_PUBLIC_PLAY_BILLING` = `1`을 넣고 다시 빌드해 배포합니다.
7. 라이선스 테스터로 사 보고 크레딧이 들어오는지 봅니다. 테스터의 결제는 매출 0원으로 적힙니다.

- **환불**은 Play Console의 주문 관리에서 합니다. 크레딧은 4시간 안에 저절로 회수되고, 운영자 화면의 "구글 환불 확인"을 누르면 바로 회수됩니다.
- **닫을 때**는 `NEXT_PUBLIC_PLAY_BILLING`을 지우고 다시 배포합니다. 바로 닫으려면 `PLAY_SERVICE_ACCOUNT`를 지웁니다. 그러면 이미 산 구매의 지급과 환불 회수도 멈춥니다.

## 운영
- **Supabase 정지 방지**: 무료 플랜은 7일 동안 DB 요청이 적으면 정지됩니다(로그인·구매가 멈춤). Worker가 4시간마다 `cases` 표를 한 번 읽습니다(`wrangler.jsonc`의 `triggers`, `keepSupabaseAwake`). `cases` 표나 anon 조회 권한을 없애면 다른 표로 바꿔야 합니다. 실패는 Cloudflare 대시보드의 Worker → Cron 이벤트에 남습니다. 확실한 보장은 Pro 플랜뿐입니다.
- **방문 통계**: GoatCounter(`mixgame`)의 사용자 이름 → API에서 통계 읽기 권한만 켠 키를 만들고 `npx wrangler secret put GOATCOUNTER_TOKEN -c server/wrangler.jsonc`로 넣습니다. 날짜는 GoatCounter 계정의 시간대로 나뉘므로 설정에서 Asia/Seoul로 맞춥니다. 키가 없거나 GoatCounter가 멈춰도 나머지 운영자 기능은 그대로 됩니다.
- **운영자 화면**: `https://<Worker 주소>/admin`을 열고 ADMIN_TOKEN을 넣습니다. 토큰은 그 탭을 닫으면 사라집니다.
- **환불**: 문의 메일의 주문 번호(`dm_…`)로 찾아 "환불"을 누릅니다. 크레딧 팩은 남은 충전 크레딧만큼, 이용권은 환불 규정(ADR-0007 §8)의 금액만큼 계산해 포트원 취소까지 한 번에 합니다.
  - 이용권은 크레딧이 없으므로 원장에 0크레딧 `refund` 항목을 넣어 그 이용권 기간을 멈춥니다. 환불이 대기(`pending`) 중일 때도 이미 멈춰 있습니다. 앞 이용권을 환불하면 뒤에 이어 붙인 이용권은 그 환불 시각부터 이어집니다.
  - 포트원 콘솔에서 직접 취소하면 웹훅으로 크레딧이 회수됩니다.
- **확인할 문제**: 운영자 화면 맨 위에 나오고, 5분마다 새 문제를 모아 메일로 보냅니다(`tellOperator`). 결제 문제는 1시간, 나머지는 하루가 지난 뒤 또 생기면 다시 보냅니다.
  - 켜기: Cloudflare Email Service에 `alert.dealermaster.site`를 등록하고(`npx wrangler email sending enable alert.dealermaster.site`. 본 도메인을 등록하면 엄격한 DMARC가 붙어 Resend가 보내는 가입 메일에 영향을 줄 수 있음), 받을 주소를 수신 주소로 확인한 뒤(확인 메일의 링크를 누름) `npx wrangler secret put ALERT_TO -c server/wrangler.jsonc`로 넣습니다. 메일에 운영자 화면 링크를 넣으려면 `ADMIN_URL`(`https://<Worker 주소>/admin`)도 같은 방법으로 넣습니다. 확인된 주소로 보내는 메일은 무료 요금제에서도 무료입니다. 비어 있으면 메일만 가지 않습니다.
  - 서버가 아예 멈추면 스스로 메일을 보낼 수 없어 GitHub도 따로 봅니다. `.github/workflows/server-watch.yml`이 30분마다(GitHub가 몇 시간까지 늦추기도 함) `/v1/status`를 읽어 문제가 있거나 서버가 답하지 않으면 GitHub 이슈를 열고 저장소 주인에게 맡깁니다(GitHub가 메일을 보냄). 화면에서 "확인했음"을 누르면 이슈도 닫힙니다. 저장소에 60일 동안 커밋이 없으면 GitHub가 예약 실행을 끄므로 Actions 화면에서 다시 켭니다.
- **결제 기록 백업**: 4시간마다 결제와 환불을 KV `BACKUPS`에 저장합니다(`payments/daily/<날짜>.sql` 90일, `payments/monthly/<달>.sql` 5년). 운영자 화면의 "결제 기록 내려받기"로 같은 파일을 받습니다. 7일 안의 사고는 D1 Time Travel이 먼저입니다(`npx wrangler d1 time-travel restore`). 백업으로 되살릴 때는 아래 명령을 씁니다. 없는 행만 채우고 있는 행은 바꾸지 않습니다.
  ```bash
  npx wrangler kv key get "payments/daily/2027-01-01.sql" --binding BACKUPS --remote -c server/wrangler.jsonc > payments.sql
  npx wrangler d1 execute dealer-master-credits --remote -c server/wrangler.jsonc --file payments.sql
  ```
  KV의 id가 `wrangler.jsonc`에 없으면 `--binding BACKUPS` 대신 `npx wrangler kv namespace list`에서 찾은 `--namespace-id <id>`를 씁니다.
- **삭제 요청**: 회원은 상점의 로그인 칸에서 직접 탈퇴합니다. 대신 지워 달라고 하면 계정 번호(`a_…`)로 찾아 "계정 삭제"를 누릅니다. 충전 크레딧이 남아 있으면 먼저 환불합니다. 기간이 남은 이용권이나 스킨이 있어도 삭제가 거절되므로(`hasPurchase`) 먼저 환불합니다. 회원의 로그인 계정은 Supabase 대시보드(Authentication → Users)에서 따로 지웁니다.
- **원장 조회(직접)**: `npx wrangler d1 execute dealer-master-credits --remote -c server/wrangler.jsonc --command "SELECT * FROM ledger WHERE account_id='a_…'"`
- **가격·보상 변경**: `src/credits/catalog.ts` 한 곳만 바꾸고 앱과 서버를 함께 배포합니다. 서버가 먼저 나가야 옛 앱이 새 가격으로 주문해도 문제가 없습니다(가격은 언제나 서버 기준).
