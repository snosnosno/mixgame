# 크레딧 서버 (Cloudflare Worker + D1)

딜러 마스터의 크레딧 원장, 결제 승인, 환불, 운영자 화면을 맡습니다. 설계: `plan/adr/0005-credits-server.md`, `0006-full-paid-operations.md`.
앱은 이 서버 없이도 동작합니다(로컬 모드: 기기 원장, 구매 불가).

## 구조
- `src/index.ts`: 라우트(`handle`). 원장 규칙은 `../src/credits/`의 앱 코드를 그대로 씁니다.
- `src/store.ts`: D1 접근(계정·원장·주문·환불)
- `src/toss.ts`: 토스페이먼츠 승인·취소·조회
- `src/payapp.ts`, `src/payappOrders.ts`: 페이앱 결제요청·취소, 결제통보 검증과 반영 (`plan/adr/0009-payapp.md`)
- `src/payments.ts`: 환불과, 토스의 결제 상태에 원장 맞추기
- `src/admin.ts`, `src/adminPage.ts`: 운영자 API와 화면
- `src/supabaseAuth.ts`: 회원 로그인 토큰(Supabase JWT, ES256/RS256)을 공개키(JWKS)로 검증 (`plan/adr/0008-member-login.md`)
- `migrations/`: 테이블. 적용한 파일은 고치지 않고 새 번호로 추가합니다
- 테스트: `web/`에서 `npm test`(node:sqlite로 실제 마이그레이션을 실행하고, 토스는 모킹)

## API
| 메서드 | 경로 | 인증 | 내용 |
|---|---|---|---|
| GET | `/v1/health` | - | 상태 확인 |
| POST | `/v1/accounts` | - | 익명 계정 생성(환영 크레딧은 가입할 때) → `{accountId, token, entries}` |
| GET | `/v1/state` | Bearer 토큰 | `{accountId, member, entries}`. `member`는 회원이면 `{email}`, 아니면 `null` |
| POST | `/v1/auth/link` | Bearer 익명 토큰 + `X-Supabase-Token` | 로그인한 Supabase 사용자를 이 기기의 익명 계정에 연결(`linked: "new"`, 익명 토큰은 무효가 되고 환영 크레딧 30을 한 번 줌)하거나, 이미 연결된 계정을 알려 줍니다(`"existing"`). 새로 연결하려면 토큰의 `user_metadata.agreed_at`(가입 동의)이 있어야 합니다 |
| POST | `/v1/earn` | Bearer 토큰 | `{source, key}` 보상 적립(규칙·상한은 서버가 판정) |
| POST | `/v1/spend` | Bearer 토큰 | `{sink: "play", target: 판 ID}` 한 판 시작. 이용권 → 오늘 무료 판(한국 날짜로 3판) → 1크레딧 순서로 내고, 같은 판 ID는 한 번만 셉니다 |
| POST | `/v1/orders` | Bearer 회원 토큰 | `{productId}` → `{orderId, amount, credits}` (가격은 서버 기준). 페이앱은 `{productId, provider: "payapp", phone}` → `payUrl` 추가. 휴대폰 번호는 저장하지 않습니다. 회원이 아니면 `403 loginRequired` |
| POST | `/v1/payments/confirm` | Bearer 토큰 | `{paymentKey, orderId, amount}` 금액을 대조하고 토스에 승인을 요청합니다. 같은 주문은 한 번만 충전합니다 |
| GET | `/v1/orders` | Bearer 토큰 | 내 결제 내역(주문 번호, 환불액) |
| POST | `/v1/webhooks/toss` | - | 토스 결제 상태 알림. 본문의 주문 번호로 토스에 다시 조회해 반영합니다 |
| GET | `/v1/orders/{orderId}` | Bearer 토큰 | 내 주문의 상태. 페이앱 결과 화면이 통보가 올 때까지 확인합니다 |
| POST | `/v1/webhooks/payapp` | 페이앱 연동 키·해시 | 페이앱 결제통보. 맞으면 `SUCCESS`, 아니면 `FAIL`(페이앱이 다시 보냄) |
| GET·POST | `/v1/payapp/return` | - | 결제를 마친 브라우저를 앱의 결과 화면으로 돌려보냅니다 |
| GET | `/admin` | - | 운영자 화면(토큰은 화면에서 입력) |
| POST | `/v1/admin/stats` | Bearer ADMIN_TOKEN | `{days?}` 한국 날짜별 매출·환불·적립·사용, 최근 주문 |
| POST | `/v1/admin/visits` | Bearer ADMIN_TOKEN | `{days?}` GoatCounter에서 읽은 조회·유입·인기 페이지·이벤트·방문 환경 합계. 키가 없으면 `visitsOff` |
| POST | `/v1/admin/account` | Bearer ADMIN_TOKEN | `{q}` 계정 번호, 회원 이메일 또는 주문 번호로 잔액·주문·내역 조회 |
| POST | `/v1/admin/refund` | Bearer ADMIN_TOKEN | `{orderId, reason?}` 크레딧 팩: 크레딧을 먼저 회수하고 남은 충전분 비율로 토스 취소. 이용권: 0크레딧 `refund` 항목을 넣어 효과를 멈추고(대기 중에도 멈춤) 환불 규정의 금액으로 토스 취소 |
| POST | `/v1/admin/resolve-refund` | Bearer ADMIN_TOKEN | `{orderId, canceled}` 답을 못 받은 페이앱 환불을 운영자가 확인해 끝내기 |
| POST | `/v1/admin/sync` | Bearer ADMIN_TOKEN | `{orderId}` 토스의 결제 상태와 맞추기 |
| POST | `/v1/admin/delete-account` | Bearer ADMIN_TOKEN | `{accountId}` 크레딧 내역 삭제(주문·환불 기록은 보관). 충전 크레딧이나 대기 중인 환불이 있으면 `hasPaidCredits`, 이용 중인 이용권이 있으면 `hasPurchase`로 거절 |
| POST | `/v1/admin/grant` | Bearer ADMIN_TOKEN | `{accountId, ref, credits}` 수동 지급(오류 신고 보상 등, 1~1000. 같은 ref는 한 번만) |

