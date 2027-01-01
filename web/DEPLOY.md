# 배포 (Cloudflare Pages)

> 판매를 켜기까지 사용자가 할 일 전체는 `plan/LAUNCH_CHECKLIST.md`에 순서대로 있습니다.

main에 push하면 GitHub Actions(`.github/workflows/web.yml`)가 순서대로 실행합니다.

1. 검사(lint·타입·테스트·빌드)와 e2e. PR에서 같은 내용으로 통과한 e2e는 건너뜁니다(`.github/scripts/e2e-plan.sh`)
2. 둘 다 통과하면 `deploy` 작업이 사이트를 빌드해 Cloudflare Pages 프로젝트 `dealer-master`에 올립니다.
   - 주소: `https://dealermaster.site` (가비아 등록, 예비 주소 `https://dealer-master.pages.dev`)
   - 프로젝트가 없으면 처음 배포 때 만듭니다.

시크릿이 없으면 `deploy` 작업은 건너뜁니다(실패로 표시되지 않음). **2026-12-27 현재 시크릿이 없어 자동 배포는 꺼져 있습니다.** main CI가 통과하면 그 실행의 `web-out`(main에서만 만들고 30일 보관)을 직접 올립니다(Windows에서 만든 `out/`은 파일 이름이 달라 404가 나므로 올리지 않습니다).
```bash
gh run download <main CI 실행 번호> --repo snosnosno/mixgame -n web-out -D <새 폴더>
npx wrangler pages deploy <새 폴더> --project-name=dealer-master --branch=main
```

## 처음 한 번 (5분)

### 1. Cloudflare에서 값 두 개 준비
1. https://dash.cloudflare.com 에 가입하거나 로그인합니다(무료).
2. **계정 ID**: 대시보드 오른쪽 아래 "Account ID"를 복사합니다(Workers & Pages 화면에도 있음).
3. **API 토큰**: 오른쪽 위 프로필 → My Profile → API Tokens → Create Token → "Custom token"에서
   - 권한: `Account` · `Cloudflare Pages` · `Edit`
   - (크레딧 서버도 이 토큰으로 배포하려면) `Account` · `Workers Scripts` · `Edit`, `Account` · `D1` · `Edit`
   - Create → 표시된 토큰을 복사합니다. 이 값은 한 번만 보입니다.

### 2. GitHub 저장소에 넣기
저장소 → Settings → Secrets and variables → Actions

- **Secrets** 탭 → New repository secret:
  - `CLOUDFLARE_API_TOKEN` = 위 토큰
  - `CLOUDFLARE_ACCOUNT_ID` = 계정 ID
- **Variables** 탭 → New repository variable. 필요한 것만 넣고, 넣지 않으면 그 기능이 꺼집니다. 값은 페이지에 그대로 실리므로 공개해도 되는 값만 넣습니다.

