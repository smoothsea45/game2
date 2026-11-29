# 2단계 설계: 시장과 주민

목표(PLAN 2단계): 주민 수요, 고을별 시세, 수레 무역, 경쟁 AI 1차.
완료 기준: **직판과 운송 이익 비교, AI가 스스로 흑자.**
- 직판·운송 비교: 같은 물품을 현지 시장에 바로 판 이익과 수레로 다른 고을에 실어 판 이익을 수레 장부·시세판에서 나란히 본다. 대본(10절 2-4)에서 탁주(양주 → 종로)·한지(종로 → 양주) 운송 이익이 계산되고, 적어도 하나는 직판보다 크다.
- AI 흑자: 플레이어가 아무것도 하지 않을 때 AI 가문 둘(박 가문·최 가문)이 1년(4일) 뒤 순자산(5절)이 시작보다 크고, 100일 무인 실행에서 파산·예외·총량 오류가 없다.

사용자 확정(설계 질문): 골든 기록은 2-1에서 한 번 다시 기록 · 주민 수요는 고을 인구 수치 + 장식용 주민 몇 명 · AI 가문 2개(박 가문 + 양주 최 가문).

## 1. 현재 구조에서 막히는 곳
| 위치 | 지금 | 바뀔 형태 |
| --- | --- | --- |
| `data/markets.mjs` | 파는 물품(시세 곡선 + `decayEvery`)과 사는 물품(`restockDaily`)이 나뉨, 고을마다 일부 물품만 | 두 시장 모두 6물품 전부에 시세 곡선·수요·입고. 수요는 `towns` 인구에서 |
| `simulation.mjs` `marketTurn`, `steps.mjs` `marketPrice` | 시세 계산·소모·입고가 흩어짐 | `engine/market.mjs` 한 곳: `bid`·`ask`·`quoteSell`·`quoteBuy`·`marketTurn` |
| `sell` 단계 | 여러 개를 팔아도 모두 판매 전 시세 | 한 개씩 차례로 값을 매김(팔수록 값이 내려감) |
| `buy` 행동, `operation.buy.price` | 고정 가격으로 `lot`만큼 삼 | 시장 `ask`로 한 개씩 차례로 삼. `operation.buy.price` 없앰 |
| `rivalCycle` (`actions.mjs`) | 경쟁 상인이 한지 6장을 무에서 만들어 30초마다 풂(알려진 문제: 한지 시세 min 고착) | 박 가문 지물전이 `paperShop` 운영 건물. 장인·짐꾼이 닥을 사서 뜨고 판다. `rivalCycle`·`rivalShop` 유형 없앰 |
| `engine/ai.mjs` | 인물 단위 순환 하나 | 가문 단위 AI: 상시 규칙(가게 돌리기) + 날마다 경영 판단(고용·수레·매입) |
| 인물 짐 | 사람이 물품별 `carry` 한도로 짐 | 수레꾼은 수레 용량(물품 합계)으로, 느리게 |
| `a.head` 찾기 | `people.find(a=>a.head)` = 플레이어 가주 | 가문마다 가주. `headOf(s, family)` |

## 2. 파일 배치 (추가·변경)
```
data/markets.mjs      두 시장 × 6물품 규칙(3절), decayEvery → need
data/towns.mjs        새 파일: 고을 인구, 시장 소속, 장식 주민(2-5)
data/vehicles.mjs     새 파일: 수레 값·용량·속도
data/buildings.mjs    operation.buy.price 삭제, rivalShop 삭제
data/scenario-hanji.mjs  박 가문 지물전 = paperShop + 직원 2, 최 가문 + 양주 술도가 + 직원 2(2-3)
engine/market.mjs     새 파일: bid/ask/quote, 수요 소모, 입고
engine/trade.mjs      새 파일: 수레 노선(routes), tradeRun 계획, runRoutes
engine/ai.mjs         가문 AI 'merchant'
market-panel.js       새 파일: 시세판(두 고을, 직판·운송 비교)
route-panel.js        새 파일: 수레 장부
```

## 3. 데이터 형식

### 고을 (`data/towns.mjs`)
```js
towns:{
  hanseong:{name:'한성', population:600, markets:['market']},
  yangju:  {name:'양주', population:300, markets:['yangju']}
}
```
### 시장 규칙 (`data/markets.mjs`, 평평한 모양 유지)
`markets[시장][물품] = {base, perUnits, min, max, spread, need, restockDaily?, cap?}` — `orders`·`labor` 키는 그대로.
- `bid`(파는 값) = clamp(base − floor(재고 / perUnits), min, max). 지금 `marketPrice`와 같은 식.
- `ask`(사는 값) = bid + spread.
- `need`: 인구 100명당 하루 소비량. 하루 수요 D = population × need / 100. 소모: 시각 t에 `floor(t·D/360)`이 늘 때마다 재고 1 소모(재고가 있을 때). `decayEvery`를 대신한다. 하루 = 360초.
- `restockDaily`·`cap`: 지금과 같음(날 바뀔 때 입고).

처음 값(2-4에서 조정):
| 시장 | 물품 | base | perUnits | min | max | spread | need | 입고/일 | cap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 종로 | 닥 | 2 | 6 | 1 | 2 | 1 | 0 | 15 | 24 |
| 종로 | 한지 | 11 | 3 | 3 | 11 | 1 | 6 | – | – |
| 종로 | 목화 | 2 | 8 | 1 | 2 | 1 | 0 | 12 | 16 |
| 종로 | 무명 | 8 | 2 | 4 | 8 | 1 | 1.5 | – | – |
| 종로 | 쌀 | 3 | 8 | 2 | 4 | 1 | 4 | 24 | 40 |
| 종로 | 탁주 | 6 | 3 | 2 | 6 | 1 | 2 | – | – |
| 양주 | 닥 | 1 | 6 | 1 | 2 | 1 | 0 | 12 | 24 |
| 양주 | 한지 | 13 | 2 | 5 | 13 | 1 | 2 | – | – |
| 양주 | 목화 | 1 | 8 | 1 | 2 | 1 | 0 | 8 | 16 |
| 양주 | 무명 | 10 | 2 | 5 | 10 | 1 | 1 | – | – |
| 양주 | 쌀 | 2 | 6 | 1 | 3 | 1 | 2 | 24 | 30 |
| 양주 | 탁주 | 3 | 4 | 1 | 3 | 1 | 4 | – | – |
- 데이터 검사: 모든 시장에 6물품, `min ≤ max`, `spread ≥ 1`(사고 되파는 무한 차익 방지), `need ≥ 0`, 운영 유형의 재료·생산물이 거래 시장에 있음.