## 배포 순서
`web/`에서 **`npm run server:setup`** 하나로 아래를 모두 합니다(`setup.mjs`: 로그인 → D1 생성과 id 기록 → 마이그레이션 → 배포 → ADMIN_TOKEN 생성 → TOSS_SECRET_KEY 입력 → 상태 확인). 이미 끝난 단계는 건너뛰므로 서버 코드를 고친 뒤에도 같은 명령을 씁니다. 손으로 할 때의 명령은 다음과 같습니다.

```bash
npx wrangler login
npx wrangler d1 create dealer-master-credits        # 출력된 database_id를 server/wrangler.jsonc에 넣기
npx wrangler d1 migrations apply dealer-master-credits --remote -c server/wrangler.jsonc
# server/wrangler.jsonc의 ALLOWED_ORIGINS를 실제 앱 주소로 바꾼 뒤
npx wrangler deploy -c server/wrangler.jsonc
npx wrangler secret put TOSS_SECRET_KEY -c server/wrangler.jsonc   # API 개별 연동 키 test_sk_…, 심사 후 live_sk_…
npx wrangler secret put ADMIN_TOKEN -c server/wrangler.jsonc       # 긴 무작위 문자열 (예: openssl rand -hex 32). 16자보다 짧으면 운영자 기능이 열리지 않습니다
```

배포한 뒤 토스페이먼츠 개발자센터 → 웹훅에서 `https://<Worker 주소>/v1/webhooks/toss`를 `PAYMENT_STATUS_CHANGED` 이벤트로 등록합니다. 등록하지 않으면 토스에서 직접 취소한 건이 크레딧에 반영되지 않습니다.

서버 코드를 고쳐 다시 배포할 때는 `d1 migrations apply`를 먼저 실행합니다.

시크릿 키와 ADMIN_TOKEN은 저장소나 앱 코드에 넣지 않습니다. 앱 빌드 설정은 GitHub 저장소의 Actions **Variables**에 넣습니다(배포 워크플로가 읽음, `web/DEPLOY.md`):

| 변수 | 값 | 없으면 |
|---|---|---|
| `NEXT_PUBLIC_CREDITS_API` | Worker 주소 (예: `https://dealer-master-credits.<계정>.workers.dev`) | 로컬 모드(구매 불가) |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://tmktvtyjmaaafnsmyiya.supabase.co` | 로그인 없음 → 구매 불가 |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase의 publishable 키(`sb_publishable_…`, 공개용) | 로그인 없음 → 구매 불가 |
| `NEXT_PUBLIC_PAYMENT_PROVIDER` | `payapp`이면 페이앱으로 받습니다. 약관·개인정보 문구도 함께 바뀝니다 | 토스페이먼츠 |
| `NEXT_PUBLIC_TOSS_CLIENT_KEY` | 토스 클라이언트 키 `test_ck_…` / `live_ck_…`(시크릿 키와 같은 API 개별 연동 키 쌍) | 구매 버튼 비활성 |
| `NEXT_PUBLIC_ADFIT_UNIT` | 카카오 애드핏 광고 단위 ID | 배너 광고 없음 |
| `NEXT_PUBLIC_REWARDED_AD_UNIT` | Google Ad Manager 보상형 광고 단위 경로 (예: `/12345678/dealer-master-rewarded`) | 보상형 광고 없음. 설정하면 빌드가 GPT 도메인을 CSP에 넣습니다 |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | 문의 메일 (전자상거래법상 표시 의무) | 사업자 정보에 이메일 줄 없음 |
| `NEXT_PUBLIC_SUPPORT_PHONE` | 문의 전화 (전자상거래법상 표시 의무) | 사업자 정보에 전화 줄 없음 |

사업자 정보(상호·대표자·사업자등록번호·통신판매업 신고번호·주소)는 `src/lib/business.ts`에 있습니다.

`NEXT_PUBLIC_CREDITS_API`를 넣으면 빌드가 그 출처를 CSP `connect-src`에 자동으로 넣습니다(`scripts/build-sw.mjs`).

