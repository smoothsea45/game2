# 엔진 설계 (0단계)

목표: 인물·건물·물품·행동을 데이터로 정의하고, 현재 한지 하루를 그 위에서 그대로 재현한다.
완료 기준(PLAN 0단계): 코드 수정 없이 데이터만으로 공방·직원 추가 / 인물 60명에서 휴대폰 동작.

## 1. 현재 구조의 문제
| 위치 | 하드코딩 | 바뀔 형태 |
| --- | --- | --- |
| `simulation.mjs` `people`, `roleTasks`, `taskPlaces`, `complete()` switch | 인물 4명·작업 이름·완료 처리 | 인물 데이터 + 단계(step) 실행기 |
| `inventory.mjs` `bins` | 보관 칸 12개 이름 고정 | 주소 문자열 키 장부 |
| `workshop.mjs` `runMandate` | 분이·돌석 id 직접 참조 | 건물 `operation` 데이터를 읽는 범용 관리인 |
| `opportunity.mjs` `rivalResume` | 경쟁 상인 우회 전용 저장 | 인물의 계획 스택(일시정지·재개) |
| `s.grain`, `opportunity.rivalPurse` | 가문 돈이 두 군데 | `families[id].purse` |
| `world.mjs` `offsets` | 문 앞 서는 자리를 인물 id로 지정 | 인물 데이터의 `doorOffset` |
| `characters.js`, `app.js` `portrait` | 모델·초상을 id로 분기 | 인물 데이터의 `look`, `portrait` |
| `loadGame` v1–v4 이전 | 이전 코드 | 버림. v5만 읽음 |

## 2. 파일 배치
```
data/items.mjs       물품
data/buildings.mjs   건물 유형(보관 역할, 운영 방식, 모델)
data/recipes.mjs     생산법
data/markets.mjs     시장 시세 규칙, 관아 주문
data/scenario-hanji.mjs  시작 상태: 가문, 장소 인스턴스, 인물, 초기 재고, 일정 사건
data/scenario-stress.mjs 검사용: 한지 시나리오 + 공방·직원을 데이터로만 늘려 인물 60명
engine/ledger.mjs    재고 장부 (inventory.mjs 대체)
engine/steps.mjs     단계 종류 등록부와 실행기
engine/actions.mjs   행동 등록부 (플레이어 명령 = 행동)
engine/manager.mjs   위임 관리인 (workshop.mjs 대체)
engine/ai.mjs        AI 가문 행동 선택 (경쟁 상인)
simulation.mjs       tick, command, options, fresh, loadGame — 위 모듈 조립
```
데이터는 `.mjs`가 객체를 export한다(빌드·fetch 없음, node와 브라우저 동일).
`fresh(scenario = hanji)`가 시나리오를 받는다. `world.mjs`의 `places`는 시나리오의 장소 인스턴스 + 건물 유형에서 만든다. 도로·길찾기는 그대로.

## 3. 데이터 형식

### 물품
```js
export const items = {
  bark:  {name:'닥',  unit:'묶음'},
  paper: {name:'한지', unit:'장'}
};
```
곡식은 물품이 아니라 가문 지갑(`purse`, 단위 말)이다.

### 생산법
```js
export const recipes = {
  hanji: {name:'한지 뜨기', inputs:{bark:1}, outputs:{paper:4}, seconds:9, action:'발로 한지를 뜨는 중'}
};
```

### 건물 유형
유형에는 장소 id를 쓰지 않는다. 거래 상대 장소는 인스턴스의 `trade`에 적는다.
```js
export const buildingTypes = {
  home:     {name:'본가', model:'home', storage:['shelf']},
  paperShop:{name:'한지 공방', model:'workshop', storage:['shelf','reserved'],
             operation:{
               recipe:'hanji',
               staff:{crafter:1, hauler:1},          // 역할별 인원
               buy:{item:'bark', lot:3, restockBelow:1},          // 값은 시장 ask(engine/market.mjs)
               sell:{item:'paper', role:'stall', batch:4}
             }},
  market:   {name:'시전', model:'market', storage:['seller','pickup','stall','office'], public:true},
  lot:      {name:'빈터', storage:[], rentPerDay:4}
};
```

