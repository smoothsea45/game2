# 4단계 설계: 관계와 평판

목표(PLAN 4단계): 호감·선물·약속·소문.
완료 기준: **지연 소문이 본 사람/들은 사람에게 다르게.** 종로 시전에서 한 가문이 다른 가문을 헐뜯으면, 그 자리에서 **본 사람**(장터 근처 이웃·혼처 후보·그 자리 인물)은 즉시 **헐뜯은 쪽**을 낮게 보고, 나중에 **들은 사람**(같은 고을은 60초 뒤, 다른 고을은 240초 뒤)은 **헐뜯긴 쪽**을 낮게 본다. 약속을 어긴 소문은 들은 사람에게 더 크게(부풀려), 지킨 소문은 더 작게 닿는다. 저장·불러오기 뒤에도 같은 시각에 같은 사람에게 닿는다.

원칙: 장르 구조(인물별 호감, 선물로 호감 얻기, 평판이 거래·혼담·관직에 영향)만 따르고 이름·수치·문구는 새로 만든다. 화면은 3.5~3.7 틀(한 화면, 아이콘 + 짧은 이름 ≤4자, 건물·시장 시트, 행동 바, 장면 탭 이동, 변동 떠오름).

### 참고한 구조 (확인 정도)
| 항목 | 이 설계 | 근거 |
| --- | --- | --- |
| 인물마다 다른 가문에 대한 호감 수치를 가짐, 관직 선출에 쓰임 | 그대로(선출은 5단계) | 사용자 경험담(Steam 토론, 공식 설명 아님) |
| 선물·덕담 같은 사교 행동으로 호감을 올림 | 그대로 | **확실하지 않음**(일반 기억) |
| 헐뜯기(남의 평판을 깎는 행동) | 그대로, 본 사람/들은 사람 효과 분리는 이 게임의 선택 | **확실하지 않음** |
| 소문이 시간차를 두고 퍼짐 | 이 게임의 선택(PLAN 완료 기준) | PLAN |
| 이웃의 부탁 = 약속(기한 납품) | 이 게임의 선택 | 없음 |

## 1. 현재 구조에서 막히는 곳
| 위치 | 지금 | 바뀔 형태 |
| --- | --- | --- |
| 관계 | 없음. 혼처 후보 `court.progress`(한 사람만의 마음)뿐 | `s.opinions[보는 사람][가문]` 정수 −100~100(없으면 0). 보는 사람 = 다른 가문 인물·혼처 후보·이웃 |
| 장식 주민(`data/walkers.mjs`) | 이름 없는 장식, 상태 없음 | 고을마다 4명 그대로 걷되 **이웃**(`data/neighbors.mjs`, 이름·취향)이 된다. 위치는 지금처럼 시각만으로 정해짐(저장 안 함). 호감만 상태에 |
| 장소의 고을 | 시장만 `towns[].markets`로 고을을 앎 | 시나리오 장소마다 `town`(hanseong·yangju). 인물의 고을 = `at`(없으면 `target`)의 고을 |
| 판매 값 | 시세 + 셈 보정 + premium | + 그 고을 평판 보정(0이면 계산 생략) |
| 구혼 | 마음 = 행동 gain + 말솜씨 보정 | + 그 후보 호감 보정(0이면 생략). 혼담 선물은 호감도 조금 올림 |
| 약속 | `opportunity.mjs` 대본 사건 하나(면담) | 그대로 둔다(골든). 일반 약속은 새 체계 **부탁**(`s.requests`) |
| 사건 기록 | 일지 한 줄 | 소문(`s.rumors`): 본 사람 효과 즉시, 들은 사람 효과는 파동으로 |

## 2. 파일 배치 (추가·변경)
```
data/relations.mjs     새 파일: 호감 범위·감쇠, 선물·헐뜯기·부탁 수치, 소문 종류별 본/들은 효과, 전파 지연, 평판 효과 나눗수
data/neighbors.mjs     새 파일: 이웃(고을마다 4명, walkers 순서와 짝) id·이름·취향
engine/relations.mjs   새 파일: opinionOf/addOpinion(자르기)/decayDay, reputation(고을·가문), 본 사람 목록(witnesses), present 행동
engine/rumors.mjs      새 파일: 소문 만들기(spread), 파동 처리(rumorTick), 헐뜯기 행동, 소문 원인 갈고리(혼례·체불 이탈)
engine/requests.mjs    새 파일: 부탁 내기·만료(새 날), promise(약속)·deliver(납품) 행동, 기한 어김
walkers.mjs            nearMarket(town, i, time): 장터 문 반경 안인지(본 사람 판정, 엔진·화면 공용, 순수 함수)
engine/steps.mjs       sell 단계에 평판 보정, courtGain 호출에 호감 보정
engine/ai.mjs          부탁 받기·납품, 선물, 헐뜯기 규칙
data/scenario-*.mjs    장소마다 town
simulation.mjs         fresh/loadGame v10, tick 순서, 읽기 함수 relationsView·requestsAt·neighborsAt
market-sheet.js        이웃 줄·부탁 카드, family-panel.js 평판 줄, action-bar.js 선물·헐뜯기·약속·납품, floats.js 호감·소문 칩, icons.js 아이콘
```