### 수레 (`data/vehicles.mjs`)
```js
cart:{name:'수레', price:30, buyAt:'market', capacity:24, pace:{empty:2.1, loaded:1.5}}
```
걷기는 지금 빈손 2.55 · 짐 1.85(m/s).

### 시나리오 추가
- 박 가문: `rival` 장소 유형 `paperShop`(이름 '경쟁 지물전', trade `market`). 인물 박만길(가주, `head:true`) + 장인·짐꾼 2명(`job:{place:'rival', as}`). 지갑 40, 선반 닥 4. 박만길의 양주 빈터 우회(`rivalPlotDetour`)는 그대로.
- 최 가문(2-3): 양주에 새 장소 `tavern`(유형 `brewery`, 주인 최 가문, trade `yangju`, 문은 양주 길 옆, 빈터·장터와 겹치지 않게). 가주 + 장인·짐꾼 2명. 지갑 30, 선반 쌀 3. `families.choe.ai = 'merchant'`.
- 박 가문 `ai`도 `'merchant'`.

## 4. 런타임 상태 (저장 v7)
v6에 더해:
```js
{
  version:7,
  routes:{[id]:{family, driver, from, to, item, qty, back, budget, enabled,
                income, spent, wages, forgone, trips, lastTrip}},   // id = route-N
  families:{[id]:{...v6, goal?}},          // AI 가문만: null | {action, target, at}
  counters:{...v6, routes},                // 노선 순번. rivalSales 없앰
  properties:{[id]:{...v6, asking}},       // null | 다시 내놓은 매물 값(빈터 재매물)
  people:[{...v6, job?: {place, as} | {route, as:'carter'}}]
}
```
- 저장 v6은 읽지 않는다(확정 결정 "이전 저장 호환 버림"과 같은 처리, 원본 보존).
- 노선 하나 = 수레 하나. `driver`는 그 가문 인물 id 또는 null. 수레꾼 인물의 `job = {route, as:'carter'}`.
- `from`/`to`: 시장 id 또는 그 가문 운영 건물 id(건물이면 선반에서 싣는다 — 직판·운송 비교용). `back`: null 또는 돌아올 때 `to`에서 사서 `from`에서 팔 물품.
- `forgone`: 건물 선반에서 실은 물품을 현지 시장에 바로 팔았으면 받았을 값(실을 때 `quoteSell(현지 시장, item, 실은 수)`)의 합.
- 운송 이익 = income − spent − wages − forgone. 직판보다 더 번 몫이다.
- 순자산(AI 판정용, 저장 안 함) = 지갑 + 그 가문 위임 운영비 + 노선 운영비 + 그 가문 장부 칸 물품 × 그 물품 종로 `bid`. 건물 투자액은 넣지 않는다.
- 불러오기 검사: 노선 키 `route-N`(N < `counters.routes`), 가문·운전자 존재·같은 가문, 수레꾼 job과 노선이 서로 가리킴, 금액 필드 `isCount`. `goal`은 null 또는 등록된 행동 id.

## 5. 규칙

### 시장 (`engine/market.mjs`)
- `quoteSell(s, m, item, n)`: n개를 한 개씩 판 합계. i번째 값 = 재고가 (현재 + i)일 때 bid. `quoteBuy`는 재고가 (현재 − i)일 때 ask, 재고보다 많이 살 수 없다.
- `sell` 단계: 한 개씩 차례 값 + 가문 premium(개당). 문구 변수 `unit`은 평균(내림), `total`은 실제 합.
- 새 `buy` 단계 `{market, item, qty, to, wallet, shop?, route?}`: 실행 순간 값으로 산다. 지갑이 모자라면 살 수 있는 만큼만(0이면 0). `shop`이면 `mandates[shop].spent`, `route`면 `routes[id].spent`에 더한다. 기존 `buy` 행동(가주·위임 짐꾼)은 이 단계를 쓰고 `lot`개를 산다.
- tick 1번(시장)에서 수요 소모 → 새 날이면 입고 → 일급.

### 수레와 노선 (`engine/trade.mjs`)
- `buyCart`(가주, `cart.buyAt`에 서 있음, 지갑 ≥ 값): 노선 `route-N` 생성(운전자 없음, 꺼짐, 물품 없음), 기록.
- 노선 명령 `routeCommand(s, id, action, args)` (플레이어 가문 노선만): `driver {person}`(가주 아님, 짐 없음, 계획 없음 → job 교체, 역할 '수레꾼'), `goods {from, to, item, qty, back}`(qty ≤ capacity, from ≠ to, item이 양쪽 시장에 있음), `fund`/`withdraw`, `start`/`stop`, `once`(한 번 운행).
- 수레꾼: 짐 한도 = 물품 합계 `capacity`, 걷는 속도 = `pace`(빈 수레/짐). 장면에 수레를 함께 그린다.
- `tradeRun` 계획(데이터 단계만): `from`으로 걷기 → 싣기(시장이면 `buy` 단계 노선 운영비로, 건물이면 선반에서 `move` + `forgone` 더하기) → `to`로 걷기 → `sell`(all, `route`) → `back`이 있으면 `buy` → `from`으로 걷기 → `sell` / 없으면 `from`으로 걷기 → `trips`++ · `lastTrip` 기록. 실은 것이 0이면 계획 종료.
- `runRoutes`(관리인 다음): 켜진 노선마다 운전자가 계획 없음·품삯 안 밀림이고, 실을 수 있는 양 ≥ ceil(qty/2)(시장: 재고·운영비, 건물: 선반)이면 `tradeRun`.
- 수레꾼 일급은 노선 `wages`에 더한다(1단계 일급 규칙의 `job.place` 대신 `job.route`).
- 취소: 실은 짐은 수레꾼 짐으로 남고, 다음 `tradeRun`이 먼저 판다(지금 짐꾼 재개 규칙과 같은 방식).