### 시장
```js
export const markets = {
  market: {paper:{base:11, perUnits:3, min:3, max:11, spread:1, need:6},
           bark:{base:2, perUnits:6, min:1, max:2, spread:1, need:0, restockDaily:15, cap:24},   // 6물품 전부 같은 모양
           orders:{office:{item:'paper', qty:6, pay:48, fromDay:2, perDay:1}},   // 관아 주문 납품
           labor:{seconds:6, pay:3}}                                          // 장터 품일
};
// data/towns.mjs: towns = {hanseong:{population:600, markets:['market']}, ...}
// bid = clamp(base - floor(시장 재고 / perUnits), min, max), ask = bid + spread. 하루 수요 = 인구 × need / 100.
// 값 계산·여러 개 거래의 차례 값(quoteSell/quoteBuy)·수요 소모·입고는 engine/market.mjs.
```

### 시나리오 (시작 상태)
```js
export const scenario = {
  families:{player:{name:'윤 가문', purse:18}, rival:{name:'박 가문', purse:40, ai:'merchant'}},
  places:{
    workshop:{type:'paperShop', owner:'player', trade:'market', door:[-16,-4], model:[-20.8,-5,6.2,4.5,quarterTurn]},
    // home, market, rival, yangju, plot 동일 방식
  },
  people:[
    {id:'master', name:'윤서진', role:'가주', family:'player', start:'home', look:'master', portrait:'head', head:true, doorOffset:0},
    {id:'apprentice', name:'분이', role:'도제', family:'player', start:'workshop', look:'apprentice', doorOffset:-.8,
     job:{place:'workshop', as:'crafter'}},
    {id:'porter', name:'돌석', role:'짐꾼', family:'player', start:'home', look:'porter', doorOffset:1.1,
     job:{place:'workshop', as:'hauler'}, carry:{paper:4, bark:3}},
    {id:'rival', name:'박만길', role:'경쟁 상인', family:'rival', start:'rival', look:'rival', head:true, doorOffset:-1.2}
    // + 박 가문 지물전 직원 rivalCrafter·rivalHauler (job:{place:'rival', as})
  ],
  stock:[['player:workshop:shelf:bark',4], ['market:market:seller:paper',4],
         ['rival:rival:shelf:bark',4], ['market:market:seller:bark',12]],
  events:['yangjuAppointment']   // 현재 opportunity.mjs
};
```
`doorOffset`을 생략하면 인물 순번에서 계산한다(같은 문 앞에 겹쳐 서지 않게).

**공방·직원 추가 = `places`에 `{type:'paperShop', owner:'player', trade:'market', ...}` 한 줄 + `people`에 `job.place`가 그 공방인 인물 두 줄.** 코드 수정 없음. 이것이 0단계 완료 검사다.

## 4. 런타임 상태 (저장 v5; 2-1부터 v7 — 아래 "구현 중 정한 것 (2-1)"과 STAGE2 4절)
```js
{
  version:5, time, timeRemainder, speed,
  families:{player:{purse, premiums:{market:{paper:0}}}, rival:{purse}},
  mandates:{workshop:{enabled, manualPause, budget, sales, spent, lastSale}},   // 운영 건물마다
  properties:{plot:{owner, acquiredAt, rentDays}, workshop:{...}},              // 소유는 여기 한 곳(estate.mjs 유지)
  stock:{'owner:place:role:item:tag': qty},                                     // qty>0만 저장
  people:[{id, name, role, family, look, portrait, job, carry, doorOffset,      // 고정 정보(3단계 출생·사망 대비 상태에 둠)
           x, z, heading, at, target, path, plans:[plan, ...]}],
  counters:{sold, crafted, delivered, rivalSales, contractDay},
  events:{yangjuAppointment:{...}},
  log:[{time,text}]
}
```
- 건물 소유자는 `properties`에만 둔다. `mandates`는 운영 상태만 가진다.
- 거래처 가산(현재 `clientBonus`)은 `families[id].premiums[시장][물품]`이다. 빈터 약속 사건이 면담 성사 때 1로 올린다. 판매 단계는 이 값만 읽는다.
- 이동 중 짐은 `owner::person:item` 주소(장소 칸 비움)로 장부에 있다. `cargo`는 장부에서 계산.
- 장부는 메모리에서 `Map`으로 두고 저장 시 객체로 직렬화한다.