## 3. 데이터 형식

### 이웃 (`data/neighbors.mjs`)
```js
export const neighbors = [
  {id:'nb-0', name:'…', town:'hanseong', walker:0, taste:'talk'|'gift'}, … // 한성 4, 양주 4, walkers[town][walker]와 짝
];
```
나이·죽음 없음(4단계). 5단계 선출의 유권자 후보.

### 수치 (`data/relations.mjs`, 처음 값, 4-3에서 조정)
```js
export const relations = {
  opinion:{min:-100, max:100, decay:10},        // 새 날마다 |v|를 max(1, trunc(|v|/decay))만큼 0 쪽으로
  witnessRadius:10,                             // 이웃이 장터 문에서 이 거리(m) 안이면 본 사람
  present:{seconds:10, cost:3, gain:8, charm:3, taste:2},   // 선물: 곡식 3, 호감 8 + 3(말솜씨−3), 취향 선물이면 ×2, 같은 사람 하루 한 번
  courtGift:4,                                  // 혼담 선물(3단계 gift)이 그 후보 호감에 더하는 값
  courtBonus:10,                                // 구혼 마음 + trunc(후보 호감 / 10)(0이면 생략, 결과 최소 1)
  slander:{seconds:20, charm:2},                // 헐뜯기 들은 효과 = 기본 − 2(말솜씨−3)
  rumor:{near:60, far:240, keep:16},            // 같은 고을 60초 뒤, 다른 고을 240초 뒤. 끝난 소문은 최근 16개만 남김(화면용)
  kinds:{                                       // seen: 본 사람, heard: 들은 사람. 대상: actor(한 가문) | about(당한 가문)
    slander:      {seen:{actor:-12}, heard:{about:-8}},
    promiseKept:  {seen:{actor:10},  heard:{actor:5}},
    promiseBroken:{seen:{actor:-10}, heard:{actor:-15}},   // 나쁜 소문은 부풀려진다
    wedding:      {seen:{actor:6},   heard:{actor:3}},
    wageFlight:   {seen:{actor:-8},  heard:{actor:-6}}
  },
  request:{from:615, due:360, bonus:4, direct:{kept:20, broken:-25}, minOpinion:-20,
           goods:{hanseong:[['paper',4],['cloth',2]], yangju:[['liquor',3],['paper',3]]}},
  reputation:{price:1000}                       // 판매 합계 + trunc(합계 × 평판 / 1000) → 평판 ±100에서 ±10%
};
```

## 4. 런타임 상태 (저장 v10)
v9에 더해:
```js
{
  version:10,
  opinions:{[holderId]:{[familyId]:int}},     // 0인 칸은 지운다. 자기 가문 칸은 없다
  gifted:{[holderId]:{[familyId]:day}},       // 선물 하루 한 번
  rumors:[{id:'rum-N', kind, actor:familyId, about:familyId|null, place, town, at:time,
           wave:0|1|2|3, known:[holderId…]}],   // wave 3 = 끝(화면용 최근 16개)
  requests:[{id:'req-N', from:'nb-N', town, item, qty, reward, issued, due, taker:null|familyId}],
  counters:{...v9, rumors, requests}
}
```
- holderId = 사람 id(`s.people`) · `res-N` · `nb-N`. 혼처 후보가 떠나거나 혼례로 가족이 되면, 인물이 죽거나 체불 이탈하면 그 holder의 `opinions`·`gifted`·`known` 항목을 지운다.
- 불러오기 검사: holder가 존재, 가문 키가 존재하고 holder의 가문이 아님, 값이 범위 안 정수이고 0 아님, `rumors`의 kind·가문·장소·wave·`known` 중복 없음, `requests`는 고을당 열린 부탁 ≤ 1·`from`이 그 고을 이웃·item이 그 고을 시장 물품·`due > issued`, id 번호 < counters.
- v9 이하는 읽지 않는다(확정 결정).