## 페이앱으로 받기
1. `npm run server:setup`을 실행해 페이앱 판매자 관리 > 설정 > 연동정보의 네 값을 넣습니다(`PAYAPP_USERID`, `PAYAPP_LINKKEY`, `PAYAPP_LINKVAL`, `PAYAPP_REQUESTKEY`). 하나라도 없으면 페이앱 구매는 막혀 있습니다.
2. GitHub Variables에 `NEXT_PUBLIC_PAYMENT_PROVIDER` = `payapp`을 넣고 앱을 다시 배포합니다. 변수를 지우면 토스로 돌아갑니다. 바꾼 뒤에는 서버의 `TOSS_SECRET_KEY`(테스트 키)를 지웁니다. 남아 있으면 토스 테스트 결제로 무료 충전이 됩니다(`plan/LAUNCH_CHECKLIST.md` 4단계).
3. 통보 주소는 주문마다 서버가 보내므로 페이앱 관리자에 따로 등록하지 않습니다.

- **테스트 모드가 없습니다.** 첫 확인은 가장 싼 상품(3,900원)을 실제로 결제하고 운영자 화면에서 환불합니다.
- **통보가 오지 않으면 충전되지 않습니다.** 페이앱 매뉴얼에 조회 API가 없어 "맞추기"를 할 수 없습니다. 통보는 5분 간격으로 10번까지 다시 옵니다. 그래도 안 오면 페이앱 관리자에서 결제를 확인하고 취소하거나, 크레딧은 "지급"으로 넣습니다.
- **환불 답을 받지 못했을 때:** 페이앱 관리자에서 취소 여부를 보고 "취소됨" 또는 "취소 안 됨"을 누릅니다. 통보가 오면 저절로 끝납니다. 부분 환불은 두 번 나갈 수 있어 서버가 다시 보내지 않습니다.
- **정산이 끝난 결제**는 API로 취소되지 않습니다. "거절"이 나오면 페이앱 관리자에서 정산금을 반환하고 취소를 요청합니다. 취소되면 통보로 크레딧이 회수됩니다.

## 운영
- **테스트 결제**: 토스 테스트 키(`test_ck`/`test_sk`)로 실제 결제창을 띄우면 돈이 나가지 않습니다. 상점 → 충전 → 성공 화면 → 잔액 확인 → 관리자 환불까지 한 번 해 봅니다.
- **방문 통계**: GoatCounter(`mixgame`)의 사용자 이름 → API에서 통계 읽기 권한만 켠 키를 만들고 `npx wrangler secret put GOATCOUNTER_TOKEN -c server/wrangler.jsonc`로 넣습니다. 날짜는 GoatCounter 계정의 시간대로 나뉘므로 설정에서 Asia/Seoul로 맞춥니다. 키가 없거나 GoatCounter가 멈춰도 나머지 운영자 기능은 그대로 됩니다.
- **운영자 화면**: `https://<Worker 주소>/admin`을 열고 ADMIN_TOKEN을 넣습니다. 토큰은 그 탭을 닫으면 사라집니다.
- **환불**: 문의 메일의 주문 번호(`dm_…`)로 찾아 "환불"을 누릅니다. 크레딧 팩은 남은 충전 크레딧만큼, 이용권은 환불 규정(ADR-0007 §8)의 금액만큼 계산해 토스 취소까지 한 번에 합니다.
  - 이용권은 크레딧이 없으므로 원장에 0크레딧 `refund` 항목을 넣어 그 이용권 기간을 멈춥니다. 환불이 대기(`pending`) 중일 때도 이미 멈춰 있습니다. 앞 이용권을 환불하면 뒤에 이어 붙인 이용권은 그 환불 시각부터 이어집니다.
  - "토스의 답을 받지 못했습니다"가 나오면 "환불 다시 요청"을 누릅니다. 같은 요청으로 처리되어 두 번 환불되지 않습니다. 멱등키는 15일 동안 유효하므로 그 안에 누릅니다.
  - 토스 상점관리자에서 직접 취소하면 웹훅이 크레딧을 회수합니다. 반영되지 않았으면 "토스와 맞추기"를 누릅니다.
- **결제했는데 크레딧이 없다는 문의**: 토스 상점관리자에서 주문 번호를 찾아 검색하고 "토스와 맞추기"를 누릅니다.
- **삭제 요청**: 계정 번호(`a_…`)로 찾아 "계정 삭제"를 누릅니다. 충전 크레딧이 남아 있으면 먼저 환불합니다. 이용 중인 이용권이 있어도 삭제가 거절되므로(`hasPurchase`) 먼저 환불합니다.
- **원장 조회(직접)**: `npx wrangler d1 execute dealer-master-credits --remote -c server/wrangler.jsonc --command "SELECT * FROM ledger WHERE account_id='a_…'"`
- **가격·보상 변경**: `src/credits/catalog.ts` 한 곳만 바꾸고 앱과 서버를 함께 배포합니다. 서버가 먼저 나가야 옛 앱이 새 가격으로 주문해도 문제가 없습니다(가격은 언제나 서버 기준).