### 주소의 `tag` (수탁 건물)
시전 인수대(`pickup`)는 **어느 공방 몫인지** `tag`에 건물 id를 적는다(`player:market:pickup:bark:workshop`). 현재 구조는 인수대가 가문당 한 칸이라 공방이 둘이면 A 공방 운영비로 산 닥을 B 공방 짐꾼이 가져간다. 다른 칸은 `tag`가 빈 문자열이다.
- 판매대(`stall`)는 가문 공용으로 둔다. 판매 대금은 가문 지갑으로 가므로 돈은 맞고, 건물별 `sales` 집계만 판 짐꾼의 공방으로 잡힌다(0단계 한계).
- 가주의 수동 닥 매입은 그 가문에서 `buy.item`이 맞는 첫 공방 몫으로 맡긴다. 공방 선택 UI는 1단계.

## 5. 계획과 단계
행동은 클로저가 아니라 **데이터인 단계 목록**으로 저장된다. 그래서 저장·불러오기가 그대로 된다.
```js
plan = {action:'haul', steps:[...], i:0, remaining:0, duration:0, args:{}}
step = {kind, tag, label, ...인자}
```
- `tag`는 현재 작업 이름(`toCraft`, `craft`, `delivery`, `waitPaper` …)을 그대로 쓴다. 화면·관리인·테스트가 보는 "지금 하는 일"이다.
- 인물의 `plans`는 스택이고 `plans[0]`만 진행한다.

### 실행 규칙 (현재 동작과 맞추기 위한 것)
1. **명령은 교체, 사건은 끼어들기.** 플레이어 명령과 관리인 배정은 인물이 `available`(계획 없음, 또는 맨 위 단계가 `interruptible`)일 때만 받고 현재 계획을 **교체**한다. 스택에 **쌓는 것**은 사건의 끼어들기뿐이다(경쟁 상인의 빈터 우회).
2. **즉시 단계는 명령 시점에 실행.** `command()` 안에서 첫 대기 단계(`walk`·`work`·`waitFor`·`hold`)를 만날 때까지 바로 실행한다. 판매·매입·납품은 다음 tick이 아니라 명령 순간에 장부가 바뀐다(현재와 동일).
3. **남은 시간 이월.** 한 tick 안에서 단계가 끝나면 남은 시간으로 다음 단계를 이어 진행한다(현재 `progressActor`의 `left`).
4. **재개.** 끼어든 계획이 끝나 아래 계획이 다시 맨 위가 되면: 현재 단계가 `walk`면 지금 위치에서 경로를 다시 잡고, `at`이 있는 단계(`work`)인데 그 장소에 없으면 그곳까지 걷기를 앞에 끼운 뒤 남은 시간 그대로 잇는다.
5. **취소.** 계획의 `undo` 목록(예: 예약한 닥 되돌리기)을 실행하고 비운다. 짐은 인물이 그대로 든다.