## 5. 규칙

### 호감과 평판 (`engine/relations.mjs`)
- `opinionOf(s, holder, family)`(없으면 0), `addOpinion(s, holder, family, d)`: 범위로 자르고 0이면 칸 삭제. holder가 그 가문 사람이면 아무것도 안 함.
- 새 날(`lifeDay` 다음): 모든 호감 감쇠(3절). 기억이 옅어진다.
- **평판** `reputation(s, town, family)` = 그 고을 이웃 4명 + 혼처 후보의 호감 평균, trunc. 계산 값(저장 안 함).
- 평판 효과: (1) `sell` 단계에서 셈 보정 다음에 `total + trunc(total × 평판 / 1000)`, 0 아래로 안 내려감, 평판 0이면 생략 (2) 구혼 마음 + trunc(후보 호감/10), 최소 1 (3) 이웃 호감 < −20인 가문은 그 이웃의 부탁을 약속할 수 없음. 5단계 선출이 같은 값을 읽는다.

### 본 사람 (`witnesses(s, place, exclude)`)
- 그 장소에 서 있는(`at === place`, `path` 비어 있음) 인물.
- 장소가 고을 시장이면 + 그 고을 혼처 후보 전원 + `nearMarket`인 이웃(장식 주민이 그 순간 장터 문 10m 안).
- 행동한 가문(actor)의 인물은 빼지 않는다(자기 가문 칸이 없어 효과가 없을 뿐). 결정적: 시각만으로 정해진다.

### 선물 (`present`, 가주·성인 가족)
- 대상: 같은 장소의 이웃(본 사람 조건과 같은 `nearMarket`) 또는 다른 가문 인물. 혼처 후보는 3단계 혼담 행동만(혼담 선물이 호감 +4).
- 10초 작업, 곡식 3(가문 지갑), 호감 + gain(3절). 같은 holder에게 같은 가문은 하루 한 번(`gifted`). 소문 없음.

### 소문 (`engine/rumors.mjs`)
- `spread(s, kind, {actor, about, place})`: 소문을 만들고 즉시 **wave 0**: 본 사람에게 `seen` 효과, `known`에 넣음.
- `rumorTick`(tick, 노선 다음): `at + near`가 지나면 **wave 1**: 같은 고을의 모르는 holder에게 `heard` 효과. `at + far`가 지나면 **wave 2**: 나머지 모든 holder. 그다음 wave 3(끝).
  - holder의 고을: 인물 = `at`(길 위면 `target`)의 고을, 혼처 후보 = `town`, 이웃 = `town`. 파동 시각의 고을로 판정(그 사이 옮겨 간 사람은 도착한 고을 기준).
  - 파동 사이에 새로 생긴 holder(새 후보·고용·출생)는 모르는 사람으로 친다.
- 효과 대상 `actor` = 행동한 가문, `about` = 당한 가문. 본 사람·들은 사람이 **다른 가문을 다르게** 볼 수 있다(헐뜯기).
- 일지: 플레이어 가문이 actor·about인 소문만. wave 0에 플레이어 가문 인물이 본 사람에 있으면 "분이가 종로 시전에서 박 가문이 우리 집안을 헐뜯는 것을 보았다", 플레이어 고을에 wave 1·2가 닿으면 "한성에 '윤 가문이 약속을 어겼다'는 소문이 돈다".
- 원인: `slander`(아래), 부탁 지킴·어김, 혼례(`wedding` 끝, 장소 = 신부가 있던 시장), 체불 이탈(장소 = 떠난 인물의 직무 장소).

### 헐뜯기 (`slander`, 가주·성인 가족)
- 고을 시장에 서 있을 때, 대상 가문(자기 가문 아님) 하나. 20초 작업 뒤 `spread('slander', {actor:자기 가문, about:대상, place})`.
- 들은 효과 = −8 − 2(말솜씨−3). 본 효과(−12)는 헐뜯은 가문에. → 이웃이 장터를 떠난 이른 새벽에 하면 손해가 적다.
- 같은 가문은 하루 한 번(`gifted`처럼 `rumors`에서 그날 actor의 slander를 찾아 판정).

