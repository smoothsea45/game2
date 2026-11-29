# 진행표

| 단계 | 상태 |
| --- | --- |
| 기존 한지 하루 | 완료 |
| 0 엔진 전환 | 완료 (0-1~0-9, 테스트 74개) |
| 1 건물과 생업 | 완료 (1-1~1-7, 테스트 125개) |
| 2 시장과 주민 | 설계 완료(`docs/STAGE2.md`), 다음: 2-1 |
| 3–7 | 대기 |

## 다음 작업
권장 설정: 대화 모델 Opus 5.5 · 수준 high (여러 파일을 한 번에 갈아끼우는 시장 교체)

2-1 시장 교체. `docs/STAGE2.md` 3·4·5절(시장·경쟁 AI 상시 규칙)·6절·9절과 10절 2-1 행을 읽고 `implementer`에 맡긴 뒤 검토한다.
- 범위: `data/towns.mjs` 신설, `data/markets.mjs` 두 시장 × 6물품(3절 표, `decayEvery` → `need`), `engine/market.mjs`(bid/ask/quoteSell/quoteBuy, 수요 소모, 입고 — `simulation.mjs` `marketTurn`·`steps.mjs` `marketPrice`를 옮김), `sell` 차례 값, 새 `buy` 단계와 `operation.buy.price` 삭제, 박 가문 지물전을 `paperShop` + 장인·짐꾼 2명 + AI 상시 규칙(위임 켜기·운영비 채우기)으로, `rivalCycle`·`rivalShop`·`rivalSales` 삭제, `headOf(s, family)`, 저장 v7(v6 읽지 않음, 노선은 빈 틀).
- 골든 5개를 이 묶음에서 한 번 다시 기록하고, 바뀐 기록 줄 종류를 STAGE2 "구현 중 정한 것 (2-1)"에 적는다.
- 1단계 균형 테스트(`tests/stage1-balance.test.mjs`) 기준 2–4가 새 시장 규칙에서도 통과해야 한다(필요하면 수치 조정 후 기록).
- 완료: `node --test` 통과, PROGRESS 다음 작업을 2-2(권장 Opus · medium)로. 끝나면 PR·병합.

## 확정된 결정
이전 저장 호환 버림(v5 읽지 않음, 저장 v6) · 싱글 전용 · 하루 = 한 철, 4일 = 1년.