### 경쟁 AI (`engine/ai.mjs`, `families[id].ai = 'merchant'`)
AI 가주는 플레이어와 같은 `command`로만 행동한다(공정성). 장소가 필요한 일은 `goal = {action, target, at}`에 적고, 가주가 `at`에 없으면 `move`, 도착해 놀고 있으면 `command` 후 `goal = null`. 실패하면 기록 없이 버린다.
- 상시(매 tick, 싸게): 그 가문 운영 건물마다 위임을 켜고, 운영비 < 재료 2회분(`quoteBuy` 기준)이면 지갑에서 채운다(지갑 예비 10말은 남긴다). 수레 노선도 같은 방식으로 운영비를 채운다.
- 날마다 경영 판단: **3일째 아침부터**(t ≥ 615, 골든 대본 시간 밖) 새 날마다 한 번, 가문 순서대로, 한 날에 하나만:
  1. 품삯 밀린 인물이 있으면 해고(밀린 품삯을 낼 수 있을 때).
  2. 운영 건물에 빈 장인·짐꾼 자리가 있고 지갑 ≥ 일급 × 4 + 예비면 고용 → 배정.
  3. 노선이 없고 지갑 ≥ 수레 값 + 20이면 수레 마련, 다음 판단에서 일꾼 고용 → 수레꾼.
  4. 노선 물품 고르기: 자기 생산물(건물 → 다른 고을 시장)과 시장 → 시장 쌍 모두에서 기대 차익 = `quoteSell(to, qty) − quoteBuy(from, qty)`(건물이면 − 현지 `quoteSell`) − 일급. 가장 큰 것이 지금 노선보다 qty당 1말 이상 크면 바꾼다. 모두 0 이하면 노선을 끈다.
  5. 매물 매입: 지갑 ≥ 매물 값 + 30이면 매입(다음 날들에 2번으로 직원을 채움).
- 신축은 하지 않는다(11절).

### 빈터 재매물 (STAGE1 11절 이어받음)
- 약속 사건이 매각 없이 끝난 다음 날 아침, `properties.plot.asking = LOT_PRICE`. `buyBuilding`은 `asking`이 있으면 그것을 값으로 쓴다(플레이어·AI 모두). 매입되면 `asking = null`.

### 장기 체불 이탈 (STAGE1 11절 이어받음)
- 날이 바뀔 때 `owed ≥ wage × 3`인 고용 인물은 하던 계획을 취소(undo)하고 떠난다: `s.people`에서 빠지고 밀린 품삯은 없어진다. 짐은 그 자리 장소(길 위면 가장 가까운 장소) 그 가문 `shelf`로. 기록 한 줄.

### 균형 기준 (2-4에서 수치 조정)
1. 한지 하루 대본(골든)이 2-1 재기록 뒤 끝까지 돈다: 첫 판매·관아 주문·약속 사건.
2. 1단계 기준 2–4(술도가·베 짜는 집 위임 흑자, 2–4일 회수, 증축 효과)가 새 시장 규칙에서도 통과.
3. 시장 하나가 무너지지 않음: 플레이어 한지 공방 위임 + AI 두 가문이 4일 돌 때 **모든 시장·물품**의 bid가 min에 붙은 시간이 절반 미만(1단계 알려진 문제 해결).
4. 운송: 수레 1대·수레꾼 1명으로 탁주(양주 술도가 → 종로)나 한지(한지 공방 → 양주) 노선 하루 운송 이익 > 0. 같은 노선에서 qty를 두 배로 해도 이익이 두 배가 되지 않는다(차례 값의 효과).
5. AI 흑자: 플레이어 무행동, 1일 → 5일 순자산이 박 가문·최 가문 모두 증가. 100일 무인 실행에서 지갑 + 운영비 > 0 유지, 5일 대비 100일 순자산 증가, 예외·총량 오류 0.

## 6. 엔진 등록부 확장
| 종류 | 인자 | 효과 |
| --- | --- | --- |
| `buy` 단계 | `market`, `item`, `qty`, `to`, `wallet`, `shop?`, `route?` | 즉시. 차례 ask로 산다(5절) |
| `sell` 단계 | 기존 + `route?` | 차례 bid. `route`면 노선 `income` |
| `load` 단계 | `route`, `from`(건물), `item`, `qty` | 즉시. 선반 → 수레꾼 짐, `forgone` 더함 |
| 행동 | `buyCart`, `tradeRun` | 5절 |
| 지갑 | `route:<id>` | `walletOf` 확장. 나가면 노선 `spent` |

tick 순서: 1. 시장(수요·입고·일급·이탈) 2. 사건 3. 사용료 4. 인물 5. 관리인(`runMandates`) 6. 노선(`runRoutes`) 7. AI(상시 + 새 날 판단).

## 7. 화면
- 시세판(하단 바 새 버튼 `시세`, 포켓 `market`): 물품별 종로·양주 bid/ask·재고·하루 수요. 아래에 "직판·운송 비교": 플레이어 운영 건물마다 생산물 N개(수레 용량)를 현지에서 팔 때 `quoteSell`과 다른 고을에서 팔 때 `quoteSell` − 수레꾼 하루 일급의 차.
- 수레 장부(`route-panel.js`, 시전에서 수레 마련 뒤 운영 장부 옆 버튼): 수레꾼 고르기, 출발지·도착지·물품·수량·돌아올 물품, 운영비, 켜기/끄기/한 번, 수입·매입·임금·포기한 현지 판매값·**운송 이익**, 운행 수·마지막 운행.
- 장소 패널: 주인 가문 이름(AI 건물 포함). AI 가문 행동은 가문 일지에 한 줄씩(가문 이름 머리).
- 장면: 수레꾼 옆 수레 모델(`characters.js`, 바퀴 2·짐칸), 최 가문 술도가(`brewery` 모델), 장식 주민(`data/towns.mjs`의 고을마다 4명, 시각으로 정해지는 집 ↔ 장터 왕복, 상태에 없음, 저장 안 함, 클릭 안 됨).
- 가주 일정 버튼: 약속 사건이 끝나면(접수 종료) 상단·하단·장소 패널에서 숨긴다. 체험 중에는 남긴다(2단계 설계 세션에서 반영함).

