# 1단계 설계: 건물과 생업

목표(PLAN 1단계): 매입·신축·증축, 고용·임금, 상품 3계열.
완료 기준: **빈터에 새 업종 건물을 짓고 첫 이익.** — 양주 빈터를 산 뒤 술도가를 짓고, 일꾼을 고용·배정해 위임 운영하면 그 건물의 운영 이익(판매 수입 − 재료비 − 임금)이 0보다 커진다.

## 1. 현재 구조에서 막히는 곳
| 위치 | 지금 | 바뀔 형태 |
| --- | --- | --- |
| `world.mjs` `places[id].type`, `storageRoles` | 장소의 업종이 시나리오에서 고정 | 장소는 땅·좌표만. 업종·규모는 상태 `s.buildings[id]` |
| `actions.mjs` `operationOf(id)` | 장소 유형에서 운영 데이터 | `operationOf(s, id)` = `buildingTypes[s.buildings[id].type].operation` |
| `simulation.mjs` `ledgerRule` | 보관 칸을 `places`에서 확인 | `buildingTypes[s.buildings[place].type].storage`에서 확인 |
| `loadGame` `personOrder` | 인물 = 시나리오 인물과 정확히 같음 | 시나리오 인물 + 고용 인물(`hire-N`) |
| `buildingTypes.*.operation.staff` | 역할별 1명 고정 | 규모(`levels`)마다 정원 |
| `manager.mjs` `staffOf` | 역할별 첫 인물 1명 | 역할별 목록. 제작자는 여럿, 운반자는 첫 1명 |
| `actions.mjs`·`manager.mjs` 문구 | 한지·닥·시전 문구가 코드에 | 건물 유형 데이터 `words` |
| `options`/`command` | 명령 id 하나 = 선택지 하나 | 선택지에 `target`(예: `{shop}`), 같은 id 여러 개 |
| `estate.mjs` `validDeed` | 사용료 없는 터는 `rentDays` 0이어야 함 | 업종이 바뀌어도 지난 사용료 일수를 인정 |

## 2. 파일 배치 (추가·변경)
```
data/items.mjs        + cotton 목화, cloth 무명, rice 쌀, liquor 탁주
data/recipes.mjs      + weave, brew
data/markets.mjs      market에 목화·무명, + yangju(쌀·탁주)
data/buildings.mjs    levels·build·words, + clothShop, brewery
data/labor.mjs        새 파일: 고용 장소, 일급, 이름·모습 목록, 역할 이름, 공사 정원
data/scenario-hanji.mjs  + weaver(매물 베 짜는 집), plot에 trade·site
data/scenario-built.mjs  새 파일(성능 측정용): 한지 + 빈터에 술도가 완공·베 짜는 집 보유 상태로 시작
engine/buildings.mjs  새 파일: freshBuildings, typeOf, buildingOf, validBuildings, startWorks, finishWorks
engine/payroll.mjs    새 파일: 고용 인물 만들기, 일급 지급, 밀린 품삯
```

## 3. 데이터 형식

### 물품·생산법
```js
items: cotton:{name:'목화', unit:'근'}, cloth:{name:'무명', unit:'필'},
       rice:{name:'쌀', unit:'되'}, liquor:{name:'탁주', unit:'동이'}
recipes: weave:{name:'무명 짜기', inputs:{cotton:2}, outputs:{cloth:1}, seconds:16, action:'베틀에서 무명을 짜는 중'},
         brew: {name:'탁주 빚기', inputs:{rice:1},   outputs:{liquor:3}, seconds:12, action:'술독에 탁주를 빚는 중'}
```
1단계 생산법은 재료 1종만 쓴다(`operation.buy`가 한 물품). 재료 2종은 미정.

### 시장
```js
market: { ...현재,
  cotton:{restockDaily:4, cap:12},
  cloth:{base:16, perUnits:2, min:5, max:16, decayEvery:14} },
yangju: { rice:{restockDaily:6, cap:12},
  liquor:{base:6, perUnits:4, min:2, max:6, decayEvery:6} }
```
- `labor`·`orders`는 지금처럼 `market`에만 있다(`MARKET` = 첫 키 유지).
- 시세 규칙(`base`)이 있는 물품마다 가문 `premiums[시장][물품]` = 0이 생긴다(`freshFamilies` 그대로).
- 시나리오 `stock`에 `market:market:seller:cotton` 8, `market:yangju:seller:rice` 6 추가.
- 수치는 처음 값이다. 1-5에서 5절 "균형 기준"으로 맞췄다 — 현재 값은 문서 끝 "구현 중 정한 것 (1-5)".