### 부탁과 약속 (`engine/requests.mjs`)
- 새 날, `time ≥ request.from`(615, 3일째 아침)부터: 고을마다 열린 부탁이 없으면 이웃 하나(`rng`)와 물품·수량(`goods`에서 `rng`)을 골라 낸다. 보상 = 시세 base × 수량 + bonus, 기한 = 낸 시각 + 360.
- `promise`(약속, 가주 전용, 그 고을 시장에 서 있을 때, 그 이웃 호감 ≥ −20): `taker = 가문`. 한 부탁에 한 가문. 즉시(`exec`).
- `deliver`(납품, 그 가문 누구든, 그 시장에 서 있을 때): 든 짐 + 그 시장 가문 매대에서 수량을 채워 장부에서 소비(시장 수요 소비와 같은 처리 → 총량 검사 그대로), 보상 곡식을 지갑에, 이웃 호감 +20, `spread('promiseKept', {actor, place:시장})`, 부탁 닫힘.
- 기한이 지났는데 `taker`가 있으면: 이웃 호감 −25, `spread('promiseBroken', …)`, 닫힘. `taker`가 없으면 조용히 닫힘. 다음 새 날 새 부탁.

### AI 규칙 (`engine/ai.mjs`, 615초 이후, 상시 규칙 자리, 경영 `goal`이 없을 때)
1. **부탁**: 열린 부탁의 물품을 가문이 이미 수량만큼 가졌고(선반·매대·짐) 보상 ≥ 그 시장 bid × 수량이면 → 가주를 보내 약속 → 납품 goal.
2. **선물**: 자기 고을 평판 < 0이고 지갑 ≥ 선물 + 예비 10이면 하루 한 번 이웃 하나(호감 가장 낮은)에게.
3. **헐뜯기**: 이틀에 한 번까지. 자산(`netWorth`)이 자기보다 1.2배 이상 큰 가문 중 자기 가주 호감이 가장 낮은 가문을, 자기 고을 시장에서 본 이웃이 1명 이하인 순간에.
4. AI 가주·가족도 holder라 플레이어 행동의 소문을 듣는다. AI 헐뜯기 대상 고르기가 그 호감을 읽는다.

### 균형 기준 (4-3에서 수치 조정)
1. 부탁 하나를 지키면 같은 물품을 시장에 판 것보다 이익(보상 − bid×수량 ≥ 2), 어기면 그 고을 평판이 눈에 띄게(−5 이상) 내려간다.
2. 헐뜯기 한 번은 대상 가문의 두 고을 평판을 각 −2 안팎 내리고, 본 이웃이 2명 이상이면 헐뜯은 쪽 손해가 더 크다.
3. 100일 무인: 예외·총량 오류 0, AI 두 가문 흑자 유지(2단계 기준), 평판이 ±100에 붙어 있지 않음(감쇠), 소문 목록 ≤ 열린 소문 + 16, 60초 이내.

## 6. 엔진 등록부 확장
| 종류 | 인자 | 효과 |
| --- | --- | --- |
| 행동 `present` | `{holder}` | 5절 선물 |
| 행동 `slander` | `{family}` | 5절 헐뜯기 |
| 행동 `promise` | `{request}` | 가주, 즉시(`exec`) |
| 행동 `deliver` | `{request}` | 5절 납품 |
| 단계 `opinion` | `{holder, gain}` | 즉시, 선물 효과 |
| 단계 `rumor` | `{kind, about}` | 즉시, `spread` |
| 읽기 `relationsView(s, family)` | | 고을별 평판, 이웃·후보·다른 가문 가주의 호감, 그 가문이 걸린 최근 소문(누가 봤는지·들었는지 수) |
| 읽기 `neighborsAt(s, market)` · `requestsAt(s, market)` | | 시장 시트용(이웃 호감·장터에 있는지, 부탁 카드) |

tick 순서: 1. 시장 1-b. 새 날이면 `lifeDay` → 호감 감쇠 → 부탁 내기·만료 2. 사건 3. 사용료 4. 인물 5. 관리인 6. 노선 **6-b. `rumorTick`·부탁 기한** 7. AI.

