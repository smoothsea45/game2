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