### 건물 유형
```js
paperShop:{name:'한지 공방', model:'workshop', storage:['shelf','reserved'],
  levels:[{staff:{crafter:1, hauler:1}},
          {staff:{crafter:2, hauler:1}, cost:40, labor:90}],      // 증축: 곡식·공사 노동초
  build:{cost:60, labor:120},                                    // 빈터 신축 (없으면 신축 불가)
  operation:{recipe:'hanji', buy:{...현재}, sell:{...현재}, carry:{paper:4, bark:3}},
  words:{toCraft:'공방으로 출근 중', delivery:'시전으로 한지 운반 중', ...}},
clothShop:{name:'베 짜는 집', model:'weaver', ..., operation:{recipe:'weave',
  buy:{item:'cotton', lot:4, price:6, restockBelow:1}, sell:{item:'cloth', role:'stall', batch:2}, carry:{cloth:3, cotton:4}},
  levels:[{staff:{crafter:1,hauler:1}}, {staff:{crafter:2,hauler:1}, cost:45, labor:90}], words:{...}},
brewery:{name:'술도가', model:'brewery', ..., operation:{recipe:'brew',
  buy:{item:'rice', lot:3, price:4, restockBelow:1}, sell:{item:'liquor', role:'stall', batch:6}, carry:{liquor:6, rice:3}},
  levels:[{staff:{crafter:1,hauler:1}}, {staff:{crafter:2,hauler:1}, cost:35, labor:90}],
  build:{cost:50, labor:120}, words:{...}},
lot:{name:'빈터', storage:[], rentPerDay:4}
```
- `operation.staff`는 없애고 `levels[규모-1].staff`로 옮긴다. `levels[0]`에는 `cost`·`labor`가 없다.
- `operation.carry`: 운반 한 번에 지는 양. 인물의 `carry`가 있으면 그것이 먼저다(시나리오 돌석 유지).
- `words`: 지금 `actions.mjs`·`manager.mjs`에 박힌 한지 전용 문구(걷기·작업 `label`, `note` 문장, 선택지 `label`·`detail`, `done`, `workshopStatus` 문장)를 **글자 하나 바꾸지 않고** `paperShop.words`로 옮긴다. 키는 단계 `tag`(`toCraft`, `toPickup`, `waitPaper`, `delivery`, `toBarkPickup`, `barkDelivery`, `toBarkShop` …)와 `status*`, `option*`. 문구 틀 변수: `{name}` `{role}` `{moved}` `{qty}` `{total}` 등 기존 것 + `{in}`(재료 이름) `{out}`(생산물 이름) `{trade}`(거래 장소 이름). 새 유형은 같은 키를 채운다. 빠진 키는 데이터 검사 테스트가 잡는다.
- 신축 가능한 유형 = `build`가 있는 유형. 1단계 데이터는 셋 다 `build`를 둔다(베 짜는 집은 `build:{cost:70, labor:140}`).
- 1단계는 운반자 정원이 늘 1명이다. 관리인은 운반자 목록의 첫 사람만 쓴다.

### 고용 (`data/labor.mjs`)
```js
export const labor = {
  hireAt:'market', wage:3,                  // 종로 시전에서 고용, 하루 일급 3말
  names:['갑돌','막쇠','순덕','끝녀','억쇠','점례','칠복','복순'],
  looks:['porter','apprentice'],             // 고용 순번으로 돌아가며
  roles:{crafter:'장인', hauler:'짐꾼', builder:'목수'},
  builderSlots:3                             // 공사 현장 하나에 목수 정원
};
```

### 시나리오 변경 (`scenario-hanji.mjs`)
```js
weaver:{name:'베 짜는 집', type:'clothShop', owner:null, forSale:70, trade:'market',
        door:[9.1,0], model:[9.1,5,6.4,3.2,Math.PI]},       // landscape.js quarter의 장식 초가 자리를 대체
plot:{..., trade:'yangju', site:[75.3,-6.4,5.2,4.0,quarterTurn]}   // 지었을 때의 건물 좌표(footprint 안)
```
- `owner:null` + `forSale` = 매물. `owner:null`만 있고 `forSale`이 없으면(빈터) 일반 매입 불가 — 빈터는 지금처럼 약속 사건으로만 산다.
- 좌표는 처음 값이다. `landscape.js`의 장식 초가·`fabricStall`과 겹치지 않게 구현 때 화면으로 확인해 고친다(문은 도로 위).
- 시나리오 `type`은 **시작 업종**이다. 진행 중 업종은 상태에 있다.

## 4. 런타임 상태 (저장 v6)
v5에 더해:
```js
{
  version:6,
  buildings:{[장소 id]:{type, level, invested, works}},   // 모든 장소. works = null | {to:{type, level}, left, total}
  mandates:{[id]:{...v5, income, wages}},                  // 운영 유형인 건물마다
  people:[{...v5, wage?, owed?}],                          // 고용 인물만 wage(일급)·owed(밀린 품삯)
  counters:{...v5, hired}                                  // 고용 순번(인물 id hire-N)
}
```
- **업종의 자리는 `s.buildings` 하나.** `places`는 이름·문·좌표·`site`·`trade`·`forSale`·시작 유형(`initialType`)만 가진다. `places[id].type`·`storageRoles`는 없앤다.
- `invested`: 매입가·신축비·증축비 합계(화면 표시용). 운영 이익 계산에는 넣지 않는다.
- `mandates`는 "운영 유형인 건물마다 하나". 공사가 끝나 운영 유형이 되면 그때 만든다(`finishWorks`). 주인이 없는 매물도 가진다(위임 명령은 주인이 플레이어일 때만 받는다).
- `income`: 그 건물 몫 판매 대금(위임 판매 + 가주 직접 판매 모두). `spent`(재료비, 기존)·`wages`(그 건물에 배정된 인물에게 준 일급). **운영 이익 = income − spent − wages.** 가주 지갑으로 직접 산 재료는 `spent`에 넣지 않는다(지금과 같음) — 이 경우 이익이 부풀므로 완료 검사는 위임 운영으로 한다.
- 저장 v5는 읽지 않는다(`loadGame` null → `persistence.mjs`가 새 가문, 원본 보존). 확정된 결정 "이전 저장 호환 버림"과 같은 처리.
- 불러오기 검사(구조만): `buildings` 키 = 모든 장소, `type` 알려진 유형, `level` 1..`levels.length`, `works`는 null 또는 `0 < left ≤ total`이고 `to`가 신축(현재 `lot` → `build` 있는 유형, level 1) 또는 증축(같은 유형, level+1). `mandates` 키 = 운영 유형인 건물. 인물: 시나리오 id이거나 `hire-N`(N < `counters.hired`, 가문 player, `wage` > 0). 장부 칸은 현재 업종의 `storage`로 검사.

