# 다음 세션 프롬프트 (3.8.2 이후)

아래 블록을 새 세션에 그대로 붙여 넣습니다. "이번에 할 일"만 원하는 대로 바꾸면 됩니다.

```
mixgame(딜러 마스터) 3.8.2 다음 작업을 이어서 해 줘. 한국어로.

## 시작
1. 저장소 C:\Users\user\Desktop\random_card\mixgame (GitHub snosnosno/mixgame), 앱은 web/ 이야.
2. CLAUDE.md → plan/04-roadmap.md(체크 안 된 항목과 진행 기록 마지막 줄) → plan/RELEASE_NOTES_3.8.2.md 순서로 읽어. 판정 규칙 기준은 plan/06-house-rules.md야.
3. 최신 main은 `git fetch origin +refs/heads/main:refs/remotes/origin/main` 으로 받고, origin/main에서 새 브랜치를 만들어. 로컬 브랜치 docs/next-session-prompt에 있는 이 문서 커밋도 새 PR에 함께 넣어.

## 이번에 할 일
1. 실사이트에 문의 메일이 안 보이는 문제 고치기.
   - 원인: 직접 배포에 쓰는 web-out은 .github/workflows/web.yml의 check 작업이 만드는데, 그 빌드 단계에 NEXT_PUBLIC_* 값이 전달되지 않아. deploy 작업에만 있어.
   - 저장소 변수 NEXT_PUBLIC_SUPPORT_EMAIL은 이미 등록돼 있어. check 빌드에 공개 변수를 넘기고, 다른 변수가 비어 있을 때 테스트와 화면이 그대로인지 확인해.
   - 이걸 고쳐야 나중에 광고 단위(NEXT_PUBLIC_REWARDED_AD_UNIT)를 등록해도 광고가 켜져.
2. 끝나면 로드맵에서 다음 작업 후보를 3개 이하로 추천해 줘.

## 지금 상태
- 실사이트: https://dealer-master.pages.dev (Cloudflare Pages)
- 크레딧·결제는 꺼 놓았고 전 종목 무료야. 광고는 3판마다 1회로 구현했지만 광고 단위가 없어서 아직 안 나와.
- 쇼다운 순서는 홈 "공통"과 세븐 카드 스터드에만 있고, 오늘의 믹스에는 안 나와.
- 다른 종목용 쇼다운 순서 코드(드로우·라즈 분기)는 메뉴에서 안 쓰지만 남겨 뒀어.

## 이미 정한 것 (다시 묻거나 권하지 말 것)
- 도메인은 나중에 사고, 도전 링크는 안 만들어.
- 배포는 직접 배포로 해. GitHub Secrets 자동 배포는 안 써.
- 스터드 카드 부족 연습은 뺐고, 드로우 카드 부족은 유지해.

## 작업 규칙
- 로컬 커밋은 물어보지 않고 해도 돼. push·PR·머지·배포는 내가 말할 때만 해.
- 토큰·시크릿은 채팅이나 파일에 쓰지 마.
- 화면 문구는 web/src/i18n/messages.ts에 한/영을 함께 넣고, 소스 파일의 줄바꿈(CRLF/LF)은 그대로 둬.
- 판정·계산을 바꾸면 테스트를 붙여. 화면을 바꾸면 390px·1280px로 직접 확인해.
- 끝낼 때 web/에서 lint · typecheck · test · build · e2e를 돌리고 결과를 알려 줘.

## 배포 순서 (내가 배포하라고 하면)
1. push·PR → CI의 check·e2e 통과 확인 → 머지 → PR 커밋과 origin/main 내용이 같은지 비교
2. `gh run download <PR의 CI 실행 번호> --repo snosnosno/mixgame -n web-out -D <새 폴더>`
3. web/에서 `npx wrangler pages deploy <폴더> --project-name=dealer-master --branch=main`
4. 실사이트 확인. 이 PC에서 만든 out/은 파일 이름이 달라 404가 나니 배포하지 마.
```

## 사용자가 할 일

- 광고: Google Ad Manager 계정과 보상형 광고 단위 만들기
- 나중에: 도메인 구입, 결제를 켤 때 토스페이먼츠 가맹 심사와 크레딧 서버 배포
