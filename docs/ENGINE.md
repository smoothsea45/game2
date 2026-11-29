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
| `characters.js`, `app.js` `portrait` | 모델·초상을 id로 분기 | 인물 데이터의 `look`, `portrait` |
| `loadGame` v1–v4 이전 | 이전 코드 | 버림. v5만 읽음 |

## 2. 파일 배치
```
data/items.mjs       물품
data/buildings.mjs   건물 유형(보관 역할, 운영 방식, 모델)
data/recipes.mjs     생산법
data/markets.mjs     시장 시세 규칙
data/scenario-hanji.mjs  시작 상태: 가문, 장소 인스턴스, 인물, 초기 재고, 일정 사건
engine/ledger.mjs    재고 장부 (inventory.mjs 대체)
engine/steps.mjs     단계 종류 등록부와 실행기
engine/actions.mjs   행동 등록부 (플레이어 명령 = 행동)
engine/manager.mjs   위임 관리인 (workshop.mjs 대체)
engine/ai.mjs        AI 가문 행동 선택 (경쟁 상인)
simulation.mjs       tick, command, options, fresh, loadGame — 위 모듈 조립
```
데이터는 `.mjs`가 객체를 export한다(빌드·fetch 없음, node와 브라우저 동일).
`world.mjs`의 `places`는 시나리오의 장소 인스턴스 + 건물 유형에서 만든다. 도로·길찾기는 그대로.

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
```js
export const buildingTypes = {
  home:     {name:'본가', model:'home', storage:['shelf']},
  paperShop:{name:'한지 공방', model:'workshop', storage:['shelf','reserved'],
             operation:{
               recipe:'hanji',
               staff:{crafter:1, hauler:1},          // 역할별 인원
               buy:{item:'bark', at:'market', lot:3, price:5, restockBelow:1},
               sell:{item:'paper', at:'market', role:'stall', batch:4}
             }},
  rivalShop:{name:'지물전', model:'rival', storage:['shelf','reserved']},
  market:   {name:'시전', model:'market', storage:['seller','pickup','stall','office'], public:true},
  lot:      {name:'빈터', storage:[], rentPerDay:4}
};
```

### 시장
```js
export const markets = {
  market: {paper:{base:11, perUnits:3, min:3, max:11, decayEvery:9},
           bark:{restockDaily:3, cap:12}}
};
// 시세 = clamp(base - floor(시장 재고 / perUnits), min, max)  ← 현재 price()와 동일
```

### 시나리오 (시작 상태)
```js
export const scenario = {
  families:{player:{name:'윤 가문', purse:18}, rival:{name:'박 가문', purse:18, ai:'paperRival'}},
  places:{
    workshop:{type:'paperShop', owner:'player', door:[-16,-4], model:[-20.8,-5,6.2,4.5,quarterTurn]},
    // home, market, rival, yangju, plot 동일 방식
  },
  people:[
    {id:'master', name:'윤서진', role:'가주', family:'player', start:'home', look:'master', portrait:'head', head:true},
    {id:'apprentice', name:'분이', role:'도제', family:'player', start:'workshop', look:'apprentice',
     job:{place:'workshop', as:'crafter'}},
    {id:'porter', name:'돌석', role:'짐꾼', family:'player', start:'home', look:'porter',
     job:{place:'workshop', as:'hauler'}, carry:{paper:4, bark:3}},
    {id:'rival', name:'박만길', role:'경쟁 상인', family:'rival', start:'rival', look:'rival'}
  ],
  stock:[['player:workshop:shelf:bark',4], ['market:market:seller:paper',4],
         ['rival:rival:shelf:paper',6], ['market:market:seller:bark',12]],
  events:['yangjuAppointment']   // 현재 opportunity.mjs
};
```
**공방·직원 추가 = `places`에 `{type:'paperShop', owner:'player', ...}` 한 줄 + `people`에 `job.place`가 그 공방인 인물 두 줄.** 코드 수정 없음. 이것이 0단계 완료 검사다.