| 변수 | 값 | 언제 |
|---|---|---|
| `NEXT_PUBLIC_SUPPORT_EMAIL` | 문의 메일 | **지금** (전자상거래법상 표시 의무) |
| `NEXT_PUBLIC_SUPPORT_PHONE` | 문의 전화 | **지금** (같은 이유) |
| `NEXT_PUBLIC_CREDITS_FROM` | 시작일(`2027-01-15`) | 크레딧을 켜기 7일 전까지. 홈에 안내가 나옴 |
| `NEXT_PUBLIC_CREDITS_ENABLED` | `1` | 크레딧·전 종목 잠금·상점을 켤 때. 비우면 모든 종목이 무료이고, 보상형 광고는 없습니다 |
| `NEXT_PUBLIC_CREDITS_API` | 크레딧 서버 주소 | 서버 배포 뒤 (`server/README.md`) |
| `NEXT_PUBLIC_PAYMENT_PROVIDER` | `portone`. 그 밖의 값이면 구매 버튼이 꺼짐 | 결제를 열 때(`server/README.md` "포트원으로 받기") |
| `NEXT_PUBLIC_PORTONE_STORE_ID`, `NEXT_PUBLIC_PORTONE_CHANNEL_KEY`, `NEXT_PUBLIC_PORTONE_METHODS`, `NEXT_PUBLIC_PORTONE_TEST` | 포트원 상점 아이디, 채널 키, 계약된 결제 수단, 테스트 채널이면 `1` | 결제를 열 때 |
| `NEXT_PUBLIC_PORTONE_PG` | 카드 채널이 이니시스면 `inicis`(약관의 이름). 없으면 KICC | 이니시스로 열 때 |
| `NEXT_PUBLIC_BANK_TRANSFER` | `1`이면 상점에 계좌이체가 나옴. 서버에 `BANK_ACCOUNT`도 필요 | 계좌이체를 열 때(`server/README.md` "계좌이체로 받기") |
| `NEXT_PUBLIC_ADFIT_UNIT` | 애드핏 광고 단위 ID | 애드핏 승인 뒤 |
| `NEXT_PUBLIC_REWARDED_AD_UNIT` | Ad Manager 보상형 광고 단위 경로 | Ad Manager 설정 뒤 |

**배포 전에 `NEXT_PUBLIC_CREDITS_ENABLED` 값을 확인합니다.** `1`이면 `web-out`도 상점이 열린 빌드입니다(2026-12-31 현재 `1`이고, 구매는 `off`로 닫혀 있습니다).

변수는 빌드할 때 들어갑니다. 값을 바꾸면 CI를 다시 실행하고, 그 실행의 `web-out`을 배포해야 사이트에 반영됩니다.

결제를 여는 순서는 `server/README.md` "포트원으로 받기"에 있습니다.

`NEXT_PUBLIC_CREDITS_API` 없이 켜면 구매는 막히고 기기 안에서만 적립되므로, 판매하려면 서버를 먼저 배포합니다.

### 3. 배포
- Actions 탭 → "Web (Next.js)" → 마지막 main 실행 → "Re-run all jobs"를 누릅니다.
- 다음부터는 main에 합칠 때마다 자동으로 배포됩니다.

## 심사용 사이트 (테스트 결제창을 켠 빌드)
main CI는 `web-out` 옆에 크레딧과 **테스트 결제창**을 켠 `web-out-review`도 올립니다. 실사이트의 구매를 닫아 둔 채 결제사 심사관에게 결제창까지 보여 줄 때 씁니다. 결제창은 포트원의 KICC 테스트 채널이라 돈이 나가지 않고, 운영 서버가 테스트 결제를 거절해 크레딧도 들어가지 않습니다.
```bash
gh run download <main CI 실행 번호> --repo snosnosno/mixgame -n web-out-review -D review-out
npx wrangler pages deploy review-out --project-name=dealer-master --branch=review
```
주소는 `https://review.dealer-master.pages.dev`이고, 크레딧 서버의 `ALLOWED_ORIGINS`와 Supabase Redirect URLs에 이미 들어가 있습니다(Pages 미리보기 주소는 검색에 노출되지 않습니다).

## 도메인 (선택)
Cloudflare → Workers & Pages → dealer-master → Custom domains에서 연결합니다.
도메인을 바꾸면 `server/wrangler.jsonc`의 `ALLOWED_ORIGINS`에도 새 주소를 넣고 서버를 다시 배포합니다.

## 예전 GitHub Pages
이전 Flutter 앱(`lib/`, `docs/`)은 3.13.0에서 main에서 지웠습니다(2026-12-22 사용자 결정, plan/01-product.md D7). **GitHub Pages는 아직 켜져 있어** 옛 사이트(snosnosno.github.io/mixgame)가 열리고, main에 합칠 때마다 `pages build and deployment`가 실패합니다. 저장소 Settings → Pages에서 직접 꺼야 합니다. 옛 코드는 `archive/flutter-app` 브랜치(지우기 직전 main)에 있습니다.
