# 딜러 마스터 3.7.1

출시 준비: 사업자 정보, 개인정보 처리방침, 자동 배포.

## 사업자 정보 표시 (전자상거래법 제10조)
- 상호 스노스튜디오, 대표자, 사업자등록번호, 통신판매업 신고번호, 주소, 호스팅 제공자를 `src/lib/business.ts`에 넣었습니다. 주민등록번호와 생년월일은 넣지 않습니다.
- 홈 하단 푸터(이용약관 · 개인정보 처리방침 · 상점 링크), 약관, 개인정보 처리방침에 표시합니다. 공정거래위원회 "사업자 정보 확인" 링크도 있습니다.
- 문의 이메일과 전화는 빌드 설정(`NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_SUPPORT_PHONE`)으로 넣습니다. 이전의 `NEXT_PUBLIC_BUSINESS_INFO`는 없앴습니다.

## 개인정보 처리방침 `/privacy/` (한/영)
- 수집 항목과 목적, 보유 기간, 제3자 제공, 처리 위탁과 국외 이전(Cloudflare·토스페이먼츠·Google·카카오·GoatCounter), 쿠키 거부, 이용자 권리, 안전성 조치, 보호책임자, 권익침해 구제 기관.

## 자동 배포
- main에 push하면 검사와 e2e를 통과한 뒤 Cloudflare Pages `dealer-master`에 배포합니다(`.github/workflows/web.yml`의 `deploy` 작업).
- 저장소에 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID` 시크릿이 있어야 배포합니다. 시크릿이 없으면 건너뜁니다.
- 빌드 설정은 저장소 Actions Variables에서 읽습니다. 설정 방법은 `web/DEPLOY.md`에 있습니다.

## 테스트
- e2e: 홈 푸터의 사업자 정보, 개인정보 처리방침 이동, 약관의 사업자 정보.
- 390px·1280px, 한/영 모두 화면이 가로로 넘치지 않습니다.