## 5. 규칙

### 매입
- 가주가 매물 장소에 서 있고(`parked`) 지갑 ≥ `forSale`이면 선택지 `buyBuilding`.
- 효과(즉시): 지갑 → 없앰 `forSale`, 문서 주인 = 가문, `acquiredAt` = 지금, `invested += forSale`, 기록.

### 신축·증축 (공사)
- 주문 `commission` (가주, 자기 가문 터에 서 있음, `works` 없음):
  - 빈터(`lot`)면 `build`가 있는 유형마다 선택지 하나: target `{type}`. 비용 `build.cost`, 노동 `build.labor`.
  - 운영 건물이고 다음 규모가 있으면 증축 선택지 하나: target `{expand:true}`. 비용·노동 = `levels[level].cost/labor`.
  - 효과(즉시): 지갑에서 비용, `works = {to, left:labor, total:labor}`, `invested += cost`, 기록.
- 공사는 사람이 현장에서 일한 시간으로 끝난다. `construct` 단계가 현장에 있는 동안 `works.left`를 깎는다. 여럿이면 같이 깎인다(인물 순서대로, 결정적).
- 일하는 사람: 그 터에 `job:{place, as:'builder'}`로 배정된 인물(관리인이 자동 배정, 정원 `builderSlots`), 또는 가주(선택지 `helpBuild`, 직접 지시).
- `left`가 0이 되면 `finishWorks`: 업종·규모 교체, `works = null`, 운영 유형이면 `mandates` 생성(꺼진 상태), 기록. 신축이면 빈터 사용료는 그날부터 멈춘다(사용료는 현재 업종의 `rentPerDay`).
- 증축 중에도 건물은 기존 규모로 운영한다. 정원은 끝난 뒤 늘어난다.
- 공사 중 취소·철거는 1단계에 없다.

### 고용·임금·배정
- 고용 `hire` (가주, `labor.hireAt`에 서 있음, 지갑 ≥ `wage`): 인물 `hire-N` 생성(N = `counters.hired`++), 이름 `names[N % 길이]`, 모습 `looks[N % 길이]`, 역할 '일꾼', `job` 없음, 시작 위치 = 고용 장소 문 앞, `wage = labor.wage`, `owed = 0`. **첫날 일급은 고용 때 선불.**
- 일급: 날이 바뀔 때(`marketTurn`의 새 날과 같은 순간) 고용 인물마다 지갑에서 `owed + wage`를 낸다. 모자라면 `owed += wage`(그날 지급 없음). 낸 일급은 그 인물 `job.place` 건물의 `mandates.wages`에 더한다(건물이 없으면 안 더함).
- `owed > 0`인 인물은 새 일을 받지 않는다: 관리인이 건너뛰고, 플레이어 명령은 "품삯이 밀려 일하지 않습니다"로 거절. 하던 계획은 마친다.
- 배정 `assignJob` (플레이어 가문, 가주 아님, `interruptible`, 짐 없음): target `{place, as}`. 선택지는 빈자리마다 하나 — 운영 건물은 현재 규모 정원 − 배정 인원, 공사 중인 터는 `builder` 정원. 효과: 계획 취소(undo 실행), `job` 교체, `role = labor.roles[as]`. 시나리오 직원(분이·돌석)도 같은 행동으로 옮길 수 있다.
- 해고 `dismiss` (고용 인물, 계획 없음, 짐 없음, 지갑 ≥ `owed`): 밀린 품삯을 치르고 `s.people`에서 뺀다. 시나리오 인물은 해고하지 않는다.

### 상품 3계열과 운영
- 관리인 규칙은 지금 `runMandate`와 같다. 바뀌는 것: 유형의 `operation`·`words`를 읽음, 제작자 여럿(놀고 있는 제작자마다 재료가 한 번 분량 이상이면 `produce`), 운반량 `capacity(p, op, item)`, 목수 배정(공사 중이면 놀고 있는 목수에게 `construct`).
- 가주의 시전 거래(`sell`, `buy`)는 가주가 서 있는 시장과 거래하는 자기 가문 운영 건물마다 선택지를 낸다(target `{shop}`). 관아 주문(`contract`)은 가문 `paper` 판매대를 직접 읽는다(첫 공방에 묶지 않음).
- 생산법 `undo`는 재료 `max: qty`로 되돌린다(지금은 `max:1` 고정 — 재료 2개짜리에서 틀림).

### 균형 기준 (1-5에서 수치 조정)
1. 한지 하루는 그대로: 골든 기록 5개가 **바이트 단위로 같다**(9절).
2. 술도가·베 짜는 집 각각, 규모 1 + 고용 2명 + 운영비 충분 + 위임으로 게임 2일 안에 운영 이익 > 0.
3. 신축(또는 매입)비 + 임금을 운영 이익으로 되찾는 데 게임 2–4일(1–4철 = 1년 안).
4. 증축 후 하루 운영 이익이 증축 전보다 크다(재료 입고가 병목이면 그 사실을 기록하고 수치를 고친다).
5. 시장 하나가 무너지지 않음: 위임 4일 동안 각 시세가 `min`에 붙어 있는 시간이 절반 미만.

## 6. 엔진 등록부 확장