### 단계 종류 (`engine/steps.mjs` 등록부)
| 종류 | 인자 | 끝나는 조건 / 효과 |
| --- | --- | --- |
| `walk` | `to` 장소 id 또는 길 지점, `interruptible` | 도착. 짐이 있으면 1.85, 없으면 2.55 m/s |
| `work` | `at`, `seconds` | 시간 경과 |
| `move` | `from`, `to`, `item`, `qty` 또는 `max` | 즉시 장부 이동. `null` 끝점 = 생산·소비 |
| `waitFor` | `stock`, `min`, `interruptible` | 해당 칸 재고가 생기면 다음 단계 |
| `hold` | `at` | 스스로 끝나지 않음. 사건 코드가 계획을 걷어낼 때까지 대기 |
| `pay` | `from`, `to`, `amount` | 즉시 지갑 이동 |
| `sell` | `market`, `item`, `from`, `max` | 즉시. 시세 + 가문 `premiums`로 지갑 증가, 기록 반환 |
| `count` | `key`, `by` | `counters` 증가 |
| `note` | `text` | 기록 |

각 단계 종류는 `{validate(args, s), run(s, person, step, dt)}`를 등록한다.

### 행동 등록부 (`engine/actions.mjs`)
```js
registerAction('produce', {
  who: p => p.job?.as === 'crafter',
  option: (s, p) => ({label:'한 번 뜨기', detail:'닥 1묶음 → 한지 4장 · 작업 9초', enabled:...}),
  plan: (s, p, {batches}) => ({
    steps:[
      {kind:'move', from:shelf('bark'), to:reserved('bark'), qty:1},     // 예약은 명령 즉시 (걷기 전)
      {kind:'walk', tag:'toCraft', to:p.job.place, label:'공방으로 출근 중'},
      {kind:'work', tag:'craft', at:p.job.place, seconds:9, label:'발로 한지를 뜨는 중'},
      {kind:'move', from:reserved('bark'), to:null, qty:1},
      {kind:'move', from:null, to:shelf('paper'), qty:4},
      {kind:'count', key:'crafted', by:4},
      {kind:'note', text:'{name}이 한지 4장을 공방 선반에 올렸다.'}
      // batches>1이면 [예약, work, 소비, 생산, count, note] 묶음을 반복 (걷기 없음)
    ],
    undo:[{kind:'move', from:reserved('bark'), to:shelf('bark'), max:1}]
  })
});
```
수치는 `recipes`·`markets`에서 읽는다. 현재 명령 전부를 행동으로 옮긴다:
`move, cancel, produce, produceMax, haul, haulBark, buy, sell, labor, contract`(경쟁 상인 `rivalCycle`은 2-1에서 없어짐: 박 가문 지물전이 `paperShop` 위임 건물).
`options(s,id)` = 등록부에서 `who`가 맞는 행동의 `option` 목록.

## 6. 위임 관리인, AI, 사건
- `manager.mjs`: `mandates[id].enabled`인 건물마다, 그 건물에 `job`이 묶인 `available` 인물에게 `operation`을 보고 행동을 준다. 우선순위는 현재 `runMandate`와 같다(제작자: 재료 있으면 생산 / 운반자: 짐 → 판매 → 매입 → 인수 → 운송). 인물 id를 직접 쓰지 않는다. `workshopStatus` 문구도 직원 이름을 데이터에서 읽는다.
- 직원에게 직접 지시하면 그 직원의 건물 위임만 멈춘다(`manualControl` 동작 유지).
- `ai.mjs`: `families[id].ai` 이름으로 등록된 가문 단위 함수 `(s, familyId)`가 매 tick 불린다. 2-1의 `merchant`는 상시 규칙(그 가문 운영 건물 위임 켜기, 운영비가 재료 2회분 `quoteBuy`보다 모자라면 지갑에서 채우되 예비 10말)만 한다. 날마다 경영 판단은 2-3.
- 사건(`yangjuAppointment`): 코드 모듈로 남긴다(가주·경쟁 상인·빈터를 직접 참조하는 대본). 엔진에는 `{options, command, tick}` 세 갈고리로만 붙는다. 경쟁 상인 우회는 `[walk 빈터, hold]` 계획을 끼워 넣고, 매입이 끝나거나 접수가 닫히면 걷어낸다 → 실행 규칙 4로 원래 일이 재개된다. `rivalResume`, `opportunityArrive`, `rivalPlotBack` 작업은 없어진다.

