# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 1-1·1-2 완료(테스트 100개). 다음: 1-3 |
| 2–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 medium (설계가 정해진 1-3을 `implementer`에 맡기고 검토)

`docs/STAGE1.md` 10절 1-3(매입·신축·증축). 설계는 3절 시나리오 변경, 4절 `works`, 5절 "매입"·"신축·증축", 6절 단계 표·행동. 1-2에서 정한 것은 같은 문서 끝 "구현 중 정한 것 (1-1 ~ 1-2)".
1. `engine/buildings.mjs`에 `startWorks`·`finishWorks`(업종·규모 교체, 운영 유형이면 `mandates` 생성, 기록).
2. 단계 `construct`·`startWorks`·`transfer`·`invest`(`engine/steps.mjs`), 행동 `buyBuilding`·`commission`(target `{type}`/`{expand:true}`)·`helpBuild`·`construct`(관리인용).
3. `scenario-hanji.mjs`: `weaver`(clothShop 매물, `forSale:70`, `trade:'market'`), `plot`에 `trade:'yangju'`·`site`. `landscape.js` 장식 초가 자리와 겹치는지는 1-6에서 화면으로 확인.
4. 테스트 `tests/stage1-build.test.mjs`: 매입 → 빈터 신축(가주가 `helpBuild`로 직접 공사) → 완공(사용료 멈춤, mandate 생성) → 증축, 공사 중 저장 왕복, 총량 보존. 골든 5개 바이트 동일 유지.
- 완료: 1-3 커밋, STAGE1에 "구현 중 정한 것 (1-3)", PROGRESS 다음 작업을 1-4로. 끝나면 PR·병합.

## 확정된 결정
이전 저장 호환 버림(v5 읽지 않음, 저장 v6) · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