## 4. 런타임 상태 (저장 v5)
```js
{
  version:5, time, timeRemainder, speed,
  families:{player:{purse}, rival:{purse}},
  buildings:{workshop:{owner, mandate:{enabled, manualPause, budget, sales, spent, lastSale}}, ...},
  properties:{plot:{owner, acquiredAt, rentDays}},   // estate.mjs 유지
  stock:{'owner:place:role:item': qty},              // qty>0만 저장
  people:[{id, x, z, heading, at, target, path, speed, plans:[plan, ...]}],
  counters:{sold, crafted, delivered, rivalSales, contractDay},
  events:{yangjuAppointment:{...}},
  log:[{time,text}]
}
```
- 인물의 고정 정보(이름·가문·외형)는 상태에 복사해 둔다(3단계 출생·사망 대비). 저장에도 들어간다.
- 이동 중 짐은 `owner::person:item` 주소(장소 칸 비움)로 장부에 있다. `cargo`는 장부에서 계산.
- 장부는 메모리에서 `Map`으로 둔다(현재 배열 선형 탐색 → 60명에서 병목). 저장 시 객체로 직렬화.

## 5. 계획과 단계
행동은 클로저가 아니라 **데이터인 단계 목록**으로 저장된다. 그래서 저장·불러오기가 그대로 된다.
```js
plan = {action:'haul', label:'시전으로 한지 운반 중', steps:[...], i:0, remaining:0, duration:0, args:{}}
```
인물의 `plans`는 스택이다. `plans[0]`만 진행하고, 끼어든 일(경쟁 상인의 빈터 우회)이 끝나면 아래 계획이 남은 시간 그대로 재개된다. `rivalResume` 전용 필드는 없앤다.

### 단계 종류 (`engine/steps.mjs` 등록부)
| 종류 | 인자 | 끝나는 조건 / 효과 |
| --- | --- | --- |
| `walk` | `to` 장소 id 또는 길 지점 | 도착. 짐이 있으면 1.85, 없으면 2.55 m/s |
| `work` | `seconds`, `label` | 시간 경과 |
| `move` | `from`, `to`, `item`, `qty` 또는 `max` | 즉시 장부 이동. `null` 끝점 = 생산·소비 |
| `waitFor` | `stock`, `min` | 해당 칸 재고가 생기면 다음 단계 |
| `pay` | `from`, `to`, `amount` | 즉시 지갑 이동 |
| `sell` | `market`, `item`, `from`, `max` | 즉시. 시세·거래처 가산을 계산해 지갑 증가, 기록 반환 |
| `note` | `text` | 기록 |
| `idle` | `label` | 계획 종료 표시 |

각 단계 종류는 `{validate(args, s), run(s, person, args, dt)}`를 등록한다. `validate`가 불러오기 검사를 맡아 현재 `roleTasks`·`taskModes`·`taskPlaces`·`validOrders`를 대체한다.

### 행동 등록부 (`engine/actions.mjs`)
```js
registerAction('craft', {
  who: p => p.job?.as === 'crafter',
  option: (s, p) => ({label:'한 번 뜨기', detail:'닥 1묶음 → 한지 4장 · 작업 9초', enabled:...}),
  plan: (s, p, {batches}) => [
    {kind:'walk', to:p.job.place},
    {kind:'move', from:shelf('bark'), to:reserved('bark'), qty:1},
    {kind:'work', seconds:9, label:'발로 한지를 뜨는 중'},
    {kind:'move', from:reserved('bark'), to:null, qty:1},
    {kind:'move', from:null, to:shelf('paper'), qty:4},
    {kind:'note', text:'{name}이 한지 4장을 공방 선반에 올렸다.'}
    // batches>1이면 반복 블록
  ],
  cancel: (s, p) => {/* reserved → shelf 되돌림 */}
});
```
`craft`의 수치는 `recipes`에서 읽는다. 현재 명령 전부를 행동으로 옮긴다:
`move, cancel, produce, produceMax, haul, haulBark, buy, sell, labor, contract`, 경쟁 상인 `rivalCycle`.
`options(s,id)` = 등록부에서 `who`가 맞는 행동의 `option` 목록. `command(s,id,cmd,target)` = `plan()`을 스택에 넣기.