## 7. 화면 (3.5~3.7 틀)
- **시장 시트**: 물품 격자 위에 **이웃 줄**(초상 원 4개 + 이름, 호감 표시 = 얼굴 아이콘 웃음/보통/찌푸림 + 숫자, 장터에 없으면 흐리게). 혼처 후보 줄도 같은 모양에 호감 표시 추가. **부탁 카드** 한 장(이웃 초상·물품 아이콘 + 이름 + 수량·보상 곡식·남은 시간 막대·받은 가문 표시, 버튼 `약속`·`납품`).
- **행동 바**(시장에 선 가주·성인 가족): `선물`(이웃 고르기 = 이웃 줄을 누르기), `헐뜯기`(다음 단계로 가문 아이콘 2개), `약속`·`납품`(부탁이 있을 때). 짧은 이름 ≤4자 표(`actionShort`)에 추가.
- **가문 패널**: 맨 위에 평판 줄(`한성 +12 · 양주 −3`, 얼굴 아이콘), 길게 누르면 효과 한 줄("평판 = 이웃 호감 평균. 파는 값과 혼담에 붙음"). 최근 소문 목록(말풍선 아이콘 + 한 줄 + `본 2 · 들은 5`).
- **변동 떠오름**: 호감 변동은 이웃 장식 인물·후보가 있는 시장 표찰 위에 얼굴 칩(`+8`), 소문 파동이 고을에 닿으면 그 고을 시장 위에 말풍선 칩(가문 머리 글자 + `−8`). 본 사람 칩과 들은 사람 칩이 시간차로 따로 떠서 완료 기준이 화면에서 보인다.
- 3D: 이웃 장식 인물을 누르면(새로 클릭 가능) 시장 시트의 그 이웃 칸을 연다. 혼처 후보는 그대로 장면에 없음.
- 아이콘(`icons.js`, 한옥·조선 소재로 새로 그림): 선물(보자기), 헐뜯기(가시 말풍선), 약속(손가락 고리), 납품(지게 짐), 평판(얼굴 3종), 소문(말풍선).

## 8. 성능
holder ≈ 인물 ≤ 25 + 후보 8 + 이웃 8 ≈ 41, 가문 3 → 호감 칸 ≤ 123. 소문 파동은 시각을 넘을 때만 계산.
| 항목 | 기준 |
| --- | --- |
| I. `hanji` on render 중앙값(`bench/frames.mjs hanji 20 4 low on`) | 3.7 값 대비 +0.5ms 이내 |
| K. 100일 무인(`node bench/unattended.mjs 100`) | 60초 이내, 표에 가문별 고을 평판·헐뜯기·부탁 지킴/어김 수 추가 |

## 9. 테스트·골든 정책
- **골든 5개 바이트 동일**. 근거: 골든 대본(≤ 580초)에는 소문 원인(헐뜯기·부탁·혼례·체불 이탈)이 없고 부탁은 615초부터, 호감 0이면 판매·구혼 계산을 건드리지 않음, 이웃 `nearMarket`은 상태·난수를 쓰지 않음, opportunity 대본은 손대지 않음. 바뀌면 버그로 본다.
- 새 테스트 `tests/stage4-*.test.mjs`: `opinion`(범위·0 칸 삭제·자기 가문 무시·감쇠·평판 평균·판매 보정·구혼 보정·선물 하루 한 번·취향), `rumor`(**완료 기준 대본**: 헐뜯기 순간 본 이웃·후보만 헐뜯은 쪽 −12, 60초 뒤 한성 나머지가 당한 쪽 −8, 240초 뒤 양주가 −8, 본 사람은 들은 효과를 받지 않음, 파동 중 저장·불러오기 후 같은 결과, 길 위 인물의 고을 판정), `promise`(부탁 내기 결정성·한 가문만·납품 장부 소비·보상·지킴/어김 효과 크기 차이·만료), `save-v10`(왕복·잘못된 문서 거부·v9 거부), `ai-relations`(AI 납품·선물·헐뜯기 조건).
- 총량 보존: 납품 소비 포함. 묶음마다 `node --test` 통과.

## 10. 작업 묶음
| # | 내용 | 담당 | 메인 권장 | 완료 확인 |
| --- | --- | --- | --- | --- |
| 4-1 | 관계 바탕: `data/relations.mjs`·`data/neighbors.mjs`, 장소 `town`, `engine/relations.mjs`(호감·감쇠·평판·본 사람), `walkers.mjs` `nearMarket`, `present`, 혼담 선물 호감·구혼 보정, 판매 평판 보정, 저장 v10(opinions·gifted·빈 rumors·requests), `relationsView`·`neighborsAt` | implementer | Opus · medium | `stage4-opinion`·`save-v10`, 골든 동일 |
| 4-2 | 소문과 약속: `engine/rumors.mjs`(spread·파동·일지)·`slander`, 혼례·체불 이탈 원인, `engine/requests.mjs`(내기·만료·`promise`·`deliver`·어김), `requestsAt` | implementer | Opus · high | `stage4-rumor`(완료 기준)·`stage4-promise`, 골든 동일 |
| 4-3 | AI 규칙 1~4, `bench/unattended.mjs` 관계 표, 5절 균형 수치 조정 | implementer, 판단 규칙·수치는 메인 | Opus · high | `stage4-ai-relations`, 100일 무인 표(5절 기준 3) |
| 4-4 | 화면: 시장 시트 이웃 줄·부탁 카드, 행동 바 4종, 가문 패널 평판·소문, 떠오름 칩 2종, 이웃 장식 인물 클릭, 아이콘. 브라우저에서 완료 기준(헐뜯기 → 본/들은 칩 시간차) 직접 확인 | implementer | Opus · medium | 390×844·844×390 스크롤 0, 스크린샷 `docs/screens/stage4-*.png`, 8절 I·K |

