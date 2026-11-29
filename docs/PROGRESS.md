# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 설계 완료(`docs/STAGE1.md`). 다음: 1-1 → 1-2 |
| 2–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 high (1-2가 여러 엔진 파일을 한 번에 바꾸는 구조 변경. 구현은 `implementer`)

`docs/STAGE1.md`의 10절 1-1, 이어서 1-2를 한 브랜치에서 한다. 설계는 같은 문서 1–6절, 골든 정책은 9절.
1. 1-1 데이터: `data/items.mjs`·`recipes.mjs`·`markets.mjs`(3절 값), `data/buildings.mjs`에 `levels`·`build`·`operation.carry`, `clothShop`·`brewery` 추가(`operation.staff` 삭제), 새 `data/labor.mjs`. `tests/golden/scripts.mjs` `snapshot`의 장부 행을 `bark`·`paper`만 남기게 거르기. 데이터 검사 테스트 `tests/stage1-data.test.mjs`. 확인: `node --test` 통과, `git diff tests/golden/*.json` 비어 있음.
2. 1-2 엔진 구조: 10절 1-2 행 그대로(`s.buildings`, `operationOf(s,id)`, `words` 이전, 선택지 `target`, 저장 v6 등). 한지 문구는 글자 하나 바꾸지 않는다. 확인: 골든 바이트 동일, v6 저장 왕복·총량 보존 테스트.
- 완료: 1-1·1-2 커밋, `docs/STAGE1.md`에 "구현 중 정한 것 (1-1 ~ 1-2)" 추가, PROGRESS 다음 작업을 1-3으로. 끝나면 PR·병합.

## 확정된 결정
이전 저장 호환 버림(v5도 읽지 않음, 1단계부터 v6) · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