## 6. 위임 관리인과 AI
- `manager.mjs`: `mandate.enabled`인 건물마다, 그 건물에 `job`이 묶인 쉬는 인물에게 `operation`을 보고 행동을 준다. 우선순위는 현재 `runMandate`와 같다(제작자: 재료 있으면 생산 / 운반자: 짐 → 판매 → 매입 → 인수 → 운송). 인물 id를 직접 쓰지 않는다.
- 직원에게 직접 지시하면 그 건물 위임만 멈춘다(`manualControl` 동작 유지).
- `ai.mjs`: `families[id].ai` 이름으로 등록된 선택 함수. 0단계는 경쟁 상인의 현재 순환(꾸리기 10초 → 6장 시전 판매 → 귀가 → 21초)만 행동으로 옮긴다. 2단계 경쟁 AI가 여기에 붙는다.

## 7. tick 순서 (현재와 동일하게 유지)
한 단계 1/64초마다:
1. 시장 소모(`decayEvery`), 날 바뀌면 닥 입고
2. 일정 사건(`events`) — 빈터 약속
3. 토지 사용료
4. 인물 진행 — 시나리오 인물 순서 고정
5. 위임 관리인, AI

## 8. 성능 (인물 60명, 휴대폰)
- 장부 `Map` 조회, 장소별 칸 색인.
- 길찾기: 도로 그래프를 한 번 만들고, 출발·도착 두 점만 붙여 다익스트라(현재는 매번 그래프 전체 재구성).
- 장면: 인물 모델을 외형별로 공유(지오메트리·재질 재사용), 화면 밖 인물 애니메이션 생략, 이름표는 선택·근처만.
- 검사: node 벤치마크(인물 60명, 게임 1일 시뮬레이션 시간 상한) + 휴대폰 크기 Playwright에서 프레임 시간 측정.

## 9. 재현 검증
재작성 전에 **현재 코드로 골든 기록**을 만든다: 정해진 명령 순서(수동 생산·운송·판매, 위임, 빈터 약속 두 갈래)를 넣고 일정 시각마다 지갑·재고·인물 위치·기록 문장을 JSON으로 저장. 새 엔진이 같은 입력에서 같은 기록을 내야 한다. 시세·속도·시간 수치는 모두 현재 값 유지.

## 10. 작업 묶음
| # | 내용 | 담당 | 완료 확인 |
| --- | --- | --- | --- |
| 0-1 | 골든 기록 스크립트와 기록 파일(`tests/golden/`) — 현재 코드 기준 | implementer | 기록 파일 생성, 재실행 시 동일 |
| 0-2 | `data/*.mjs` 작성, `world.mjs`가 시나리오에서 `places` 생성 | implementer | 기존 테스트 통과 |
| 0-3 | `engine/ledger.mjs` (문자열 주소 Map, 총량 보존 검사) | implementer | 장부 테스트 + 보존 검사 |
| 0-4 | `engine/steps.mjs`, `engine/actions.mjs`, 현재 명령 전부 이식, 새 `simulation.mjs` | implementer | 골든 기록 일치 |
| 0-5 | `manager.mjs`, `ai.mjs`, 빈터 약속을 계획 스택으로 이식, 지갑 통합 | implementer | 골든 기록 일치 |
| 0-6 | 저장 v5, 이전 버전 이전 코드·테스트 삭제, 단계 `validate` 기반 불러오기 | implementer | 저장 왕복 테스트 |
| 0-7 | UI가 등록부·인물 데이터 사용(`look`, `portrait`, 패널 문구) | implementer | 브라우저에서 한지 하루 플레이 |
| 0-8 | 데이터 전용 확장 테스트: 시나리오 변형에 공방 1·직원 2 추가 → 위임으로 첫 판매 | implementer | 테스트 통과, 엔진 코드 diff 없음 |
| 0-9 | 성능: 길찾기 그래프 캐시, 모델 공유, 60명 벤치마크·휴대폰 측정 | implementer, 결과 검토는 메인 | 기준 수치 통과 |

0-4부터 0-6은 한 번에 갈아끼워야 하므로 하나의 브랜치에서 연속 진행한다. 각 묶음 끝에 `node --test`가 통과해야 한다.

## 미정 (구현 중 결정)
- 휴대폰 성능 기준 수치(프레임 시간·기기). 확실하지 않음 — 0-9 시작 시 메인 세션이 정한다.
- 철(계절) 표시: 하루 = 한 철 계산은 `clock()`에 넣되 게임 규칙 영향은 1단계 이후.
