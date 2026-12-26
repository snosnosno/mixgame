# 딜러 마스터 (Dealer Master)

포커 딜러를 위한 훈련 웹앱(PWA)입니다. https://dealermaster.site 에서 씁니다. 홀덤·오마하·스터드·드로우 18개 종목의 **쇼다운 판정 · 팟/사이드팟 계산 · 분배 · 진행 규칙**을 60초 드릴로 연습합니다. 한국어 우선, 영어 지원. 로그인 없이 브라우저에서 바로 쓰고, 한 번 열면 오프라인에서도 열립니다(크레딧을 켠 빌드에서는 판을 시작할 때 인터넷이 필요합니다).

- 18개 종목, 11가지 드릴, 종목별 규칙 요약, 규칙 가이드
- 3D 홀덤 딜링(한 핸드를 처음부터 끝까지 직접), 칩 카운트
- 모의 시험, 오답 노트
- 팟 리밋 POT! 계산기, 사이드팟 계산기
- 오늘의 믹스(8-Game·HORSE 로테이션), 기록 화면(정확도 히트맵·약점 분석)
- 판정 기준: APT 공개 룰 + TDA / Robert's Rules ([plan/06-house-rules.md](plan/06-house-rules.md))

최신 변경은 [plan/RELEASE_NOTES_3.15.0.md](plan/RELEASE_NOTES_3.15.0.md), 출시까지 남은 일은 [plan/LAUNCH_CHECKLIST.md](plan/LAUNCH_CHECKLIST.md)를 보세요.

## 저장소 구성

| 폴더 | 내용 |
|---|---|
| `web/` | 현재 앱: Next.js 16 정적 export, React 19, TypeScript. 실행·배포는 [web/README.md](web/README.md) |
| `plan/` | 기획·설계·로드맵·ADR. 시작점은 [plan/README.md](plan/README.md) |

## 빠른 시작

```bash
cd web
npm ci
npm run dev   # http://localhost:3000
```
