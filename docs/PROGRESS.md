# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 완료 (1-1~1-7, 테스트 125개) |
| 2 시장과 주민 | 완료 (2-1~2-5, 테스트 194개) |
| 3 인물과 세대 | 완료 (3-1~3-4, 테스트 289개) |
| 3.5 조작 개선 | 완료 (세로 한 화면 게임 모드, `docs/STAGE3-5.md`) |
| 3.6 건물 중심 조작 | 완료 (3.6-1~3.6-4, 테스트 302개) |
| 3.7 알아보기 쉬움·몸 상태 | 완료 (3.7-1~3.7-2, 테스트 319개, `docs/STAGE3-7.md`) |
| 4 관계와 평판 | 설계 완료 (`docs/STAGE4.md`), 4-1 대기 |
| 5–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 medium (설계가 정해진 묶음을 implementer에 맡기고 검토)

**4-1 관계 바탕** (`docs/STAGE4.md` 10절 4-1 행, 3~6절·9절 참고). implementer에 맡긴다.
- 새 파일 `data/relations.mjs`(3절 수치 그대로), `data/neighbors.mjs`(고을마다 4명, `data/walkers.mjs` 순서와 짝, 이름·취향 새로 짓기), `engine/relations.mjs`(opinionOf·addOpinion·감쇠·reputation·witnesses·`present` 행동).
- 시나리오 장소마다 `town`. `walkers.mjs`에 `nearMarket(town, i, time)`(장터 문 10m, 순수 함수).
- 혼담 선물(3단계 `gift`)이 후보 호감 +4, 구혼 마음 + trunc(호감/10), `sell` 단계 평판 보정(셈 보정 다음, 평판 0이면 생략).
- 저장 v10: `opinions`·`gifted`·빈 `rumors`·`requests`·`counters.rumors/requests`, 불러오기 검사(4절), v9 거부. 인물 사망·이탈·후보 퇴장·혼례 때 holder 항목 정리.
- 읽기 `relationsView`·`neighborsAt`(`simulation.mjs`).
- 완료 확인: `tests/stage4-opinion.test.mjs`·`tests/save-v10.test.mjs`(save-v9 이름 변경), `node --test` 통과, **골든 5개 바이트 동일**(`node tests/golden/record.mjs` 후 diff 없음), K 60초 이내.
- 끝나면 STAGE4.md에 "구현 중 정한 것 (4-1)" 절 추가, 다음 작업을 4-2(Opus · high)로.
- 4단계 설계의 "정한 선택"(11절: 사람→가문 호감, 시간 파동 소문, 평판 효과 범위, 가문 간 혼인 제외)은 권장대로 정함. 사용자가 바꾸라고 하면 해당 절만 고친다.
- 넘어온 것(그대로 유지): 체력(`health`)만 있고 감소 규칙 없음(6단계 전투·질병). 시점 열을 펼치면 시전 표찰 일부 가림(4-4에서 손봄). 양주 시장 시트 사기·팔기 늘 비활성, `marketView.price` 'high' 안 나옴, 해고 확인 단계 없음. K(100일 무인) 37.5초. STAGE3 "참고한 구조"의 **확실하지 않음** 행은 사용자 확인 대기(진행은 막지 않음).

## 확정된 결정
이전 저장 호환 버림(v8 이하 읽지 않음, 저장 v9) · 싱글 전용 · 하루 = 한 철(시장·시각) · 나이·연도는 턴(하루)마다 4년, 설정에서 1·2·4년(3단계 사용자 확정).
