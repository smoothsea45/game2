# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 (테스트 50개) |
| 0 엔진 전환 | 설계 완료, 구현 0-1부터 |
| 1–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 medium (구현은 `implementer`가 맡고 메인은 지시·검토만)

0단계 설계 완료(검토 반영): `docs/ENGINE.md`. 이번 세션은 작업 묶음 0-1 → 0-2 → 0-3 순서로 `implementer`에게 맡긴다.
- 0-1 골든 기록: `tests/golden/record.mjs`가 현재 `simulation.mjs`로 ENGINE.md 10절의 대본 ①~⑤를 실행하고 명령 직후·일정 시각마다 지갑·재고·집계·기록 문장·인물 `task`/`at`/좌표를 `tests/golden/*.json`에 저장. 재실행 시 파일이 같아야 한다.
- 0-2 `data/items.mjs`, `recipes.mjs`, `buildings.mjs`, `markets.mjs`, `scenario-hanji.mjs` 작성(형식은 ENGINE.md 3절). `world.mjs`의 `places`와 문 앞 자리(`offsets` → 인물 `doorOffset`)를 시나리오에서 읽도록 변경. 기존 테스트 50개 통과 유지.
- 0-3 `engine/ledger.mjs`(문자열 주소 `Map`, 수탁 건물 `tag`, 총량 보존 검사). 아직 `simulation.mjs`에 연결하지 않는다.
- 0-4~0-6(엔진 교체)은 다음 세션에서 한 브랜치로 연속 진행(권장: Opus 5.5 · high). 전환 중 호환 값과 테스트 처리 기준은 ENGINE.md 8절.

## 확정된 결정
이전 저장 호환 버림 · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
