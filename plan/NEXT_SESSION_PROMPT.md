# 다음 세션 프롬프트 (3.9.0 출시 준비 이후)

아래 블록을 새 세션에 그대로 붙여 넣습니다. "이번에 할 일"만 원하는 대로 바꾸면 됩니다.

```
mixgame(딜러 마스터) 다음 작업을 이어서 해 줘. 한국어로.

## 시작
1. 저장소 C:\Users\user\Desktop\random_card\mixgame (GitHub snosnosno/mixgame), 앱은 web/, 크레딧 서버는 web/server/ 야.
2. CLAUDE.md → plan/04-roadmap.md(체크 안 된 항목과 진행 기록 마지막 줄) 순서로 읽어. 판정 규칙 기준은 plan/06-house-rules.md, 배포와 공개 변수는 web/DEPLOY.md, 크레딧 서버는 web/server/README.md야.
3. 최신 main은 `git fetch origin +refs/heads/main:refs/remotes/origin/main` 으로 받고, origin/main에서 새 브랜치를 만들어.

## 이번에 할 일
1. plan/LAUNCH_CHECKLIST.md 에서 내가 어디까지 했는지 물어보고, 막힌 단계를 같이 풀어 줘.
2. 법률 자문이나 토스 심사에서 고칠 문구가 나왔으면 약관·환불·상점 화면에 반영해 줘.
3. 끝나면 로드맵에서 다음 작업 후보를 3개 이하로 추천해 줘.

## 지금 상태
- 실사이트: https://dealermaster.site (Cloudflare Pages `dealer-master`, 예비 주소 https://dealer-master.pages.dev)
- 버전 3.9.0. 판당 크레딧(ADR-0007)·구매 회원 로그인(ADR-0008)·더블보드까지 코드는 다 있지만 크레딧은 꺼져 있고, 전 종목 무료야.
- 출시에 남은 일은 모두 내 신청·설정이고 순서는 plan/LAUNCH_CHECKLIST.md, 신청서 초안은 plan/launch/ 에 있어.
- 크레딧 서버는 web/에서 `npm run server:setup` 하나로 배포해(다시 실행하면 남은 단계만).
- 토스 심사용 사이트는 main CI의 `web-out-review`를 Pages `review` 브랜치로 올린 https://review.dealer-master.pages.dev 야.
- Supabase 프로젝트는 `dealermaster`(tmktvtyjmaaafnsmyiya, 서울). 실제 토스 결제·환불과 실제 광고 시청은 아직 확인하지 못했어.

## 이미 정한 것 (다시 묻거나 권하지 말 것)
- 도메인은 dealermaster.site로 정했고, 도전 링크는 안 만들어.
- 배포는 직접 배포로 해. GitHub Secrets 자동 배포는 안 써.
- 스터드 카드 부족 연습은 뺐고, 드로우 카드 부족은 유지해.

## 작업 규칙
- 로컬 커밋은 물어보지 않고 해도 돼. push·PR·머지·배포는 내가 말할 때만 해.
- 토큰·시크릿은 채팅이나 파일에 쓰지 마.
- 화면 문구는 web/src/i18n/messages.ts에 한/영을 함께 넣고, 소스 파일의 줄바꿈(CRLF/LF)은 그대로 둬.
- 판정·계산을 바꾸면 테스트를 붙여. 화면을 바꾸면 390px·1280px로 직접 확인해.
- 끝낼 때 web/에서 lint · typecheck · test · build · e2e를 돌리고 결과를 알려 줘.

## 배포 순서 (내가 배포하라고 하면)
1. push·PR → CI의 check·e2e 통과 확인 → 머지 → main CI 통과 확인
2. `gh run download <main의 CI 실행 번호> --repo snosnosno/mixgame -n web-out -D <새 폴더>`
3. web/에서 `npx wrangler pages deploy <폴더> --project-name=dealer-master --branch=main`
4. 실사이트 확인. 이 PC에서 만든 out/은 파일 이름이 달라 404가 나니 배포하지 마.
```

## 사용자가 할 일

`plan/LAUNCH_CHECKLIST.md`의 0~7단계. 기다림이 긴 토스 가맹 신청(4), 광고 신청(5), 법률 자문(6)을 먼저 넣어 두면 좋습니다.