## 8. 성능
인물 4 → 9명, 수레 최대 3, 장식 주민 8명.
| 항목 | 기준 |
| --- | --- |
| I. `hanji` on render 중앙값(`bench/frames.mjs hanji 20 4 low on`) | 1-6 값 대비 +1.0ms 이내 |
| J. 장식 주민 그리기 호출 | 공유 기하·재질, +2 이내 |
| K. 100일 무인 실행(`node bench/unattended.mjs 100`) | 60초 이내, 결과 표(가문별 순자산, 시장별 min 고착 비율) 출력 |
- 장식 주민은 품질 `low`에서 4명으로 줄인다. 넘으면 주민을 `InstancedMesh` 하나로.

## 9. 테스트·골든 정책
- **골든 5개는 2-1에서 한 번 다시 기록**한다(차례 값, 시장 ask 매입, 박 가문 실물 생산 때문). 다시 기록한 뒤 바뀐 기록 줄의 종류를 이 문서 "구현 중 정한 것 (2-1)"에 적는다. 2-2부터는 다시 바이트 고정. AI 경영 판단은 3일째 아침부터라 골든 대본 시간(≤ 600초) 밖이다 — 2-3 이후 골든이 바뀌면 버그로 본다.
- 새 테스트 파일 `tests/stage2-*.test.mjs`: `market`(quote 차례 값, ask − bid = spread, 수요 소모량 = D/일, 입고), `trade`(수레 마련 → 노선 → 운행, 건물 실어 `forgone`, 돌아오는 짐, 취소 재개, 저장 왕복), `ai`(8일 무인: 두 가문 흑자, goal 이동), `balance`(5절 기준), `rules`(빈터 재매물, 체불 이탈).
- 총량 보존: 시장 소모·입고·생산 외 이동은 총량 불변 — 수레 싣기·운행·이탈 사례 포함.
- 묶음마다 `node --test` 통과.

## 10. 작업 묶음
| # | 내용 | 담당 | 메인 권장 | 완료 확인 |
| --- | --- | --- | --- | --- |
| 2-1 | 시장 교체: `data/towns.mjs`, `markets` 6물품 × 2시장, `engine/market.mjs`(bid/ask/quote, 수요 소모, 입고), `sell` 차례 값, `buy` 단계·`operation.buy.price` 삭제, 박 가문 지물전 `paperShop` + 직원 2 + AI 상시 규칙(위임·운영비), `rivalCycle`·`rivalShop`·`rivalSales` 삭제, `headOf(s,family)`, 저장 v7(노선 없는 틀까지), 1단계 균형 테스트 수치 재확인, **골든 재기록** | implementer | Opus · high | `node --test` 통과, 재기록 사유 기록 |
| 2-2 | 수레 무역: `data/vehicles.mjs`, `engine/trade.mjs`(`buyCart`, `routeCommand`, `tradeRun`, `load` 단계, `runRoutes`, `route:` 지갑, 수레꾼 짐·속도·일급), 저장 v7 노선 검사 | implementer | Opus · medium | 노선 운행·건물 실어 나르기·돌아오는 짐·저장 왕복·총량 보존 테스트, 골든 바이트 동일 |
| 2-3 | 경쟁 AI 1차: 최 가문·양주 술도가, `merchant` AI(goal 이동, 날마다 판단 1–5), 빈터 재매물, 장기 체불 이탈, `bench/unattended.mjs` | implementer, 판단 규칙 검토는 메인 | Opus · high | 8일 무인 테스트, 100일 무인 실행 표, 골든 바이트 동일 |
| 2-4 | 균형: 5절 기준 테스트(`tests/stage2-balance.test.mjs`)와 3절 수치 조정, **완료 기준 대본**(술도가 위임 + 수레로 탁주 종로 운송 하루 → 직판 대비 운송 이익 계산, AI 4일 흑자) | implementer, 수치 판단은 메인 | Opus · high | 균형 테스트 통과, 조정 표 기록 |
| 2-5 | 화면: 시세판, 수레 장부, 장소 패널 주인 가문, 수레·최 가문 건물·장식 주민 모델, 8절 측정. 브라우저에서 완료 기준 대본을 직접 플레이 | implementer | Opus · medium | 휴대폰 크기 화면에서 수레 마련 → 운송 → 장부 비교, 8절 I–K |

순서대로 한다(2-2 노선을 2-3 AI가 쓰고, 2-4가 둘 다 조정).

## 11. 미정 (구현 중 결정)
- 재료 2종 생산법·목재 물품: 2단계에 넣지 않는다(6물품으로 운송 비교가 됨). 7단계 확장에서 판단.
- 경쟁 가문 신축: 2단계 AI는 매물 매입까지. 신축은 3단계 이후.
- 운반자 2명 이상 정원: 수레가 대량 운반을 맡으므로 짐꾼 정원은 1 유지.
- 철(계절)마다 수요 배수: 데이터 자리만 고려, 2단계는 넣지 않음.
- 장식 주민을 실제 구매자로 바꾸는 일: 3단계 인물 체계 이후.

