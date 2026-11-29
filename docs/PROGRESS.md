# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 완료 (1-1~1-7, 테스트 125개) |
| 2 시장과 주민 | 완료 (2-1~2-5, 테스트 194개) |
| 3 인물과 세대 | 설계 완료(`docs/STAGE3.md`), 3-1 대기 |
| 4–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 high (저장 v8·인물 구조 변경)

3-1 인물 바탕(`docs/STAGE3.md` 10절 3-1 행, 규칙은 3·4·5절 "시간과 나이"). `implementer`에 맡기고 메인이 검토.
- `data/kin.mjs`, `engine/random.mjs`(씨앗 난수, `s.rng`), 모든 인물 `abilities`(3 = 계산 생략)·가족 `kin`, `s.year`·`settings.yearsPerDay`(기본 4, `setYearsPerDay`), `lifeDay` 틀(연도 증가·성장 기록), 능력 효과 4종, 가문 `home`·`heir`·`lineage`·`succession`·`extinct`, `opportunity.mjs`의 `'master'` → `headOf`, 저장 v8(v7 읽지 않음).
- 완료 확인: `node --test` 통과, **골든 5개 바이트 동일**, 새 시험 `tests/stage3-kin.test.mjs`·`tests/save-v8.test.mjs`(구 save-v7 대체). 구현 중 정한 것은 STAGE3.md 끝에 "구현 중 정한 것 (3-1)"으로 적는다.
- 사용자 확인 대기 항목(진행은 막지 않음): STAGE3 "참고한 구조"의 **확실하지 않음** 행(단절·배우자 승계·구혼 방식).

## 확정된 결정
이전 저장 호환 버림(v6 읽지 않음, 저장 v7) · 싱글 전용 · 하루 = 한 철(시장·시각) · 나이·연도는 턴(하루)마다 4년, 설정에서 1·2·4년(3단계 사용자 확정).