### 단계 종류 (`engine/steps.mjs`에 등록, 데이터만 저장)
| 종류 | 인자 | 효과 |
| --- | --- | --- |
| `construct` | `at`, `tag`, `label` | 대기. 현장에 있는 동안 `works.left` 감소, 0이면 `finishWorks` 후 끝. 시작 때 공사가 없으면 바로 통과 |
| `startWorks` | `place`, `to`, `labor` | 즉시. `works` 설정 |
| `transfer` | `place`, `family` | 즉시. 문서 주인·`acquiredAt` 설정 |
| `invest` | `place`, `amount` | 즉시. `buildings[place].invested` 증가 |
`pay`는 그대로 쓴다. `sell` 단계에 `shop`을 더해 그 건물 `income`을 올린다(`mandate`와 별개 — `mandate`는 지금처럼 `sales`·`lastSale`만).

### 행동 (`engine/actions.mjs`)
새 행동: `buyBuilding`, `commission`, `helpBuild`, `construct`(관리인용), `hire`, `assignJob`, `dismiss`. `hire`·`assignJob`·`dismiss`는 사람을 만들고 지우므로 `exec`로 한다(`engine/payroll.mjs` 호출).

### 선택지 `target`
- `option(s, p)`는 객체 하나 또는 **배열**을 돌려줄 수 있다. 각 선택지 `{id, target?, label, detail, enabled}`.
- `command(s, id, cmd, target)`: `id`와 `target`(키 순서 무시한 JSON 비교)이 같은 선택지를 찾는다. `plan(s, p, target ?? {})`, `exec(s, p, target ?? {})`.
- target이 없는 지금 선택지는 그대로다(골든 영향 없음).

### tick 순서
1. 시장 소모·입고 → **새 날이면 일급**  2. 사건  3. 토지 사용료  4. 인물(`s.people` 순서: 시나리오 순 + 고용 순)  5. 관리인  6. AI

## 7. 화면
- 장소 패널: 업종·규모·투자액, 공사 진행(`total − left` / `total`, 목수 수), 매물 가격. 운영 건물이면 "운영" 버튼 → 운영 장부(지금 `workshop-panel.js`를 건물 id를 받게, 운영 이익 = income − spent − wages 표시).
- 인물 패널: 선택지 목록이 target 선택지를 그대로 보여 준다(같은 id 여러 개). 고용 인물은 일급·밀린 품삯 표시.
- roster: 고용·해고 때 다시 만든다.
- 장면(`scene.js`): 건물 모델을 상태에서 그린다. 장소마다 열쇠 `type:level:공사중` 이 바뀌면 그 장소 모델만 다시 만든다. 빈터 공사 중 = 터 + 비계(기둥·가로대 몇 개), 완공 = `site` 좌표에 유형 모델, 규모 2 = 옆에 헛간 하나. 선택 상자(`rayBoxes`)도 그 장소만 갱신. 새 모델 `weaver`·`brewery`는 `architecture.js`에 기존 `workshop`을 바탕으로 소품(베틀 / 독)만 다르게.
- 사라진 인물(해고)의 모델은 숨기고 버린다.

## 8. 성능
0-9 측정에서 건물 28채 추가가 인물을 빼고도 render 5.2ms(hanji 4.0ms)였다 — 건물 수 비용. 1단계는 한성 지도에 건물이 2채(매물·술도가) 늘고, 모델이 실행 중 바뀐다.
- 측정(1-6): `node bench/frames.mjs <scenario> 20 4 low on|off` — `hanji`(시작), `built`(`scenario-built`: 술도가 완공·규모 2, 베 짜는 집 보유), `stress`. 각각 on/off.
- 기준:
  | 항목 | 기준 |
  | --- | --- |
  | E. `built` off − `hanji` off (건물만의 추가 비용) render 중앙값 | ≤ 0.6ms |
  | F. `built` 그리기 호출(첫 화면) | ≤ 120 |
  | G. `stress` on render 중앙값 | 0-9 값(6.4ms) 대비 +5% 이내 |
  | H. 공사 완료 순간 모델 교체 프레임 | ≤ 50ms(1회) |
- E·F를 넘으면 같은 묶음에서 건물 정적 메시를 재질별로 합친다(`BufferGeometryUtils.mergeGeometries`, 장소 단위). 다시 잰 값을 `docs/STAGE1.md` 끝에 적는다.

## 9. 테스트·골든 정책
- 골든 5개(`tests/golden/*.json`)는 1단계 내내 **바이트 단위로 그대로**다. 스냅샷(`scripts.mjs` `snapshot`)의 장부 행은 한지 계열 물품(`bark`, `paper`)만 담도록 1-1에서 거른다 — 지금 기록에는 이 두 물품만 있으므로 파일은 바뀌지 않는다. 기록 문장·지갑·집계·좌표가 달라지면 버그로 본다.
- 묶음마다 `node --test` 통과. 새 테스트 파일은 `tests/stage1-*.test.mjs`.
- 총량 보존: 생산·소비 외 장부 이동은 총량 불변(`conservationErrors`) — 공사·고용·해고 사례에도 넣는다.

