# 광고 신청 안내

연습 화면에는 광고가 나오지 않습니다(원칙). 배너는 홈·결과 화면, 보상형 광고는 사용자가 "광고 보고 +2 크레딧"을 누를 때만 나옵니다.

## 카카오 애드핏 (배너) — https://adfit.kakao.com
1. 카카오 계정으로 가입 → **매체 관리 → 매체 등록**
   - 매체 유형: 웹, 매체명 `딜러 마스터`, URL `https://dealermaster.site`
   - 카테고리: 교육 (게임·도박 카테고리 선택하지 않기)
   - 매체 설명:
     ```
     포커 딜러 직무 교육용 문제 풀이 웹앱입니다. 쇼다운 판정, 팟 계산, 베팅 규칙을 연습합니다. 실제 돈이나 칩을 거는 기능은 없습니다.
     ```
2. 승인 뒤 **광고 단위 만들기** → 웹, 크기 `320x50`(모바일 배너) → 광고 단위 ID(`DAN-…`) 복사
3. GitHub Variables `NEXT_PUBLIC_ADFIT_UNIT` = `DAN-…`
4. 정산 정보(사업자·계좌)는 첫 정산 전에 입력합니다.

## Google Ad Manager (보상형 광고) — https://admanager.google.com
1. Google 계정으로 Ad Manager 가입(무료 버전). AdSense 계정 연결을 요구하면 같은 사이트로 AdSense 가입을 먼저 합니다.
2. 사이트 등록: `dealermaster.site` (Admin → Sites). 사이트 승인을 기다립니다.
3. **Inventory → Ad units → New ad unit**
   - 이름 `dealer-master-rewarded`, 크기 `Out-of-page`(보상형), 형식 **Rewarded**
   - 저장 후 "Ad unit code" 경로를 복사합니다: `/<네트워크 코드>/dealer-master-rewarded`
4. GitHub Variables `NEXT_PUBLIC_REWARDED_AD_UNIT` = 위 경로
5. 보상형 웹 광고는 처음에 채워지는 광고가 적을 수 있습니다. 광고가 없으면 앱은 "지금은 보여 줄 광고가 없습니다"를 보여 주고 보상을 주지 않습니다.

## 넣은 뒤
- 개인정보 처리방침에 광고 쿠키 고지는 이미 들어 있습니다(`/privacy/` 4·5항).
- 변수를 넣으면 빌드가 광고 도메인을 CSP에 자동으로 추가합니다. CI를 다시 실행하고 배포하면 반영됩니다.
