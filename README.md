# 딜러 마스터 (Dealer Master)

포커 딜러를 위한 무료 훈련 웹앱(PWA)입니다. 홀덤·오마하·스터드·드로우 15개 종목의 **쇼다운 판정 · 팟/사이드팟 계산 · 분배 · 진행 규칙**을 60초 드릴로 연습합니다. 한국어 우선, 영어 지원. 로그인 없이 브라우저에서 바로 쓰고, 한 번 열면 오프라인에서도 동작합니다.

- 15개 종목, 11가지 드릴, 종목별 규칙 요약
- 팟 리밋 POT! 계산기, 사이드팟 계산기
- 오늘의 믹스(8-Game·HORSE 로테이션), 기록 화면(정확도 히트맵·약점 분석)
- 판정 기준: APT 공개 룰 + TDA / Robert's Rules ([plan/06-house-rules.md](plan/06-house-rules.md))

최신 변경은 [plan/RELEASE_NOTES_3.0.0.md](plan/RELEASE_NOTES_3.0.0.md)를 보세요.

## 저장소 구성

| 폴더 | 내용 |
|---|---|
| `web/` | 현재 앱: Next.js 16 정적 export, React 19, TypeScript. 실행·배포는 [web/README.md](web/README.md) |
| `plan/` | 기획·설계·로드맵·ADR. 시작점은 [plan/README.md](plan/README.md) |
| `lib/`, `docs/` | 이전 Flutter 앱(PL OMAHA 연습)과 그 빌드 결과. 참고용이며 정리 예정(plan/01-product.md D7) |

## 빠른 시작

```bash
cd web
npm ci
npm run dev   # http://localhost:3000
```