순서대로 한다(4-2가 4-1의 호감을, 4-3이 둘을, 4-4가 모두를 쓴다).

## 11. 정한 선택 (권장대로, 사용자가 바꿀 수 있음)
1. 호감은 **사람 → 가문** 한 방향(가문 → 가문 아님). 같은 가문 안은 없다.
2. 소문은 **시간 파동**(같은 고을 → 다른 고을)으로 퍼진다. 걸어서 옮기는 사람이 먼저 퍼뜨리는 규칙은 넣지 않는다(아래 미정).
3. 평판 효과는 판매 값 ±10%·혼담·부탁 자격까지. 고용·임금에는 붙이지 않는다.
4. 다른 가문(AI) 인물과의 혼인·혼맥은 4단계에서 하지 않는다(가문 사이 인물 이동이 장부·직무·후계를 모두 건드림). 5단계 관직(혼맥이 표가 됨)과 함께 판단.

## 12. 미정 (구현 중 결정)
- 사람이 소문을 실어 나르기(아는 인물이 다른 고을에 먼저 닿으면 그 고을 파동이 앞당겨짐): 7단계 확장에서.
- 고용 일꾼의 고용주 호감(체불 이탈 기준과 묶기): 7단계 균형.
- 이웃의 나이·교체, 이웃을 혼처 후보와 잇기: 5단계(유권자) 또는 7단계.
- 협박·뇌물 같은 강한 사교 행동: 6단계 공작.
- 3.6·3.7에서 넘어온 것(양주에 내 거래 건물 없음 → 양주 시장 시트 사기·팔기 비활성, `marketView.price` 'high' 안 나옴, 해고 확인 단계 없음, 시점 열을 펼치면 시전 표찰 일부 가림): 4-4에서 부탁 카드 배치와 함께 시점 열 위치만 손보고 나머지는 7단계.

## 구현 중 정한 것 (4-1)
- **이웃**: 한성 억쇠(선물)·간난이(덕담)·막돌(덕담)·갑순(선물), 양주 칠복(덕담)·순덕(선물)·돌쇠(선물)·달래(덕담). id `nb-0`~`nb-7`, `walkers` 순서와 짝.
- **취향 판정**: 이웃의 `taste`가 `gift`면 선물 호감 ×2, `talk`이면 그대로(덕담 행동은 4단계에 없음). 다른 가문 인물은 취향이 없어 ×2 없음. 취향은 화면에 드러내지 않는다(후보와 같음). 호감은 gain 계산 뒤 최소 1.
- **`nearMarket` 위상**: 장면(`scene.js`)이 모든 고을을 이은 번호로 `walkerAt`을 부르므로 같은 번호(고을 순서 + 고을 안 번호)를 쓴다. 낮은 화질 장면은 일부 주민만 그려도 판정은 8명 전부.
- **`present` 등록 위치**: `engine/relations.mjs`가 `kin.mjs`·`steps.mjs`에서 불려 순환을 피하려고 그 모듈은 순수 함수만 두고, 행동 `present`는 `actions.mjs`, 단계 `opinion`은 `steps.mjs`에 등록했다. 행동 바는 임시로 `gift` 아이콘·`선물`을 쓴다(전용 아이콘은 4-4).
- **선물 하루 한 번**: `gifted`는 단계 `opinion`이 실행될 때 적는다. 같은 날 두 번째 단계는 곡식만 쓰고 호감은 안 오르는 헛걸음(옵션은 미리 막는다). 선물 이름이 일지에 한 줄 남는다.
- **구혼 보정**: `courtPoints(p, r, how, s)`에 `s`를 마지막 인자로 더했다(없으면 호감 보정 생략). AI도 같은 값을 본다. 혼담 선물의 후보 호감 +4는 마음이 오른 다음에 더해 그 선물 자체에는 안 붙는다.
- **판매 평판**: 시장 → 고을은 `townOfMarket`, 평판은 파는 가문(`step.family`) 기준.
- **holder 정리 지점**: 사망(`die`), 체불 이탈(`leaveUnpaid`)·해고(`dismiss`), 후보 퇴장(`refreshResidents`), 혼례(`marry`)에서 `forgetHolder`. 소문 `known` 정리는 4-2에서 같은 함수에 더한다.
- **감쇠 순서**: `tick`은 새 날에 `payDay` → `lifeDay` → `decayDay`.
- **`relationsView`**: `{reputation:{고을:값}, holders:[{id, kind:'neighbor'|'suitor'|'head', name, town, opinion}], rumors:[]}`. `neighborsAt(s, market, family=플레이어 가문)`은 `[{id, name, opinion, here}]`.
- **불러오기**: 소문·부탁은 4-1에서 빈 배열만 받는다(4-2가 검사를 넓힌다). 장소의 `town`은 시나리오 `places`에서 `places[id].town`으로 나온다.

