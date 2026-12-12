# 다음 세션 프롬프트 (3.7.1 이후)

웹 앱은 **3.7.1**이고 main에 머지됐습니다(PR #37, 2026-12-12). 출시 노트는 [3.5.0](RELEASE_NOTES_3.5.0.md), [3.6.0](RELEASE_NOTES_3.6.0.md), [3.7.0](RELEASE_NOTES_3.7.0.md), [3.7.1](RELEASE_NOTES_3.7.1.md)입니다. 아래 "붙여 넣을 프롬프트"를 새 세션에 붙여 넣어 시작합니다.

## 지금 상태 요약
- **3.5.0** 딜러 등급 8단계, 배지 14종, 판별 등급, 연속 정답 연출, 오늘의 믹스 연속 출석
- **사업 기획** `plan/08-business.md`: 수익 모델은 크레딧 + 광고. §9에 구현 현황이 있습니다.
- **3.6.0** 크레딧·결제
  - 홀덤(NLH·숏덱)만 무료입니다. 나머지 5묶음(오마하, 오마하 하이로, 스터드, 2-7, 바두기)은 100크레딧 영구 해제, 10크레딧 오늘만, 쇼다운 하루 1판 무료 체험입니다.
  - 원장 `web/src/credits`, 상점 `/store/`, 약관 `/terms/`
  - 크레딧 서버 `web/server`: Cloudflare Worker + D1, 토스페이먼츠 승인·환불. 설계는 ADR 0005, 배포 방법은 `web/server/README.md`
- **3.7.0** 보상형 광고(Google Ad Manager GPT): +2크레딧, 하루 5번, 30초 간격. 상점과 잠금 화면에 버튼이 있습니다.
- **3.7.1** 출시 준비
  - 사업자 정보(`web/src/lib/business.ts`)를 홈 푸터와 약관에 표시합니다. 상호 스노스튜디오, 사업자등록번호 107-37-40217, 통신판매업 제2026-인천부평-0255호. 주민등록번호와 생년월일은 절대 넣지 않습니다.
  - 개인정보 처리방침 `/privacy/`
  - main에 합치면 Cloudflare Pages(`dealer-master`)로 배포하는 작업(`.github/workflows/web.yml`의 `deploy`). GitHub 시크릿이 없으면 건너뜁니다.
  - 배포 방법은 `web/DEPLOY.md`에 있습니다.
- **배포 현황:** 아직 새 앱은 공개되지 않았습니다.
  - Netlify(`plomaha`)는 PR 미리보기만 새 앱이고, 프로덕션은 예전 Flutter 앱(`docs/`)입니다.
  - Cloudflare는 아직 연결하지 않았습니다. 클라우드 세션에서는 `api.cloudflare.com`이 네트워크 정책에 막혀 있고, 사용자는 토큰을 채팅이나 카드로 주지 않기로 했습니다. **사용자 컴퓨터에서 진행하기로 했습니다.**

## 사용자가 할 일 / 정할 것
1. **Cloudflare 배포는 사용자 컴퓨터에서:** Windows의 `C:\Users\user\Desktop\random_card`를 Claude 데스크톱 앱 → 설정 → Claude Code → Remote Control에 추가합니다. 이 폴더에 mixgame이 클론되어 있는지 확인해야 합니다.
2. **문의 이메일·전화번호 (전자상거래법상 표시 의무):** 정해서 알려 주면 GitHub Actions Variables `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_SUPPORT_PHONE`에 넣습니다.
3. **Netlify 프로덕션:** 예전 앱을 둘지, 새 앱으로 바꿀지, Cloudflare로 옮긴 뒤 끌지 정합니다.
4. **토스페이먼츠:** 가맹 심사와 키 발급. 사업자 등록과 통신판매업 신고는 끝났습니다.
5. **광고 계정:** 카카오 애드핏 광고 단위, Google Ad Manager 보상형 광고 단위.
6. **법률 검토:** 판매 전에 약관, 환불, 크레딧 유효기간, 사행성을 검토합니다.

---

## 붙여 넣을 프롬프트

```
딜러 마스터(Dealer Master) 3.7.1 이후 작업을 이어서 해줘. 한국어로 대화해.
먼저 CLAUDE.md, plan/NEXT_SESSION_PROMPT.md, plan/08-business.md §9, web/DEPLOY.md, web/server/README.md를 읽어.

## 지금 상태
- 3.7.1이 main에 머지됨(PR #37). 크레딧(홀덤만 무료, 나머지 5묶음 크레딧), 토스 결제 서버(web/server, Cloudflare Worker+D1), 애드핏 배너, Google Ad Manager 보상형 광고, 사업자 정보 표시, 개인정보 처리방침, Cloudflare Pages 자동 배포 워크플로까지 코드 완료.
- 아직 아무 데도 새 앱이 공개되지 않음. Netlify(plomaha) 프로덕션은 예전 Flutter 앱(docs/), PR 미리보기만 새 앱.
- 클라우드 세션에서는 api.cloudflare.com이 막혀 있고, 나는 토큰을 채팅이나 카드로 주지 않기로 했음. 그래서 Cloudflare 작업은 내 컴퓨터(Windows, C:\Users\user\Desktop\random_card)에서 Remote Control로 진행하기로 함.

## 할 일 (순서대로)
1. 내 컴퓨터 폴더 연결: list_computer_folders → request_computer_folder. 목록에 없으면 데스크톱 앱 Remote Control에 폴더를 추가하라고 안내해 줘. 연결되면 그 폴더에 mixgame(snosnosno/mixgame) main이 있는지 확인하고, 없으면 클론해.
2. Cloudflare Pages 배포 (내 컴퓨터에서)
   - web/에서 npm ci → npx wrangler login(브라우저 로그인은 내가 함) → npm run build
   - npx wrangler pages project create dealer-master --production-branch=main
   - npx wrangler pages deploy out --project-name=dealer-master --branch=main
   - https://dealer-master.pages.dev 에서 홈, 잠금 화면, 상점, /privacy/, /terms/와 CSP(콘솔 오류) 확인.
   - 자동 배포가 필요하면 GitHub 시크릿 CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID를 내가 직접 넣도록 안내해 줘. 값은 채팅에 쓰지 않음.
3. 문의 이메일·전화번호를 물어보고, GitHub Actions Variables(NEXT_PUBLIC_SUPPORT_EMAIL, NEXT_PUBLIC_SUPPORT_PHONE)에 넣는 방법을 안내하거나 로컬 빌드에 넣어 다시 배포해.
4. Netlify 프로덕션을 어떻게 할지 물어봐(새 앱으로 전환 / 그대로 / 끄기).
5. 크레딧 서버 배포는 토스 키가 준비되면 진행: web/server/README.md 순서대로(d1 create → database_id → migrations apply → secret put TOSS_SECRET_KEY·ADMIN_TOKEN → ALLOWED_ORIGINS에 실제 주소 → deploy). 시크릿은 내가 터미널에 직접 입력하고, 채팅이나 저장소에는 넣지 않음. 그다음 NEXT_PUBLIC_CREDITS_API, NEXT_PUBLIC_TOSS_CLIENT_KEY를 넣고 다시 배포한 뒤, 테스트 키로 충전 → 잔액 → 관리자 환불까지 확인.
6. 광고 단위(NEXT_PUBLIC_ADFIT_UNIT, NEXT_PUBLIC_REWARDED_AD_UNIT)가 생기면 넣고 다시 배포한 뒤, 실제 광고와 적립을 휴대폰과 PC에서 확인.

## 규칙
- 작업 브랜치에서 커밋·push하고, PR은 내가 요청할 때만 만들어.
- 사업자 서류의 주민등록번호와 생년월일은 절대 코드, 커밋, 로그에 넣지 마.
- 시크릿(토스 시크릿 키, ADMIN_TOKEN, Cloudflare 토큰)은 저장소, 채팅, 앱 코드에 넣지 마.
- UI를 바꾸면 390px와 1280px 스크린샷으로 확인하고, lint·typecheck·test·build·e2e를 통과시켜.

## 알려진 한계 (필요하면 개선)
- 로컬 모드 크레딧은 기기에서 고칠 수 있음. 익명 계정을 새로 만들면 첫 방문 보너스를 반복해서 받을 수 있음.
- 크레딧 유효기간은 약관에만 있고 아직 적용하지 않음. 로그인 없음(복구 코드로 대신함).
- 웹 보상형 광고는 시청을 서버가 검증할 수 없음(상한으로 제한). GPT CSP는 도메인 허용 목록 방식(Google 공식 방식은 nonce).
- Permissions-Policy가 payment=()임(토스 결제창은 리다이렉트 방식이라 지금은 문제없음. 배포 후 확인 필요).
- M4 후보: 모의 시험·수료증, 테마, 연속 기록 보호권, 초대·오류 신고 보상, 매장 해제 코드, 결과 공유 카드.
```
