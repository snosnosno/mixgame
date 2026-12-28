# 다음 세션 프롬프트 (3.16.0 이후)

아래 블록을 새 세션에 그대로 붙여 넣습니다. "이번에 할 일"만 원하는 대로 바꾸면 됩니다.

```
mixgame(딜러 마스터) 다음 작업을 이어서 해 줘. 한국어로.

## 시작
1. 저장소 C:\Users\user\Desktop\random_card\mixgame (GitHub snosnosno/mixgame), 앱은 web/, 크레딧 서버는 web/server/ 야.
2. CLAUDE.md → plan/04-roadmap.md(체크 안 된 항목과 진행 기록 마지막 줄) 순서로 읽어. 판정 규칙 기준은 plan/06-house-rules.md, 배포와 공개 변수는 web/DEPLOY.md, 크레딧 서버는 web/server/README.md야.
3. 최신 main은 `git fetch origin +refs/heads/main:refs/remotes/origin/main` 으로 받고, origin/main에서 새 브랜치를 만들어.

## 이번에 할 일
1. 아래 "내가 정할 것"에 내가 답한 것부터 구현해 줘. 답하지 않은 것은 만들지 말고 다시 물어봐.
2. plan/LAUNCH_CHECKLIST.md 에서 내가 어디까지 했는지 물어보고, 막힌 단계를 같이 풀어 줘.
3. 끝나면 로드맵에서 다음 작업 후보를 3개 이하로 추천해 줘.

## 내가 정할 것 (답한 것만 진행)
- 딜링: 셔플 순서(리플·리플·스트립·리플·컷)와 테이블 탭이 내 매장 방식과 맞는지
- 매장·아카데미 단체 코드: 1인당 가격

## 지금 상태
- 실사이트: https://dealermaster.site (Cloudflare Pages `dealer-master`, 예비 주소 https://dealer-master.pages.dev)
- 버전 3.16.0(plan/RELEASE_NOTES_3.16.0.md). 상점은 페이앱 실결제로 열려 있고, 실제 결제·환불과 가입 확인 메일은 내가 2026-12-27에 확인했어. 확인한 상태는 plan/LAUNCH_CHECKLIST.md 맨 위에 있어.
- 3D 딜링 /dealing/(홀덤, 숏덱, PLO 4·5·6장, PLO8, 빅 O, 더블보드 홀덤·PLO·PLO8): 로직 web/src/dealing/, 화면 web/src/components/dealing/, 설계 plan/2026-12-26-holdem-dealing-design.md, plan/2026-12-27-dealing-variants-design.md, plan/2026-12-28-dealing-more-games-design.md. 실제 휴대폰의 던지기·끌기, 소리, 진동은 내가 아직 확인하지 않았어.
- 3D e2e는 CI에 GPU가 없어 느려. 로컬에서는 `--workers=4` 이하로 돌려.
- 3.10~3.12에서 추가: 규칙 가이드 /learn/, 모의 시험 /exam/, 오답 노트 /notes/, 소개 /about/, 홈 화면 추가 안내, 판정 오류 신고 링크(문의 메일 NEXT_PUBLIC_SUPPORT_EMAIL이 있어야 보임). 출시 노트는 plan/RELEASE_NOTES_3.1x.0.md.
- 판 시작 크레딧 처리는 모든 화면이 components/credits/usePaidStart.ts, 오늘의 믹스·모의 시험은 components/daily/segments.ts를 같이 써.
- 출시에 남은 일은 모두 내 신청·설정이고 순서는 plan/LAUNCH_CHECKLIST.md, 신청서 초안은 plan/launch/ 에 있어.
- 크레딧 서버는 web/에서 `npm run server:setup` 하나로 배포해(다시 실행하면 남은 단계만).
- 심사용 사이트는 main CI의 `web-out-review`를 Pages `review` 브랜치로 올린 https://review.dealer-master.pages.dev 야.
- Supabase 프로젝트는 `dealermaster`(tmktvtyjmaaafnsmyiya, 서울). 크레딧을 일부 쓴 뒤의 부분 환불과 실제 광고 시청은 아직 확인하지 못했어.

## 이미 정한 것 (다시 묻거나 권하지 말 것)
- 도메인은 dealermaster.site로 정했고, 도전 링크는 안 만들어.
- 배포는 직접 배포로 해. GitHub Secrets 자동 배포는 안 써.
- 스터드 카드 부족 연습은 뺐고, 드로우 카드 부족은 유지해.
- 화면 문구에 APT·TDA 같은 브랜드명은 쓰지 않아("표준 규칙"으로). 내부 문서(plan/)의 근거 표기는 그대로 둬도 돼.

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

`plan/LAUNCH_CHECKLIST.md`의 0~7단계. 기다림이 긴 페이앱 심사(3), 광고 신청(5), 법률 자문(6)을 먼저 넣어 두면 좋습니다.