## 구현 중 정한 것 (2-1)
- `buy` 단계는 `pay` 단계의 `spent` 규칙을 쓰지 않고 지불액을 `mandates[shop].spent`에 직접 더한다(지갑이 `budget:건물`이어도 한 번만 센다). `buy` 행동은 항상 `shop`을 넘기므로 **가주가 지갑으로 산 닥값도 그 건물의 재료비(`spent`)에 들어간다**(의도된 변경, 운영 이익 계산이 일관됨). 선택지 켜짐 = 그 시장에 서 있음 · 재고 ≥ lot · 지갑 ≥ `quoteBuy(lot)`, 설명의 `{price}`는 `quoteBuy(lot)`. 위임 `canBuy`도 같은 값.
- `sell` 단계의 `unit` = 평균(내림), `total` = 한 개씩 차례 값의 합. `mandate.lastSale.unitPrice`가 평균이라 `validMandate`는 `unitPrice === floor(total/quantity)`를 본다.
- AI 가문 건물(가문 `ai` 있음)의 계획에는 `count`·`note` 단계(생산·운반·매입 기록)를 넣지 않는다. 그래서 `counters.sold/crafted/delivered`는 플레이어 건물 일만 센다. 판매만 한 줄 남긴다: `경쟁 지물전이 한지 N장을 풀었다. 시세 A말 → B말.`
- 장소 인스턴스에 모델 덮어쓰기 키 `look`(시나리오 장소): `world.mjs` `buildPlace`가 `inst.look ?? 유형.model`을 쓴다. 박 가문 지물전은 `type:'paperShop', look:'rival'`로 지금 외형 유지. `scene.js` 표지 숨김 조건은 `id === 'rival'`.
- 박 가문: 박만길(`head:true`)은 계획 없이 시작하고 빈터 우회(`rivalPlotDetour`)가 끝나면 그 자리에서 쉰다(이어갈 계획 없음). 직원 `rivalCrafter`(두칠)·`rivalHauler`(말순)는 우회와 무관하게 일한다. 박 가문 지갑 40 → 시작 직후 운영비 12(재료 2회분 `quoteBuy(6)`), 지갑 28. 직원은 고용 인물이 아니라 일급이 없다(AI 고용·일급은 2-3).
- AI 상시 규칙은 `changeMandate(s, cmd, amount, id, family = 'player')`의 `family` 인자로 자기 가문 건물을 다루며 기록을 남기지 않는다. `isAiPerson`은 가문 `ai` 기준(플레이어 `command`·`options` 차단).
- 저장 v7 틀: `version:7`, `routes:{}`(빈 객체만 허용), `counters` 키 = sold crafted delivered contractDay hired routes(`routes` 값은 0만). v6은 읽지 않는다(`loadGame` null). 시험: `tests/save-v7.test.mjs`(구 save-v6).
- 총량 보존 시험 도구 `tests/support/conserved.mjs`(`conservedTick`): 한 단계마다 수요 소모·날 입고를 빼고 제작은 재료 감소에서 거꾸로 구해 생산법 비율(닥 1 → 한지 4)을 검사한다. AI 건물 제작은 `counters`에 없어서 이 방식을 쓴다.

### 조정한 수치 (3절 표 대비, 바꾼 것만)
| 시장·물품 | 항목 | 전 → 후 | 이유 |
| --- | --- | --- | --- |
| 양주 탁주 | `need` | 4 → 12 | 1단계 기준 3(술도가 2–4일 회수)·4(증축 효과)가 위임 공방 하루 16장(규모 2는 32장)을 하루 수요가 받쳐 줘야 통과. 10은 4일째 이익이 규모 1보다 낮아 실패, 11이 한계, 12(하루 36)로 여유를 둠 |
| 종로 무명 | `need` | 1.5 → 2 | 베 짜는 집 규모 2(하루 12필)가 하루 수요 9로는 시세가 눌려 기준 4 실패. 2(하루 12)에서 통과 |
나머지 수치(박 가문 운영비 보충, 한지 시세 등)는 3절 표 그대로다. 박 가문 지물전은 닥 입고 15/일·종로 한지 수요 36/일 아래에서 이틀에 지갑이 40 → 수백 말로 불어난다(일급·고용이 아직 없음). 2-4 균형에서 다룰 것.

### 골든 재기록(2-1)에서 바뀐 기록 줄 종류
- `totals`: `rivalSales` 삭제, `rivalBudget`(박 가문 위임 운영비) 추가. `wallet.rival`과 `people`에 박 가문 직원 2명(`rivalCrafter`·`rivalHauler`) 줄이 생김.
- 기록 줄 종류는 경쟁 판매 줄 하나만 달라졌고(아래), 나머지는 같은 문구의 숫자만 바뀐다. 판매 기록 줄: 한 개씩 차례 값이라 `total`(곡식 N말)이 같은 장수라도 전보다 작다. 경쟁 지물전 줄은 `경쟁 상인이 한지 6장을…` → `경쟁 지물전이 한지 4장을 풀었다. 시세 A말 → B말.`(4장 단위, 직원이 뜬 한지).
- 매입 기록 줄: 문구 모양은 같고 값만 바뀐다(`…닥 3묶음을 5말에…` → ask 차례 값 합 `{total}`, 보통 6말). 가주 지갑 매입도 `workshopSpent`에 들어가 `workshopSpent`가 달라짐(manual 대본).
- 시장 재고: 한지 `decayEvery`(9초에 1장) 소모가 하루 수요 36장(10초에 1장 꼴)으로 바뀌고, 박 가문 닥 매입이 종로 닥 재고·값에 영향.
- 인물 위치 줄: 박만길은 계획 없이 문 앞에 서 있고(전: 순환 걷기), 직원이 오간다. 우회 대본(opportunity-plot·meeting)의 박만길은 빈터에서 끝까지 쉼.
- 대본 끝까지 도는지: 5개 모두 첫 판매·관아 주문(manual 2일째 `contract`)·약속 사건(plot 매입/meeting 면담)이 이전과 같은 순서로 성공(실패 명령은 접수 시각 전 시도뿐으로 이전과 같음).


