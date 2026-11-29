# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 1-1~1-3 완료(테스트 107개). 다음: 1-4 |
| 2–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 medium (설계가 정해진 1-4를 `implementer`에 맡기고 검토)

`docs/STAGE1.md` 10절 1-4(고용·임금). 설계는 3절 "고용 (`data/labor.mjs`)", 4절 `people.wage/owed`·`counters.hired`·`mandates.wages`, 5절 "고용·임금·배정", 6절 행동·tick 순서. 1-3에서 정한 것은 문서 끝 "구현 중 정한 것 (1-3)"(공사 단위 초, `construct` 단계·관리인용 `construct` 행동은 이미 있음).
1. `engine/payroll.mjs`: 고용(`hire-N`, 이름·모습 순번, 첫날 일급 선불), 새 날 일급(`owed + wage`, 모자라면 `owed += wage`, 낸 일급은 `job.place` 건물 `mandates.wages`에), 해고(밀린 품삯 정산 후 `s.people`에서 제거). tick 1번(시장 소모·입고 직후, 새 날일 때).
2. 행동 `hire`·`assignJob`(target `{place, as}`, 빈자리마다 선택지 — 운영 건물은 현재 규모 정원 − 배정 인원, 공사 중인 터는 `builderSlots`)·`dismiss`, 모두 `exec`. `owed > 0`이면 새 일 거절("품삯이 밀려 일하지 않습니다"), 하던 계획은 마침.
3. `engine/manager.mjs`: 공사 중인 자기 터에 배정된 놀고 있는 목수에게 `construct` 행동을 준다. `owed > 0` 인물은 건너뜀.
4. 저장: 고용 인물 왕복(불러오기 검사는 1-2에서 이미 `hire-N`·`wage` 확인), 인물 목록이 상태 기준인지 확인.
5. 테스트 `tests/stage1-payroll.test.mjs`: 고용 → 목수 배정 → 공사 완료, 지갑 부족 시 밀림·거절·다음 날 지급, 해고, 저장 왕복, 총량 보존. 골든 5개 바이트 동일.
- 완료: 1-4 커밋, STAGE1에 "구현 중 정한 것 (1-4)", PROGRESS 다음 작업을 1-5로. 끝나면 PR·병합.

## 확정된 결정
이전 저장 호환 버림(v5 읽지 않음, 저장 v6) · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