## 7. tick 순서 (현재와 동일하게 유지)
한 단계 1/64초마다:
1. 시장(`engine/market.mjs` `marketTurn`: 수요 소모, 새 날이면 입고) → 새 날이면 일급(`payDay`)
2. 일정 사건(`events`) — 빈터 약속
3. 토지 사용료
4. 인물 진행 — 시나리오 인물 순서 고정
5. 위임 관리인, AI

## 8. 전환 중 호환 (0-4 ~ 0-7 사이에 화면과 테스트가 살아 있게)
UI와 테스트는 아래 읽기 전용 값을 본다. 새 상태 위에 계산 속성(저장에는 안 들어감)으로 유지하고, 0-7에서 UI를 옮긴 뒤 쓰지 않는 것을 지운다.
- 상태: `agents`(=`people`), `grain`(=플레이어 지갑), `bark`·`paper`·`stock`·`supply`, `workshop`(=`mandates.workshop`), `opportunity`(=`events.yangjuAppointment`), `sold`·`crafted`·`delivered`
- 인물: `task`(=현재 단계 `tag`, 없으면 `idle`), `mode`(단계 종류에서: walk/work/idle), `action`(=단계 `label`), `remaining`, `duration`, `cargo`, `cargoItem`, `batchesLeft`
- `persistence.mjs`의 약속 직전 기록(checkpoint)은 `game.opportunity.startedAt`을 읽는다 → 위 별칭으로 그대로 동작.

### 테스트 처리
| 파일 | 처리 |
| --- | --- |
| `legacy-stage-two.test.mjs` | 삭제 (v1–v3 이전 전용) |
| 나머지 9개 파일 안의 이전 버전 불러오기 사례 | 삭제 |
| 조작된 저장 거부 사례 중 교차 검사(작업 ↔ 예약 재고 등) | 삭제 (아래 불러오기 검사 범위 참고) |
| 그 외 규칙 사례 | 유지. `inventoryAt`·`task` 등 위 호환 값으로 통과시킨다 |

### 불러오기 검사 범위 (v5)
구조만 검사한다: 버전, 숫자 범위, 알려진 id(인물·장소·물품·가문), 주소 형식, 단계 종류별 `validate`, 길 위 좌표(`validTravel`).
현재 `validOrders`의 교차 불변식(제작 중이면 예약 닥이 정확히 1 등)은 옮기지 않는다 — 싱글 로컬 저장이라 조작 방어의 값어치가 낮고, 단계가 데이터가 되면 건물 유형마다 불변식을 새로 써야 한다. 대신 테스트에서 총량 보존 검사로 엔진 자체의 오류를 잡는다.
이전 저장(v4 이하)은 `loadGame`이 `null`을 돌려주고, `persistence.mjs`가 이미 "새 가문을 열고 원본 보존"으로 처리한다.

## 9. 성능 (인물 60명, 휴대폰)
병목은 시뮬레이션이 아니라 장면이다. 우선순위 순:
1. **그리기 호출.** 인물 한 명이 메시 약 8개(`characters.js`의 `mesh()` 8곳), 전부 그림자를 드리운다 → 60명이면 본 화면 약 480회 + 그림자 패스 약 480회. 대책: 멀리 있는 인물은 메시 1개짜리 단순 모델, 인물 그림자는 가까운 인물만, 화면 밖은 애니메이션 생략.
2. **렌더 설정.** `PCFSoftShadowMap` + 픽셀 비율 1.6. 휴대폰에서는 그림자 종류·해상도와 픽셀 비율을 낮추는 품질 단계를 둔다.
3. **DOM.** 인물 목록(`roster`) 버튼은 플레이어 가문 사람만. 이름표는 선택한 인물만(현재도 그렇다).
4. **시뮬레이션.** 초당 64단계 × 60명은 가볍다. 장부 `Map` 조회와 `clock()` 중복 계산 정리 정도. 길찾기 그래프 캐시는 `go` 때만 도는 코드라 급하지 않다 — 벤치마크에서 문제로 나올 때만 한다.