## 구현 중 정한 것 (2-2)
- 노선 끝(`from`/`to`) = 시장 id 또는 그 가문 소유·`shelf` 보관 칸이 있고 **거래 시장(`trade`)이 있는** 건물(본가는 시장이 없어 제외, `forgone` 계산에 필요). 끝마다 규칙이 대칭이다: 시장 끝 싣기 = `buy`(노선 운영비), 내리기 = `sell`(차례 값, 대금은 가문 지갑·노선 `income`); 건물 끝 싣기 = `load`(`forgone += quoteSell`), 내리기 = `move` all(선반으로, 수입 없음). `back`도 같은 규칙.
- `buyCart`·`tradeRun` 행동 등록은 `engine/trade.mjs`에서 한다(`actions.mjs`와 순환 import를 피함). `load`·`trip` 단계도 거기서 등록.
- `buy` 단계에 `route?`(노선 `spent`, `plan.vars.loaded ??= 산 수`)·`ifNone?`, `sell` 단계에 `route?`(`income`, `plan.vars.tripIncome` 누적) 추가. 노선이 있고 0개면 거래 기록 줄을 남기지 않는다. 지갑 `route:<id>`는 `pay`에서 나가면 `spent`도 더한다(`walletOf`의 `mandate` 키를 `book`으로 바꿈). 산 값 계산은 `market.affordable`로 뽑아 `buy` 단계와 `runRoutes`가 같이 쓴다.
- `lastTrip.qty` = 그 운행에서 처음 실은 수(`vars.loaded`), `income` = 그 운행 판매 합. `trip` 단계는 완주한 `tradeRun`에만 있고, 취소 뒤 짐 내리기 운행에는 없다.
- `tradeRun`은 계획을 만들 때 노선 값을 복사한다. 짐이 있으면(취소 재개) 짐 물품이 `back`이면 `from`, 아니면 `to`로 가서 내리고 끝. 싣기 0개면 '실을 짐이 없어 수레를 세웠다'로 끝낸다(`runRoutes`가 실을 수 있는 양 ≥ ceil(qty/2)일 때만 보내므로 드묾).
- 수레꾼 `job = {route, as:'carter'}`는 `place`가 없다(`app.js`·패널의 `job.place` 검사는 그대로 안전). `driver` 명령은 이전·새 수레꾼 모두 계획·짐이 없어야 바꾼다. 해고·`assignJob`은 `releaseCarter`로 노선 `driver = null`.
- 불러오기: 노선 수 = `counters.routes`(키가 `route-0`..`route-(N-1)` 전부), 노선 필드 정확히 15개, 물품 미지정 노선은 꺼짐, `trips > 0` ⇔ `lastTrip` 있음, 수레꾼 job ⇔ 노선 `driver` 양방향, 가주는 수레꾼 불가. `validPerson`의 job은 `{place, as}` 또는 `{route, as:'carter'}`.
- 2-3 인계: AI 노선 운영비 보충·노선 선택은 아직 없다. `buyCart(s, head)`·`changeRoute(s, id, action, args, family)`가 AI용 입구다. 화면(수레 장부·수레 모델)은 2-5.


