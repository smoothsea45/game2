# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 완료 (1-1~1-7, 테스트 125개) |
| 2 시장과 주민 | 완료 (2-1~2-5, 테스트 194개) |
| 3 인물과 세대 | 진행 중 (3-1~3-2 완료, 테스트 249개), 3-3 대기 |
| 4–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 high (판단 규칙·균형 수치는 메인이 정함)

3-3 사망과 상속(`docs/STAGE3.md` 10절 3-3 행, 규칙은 5절 "시간과 나이"의 사망·"후계와 승계"·"AI 생애 규칙"·"균형 기준", 6절 등록부, 9절 `succession`·`generation` 시험). `implementer`에 맡기고 메인이 검토.
- `lifeDay` 사망 자리 채우기: 예고 기록(나이 ≥ lifespan − yearsPerDay), 사망 처리(계획 undo → `releaseCarter` → 짐 선반 → 제거 → 배우자 spouse=null → `lineage`(최근 16) → 기록), 죽은 구혼자의 후보 `court = null`.
- `designateHeir`(가주 exec), 기본 후계 순서(성인 자녀 나이순 → 배우자), 승계 대기 `succession`·`speed = 0`·명령 막힘·`chooseSuccessor(s,id)`, 단절(`extinct`, 플레이어 options 빈 목록), AI 자동 승계·먼 친척(30세, 능력 3).
- AI 생애 규칙 1~4(`engine/ai.mjs`, t ≥ 615): 구혼 goal(court/gift → wedding), seekChild, 빈자리에 성인 가족 무급 우선 배정, 교육(도제 craft).
- 3-1·3-2에서 넘긴 것(STAGE3.md "구현 중 정한 것 (3-1)"·"(3-2)" 끝): 시나리오 가주 사망 시 `loadGame` "시나리오 인물이 모두 있어야" 검사 완화, `opportunity.mjs`의 `person(s,'rival')`·`validOpportunity`를 AI 가주 승계 뒤에도 동작하게, 혼례·출생 뒤 `heir` 처리.
- `bench/unattended.mjs`에 가문별 세대 수·살아 있는 가족 수 열, 5절 균형 기준 1~3 맞게 `data/kin.mjs` 수치 조정(메인 판단).
- 완료 확인: `node --test` 통과, **골든 5개 바이트 동일**, 새 시험 `tests/stage3-succession.test.mjs`·`tests/stage3-generation.test.mjs`(완료 기준 대본), `node bench/unattended.mjs 100` 단절 0·세대 ≥ 3·가문당 가족 ≤ 8·60초 이내. 구현 중 정한 것은 STAGE3.md 끝 "구현 중 정한 것 (3-3)".
- 사용자 확인 대기 항목(진행은 막지 않음): STAGE3 "참고한 구조"의 **확실하지 않음** 행(단절·배우자 승계·구혼 방식).

## 확정된 결정
이전 저장 호환 버림(v6 읽지 않음, 저장 v7) · 싱글 전용 · 하루 = 한 철(시장·시각) · 나이·연도는 턴(하루)마다 4년, 설정에서 1·2·4년(3단계 사용자 확정).