## 10. 작업 묶음
| # | 내용 | 담당 | 메인 권장 | 완료 확인 |
| --- | --- | --- | --- | --- |
| 1-1 | 데이터: 물품·생산법·시장(3절), `buildingTypes`에 `levels`·`build`·`carry`·새 2유형(`words`는 1-2), `data/labor.mjs`. 골든 스냅샷 물품 거르기. 데이터 검사 테스트(생산법 재료·생산물이 거래 시장에 시세·입고 규칙을 가짐, `levels[0]`에 비용 없음 등) | implementer | Opus · medium | `node --test` 통과, 골든 파일 diff 없음 |
| 1-2 | 엔진 구조: `s.buildings`·`engine/buildings.mjs`, `operationOf(s,id)`, 장부 칸 검사를 상태 업종으로, `places`에서 `type`·`storageRoles` 제거, `words` 이전(한지 문구 그대로), 선택지 `target`, 제작자 여럿·`capacity`·`undo max:qty`, `mandates.income/wages`, `sell.shop`, `validDeed` 수정, 저장 v6(불러오기 검사 4절), 인물 목록을 상태 기준으로 | implementer | Opus · high | 골든 바이트 동일, v6 왕복·총량 보존 테스트 |
| 1-3 | 매입·신축·증축: 단계 `construct`·`startWorks`·`transfer`·`invest`, 행동 `buyBuilding`·`commission`·`helpBuild`, `finishWorks`, 시나리오에 `weaver`·`plot.trade/site` | implementer | Opus · medium | 매입 → 신축(가주가 직접 공사) → 완공 → 증축 테스트, 공사 중 저장 왕복 |
| 1-4 | 고용·임금: `engine/payroll.mjs`, `hire`·`assignJob`·`dismiss`, 새 날 일급·밀린 품삯, 관리인 목수 배정 | implementer | Opus · medium | 고용 → 목수 배정 → 공사 완료, 지갑 부족 시 밀림·거절·다음 날 지급, 해고, 저장 왕복 |
| 1-5 | 3계열 운영·균형: 관리인이 세 유형을 돌림, 가주 거래 선택지 target `{shop}`, 5절 균형 기준 테스트(`tests/stage1-balance.test.mjs`)와 수치 조정, **완료 기준 대본**(빈터 매입 → 술도가 신축 → 고용 2 → 위임 → 운영 이익 > 0) | implementer, 수치 판단은 메인 | Opus · high | 균형 테스트 통과 |
| 1-6 | 신축 장면·성능: 상태에서 건물 그리기, 장소별 모델 교체(비계·완공·헛간), `weaver`·`brewery` 모델, `scenario-built`, 8절 측정(on/off)과 필요하면 메시 합치기 | implementer, 결과 검토는 메인 | Opus · high | 8절 기준 E–H 통과, 수치 기록 |
| 1-7 | 패널 UI: 장소 패널(업종·공사·매물), 건물별 운영 장부, target 선택지, 고용 인물 표시, roster 갱신. 브라우저에서 완료 기준 대본을 직접 플레이 | implementer | Opus · medium | 휴대폰 크기 화면에서 빈터 신축 → 첫 이익까지 플레이 |

1-2는 1-1 직후 같은 브랜치에서 이어 해도 된다. 1-3·1-4는 순서대로(1-4가 목수 배정에 1-3 공사를 쓴다).

## 11. 미정 (구현 중 결정)
- 재료 2종 생산법, 건축 자재(목재)를 물품으로 둘지 — 2단계 수레 무역과 함께.
- 빈터 약속이 매각 없이 끝났을 때 빈터를 다시 매물로 낼지.
- 경쟁 가문의 신축·고용 — 2단계 경쟁 AI.
- 운반자 2명 이상 정원과 관리인의 운반 분담.
- 해고하지 않은 인물이 품삯을 오래 못 받을 때 떠나는 규칙.

## 구현 중 정한 것 (1-1 ~ 1-2)
- 골든 스냅샷 장부 행은 `bark`·`paper`만 비교한다(`tests/golden/scripts.mjs`). 새 물품 입고는 기존 테스트 기대값(`inventory`, 총량 보존)에 반영했다.
- `words`: 한지 문구는 물품·단위 글자를 그대로 두고 숫자·런타임 값만 변수(`{qty}` `{moved}` `{have}` `{cap}` `{price}` `{lot}` `{pair}` `{amount}` `{hauler}` `{crafter}` …)로 둔다. 설계의 `{in}` `{out}` `{trade}`는 쓰지 않고, 새 유형은 물품 이름을 자기 문장에 직접 쓴다. 검사: 운영 유형마다 키 집합이 paperShop과 같고, 쓰는 변수는 paperShop 같은 키의 변수 안에서만.
- 키: 걷기 tag(`toCraft` `toPickup` `waitPaper` `delivery` `toBarkPickup` `barkDelivery` `toBarkShop`), `note*`, `done*`·`ifNoBark`·`cancel*`, `option*`, `mandate*`(위임 응답·직접 지시 기록, '공방' 글자가 들어가는 운영비 문구 포함), `status*`(제작자·운반자가 없으면 `statusNoStaff`). 단계 tag 값은 식별자라 유형이 달라도 그대로 쓴다.
- 건물과 무관한 문구(위임 중지, 수동 운영, 이동·취소, '가산이 부족합니다', 장터 품일, 관아 주문)는 코드에 남는다.
- 불러오기: 고용 인물 검사가 `counters.hired`를 읽으므로 `validPerson`이 counters를 먼저 보고, counters 전체 검사는 뒤에서 한 번 더 한다. `validBuildings`는 `works`·`works.to` 키 집합까지 정확히 본다(소유자는 보지 않음).
- `validDeed`: 사용료 일수 상한은 업종과 무관하게 `floor((time − acquiredAt)/하루)`.
- 지금 `plot`에는 `trade`가 없다(1-3에서 추가). plot을 운영 유형으로 바꾸는 테스트는 `trade:'yangju'`를 넣은 시나리오 복사본을 쓴다.
- `places[id].model.type`(3D 모델 이름)은 시작 유형에서 온다. 상태로 그리는 것은 1-6.

