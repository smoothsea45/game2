# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 (테스트 50개) |
| 0 엔진 전환 | 설계 완료, 구현 0-1부터 |
| 1–7 | 대기 |

## 다음 작업
0단계 설계 완료: `docs/ENGINE.md`. 이번 세션은 작업 묶음 0-1 → 0-2 → 0-3 순서로 `implementer`에게 맡긴다.
- 0-1 골든 기록: `tests/golden/record.mjs`가 현재 `simulation.mjs`로 명령 순서(수동 생산·운송·판매, 위임, 빈터 약속 매입/면담 두 갈래)를 실행하고 일정 시각마다 지갑·재고·인물 위치·기록 문장을 `tests/golden/*.json`에 저장. 이후 새 엔진은 이 파일과 일치해야 한다.
- 0-2 `data/items.mjs`, `recipes.mjs`, `buildings.mjs`, `markets.mjs`, `scenario-hanji.mjs` 작성(형식은 ENGINE.md 3절). `world.mjs`의 `places`를 시나리오에서 만들도록 변경. 기존 테스트 통과 유지.
- 0-3 `engine/ledger.mjs`(문자열 주소 `Map`, 총량 보존 검사). 아직 `simulation.mjs`에 연결하지 않는다.
- 0-4~0-6(엔진 교체)은 다음 세션에서 한 브랜치로 연속 진행.

## 확정된 결정
이전 저장 호환 버림 · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