## 구현 중 정한 것 (2-3)
문서와 다르거나 문서에 없던 것만 적는다.
- **최 가문 휴면 `aiFrom`**: 시나리오 가문에 선택 필드 `aiFrom`(초). `choe`는 615(3일째 아침). `s.time < aiFrom`이면 그 가문 AI(상시 규칙 포함)는 아무것도 하지 않는다. 이유: 기록(`s.log`)이 40줄 상한이라 최 가문 판매 줄이 대본 시간에 생기면 골든 기록의 옛 줄이 밀려난다. 시나리오 정적 값이라 저장에 넣지 않는다(`validFamilies`는 `ai` 일치만 본다). 박 가문은 `aiFrom`이 없어 t=0부터 상시 규칙(지금까지와 같음).
- **AI 명령 경로**: `simulation.mjs`의 내부 `act(s, p, cmd, target)`가 `command` 본문(이동 → 이벤트 명령 → 선택지 찾기 → enabled 확인 → exec/startAction)이고, 공개 `command`·`options`는 AI 인물 차단 뒤 `act`·`optionsFor`를 부른다. `ai.mjs`는 `runAi(s, act, newDay)`로 받아 쓴다(순환 import 없음). `assignJob`의 `who`는 `!p.head`(가문 무관), `validPerson`의 고용 인물은 "존재하는 가문"이면 받는다. 노선·위임은 `changeRoute`·`changeMandate`(기록 없음)를 그대로 쓴다.
- **goal 수명**: `families[id].goal`은 AI 가문만 가진다(플레이어 가문엔 키 없음, `fresh`에서 null). `aiFrom` 이후 매 tick 가주가 계획이 없을 때 — `at`이 아니면 `move`, `at`이면 `act` 후 goal = null(실패해도 기록 없이). 새 날 판단 때 남은 goal은 조용히 버린다(걷던 가주는 도착할 때까지 새 goal을 기다린다). 가주가 이미 `at`에 있으면 판단한 tick에 바로 실행되므로 걷는 모습 없이 goal이 사라질 수 있다. `hire`가 성공하면 같은 tick에 새 인물(`hire-N`)을 `target`대로 배정한다(`{place, as}` → `assignJob`, `{route}` → `changeRoute(driver)`; 배정이 실패하면 그 인물을 해고).
- **새 날 판단 시각**: `tick`이 새 날 여부를 `runAi`에 넘긴다(상태에 "마지막 판단 날"을 저장하지 않는다). `s.time ≥ 615`이고 `aiFrom` 이후인 새 날 첫 tick에 가문마다 규칙 1~5 중 **실행할 수 있는 첫 하나**만 한다. 판단 기록(보고·시험용)은 `setAiTrace(fn)`으로 받고 상태에는 넣지 않는다.
- **규칙 해석**: 1 해고는 계획·짐이 없고 지갑 ≥ 밀린 품삯일 때만. 2 빈자리는 운영 건물의 장인·짐꾼(목수 제외)을 먼저, 그다음 운전자 없는 노선(지갑 ≥ 일급×4 + 예비 10). 3 수레는 노선이 하나도 없을 때만(지갑 ≥ 값 + 20). 4 노선 물품: 후보는 (a) 가문 운영 건물 → 그 생산물을 파는 다른 고을 시장(qty = min(용량, 그 가문 선반), 메인 검토에서 수정), (b) 시장 → 다른 시장 모든 물품(qty = min(용량, 출발 시장 재고)); qty < ceil(용량/2)인 후보는 뺀다. 차익 = `quoteSell(to) − (quoteBuy(from) 또는 현지 quoteSell) − 일급`. **`back`은 null**(1차). 지금 노선이 0 이하·미정이거나 지금 실을 짐이 ceil(용량/2) 미만이면 차익 > 0인 최고 후보로 바로 바꾸고, 지금 노선이 이익이면 개당 1말(qty) 넘게 클 때만 바꾼다. 같은 노선이 꺼져 있고 여전히 최고(> 0)면 다시 켠다(추가). 모든 후보 ≤ 0이고 켜져 있으면 끈다. 5 매물 매입은 운영 유형이 있는 건물만(빈터 lot 제외, AI는 신축하지 않음), 지갑 ≥ 값 + 30.
- **상시 규칙 추가**: 노선 운영비 보충은 **켜진** 노선만(끈 노선은 운영비를 쌓아 두지 않게 하는 추가 조건), 시장 출발이고 운영비 < `quoteBuy(from, item, qty)`×2이면 지갑에서(예비 10말 남김) 채운다.
- **순자산** `netWorth(s, family)`는 `engine/ai.mjs`에서 export(저장 안 함). 인물 짐 칸도 장부 `owner = 가문`이라 같이 센다.
- **빈터 재매물**: `properties[id].asking`(모든 문서에 있음, 기본 null). 약속 사건이 닫힌 뒤(접수 종료 시각의 날보다 `clock.day`가 큰 첫 tick) 주인이 없고 asking이 null이면 `asking = LOT_PRICE`(12). `buyBuilding`의 매물 값은 `asking ?? 시나리오 forSale`(`askingOf`, 주인 없는 터만). 매입(`transfer` 단계, 사건의 `buyLot`)은 `asking = null`로 되돌린다. 불러오기: asking은 null 또는 양의 정수이고 값이 있으면 owner null. **사건 검사 완화**: 재매물로 접수 시간 밖에 터를 살 수 있으므로 `validOpportunity`의 "취득 시각 < 접수 종료" 상한을 없애고(`acquiredAt ≥ opens`만 유지, 닫히기 전 취득은 `closed` 필요), 면담이 성사된 뒤 플레이어가 나중에 터를 산 상태도 받는다.
- **장기 체불 이탈**: `payDay` 마지막에 `owed ≥ wage×3`인 고용 인물이 떠난다(`leaveUnpaid`: 계획 undo → `releaseCarter` → 짐 이동 → `s.people`에서 제거 → 기록 한 줄, 밀린 품삯 소멸). 짐 자리: 서 있던 장소에 `shelf`가 있으면 그곳, 아니면(길 위·시전 등) 인물 위치에서 가장 가까운 **그 가문 소유** 선반 장소, 그 가문 소유가 없으면 아무 선반 장소. 새 world 함수는 만들지 않았다(`distance`로 계산).
- **저장 v7 검사 추가**: AI 가문 `goal`(null 또는 정확히 `{action, target, at}`, action은 등록된 행동 id, `at`은 알려진 장소, `hire`가 아니면 target null, `hire`는 null · `{place, as}` · `{route}`), 플레이어 가문에는 goal 키 없음, `properties.*.asking`, AI 가문 고용 인물(가문이 존재하고 노선 driver와 같은 가문). `counters` 키는 그대로.
- **시나리오**: `data/scenario-hanji.mjs`에만 `choe` 가문(지갑 30), `tavern`('최가 술도가', `brewery`, 양주 길 서쪽 문 [79,7.5]·모델 [74.2,6.8,…], 장터 문 [79,4]·빈터 문 [79,-5]와 3.5m 이상 떨어짐), 최덕보(가주)·삼식(장인)·언년(짐꾼), 선반 쌀 3. 인물 모습은 기존 것 재사용. 장면은 `buildingTypes.brewery.model`로 그려져 깨지지 않음(새 모델은 2-5). `scenario-built`·`scenario-stress` 가운데 `built`는 한지 시나리오를 복제하므로 최 가문이 같이 들어간다.
- **골든**: 5개 바이트 동일(재기록 없음). `snapshot`의 `people`만 플레이어·박 가문 인물로 거르게 했다(최 가문 인물 줄 제외). 시나리오 인물·장소 추가가 `wallet`·`totals`·기록 줄을 바꾸지 않았다(최 가문은 615초까지 휴면).
- **기존 테스트 수정**(의도 유지): 가문·인물·위임 목록에 최 가문·`tavern` 추가, 고용 인물 가문 검사를 "없는 가문 거부 / AI 가문 허용"으로, 문서 객체에 `asking: null`, 1단계 균형 시험(`running`)은 최 가문 AI를 꺼서 플레이어 건물 단독 측정으로(양주 탁주 경쟁 영향은 2-4), `conservedTick`은 탁주·무명 생산법 비율도 함께 검사.
- **성능**: 100일 무인 실행이 처음 60.9초였다. 프로파일상 `Ledger.get`의 주소 정식 표기 변환(`parseAddress`)이 45%여서 `canon` 결과를 기억하게 했다(`engine/ledger.mjs`). 100일 39~46초(AI가 노선을 더 돌릴수록 늘어남).
- **`bench/unattended.mjs <일수>`**: 플레이어 무행동, 가문별 순자산(1일·5일·마지막 날 끝)·지갑+운영비 최솟값·시장×물품별 bid가 min에 붙은 시간 비율·총량 오류(제작 비율, 장부 행)·실행 시간. 오류가 있으면 종료 코드 1.

### 2-4로 넘길 관찰 (판단 규칙이 이상했던 것)
- 건물 출발 노선(후보 a): 처음엔 qty를 용량(24)으로 봐서 위임 짐꾼이 선반을 비우는 건물 노선이 뽑히고 운행 0번이었다(최 가문 탁주 노선). 메인 검토에서 qty = 지금 선반으로 바꿔 해결 — 대신 위임 짐꾼과 선반을 다투므로 건물 노선은 거의 뽑히지 않는다(수정 뒤 100일: 종로 한지 min 고착 59% → 4%, 양주 한지 96%, 박 순자산 4만 1천 말, 35.8초). 위임 짐꾼과 수레의 분담(예: 수레 노선이 있으면 짐꾼 운반 정지)은 2-4에서 판단.
- AI는 규칙 1~5를 다 못 쓰고 멈춘다: 8일 동안 실제 판단은 박 가문 7번·최 가문 3번뿐이고, 30일 실행에서도 더 늘지 않았다(할 수 있는 규칙이 없으면 아무것도 하지 않음). 남는 지갑을 쓸 곳이 없어 박 가문 순자산은 100일에 3만 3천 말(2-1 알려진 문제: 지물전 급증).
- 최 가문은 지갑 30에서 수레 값 + 20 = 50에 닿는 5일째에야 수레를 산다(3일째 판단은 그 전까지 아무 규칙도 실행하지 못함). 1일 끝 순자산(36)이 시작(39)보다 낮다(원인은 확인하지 않음, 5일 끝 95로 회복).
- 새 날 판단 때 이미 걷고 있던 가주는 옛 goal이 없어져도 걷던 계획이 끝나야 새 goal을 시작한다(이동 계획이 있으면 기다림).
- 100일 무인 실행에서 양주 한지 bid가 min에 붙은 시간이 94%, 종로 한지 59%(균형 기준 3 위반, 2-4에서 조정). 박 가문 한지 노선이 양주 한지를 계속 눌러 차익이 사라지고 노선이 꺼졌다 켜졌다 한다.
- 규칙 1(해고)은 8일·30일 무인 실행에서 한 번도 일어나지 않았다(AI 지갑이 일급을 항상 낼 수 있음). 장기 체불 이탈은 시험에서 플레이어 가문 고용 인물로만 확인했다.