## 구현 중 정한 것 (1-3)
- 공사 시간 단위: `works.left`·`total`·`labor`는 **초**(기존 `work` 단계와 같은 시뮬레이션 초). `construct`는 한 인물이 1초 일하면 1초 깎는다. 여럿이면 tick 안에서 `s.people` 순서대로 각자 깎고, 먼저 끝낸 사람이 있으면 뒤 사람은 남은 시간 없이 바로 통과한다. 공사가 도중에 사라져도(`works` null) 단계는 통과한다. `holds`는 `p.at === at`이고, `resume`은 `construct`도 현장에 없으면 걷기를 앞에 끼운다.
- 즉시 효과(`buyBuilding`·`commission`)는 `exec`로 두되 `pay`·`transfer`·`startWorks`·`invest` 단계를 계획 없이 바로 실행해 규칙을 한 곳에 둔다. 매입 문서의 `rentDays`는 0부터.
- 신축·증축 선택지: target `{type}` 라벨 `<유형 이름> 신축`, `{expand:true}` 라벨 `<유형 이름> 증축`. 선택지는 가주가 그 터에 서 있을 때만 보이고(`p.at`), `parked`이고 지갑 ≥ 비용이면 enabled. 신축 순서는 `buildingTypes` 정의 순(paperShop, clothShop, brewery). 한지 공방 자리에서도 가주에게 `증축` 선택지가 새로 생긴다(골든은 선택지를 비교하지 않음).
- `helpBuild`는 현장에 선 가주만(걷기 없음), `construct`(관리인용)는 `job.place`로 걸어간 뒤 공사. 취소해도 한 만큼은 `works.left`에 남는다.
- 기록 문구: 완공 `양주 빈터에 술도가가 지어졌다.`, 증축 완료 `<장소>의 <유형> 증축을 마쳤다(규모 N).`, 매입 `윤 가문이 베 짜는 집 문서를 곡식 70말에 받았다.`
- `newMandate()`를 `engine/buildings.mjs`에 두고 `freshMandates`와 `finishWorks`가 같이 쓴다. `buildings.mjs` ↔ `steps.mjs`는 서로 import한다(최상위에서 쓰지 않아 순환 문제 없음).
- `world.mjs` `useScenario`가 `forSale`·`site`도 장소에 싣는다(`site`는 1-6에서 그린다).
- `weaver` 3D: 새 모델 없이 `makeHanok`의 기본 갈래(알 수 없는 type `weaver`)로 그려져 터지지 않는다. `landscape.js` `quarter`의 장식 초가 `[9.1,5,6.4,3.2]`와 정확히 같은 자리에 겹쳐 그려지므로 1-6에서 장식 초가를 지우고 `weaver` 모델을 만든다.
- 기존 테스트 기대값 변경: `weaver`가 운영 유형 매물이라 `mandates` 키가 `['workshop','weaver']`로 늘었다(`stage1-engine.test.mjs`, `two-workshops.test.mjs`). 골든 5개는 바이트 동일.

## 구현 중 정한 것 (1-4)
- `engine/payroll.mjs`: `hire`·`assignJob`·`dismiss`·`payDay`·`vacancies`·`isHired`. `payDay`는 `marketTurn`의 새 날 처리 맨 끝(입고 직후)에서 부른다.
- 행동 정의에 `management: true`를 둔 `hire`·`assignJob`·`dismiss`는 `command`에서 `manualControl`(위임 멈춤)을 건너뛴다. 직원 관리가 위임을 멈추지 않는다.
- 선택지: `hire`는 가주가 `labor.hireAt`에 있을 때만 보이고(라벨 `일꾼 고용`), 서 있고 지갑 ≥ 일급이면 enabled. `assignJob`은 자기 가문 소유 건물마다 (건물, 직무) 빈자리가 있으면 선택지 하나(target `{place, as}`, 라벨 `<장소> <직무 이름> 배정`, 상세에 빈자리 수). 본인이 이미 그 자리면 내지 않는다. `dismiss`는 고용 인물에게만 `해고`(밀린 품삯이 있으면 상세에 표시).
- 빈자리: 운영 건물은 `levels[level-1].staff[as]` − 같은 `job` 인원, 공사 중(`works`)이면 `builder`는 `labor.builderSlots` − 배정된 목수. 증축 중인 운영 건물은 둘 다 선택지가 있다.
- 품삯이 밀린(`owed > 0`) 인물: `options()`가 `cancel`·`dismiss`·`assignJob` 외 모든 선택지를 `enabled:false`, 상세 `품삯이 밀려 일하지 않습니다.`로 바꾼다(명령은 그 상세를 메시지로 돌려준다). 이동은 `command` 안의 `move`라 막지 않는다. 관리인은 제작자·운반자·목수 모두 건너뛴다(운반자는 밀리지 않은 첫 사람).
- `mandates.wages`에는 **실제로 낸 금액**(`owed + wage`)을 더한다. 첫날 선불은 job이 없으므로 더하지 않는다.
- 기록 문장: 고용 `<장소>에서 일꾼 <이름>을 들였다. 일급 곡식 N말.`, 밀림 `<이름>의 일급을 주지 못해 품삯이 곡식 N말 밀렸다.`(N은 누적), 밀린 것을 치름 `<이름>에게 밀린 품삯까지 곡식 N말을 치렀다.`, 배정 `<이름> · <장소>의 <직무 이름>로 배정되었다.`, 해고 `<이름>을 내보냈다.`(+ ` 밀린 품삯 곡식 N말을 치렀다.`).
- 관리인 목수 배정: `runMandates` 끝에 `runBuilders` — 위임 여부와 무관하게, 자기 가문 소유 터에서 `works`가 있고 `job.as === 'builder'`인 놀고 있는 인물에게 `construct`. 목수가 한 번 끝낸 뒤 일이 남으면 다시 배정된다.
- 테스트 도우미 주의: 빈터 소유를 `s.properties.plot.owner`만 바꿔 주면 약속 사건 검사에서 불러오기가 거절된다. 저장 왕복 테스트는 약속 사건으로 산 상태를 쓴다.