## 구현 중 정한 것 (4-2)
- **소문 문서**: 4절 형식에 두 칸을 더했다. `seen` = wave 0에서 본 사람 수(화면용), `heard` = 들은 사람에게 줄 호감 변화(0 아닌 정수, 만들 때 계산해 저장 → 헐뜯은 사람이 죽어도 결정적). `town = places[place].town`, `about`은 헐뜯기만 가문·나머지는 null. 키는 정확히 11개.
- **wave 값**: 저장 상태에는 0(본 사람만)·1(같은 고을까지)·3(끝)만 생긴다. wave 2는 처리하는 순간 바로 3이 된다. 시각이 한 번에 많이 건너뛰어도 한 tick에 0→1→3이 이어진다. 끝난 소문은 최근 16개만 남기고(오래된 것부터), 열린 소문은 건드리지 않는다.
- **holder 순서**: 사람(`s.people`) → 후보(`s.residents`) → 이웃(`neighbors`). 사람의 고을은 `townOfPerson`(`at`, 없으면 `target`)이고 null이면 wave 2에서만 듣는다. 들은 사람은 이미 `known`인 holder를 빼고, 자기 가문 칸은 `addOpinion`이 무시하나 `known`에는 들어간다. `forgetHolder`가 모든 소문의 `known`에서도 그 id를 지운다(relations.mjs는 `s.rumors`만 만진다).
- **헐뜯기 값**: 들은 효과 = −8 − 2(말솜씨−3)를 −1 이하로 자른 값(`slanderHeard`). 본 효과는 −12 고정. 같은 가문 하루 한 번은 `s.rumors`에서 그날(소문 시각의 `clock.day`) actor인 slander를 찾아 판정한다(`slandered`). 20초 작업을 끝내는 순간 소문이 생긴다. 작업 중 취소하면 소문도 비용도 없다.
- **단계 `rumor`**: 계획 단계의 종류 이름이 `kind`라 소문 종류 칸은 `what`이다(`{kind:'rumor', what:'slander', about}`). 같은 날 이미 했으면 헛걸음. `slander` 행동은 `actions.mjs`, 단계는 `steps.mjs`(순환 방지로 `rumors.mjs`는 등록하지 않고 함수만 둔다).
- **원인 갈고리**: `marry`가 후보 정리 뒤 `spread('wedding')`(장소 = 신부 고을의 첫 시장), `leaveUnpaid`가 사람 제거·정리 뒤 `spread('wageFlight')`. 체불 이탈 장소는 건물 직무면 그 건물, 수레꾼(`job.route`)이면 노선 출발 장소(`routes[route].from`), 직무가 없으면 `at ?? target`, 장소를 못 구하면 소문 생략. `engine/rumors.mjs`는 `steps`·`relations`만 부르므로 순환이 없다.
- **AI 가문 혼례도 소문이 된다**: 100일 무인에서 박·최 가문 혼례가 `wedding` 소문을 낳는다(골든 대본 ≤ 580초에는 없다). 4-3이 AI 규칙을 만들 때 이 소문이 AI 호감에 주는 영향을 균형에 넣는다.
- **일지(플레이어 가문이 actor 또는 about인 소문만)**: 문구는 `data/relations.mjs`의 `words`. wave 0은 플레이어 가문 인물 중 본 사람이 있을 때 그 첫 인물 하나("분이가 종로 시전에서 박 가문이 우리 집안을 헐뜯는 것을 보았다."). 본 문장은 플레이어 가문을 "우리 집안", 다른 가문은 가문 이름, 들은 문장은 실제 가문 이름("한성에 '박 가문이 윤 가문을 헐뜯었다'는 소문이 돈다."). wave 1은 소문 고을, wave 2는 그 밖의 고을이 플레이어 가주가 있는 고을일 때만 한 줄. 가주가 없거나 고을이 없으면 생략.
- **부탁 난수**: `s.rng`를 쓰지 않는다. 시나리오 씨앗 + 부탁 순번(`counters.requests`)으로 만든 일회용 상태에서 `pick`을 뽑는다(이웃 → 물품). 이유: 부탁이 `s.rng`를 쓰면 3일째부터 출생·혼례 난수 순서가 바뀌어 기존 생애 시험(3-2 성장 기록)이 흔들린다. 같은 시나리오 같은 순번이면 같은 부탁이다.
- **부탁 순서**: 새 날 `payDay → lifeDay → decayDay → requestDay`. `requestDay`는 먼저 기한 처리(`expireRequests`), 그다음 `time ≥ 615`이면 고을 순서(한성 → 양주)로 열린 부탁이 없는 고을에 하나 낸다. 끝난 부탁(납품·어김·만료)은 `s.requests`에서 지운다. 기한 = 낸 시각 + 360이라 다음 새 날 시작 tick에 만료되고 같은 tick에 새 부탁이 난다. 6-b에서도 `expireRequests`를 한 번 더 부른다.
- **부탁 일지**: 부탁을 낼 때는 일지를 남기지 않는다(일지 40줄과 3-2 성장 기록 시험을 아끼려고, 화면은 `requestsAt`이 보여 준다). 약속·납품·어김은 각각 한 줄.
- **`promise`**: 가주(`head === true`)만, 그 부탁 고을 시장에 서 있을 때, 받은 가문이 없고 그 이웃의 그 가문 호감 ≥ −20. 즉시(`exec`). 이유 문구: "이미 약속했습니다."·"…이/가 믿지 않습니다."
- **`deliver`**: 가주와 성인 가족, 받은 가문 사람, 그 시장에 서 있을 때, 든 짐 + 그 가문 그 시장 매대 ≥ 수량. 즉시(`exec`): 든 짐부터, 모자라면 매대에서 `consume`. 보상은 가문 지갑, 이웃 호감 +20, `promiseKept`. 기한을 넘기면 부탁이 지워져 선택지도 사라진다.
- **어김**: 받은 가문이 있고 `time ≥ due`면 이웃 호감 −25(직접), `promiseBroken`(소문 장소 = 그 시장). 직접 효과가 소문 크기(지킴 들은 +5, 어김 들은 −15)보다 크고, 어김이 지킴보다 크다.
- **읽기**: `requestsAt(s, market)` = `{id, from, neighbor, item, itemName, qty, reward, due, left, taker}[]`(`simulation.mjs`에서 export). `relationsView(s, family).rumors` = 그 가문이 actor 또는 about인 소문, 최근 순, `{id, kind, actor, about, place, at, wave, seen, heard}`(`heard` = `known` − `seen`, 최소 0).
- **불러오기 검사**: 소문 키 정확히 11개·id `rum-N`(N < counters.rumors, 중복 없음)·kind·actor·about(slander만 actor 아닌 가문)·장소·`town === places[place].town`·`0 ≤ at ≤ time`·wave ∈ {0,1,3}·`known` 중복 없음·모두 현재 holder·`seen` 정수 ≥ 0·`heard` 0 아닌 정수 |값| ≤ 100·끝난 소문 ≤ 16. 부탁 키 정확히 9개·id `req-N`·고을당 ≤ 1·`from`이 그 고을 이웃·`[item, qty]`가 `goods[town]`의 한 쌍·`reward` 0 이상 정수·`issued ≤ time`·`due > issued`·`taker` null 또는 존재 가문.
- **임시 아이콘·짧은 이름**(전용은 4-4): `slander` 손(`hand`) · 헐뜯기, `promise` 책(`book`) · 약속, `deliver` 내리기(`unload`) · 납품. 짧은 이름 `납품`은 기존 `contract`(납품)와 같은 글자다(4-4에서 구분).
- **시간 K**: 100일 무인 51.0초(4-1 때 37.6초는 다른 기계, 같은 기계의 4-1 기준선은 46.9초 → +4초, 대부분 AI 혼례 소문과 소문 파동 순회).