검사: node 벤치마크(`scenario-stress`, 배속 4로 게임 1일) + 휴대폰 크기·CPU 4배 감속 Playwright에서 프레임 시간.

## 10. 재현 검증 (골든 기록)
재작성 전에 **현재 코드로** 기록을 만든다. 정해진 명령 순서를 넣고, 명령 직후와 일정 시각마다 상태를 JSON으로 저장한다.
- 대본: ① 수동 한 바퀴(매입 → 생산 → 운송 → 판매 → 품일 → 2일째 관아 납품, 중간 취소 포함) ② 위임 운영 2일 ③ 빈터 약속 — 매입 갈래 ④ 빈터 약속 — 면담 갈래(경쟁 상인이 빈터를 삼) ⑤ 저장 → 불러오기 후 이어서 진행
- 비교: 지갑·재고·집계·기록 문장·인물 `task`/`at`은 **완전 일치**, 좌표·`remaining`은 오차 1e-6.
- 시세·속도·시간 수치는 모두 현재 값 유지.

## 11. 작업 묶음
| # | 내용 | 담당 | 메인 권장 | 완료 확인 |
| --- | --- | --- | --- | --- |
| 0-1 | 골든 기록 스크립트와 기록 파일(`tests/golden/`) — 현재 코드 기준 | implementer | Opus · medium | 기록 파일 생성, 재실행 시 동일 |
| 0-2 | `data/*.mjs` 작성, `world.mjs`가 시나리오에서 `places`·`doorOffset` 사용 | implementer | Opus · medium | 기존 테스트 통과 |
| 0-3 | `engine/ledger.mjs` (문자열 주소 Map, `tag`, 총량 보존 검사) | implementer | Opus · medium | 장부 테스트 |
| 0-4 | `engine/steps.mjs`, `engine/actions.mjs`, 현재 명령 전부 이식, 새 `simulation.mjs` + 8절 호환 값 | implementer | Opus · high | 골든 ①⑤ 일치, 남긴 테스트 통과 |
| 0-5 | `manager.mjs`, `ai.mjs`, 빈터 약속을 계획 스택으로 이식, 지갑 통합 | implementer | Opus · high | 골든 ②③④ 일치 |
| 0-6 | 저장 v5, 이전 버전 코드·테스트 삭제, 구조 검사 불러오기 | implementer | Opus · high | 저장 왕복 테스트 |
| 0-7 | UI가 등록부·인물 데이터 사용(`look`, `portrait`, 가문별 roster), 호환 값 정리 | implementer | Opus · medium | 브라우저에서 한지 하루 플레이 |
| 0-8 | 데이터 전용 확장 테스트: 시나리오 변형에 공방 1·직원 2 추가 → 두 공방이 위임으로 각자 매입·생산·판매 | implementer | Opus · medium | 테스트 통과, 엔진 코드 diff 없음 |
| 0-9 | 성능: `scenario-stress`, 9절 대책, 벤치마크·휴대폰 측정 | implementer, 결과 검토는 메인 | Opus · high | 기준 수치 통과 |

0-4부터 0-6은 한 브랜치에서 연속 진행한다. 각 묶음 끝에 `node --test`가 통과해야 한다.

## 구현 중 정한 것 (0-1 ~ 0-3)
- 골든: `tests/golden/scripts.mjs`가 대본 ①~⑤ 공유, `golden.test.mjs`는 json 문자열 완전 일치(좌표·`remaining` 소수 6자리 반올림). 인물 스냅샷에 `mode`·`action` 포함. 0-4 이후 부동소수 차이만으로 깨지면 비교를 1e-6 허용오차로 바꾼다.
- 데이터: `buildingTypes.countryMarket` 추가(양주 장터, `office` 칸 없음). 시나리오 장소에 `name`, `model`은 `[x,z,w,d,회전]`, 빈터는 `footprint` 직접. `owner` 키 유무 = 소유권 이전 가능 여부(공용 장소는 키 없음, 빈터는 `owner:null`).
- 장부: 정식 주소는 tag 없으면 4칸 `owner:place:role:item`, 있으면 5칸. 인물이 든 짐은 `owner::<인물id>:item`. 주소 유효성은 `validate` 콜백으로 주입. 생산·소비는 `conservationErrors(before, ledger, {item: 순증감})`로만 허용.

