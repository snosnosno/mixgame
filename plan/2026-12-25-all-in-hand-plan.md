# "올인 한 판" 구현 계획

설계: [2026-12-25-all-in-hand-design.md](2026-12-25-all-in-hand-design.md) · 브랜치 `docs/all-in-hand-design`

**방식**: 기존 연습 화면(사이드팟·쇼다운·분배의 `Play`)을 그대로 이어 붙이고, 새 코드는 문제 만들기·단계 진행·채점·정산에만 쓴다.

## 공통 조건
- 종목 `nlhe`·`plo`·`plo8`, 3~6명, 한 판 3문제, 문제당 4점, 시간 제한 없음, 한 판 1크레딧.
- 새 의존성 없음. 연습 이름과 힌트에 "사이드팟" 금지. 한·영 문구 모두 추가.
- 기존 시험 번호와 날짜의 출제가 바뀌면 안 된다.

## 작업
1. **출제 고정 테스트** (`drills/exam/exam.test.ts`, `drills/daily/daily.test.ts`): 새 연습 등록 전에 기대값을 뽑아 둔다.
2. **문제와 채점** (`poker/showdown.ts`의 `showdownAmong(result, seats)`, `drills/payout/payout.ts`의 `changedUp` 공개, 새 파일 `drills/allInHand/allInHand.ts`)
   - `generateAllInHand(spec, rng, { players }, rules): AllInHandQuestion`
   - `startAllInHand(q)`, `advance(q, a)`, `awardAt(q, a)`, `allInHandMarks(q, a)`, `allInHandPoints(q, a)`
   - 설계와 다른 점: 팟마다 핸드를 다시 계산하지 않고, 한 번 계산한 결과에서 자격자만 골라 승자를 정한다. 결과는 같고 계산이 줄어든다. 자격자만 따로 넣은 `showdown` 결과와 같은지 테스트로 확인한다.
3. **팟 만들기 화면** (`SidePotDrill.tsx`): 팟 한 줄 탭, 좌석 눌러 자격자 선택, 키패드 고정. 기존 e2e(`sidePot`·`notes`·`report`)를 좌석 누르기로 고친다.
4. **단계 화면** (새 파일 `AllInHandDrill.tsx`, `ShowdownDrill.tsx`에 자격 없는 좌석·폴드 표시, 분배 해설 숨김)
5. **문제 수로 끝나는 판** (`drills/types.ts`의 `questions?`, `DrillRunner.tsx`의 `finish(list)`, 상태 막대, 종료 제목, 마지막 버튼)
6. **등록과 문구**, `DAILY_SKIPS`, `06-house-rules.md`에 팟 지급 순서(미확인) 기록.
7. **화면 테스트** `e2e/allInHand.spec.ts`: 3문제 완주, 틀린 뒤 이어 가기, "로우 없음", 키보드 완주, 375×812·375×667에서 팟 3개.

## 특히 볼 것
- 마지막 문제를 맞혔을 때 자동 넘김이 마지막 점수를 빠뜨리지 않는가.
- 마지막 문제에서 "결과 보기"를 두 번 눌러도 기록이 한 번만 저장되는가.
- 금액이 같은 팟이 둘일 때 자격자 짝 채점.
- 앞 팟의 칩과 되돌리기 기록이 다음 팟에 남지 않는가.
- 기존 60초 연습의 동작이 그대로인가.
