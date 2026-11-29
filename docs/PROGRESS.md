# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 완료 (1-1~1-7, 테스트 125개) |
| 2 시장과 주민 | 진행 중 (2-1 완료, 테스트 148개), 다음: 2-2 |
| 3–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 medium (설계가 정해진 새 모듈 추가, 기존 규칙 변경은 적음)

2-2 수레 무역. `docs/STAGE2.md` 3절 수레, 4절(노선 상태·불러오기 검사), 5절 "수레와 노선", 6절, 9절, 10절 2-2 행, "구현 중 정한 것 (2-1)"을 읽고 `implementer`에 맡긴 뒤 검토한다.
- 범위: `data/vehicles.mjs`(cart), `engine/trade.mjs`(`buyCart`, `routeCommand` driver/goods/fund/withdraw/start/stop/once, `tradeRun` 계획, `runRoutes`를 tick 6번 — 관리인 다음·AI 앞), `load` 단계(건물 선반 → 수레꾼 짐, `forgone` += 현지 `quoteSell`), `buy`·`sell` 단계에 `route?` 인자(노선 `spent`·`income`), `walletOf`에 `route:<id>`, 수레꾼 짐 한도 = 물품 합계 `capacity`·걷는 속도 `pace`, 수레꾼 일급 → 노선 `wages`, 취소 시 실은 짐은 짐으로 남고 다음 `tradeRun`이 먼저 판다.
- 저장 v7 노선 검사(4절): `routes` 빈 객체만 허용하던 2-1 틀을 노선 검사로 교체, `counters.routes`, 수레꾼 `job:{route, as:'carter'}`.
- 새 테스트 `tests/stage2-trade.test.mjs`(9절 trade 항목: 마련 → 노선 → 운행, 건물 실어 `forgone`, 돌아오는 짐, 취소 재개, 저장 왕복, 총량 보존 — `tests/support/conserved.mjs` 활용).
- 골든 5개는 **바이트 동일**이어야 한다(재기록 금지).
- 2-4로 넘길 관찰(이번에 고치지 않음): 박 가문 지물전은 일급 없는 직원으로 하루 ~350말을 벌어 지갑이 급증, AI 지갑 예비 10말 < 빈터 값 12말.
- 완료: `node --test` 통과, PROGRESS 다음 작업을 2-3(권장 Opus · high)으로. 끝나면 PR·병합.

## 확정된 결정
이전 저장 호환 버림(v6 읽지 않음, 저장 v7) · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