## 구현 중 정한 것 (0-4 ~ 0-6)
- 0-4와 0-5는 한 번에 이식했다(중간 단계용 어댑터가 버려질 코드라서).
- 저장 키: 장부는 `stock`이 아니라 `ledger`(호환 값 `s.stock`=판매대 한지와 충돌). 인물에 `status`(계획이 없을 때 문구) 추가.
- 계획: `{action, steps, i, remaining, duration, args, undo, vars, done?, cancel?}`. `done`이 없으면 끝나도 `status` 유지(즉시 판매·매입). `done`의 `{arrival}` = 도착 장소명+' 도착' / '길에서 대기'. 옮긴 수량은 `vars.moved`.
- 문구 틀 `{name|이/가}` — 받침으로 조사 판정(`steps.mjs` `josa`).
- 추가 단계 종류: `chain {action,args}`(계획 교체 후 같은 tick 이어감, 경쟁 상인 순환), `signal {event,name}`(사건 갈고리), `set {key, value|'today'}`, `move`의 `ifNone`(0개면 그 문구로 계획 종료)·`all`. `pay` 주소는 `purse:가문` / `budget:건물`(운영비 지출은 `spent` 증가). `sell`은 `family`, `premium`, `counter`, `mandate`, 문구 변수 `qty unit total oldPrice price`.
- 재개(규칙 4) 옵션 `{relabel:{tag:문구}, workLabel, back:{tag,label}}` — 문구 선택은 사건 코드가 한다.
- `clock`·`note`·사건 등록부(`registerEvent`)는 `engine/steps.mjs`에 있다. `world.mjs` 장소에 `type`·`trade` 추가.
- 불러오기: v5만. 구조 검사(8절 범위) + 저장 왕복·총량 보존 테스트(`tests/save-v5.test.mjs`). 옛 슬롯(v1–v3 키) 읽기는 `persistence.mjs`에서 삭제.

## 구현 중 정한 것 (0-7 ~ 0-8)
- 호환 getter 전부 삭제. 화면·테스트는 상태를 직접 읽는다(`s.people`, `s.families.player.purse`, `s.counters`, `s.mandates`, `s.events`). 인물의 현재 일은 `personView(s, p)`, 재고 묶음은 `spots` 조건 + `held(s, spot)`, 든 짐은 `carrying(owner, id, item)`.
- UI 분기는 인물 데이터로: 모델 `look`, 초상 `portrait ?? look`, 가주 `head`, 직원 `job.as`. roster는 플레이어 가문만.
- 시나리오 주입: `world.mjs` `useScenario(scn)`가 `places`·문 앞 자리를 **같은 객체를 비우고 다시 채워** 바꾼다(import한 모듈이 그대로 봄). `fresh(scn = 한지)`, 저장에 `scenario` id, `loadGame`은 등록부(`registerScenario`)에서 찾고 모르면 null, id 없는 v5 저장은 한지. 한 프로세스에서 진행 중인 시나리오는 하나(마지막 `fresh`/`loadGame`).
- 0-8 검사: `tests/two-workshops.test.mjs` — 테스트 안 시나리오 복제에 공방 1·직원 2를 데이터로만 더해 두 공방이 각자 매입·생산·판매, 짐꾼은 자기 공방 tag 인수대에서만 닥을 집는다. `estate.mjs`의 가문 이름은 `s.families`에서 읽는다.