## 구현 중 정한 것 (1-5)
- 관리인(`runMandate`)은 1-2에서 이미 유형의 `operation`·`words`·제작자 여럿·`capacity`를 읽었다. 1-5에서 고친 코드는 없고, 균형 테스트가 술도가·베 짜는 집 위임을 끝까지 돌려 확인한다.
- 가주 거래 `sell`·`buy`: 가주가 서 있는 시장(`p.at`)과 거래(`trade`)하는 자기 가문 운영 건물마다 선택지 하나, target `{shop}`. 그런 건물이 없으면(시장 밖) 가문의 첫 운영 건물 하나를 꺼진 채로 보인다(지금 화면 동작 유지). `contract`는 원래 가문 `paper` 판매대를 직접 읽었으므로 그대로.
- `command`: target 없이 부르면 **같은 id 선택지가 하나뿐일 때 그 선택지의 target을 쓴다**. 여럿이면 맞는 것이 없다. 기존 `command(s,'master','sell')` 호출(골든 대본·테스트·장소 패널 버튼)이 그대로 동작한다.
- 조정한 수치(처음 값 → 지금):
  | 항목 | 처음 | 지금 |
  | --- | --- | --- |
  | `weave` | 목화 2 → 무명 1, 16초 | 목화 1 → 무명 1, 60초 |
  | `brew` | 쌀 1 → 탁주 3, 12초 | 쌀 1 → 탁주 2, 45초 |
  | 종로 `cotton` | 하루 4, cap 12 | 하루 12, cap 16 |
  | 종로 `cloth` | base/max 16, min 5 | base/max 8, min 4 |
  | 양주 `rice` | 하루 6, cap 12 | 하루 12, cap 18 |
  | 양주 `liquor` | base/max 6, min 2 | base/max 3, min 1 |
  | `clothShop.operation.buy.price` | 6 | 8 (목화 4근) |
  | `brewery.operation.buy.price` | 4 | 6 (쌀 3되) |
- 이유: 처음 값은 재료 입고가 병목이라 규모 1이 하루 88(술도가)·20(베) 이익으로 반나절 안에 투자를 되찾았고, 증축하면 임금만 늘어 이익이 줄었다(기준 3·4 실패). 생산 시간을 늘려 규모 1을 **장인 병목**으로 만들고, 입고를 규모 2가 쓸 만큼 늘리고, 단위 이익을 낮췄다.
- 측정(`tests/stage1-balance.test.mjs`, 운영비 충분, 하루 = 360초 구간별 운영 이익):
  | 건물 | 규모 1 (1–4일) | 규모 2 (1–4일) | 회수 |
  | --- | --- | --- | --- |
  | 술도가 (신축 50) | 12, 24, 24, 30 | 21, 39, 39, 39 (쌀 입고 병목) | 3일째 |
  | 베 짜는 집 (매입 70) | 18, 26, 34, 26 | 39, 63, 63, 63 | 3일째 |
  세 건물 모두 위임 4일 동안 무명·탁주 시세가 min에 붙은 시간은 0.
- **한지 시세는 기준 5를 넘지 못한다(알려진 문제, 2단계로).** 경쟁 상인이 하루 약 37장을 풀고 시세 감소는 하루 40장(`decayEvery 9`)이라, 한지 공방을 위임하면 둘째 날부터 종로 한지 시세가 거의 늘 min(3)이다(4일 중 83%). 위임 없이는 0%. 한지·닥·경쟁 상인 수치는 골든 `mandate.json`(580초, 둘째 날까지)에 걸려 있어 기준 1과 부딪힌다. 1단계는 기준 1을 지키고, 균형 테스트는 무명·탁주만 본다. 2단계 경쟁 AI에서 경쟁 상인 순환을 다시 짤 때 고친다.
- 완료 기준 대본(같은 테스트 파일): 약속 사건으로 빈터 매입 → 술도가 신축 주문 → 고용 2 → 둘 다 목수 배정, 관리인이 공사 → 완공 → 장인·짐꾼으로 재배정 → 운영비 30 → 위임 2일 → 운영 이익 > 0, 밀린 품삯 없음, 저장 왕복 동일. 대본은 돈 벌기를 건너뛰려고 지갑에 곡식 120을 더한다.
- 기존 테스트 기대값 변경: 술도가 문구(`쌀 1되 → 탁주 2동이 · 작업 45초`), 저장 v6 총량 테스트가 목화·쌀 입고량을 데이터에서 읽음, 재료 2개짜리 되돌리기 테스트는 그 테스트 동안만 `weave`를 목화 2근·16초로 둔다, target만 있는 선택지 테스트는 선택지 2개로.

