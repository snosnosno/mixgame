# 크레딧 서버 (Cloudflare Worker + D1)

딜러 마스터의 크레딧 원장과 결제 승인을 맡습니다. 설계: `plan/adr/0005-credits-server.md`.
앱은 이 서버 없이도 동작합니다(로컬 모드: 기기 원장, 구매 불가).

## 구조
- `src/index.ts`: 라우트(`handle`). 원장 규칙은 `../src/credits/`의 앱 코드를 그대로 씁니다.
- `src/store.ts`: D1 접근(계정·원장·주문)
- `src/toss.ts`: 토스페이먼츠 승인·취소
- `migrations/0001_init.sql`: 테이블
- 테스트: `web/`에서 `npm test`(node:sqlite로 실제 마이그레이션을 실행하고, 토스는 모킹)

## API
| 메서드 | 경로 | 인증 | 내용 |
|---|---|---|---|
| GET | `/v1/health` | - | 상태 확인 |
| POST | `/v1/accounts` | - | 익명 계정 생성 → `{accountId, token}` |
| GET | `/v1/state` | Bearer 토큰 | `{accountId, entries}` |
| POST | `/v1/earn` | Bearer 토큰 | `{source, key}` 보상 적립(규칙·상한은 서버가 판정) |
| POST | `/v1/spend` | Bearer 토큰 | `{sink, target}` 묶음 열기·오늘만·광고 제거 |
| POST | `/v1/orders` | Bearer 토큰 | `{productId}` → `{orderId, amount, credits}` (가격은 서버 기준) |
| POST | `/v1/payments/confirm` | Bearer 토큰 | `{paymentKey, orderId, amount}` 금액을 대조하고 토스에 승인을 요청합니다. 같은 주문은 한 번만 충전합니다 |
| POST | `/v1/admin/refund` | Bearer ADMIN_TOKEN | `{orderId, reason?}` 남은 충전분 비율로 토스 취소 + 원장 환불 |
| POST | `/v1/admin/grant` | Bearer ADMIN_TOKEN | `{accountId, ref, credits}` 수동 지급(초대·오류 신고 보상, 1~1000) |

## 배포 순서
`web/`에서 실행합니다.

```bash
npx wrangler login
npx wrangler d1 create dealer-master-credits        # 출력된 database_id를 server/wrangler.jsonc에 넣기
npx wrangler d1 migrations apply dealer-master-credits --remote -c server/wrangler.jsonc
npx wrangler secret put TOSS_SECRET_KEY -c server/wrangler.jsonc   # test_sk_… 로 시작, 심사 후 live_sk_…
npx wrangler secret put ADMIN_TOKEN -c server/wrangler.jsonc       # 긴 무작위 문자열 (예: openssl rand -hex 32)
# server/wrangler.jsonc의 ALLOWED_ORIGINS를 실제 앱 주소로 바꾼 뒤
npx wrangler deploy -c server/wrangler.jsonc
```

시크릿 키와 ADMIN_TOKEN은 저장소나 앱 코드에 넣지 않습니다. 앱 빌드 설정은 GitHub 저장소의 Actions **Variables**에 넣습니다(배포 워크플로가 읽음, `web/DEPLOY.md`):

| 변수 | 값 | 없으면 |
|---|---|---|
| `NEXT_PUBLIC_CREDITS_API` | Worker 주소 (예: `https://dealer-master-credits.<계정>.workers.dev`) | 로컬 모드(구매 불가) |
| `NEXT_PUBLIC_TOSS_CLIENT_KEY` | 토스 클라이언트 키 `test_ck_…` / `live_ck_…` | 구매 버튼 비활성 |
| `NEXT_PUBLIC_ADFIT_UNIT` | 카카오 애드핏 광고 단위 ID | 배너 광고 없음 |
| `NEXT_PUBLIC_REWARDED_AD_UNIT` | Google Ad Manager 보상형 광고 단위 경로 (예: `/12345678/dealer-master-rewarded`) | 보상형 광고 없음. 설정하면 빌드가 GPT 도메인을 CSP에 넣습니다 |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | 문의 메일 (전자상거래법상 표시 의무) | 사업자 정보에 이메일 줄 없음 |
| `NEXT_PUBLIC_SUPPORT_PHONE` | 문의 전화 (전자상거래법상 표시 의무) | 사업자 정보에 전화 줄 없음 |

사업자 정보(상호·대표자·사업자등록번호·통신판매업 신고번호·주소)는 `src/lib/business.ts`에 있습니다.

`NEXT_PUBLIC_CREDITS_API`를 넣으면 빌드가 그 출처를 CSP `connect-src`에 자동으로 넣습니다(`scripts/build-sw.mjs`).

## 운영
- **테스트 결제**: 토스 테스트 키(`test_ck`/`test_sk`)로 실제 결제창을 띄우면 돈이 나가지 않습니다. 상점 → 충전 → 성공 화면 → 잔액 확인 → 관리자 환불까지 한 번 해 봅니다.
- **환불**: 
  ```bash
  curl -X POST "$API/v1/admin/refund" -H "Authorization: Bearer $ADMIN_TOKEN" \
    -H "Content-Type: application/json" -d '{"orderId":"dm_…","reason":"고객 요청"}'
  ```
  주문 번호는 사용자 상점의 "최근 내역"이나 토스 상점관리자에서 찾습니다. 계정 번호(`a_…`)는 상점의 복구 코드 칸에 보입니다.
- **원장 조회**: `npx wrangler d1 execute dealer-master-credits --remote -c server/wrangler.jsonc --command "SELECT * FROM ledger WHERE account_id='a_…'"`
- **가격·보상 변경**: `src/credits/catalog.ts` 한 곳만 바꾸고 앱과 서버를 함께 배포합니다. 서버가 먼저 나가야 옛 앱이 새 가격으로 주문해도 문제가 없습니다(가격은 언제나 서버 기준).
