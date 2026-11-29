# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 완료 (1-1~1-7, 테스트 125개) |
| 2 시장과 주민 | 진행 중 (2-1~2-2 완료, 테스트 160개), 다음: 2-3 |
| 3–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 high (AI 판단 규칙 설계 검토, 여러 모듈 변경)

2-3 경쟁 AI 1차. `docs/STAGE2.md` 3절 "시나리오 추가"(최 가문), 4절(`families.goal`, `properties.asking`), 5절 "경쟁 AI"·"빈터 재매물"·"장기 체불 이탈"·"균형 기준" 5, 8절 K, 9절 ai·rules, 10절 2-3 행, "구현 중 정한 것 (2-1)"·"(2-2)"를 읽고 `implementer`에 맡긴 뒤 판단 규칙을 검토한다.
- 범위: 시나리오에 최 가문(`choe`, `ai:'merchant'`, 지갑 30) + 양주 `tavern`(유형 `brewery`, trade `yangju`, 문은 빈터·장터와 겹치지 않게) + 가주·장인·짐꾼, 선반 쌀 3. `engine/ai.mjs` merchant: 상시 규칙에 노선 운영비 보충 추가, `goal = {action, target, at}` 이동, 3일째 아침(t ≥ 615)부터 새 날마다 판단 1–5(해고·고용·수레 마련 → 수레꾼·노선 물품 고르기·매물 매입). AI 입구는 `buyCart(s, head)`·`changeRoute(s, id, action, args, family)`(`engine/trade.mjs`), `changeMandate(..., family)`.
- AI 고용 인물: 지금 `validPerson`은 고용 인물을 `family === 'player'`로만 받는다 → AI 가문 고용 허용으로 바꿔야 함. `hire`는 가주 가문으로 만든다.
- 빈터 재매물(`properties.plot.asking`), 장기 체불 이탈(`owed ≥ wage × 3`, 짐은 가까운 장소 그 가문 `shelf`), 저장 v7 검사 추가(`goal`, `asking`).
- `bench/unattended.mjs 100`(60초 이내, 가문별 순자산·시장별 min 고착 비율 표).
- 새 테스트 `tests/stage2-ai.test.mjs`(8일 무인: 두 가문 순자산 증가, goal 이동), `tests/stage2-rules.test.mjs`(재매물, 체불 이탈 + 총량 보존).
- 골든 5개 **바이트 동일**(AI 판단은 t ≥ 615라 대본 밖). 최 가문 추가로 골든이 바뀌면 원인을 먼저 본다: 시나리오 인물·장소 추가 자체가 기록 줄(`people`, `wallet`)을 바꾸면 사용자 판단 없이 재기록하지 말고 기록 함수가 플레이어·박 가문만 찍게 할 수 있는지 확인, 안 되면 멈추고 알린다.
- 2-4로 넘길 관찰: 박 가문 지물전은 일급 없는 직원으로 하루 ~350말을 벌어 지갑이 급증, AI 지갑 예비 10말 < 빈터 값 12말.
- 완료: `node --test` 통과, PROGRESS 다음 작업을 2-4(권장 Opus · high)로. 끝나면 PR·병합.

## 확정된 결정
이전 저장 호환 버림(v6 읽지 않음, 저장 v7) · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