## 구현 중 정한 것 (2-4)
- **값 따라 늘어나는 수요(5절 시장 규칙 추가)**: 한 단계 수요 소모 = min(재고, k × (floor(t·D/360) − floor(old·D/360))), k = max(1, floor(base / bid)), bid는 단계 시작 때 재고 기준(`engine/market.mjs` `demandDue`, `conservedTick`도 같은 함수). 값이 base의 절반 이하면 두 배, 1/3 이하면 세 배 사 간다. 이유: 종로 한지는 플레이어 공방 + 박 가문 두 곳이 하루 수요(36장)를 넘게 내서 수치만으로는 min 고착(4일 84%)을 못 푼다(재료값보다 min 값이 높아 생산이 멈추지 않음). 배수 도입 뒤 4일 2%. mandate 골든이 200초(스냅숏 23, 종로 한지 재고 20 → 19)부터 달라져 사용자 승인 뒤 재기록했다(아래). 나머지 골든 4개는 바이트 동일.
- **위임 짐꾼과 수레 분담**: 같은 가문의 켜진 노선(driver 있음)이 그 건물 선반에서 생산물을 실으면 위임 짐꾼은 선반 생산물을 시장으로 나르지 않는다(지고 있는 것·판매대 판매·재료 매입은 그대로, `engine/manager.mjs`). 그래서 수레가 선반을 싣는다. 이때 판매 수입은 노선 `income`에만 잡혀 위임 장부 `income`은 0이 될 수 있다 — 건물 사업 이익은 위임 장부 + 노선 수입으로 본다(장부 화면은 2-5에서 둘을 함께 보여 줄 것).
- **기준 4 측정 기간**: 하루가 아니라 4일 누적. 규모 1 술도가는 하루 탁주 ~20동이라 Q=24 첫 운행이 540초에야 끝나 하루 운행 수가 0~1로 갈린다. 측정: Q=12 이익 35(운행 9), Q=24 이익 53(운행 4) → 둘 다 > 0, 53 < 70.
- **완료 대본(4일, Q=24)**: 운송 이익(income − forgone − wages − spent) 53, 술도가 사업(위임 장부 + 노선 수입) 50, 박 가문 순자산 83 → 2634, 최 가문 42 → 92.
- **기준 2**: `stage1-balance`가 최 가문 AI를 켠 채 통과(도우미는 `tests/support/operating.mjs`로 옮김).
- **기준 3**: 4일 최대 min 비율 종로 닥 22.5%, 12개 모두 50% 미만.
- **기준 5**: 8일 무인(`runUnattended`, `bench/unattended.mjs`에서 export) 박 44 → 662(1일) → 2658(5일) → 3305(8일), 최 42 → 36 → 116 → 147, 지갑+운영비 최솟값 박 40·최 29, 오류 없음. 100일(40.5초): 박 18,451 · 최 9,781, min 비율 최대 종로 닥 41%·양주 한지 31%, 오류 없음.

### 골든 재기록(2-4)
- `mandate.json`만 바뀌었다. 스냅숏 수(64)·명령 순서와 성공 여부·기록 줄 종류·`totals`(판매·제작·운반 40, 공방 판매 10회 등)는 같고, 종로 한지 시장 재고와 판매 값(곡식 N말)만 달라졌다. 200초부터 재고가 18장 이상이면 수요가 두 배라 재고가 덜 쌓이고 값이 높다: 580초 지갑 플레이어 192 → 226, 박 가문 296 → 395.

### 조정한 수치 (2-4)
| 시장·물품 | 항목 | 전 → 후 | 이유 |
| --- | --- | --- | --- |
| 종로 목화 | need · perUnits | 0 → 2 · 8 → 12 | 사는 사람이 없어 늘 상한(min 100%). 하루 수요 12 = 입고 12, 상한 16에서만 min |
| 종로 쌀 | base | 3 → 4 | 입고 24가 하루에 소모되는 동안 재고 ≥ 8이면 min이라 67%. 문턱 16으로 33% |
| 양주 닥 | base · perUnits | 1 → 2 · 6 → 25 | base = min이라 늘 min. 상한 24까지 bid 2(양주 닥 거래 없음, 골든 영향 없음) |
| 양주 한지 | min · perUnits · need | 5 → 3 · 2 → 3 · 2 → 4 | min 5가 종로 ask(min 3 + 1)보다 높아 종로 → 양주 한지 차익이 늘 남아 양주가 min에 고착(100일 96%) |
| 양주 목화 | base · perUnits · need · 입고 · cap | 1 → 2 · 8 → 10 · 0 → 2 · 8 → 6 · 16 → 12 | base = min, 사는 사람 없음 |
| 양주 쌀 | base · perUnits · need | 2 → 3 · 6 → 14 · 2 → 4 | 늘 상한 근처라 min 99%. 술도가 없을 때도 문턱 28 아래에 머묾 |
| 양주 탁주 | base · max · need | 3 → 4 · 3 → 4 · 12 → 16 | 쌀값이 올라 술도가 회수(1단계 기준 3)가 4일을 넘김. 최 가문이 켜진 채 규모 2 효과(기준 4)도 통과하도록 수요 증가 |

### 남은 관찰 (2-5 이후)
- 박 가문 지물전은 직원 일급이 없고(시나리오 인물) 종로 한지 수요를 대부분 가져가 100일 순자산 1만 8천 말. 직원을 고용 인물로 바꾸면 박 가문 지갑이 골든 시간 안에서 달라져 이번에는 하지 않았다.
- AI 건물 출발 노선 후보(a)는 여전히 qty = 지금 선반이라 거의 뽑히지 않는다(짐꾼 분담 규칙은 노선이 생긴 뒤에만 작동).