## 성능 기준 (0-9)
측정: `node bench/sim.mjs` / 서버를 띄우고 `NODE_PATH=$(npm root -g) node bench/frames.mjs stress 20 4 [low|high] [on|off]`(390×844, 배율 2, CPU 4배 감속). `?scenario=stress`(저장 안 함, 전 공방 위임, `?speed=n`), `?bench`는 측정 훅(`hanseongBench`)만 연다. 마지막 인자 `off`는 인물을 빼고 그려 장면만의 비용을 잰다.
| 항목 | 기준 | 대책 전 | 대책 후 (low, 20초) | 판정 |
| --- | --- | --- | --- | --- |
| A. node: 배속 4, 1/15초 tick | 중앙값 ≤ 1ms, 95분위 ≤ 2ms | 0.41 / 0.80ms | 같음 | 통과 |
| B. `visual.render` 중 인물 몫(on − off) 중앙값 | ≤ 2ms | 약 9ms (14.0 전체) | 1.2ms (6.4 − 5.2) | 통과 |
| C. 그리기 호출(본 화면+그림자, 첫 화면) | ≤ 120 | 316 | 90 (인물 빼면 81) | 통과 |
| D. rAF 간격 인물 on / off (소프트웨어 GL) | ≤ 1.25배 | — | 500 / 450ms = 1.11배 | 통과 |
- 처음 기준 B(`render` 전체 ≤ 6 / 10ms)와 D(stress ≤ hanji × 1.25)는 공방 28채 추가분(장면)을 인물 비용과 섞어 재서 버렸다. 인물을 빼도 stress는 5.2 / 9.4ms, 450ms(hanji 4.0ms, 283ms) — 건물 수 비용이다. 건물이 실제로 늘어나는 단계(1단계 신축 이후)에서 건물 병합·인스턴싱을 검토한다.
- hanji 회귀 없음: render 중앙값 4.0ms(대책 전 4.0), high 기준.
- 대책: 먼 인물은 look별 한 형상 `InstancedMesh`(그림자·애니메이션 없음, 짐 안 보임), 자세히 그리는 인물은 선택 인물 + 화면 안 카메라 중심에서 가까운 12명(그림자 포함), 화면 밖은 애니메이션 생략. 가림 표시는 인스턴스 하나. 몸 형상은 look별 공유(`characters.js`).
- 화질 단계(`scene.js`): `pointer: coarse` 또는 짧은 변 < 600이면 low(픽셀 비율 1, `PCFShadowMap`, 그림자 1024), 아니면 high(1.6, `PCFSoftShadowMap`, 1536). `?quality=low|high`로 강제.
- DOM: roster는 선택·mode·action이 바뀐 버튼만 고친다. `renderHUD`는 CPU 4배에서 약 3–4ms(200ms마다 1회)라 더 줄이지 않았다.
- 알려진 한계: 가까운 12명 경계를 넘을 때 모델이 바뀌며 튈 수 있다(완충 없음). 장식 인물 4명은 여전히 자세한 모델.

## 미정 (구현 중 결정)
- 철(계절) 표시: 하루 = 한 철 계산은 `clock()`에 넣되 게임 규칙 영향은 1단계 이후.

## 구현 중 정한 것 (2-1)
- 시세·거래: `engine/market.mjs`(`bid`/`ask`/`quoteSell`/`quoteBuy`/`buyable`/`dailyDemand`/`marketTurn`). `steps.mjs`의 `marketPrice`는 없다.
- `sell` 단계는 한 개씩 차례 bid + premium(개당), 변수 `unit`은 평균(내림)·`total`은 실제 합. 새 `buy` 단계 `{market, item, qty, to, wallet, shop?, text?}`는 실행 순간 차례 ask로 재고·지갑 한도까지 사고 `shop`이면 `mandates[shop].spent`에 직접 더한다(변수 `qty`·`total`). `buy` 행동은 항상 shop을 넘긴다.
- `headOf(s, family)`는 `steps.mjs`에 있고 `simulation.mjs`가 다시 내보낸다. 저장 v7: `routes:{}`(2-1은 빈 객체만), `counters`에 `routes`, `rivalSales` 없음.
