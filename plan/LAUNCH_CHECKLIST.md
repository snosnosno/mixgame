# 출시 체크리스트

여기서 출시는 구매를 열고 정식으로 알리는 것입니다. 앱은 이미 [dealermaster.site](https://dealermaster.site/)에 공개되어 있습니다. 2027-01-02에 포트원 기준으로 다시 썼습니다. 페이앱·토스 때의 내용은 이 파일의 이전 기록에 있습니다.

## 사람이 할 일
- [ ] 결제사 계약 하나 이상(KICC, 카카오페이, 토스페이, 이니시스를 포트원으로 신청함). 하나만 되어도 그 수단으로 엽니다
- [ ] 게임물관리위원회에 등급분류 대상인지 문의: [보낼 글](launch/skin-shop-notices.md)
- [ ] 법률 상담 1회: [질문지](launch/legal-review-questions.md)
- [ ] 판매를 열기 직전 Supabase를 Pro로 바꾸고 유출된 비밀번호 차단 켜기(무료 요금제는 자동 백업이 없고, 쓰지 않으면 멈춤)
- [ ] 오류 알림을 받을 메일 주소 확인(Cloudflare가 보낸 확인 메일의 링크 누르기)

## 여는 순서
1. 계약된 결제사에 맞춰 GitHub Variables를 넣습니다. 이름과 값은 [서버 README의 "포트원으로 받기"](../web/server/README.md)에 있습니다.
2. 서버를 먼저, 사이트를 나중에 배포합니다. 마이그레이션은 서버 배포 전에 적용합니다.
   ```bash
   npx wrangler d1 migrations apply dealer-master-credits --remote -c server/wrangler.jsonc
   npx wrangler deploy -c server/wrangler.jsonc
   gh run download <main CI 실행 번호> --repo snosnosno/mixgame -n web-out -D <새 폴더>
   npx wrangler pages deploy <새 폴더> --project-name=dealer-master --branch=main
   ```
   GitHub에 Cloudflare 키가 없어 CI의 `deploy`는 성공으로 보여도 배포하지 않습니다.
3. 가장 싼 상품(3,900원)을 사서 크레딧이 들어오는지 보고, 운영자 화면에서 환불합니다. 크레딧을 일부 쓴 뒤의 부분 환불도 한 번 봅니다.
4. 이상이 없으면 출시 노트를 내고 알립니다.

## 문제가 생기면
- 새 결제 막기: GitHub Variables의 `NEXT_PUBLIC_PAYMENT_PROVIDER`를 `off`로 바꾸고 다시 빌드해 사이트를 배포합니다.
- 되돌리기: 사이트는 Cloudflare Pages의 이전 배포로, 서버는 `npx wrangler rollback`으로 되돌립니다. 마이그레이션은 되돌리지 않습니다.
- 결제 기록 복구: 서버 README의 "결제 기록 백업".

## 나중에 해도 되는 일
- 스킨 판매: 결제사와 포트원에 상품 추가를 알리고 답을 받은 뒤 켭니다([설계](2027-01-01-skin-shop-design.md)).
- 광고: [신청 글](launch/ads-application.md)