## 구현 중 정한 것 (1-6)
- 건물 층 분리: `village()`(지형·장식·마당·디딤돌·빈터 땅)는 한 번 굽고, 장소 건물은 `landscape.js` `buildingModel(id, b)`로 만든 그룹을 `bakeGeometry`(정점색 기하, 공유 기하·재질 dispose 안 함)로 장소별 캐시한다. `scene.js` `refreshBuildings`가 매 render에서 장소마다 `type`·`level`·`works.to`를 비교해 바뀐 장소만 다시 굽고, 캐시 전체를 `mergeGeometries`로 합쳐 **메시 하나**로 그린다. 그리기 호출은 장소 수와 무관하게 +1(그림자 +1).
- 모델 규칙: lot = 없음, 신축 공사 중 = `site`에 기단 + 비계, 완공 = `model` 좌표(없으면 `site`)에 `makeHanok`, 규모 2 = 본채 로컬 +x 바깥·뒤쪽 정렬 헛간(초가), 증축 공사 중 = 본채 + 헛간 자리 비계.
- 장식 초가 `[9.1,5,…]`는 `roofed`만 껐다. 마당은 남긴다(난수 순서가 바뀌면 뒤 소나무·풀 배치가 전부 달라짐).
- 선택 상자는 장소별 목록(`placeBoxes`): footprint 상자 ∪ 건물 그룹 상자, 공사 중 빈터는 둘을 따로, plot 표지판 상자 유지. plot 라벨 높이는 lot일 때만 2.60.
- `actors`에 없는 인물 모델은 매 프레임 확인해 장면·map에서 뺀다(기하·재질 공유라 dispose 안 함).
- `data/scenario-built.mjs` `prepare(s)`: 약속 사건 → 빈터 매입 → 술도가 신축·완공 → 증축·완공 → 베 짜는 집 매입을 규칙 경로로(지갑 보충 300). `?scenario=built`는 stress처럼 저장 안 하는 새 판. `bench/frames.mjs` 6번째 인자 `swap`(공사 시작 `startMs`·완공 `swapMs`), `PORT` 환경변수.
- 함께 고친 것: 매물(`weaver`, 주인 없음)도 `mandates`를 가지므로 stress `delegateAll`이 터졌다. `changeMandate`가 주인이 플레이어가 아닌 건물의 위임 명령을 거절한다(`우리 가문 건물이 아닙니다.`).
- 측정(감속 4, low, 20초, render 중앙값 / 호출). people off는 이제 인물 모델이 장면에서 빠지므로 호출 17(이전 36은 남은 인물 모델 포함).
  | 조건 | 값 | 기준 |
  | --- | --- | --- |
  | hanji off / built off | 2.6 / 3.0ms, 호출 17 / 17 | E 차이 0.4 ≤ 0.6 통과 |
  | built on | 4.3ms, 호출 40 | F ≤ 120 통과 |
  | stress on, 이전 코드와 번갈아 3쌍 | 이전 7.2·6.7·7.6 / 변경 7.3·6.5·7.5 | G +5% 이내 통과(이 날 기계 기준선이 0-9의 6.4보다 높음) |
  | hanji swap | startMs 27–33, swapMs 25–35 | H ≤ 50 통과 |
  메시 합치기는 이 구조 자체가 장소 단위 합치기라 추가 작업 없음.

## 구현 중 정한 것 (1-7)
- 장소 패널: 업종 줄(`업종 · 규모 n/N · 투자 곡식 X말`)은 운영 유형·빈터·공사 중인 터에만. 공사 진행은 `(total−left)/total` %·남은 초·그 터 `builder` 인원. 매물 표시는 `forSale>0`이고 `properties[id].owner===null`일 때만(`forSale`은 매입 뒤에도 남음).
- `운영 장부` 버튼: 운영 유형·주인 플레이어·공사 중 빈터 아님일 때. `app.js` `shopId`를 그 건물로 바꾸고 `workshop` 포켓을 연다. 하단 `공방 운영`은 `shopId='workshop'`.
- UI 제목·거래 버튼·장부는 `placeLabel`(예 `양주 술도가`). 엔진 `places[].name`과 엔진 문구(`양주 빈터 목수 배정` 등)는 그대로.
- 거래 버튼: 가주가 그 장소에 서 있을 때 `sell`/`buy` 선택지 중 `places[target.shop].trade === 장소 id`인 것마다 하나, 라벨 `<건물> · <선택지>`, target `{shop}`을 함께 보낸다.
- 운영 장부(`renderWorkshopPanel(container, game, id, act)`): 물품 이름·단위·시세는 유형 operation과 `places[id].trade`에서, 직원 행은 `job.place` 기준 동적, 끝에 판매 수입·재료비·임금·운영 이익(income − spent − wages). 단골 가산은 한지만.
- 인물 패널: 선택지 버튼 키 = `id + JSON(target)`. 고용 인물 상태줄에 `일급 N말`(+ `· 밀린 품삯 M말`). roster는 플레이어 가문 인물 id 목록이 바뀌면 다시 만들고, 선택 인물이 사라지면 가주를 선택.
- 빈터 표지 라벨(`scene.js`): lot이면 `양주 빈터 · 매물/소유`, 공사 중 `양주 · 술도가 · 공사 중`, 완공 `양주 · 술도가`.
- 해고 의문 결정: 엔진 규칙 그대로(계획·짐 없을 때만). 꺼질 때 상세 `하던 일을 마치거나 취소한 뒤 내보낼 수 있습니다.` — 취소하면 위임이 멈추므로 바로 해고할 수 있다. 관리인 쉬는 틈 해고·해고 예약은 하지 않는다.
- 플레이 확인(Playwright 390×844): 약속 사건 → 빈터 매입 → 술도가 신축 → 고용 2 → 목수 배정·완공 → 장인·짐꾼 배정 → 운영비 30 → 위임 720초 → 운영 이익 48(수입 90 − 재료 30 − 임금 12), 밀린 품삯 0, 콘솔 오류 0. 시간은 `tick` 직접 호출, 지갑 보충 +150 한 번. `?scenario=built` 장소 패널·장부·종로 거래 4버튼 확인.
- 알려진 것: 가주 일정 버튼은 `plot`에서 소유 뒤에도 보인다(기존 동작).
