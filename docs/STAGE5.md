# 5단계 설계: 신분과 관직

목표(PLAN 5단계): 상승(납속·혼인), 삼망·낙점 임명, 권한, 퇴임.
완료 기준: **권한 1회 행사, 퇴임 후 불가.** 윤 가문 가주가 시전 행수에 낙점되어 종로 시전에서 금난전을 한 번 걸면, 그날 다른 가문은 그 물품을 종로 시전에 팔 수 없다(손 판매·위임 판매·수레 판매 모두). 다음 새 날 풀린다. 임기가 끝나거나 사직한 뒤에는 금난전 선택지가 사라지고 같은 명령도 거부된다. 저장·불러오기 뒤에도 같다.

원칙: 장르 구조(신분 사다리가 건물 수·정원·관직 자격을 정함, 돈·혼인으로 신분 상승, 상위 신분은 명성 필요, 빈자리에 후보가 모여 발언 뒤 임명, 관직마다 권한)만 따르고 이름·수치·문구·화면 모양은 새로 만든다. 임명은 조선 제도(삼망·낙점·천거·납속)를 빌린다(`docs/REVIEW-WIKI.md` 7절). 화면은 3.5~3.7 틀.

### 참고한 구조 (확인 정도)
| 항목 | 이 설계 | 근거 |
| --- | --- | --- |
| 신분이 소유 건물 수·관직 자격을 정함 | 그대로(가문 단위), 정원도 연결 | [위키] /wiki/Titles |
| 신분을 돈으로 삼, 상위 신분은 명성 필요 | 납속(곡식), 맨 위 칸만 명성 | [위키] /wiki/Titles, /wiki/Imperial_fame |
| 높은 신분과 혼인하면 낮은 쪽이 오름 | 한 칸만 오름(사용자 결정) | [위키] /wiki/Titles |
| 신분이 집 등급을 정함 | 하지 않음(7단계 미정) | [위키] /wiki/Housing |
| 권한 있는 인물들이 발언 뒤 임명권자가 고름 | 삼망·낙점(발언 = 호감) | 사용자 기억, 조선 제도 [추정] |
| 일부 관직은 송사 면책 | 데이터 표시만(6단계에서 씀) | [위키] /wiki/Court |
| 선거 주기·임기 | 이 게임의 선택(임기 2일) | **확실하지 않음** |

## 1. 현재 구조에서 막히는 곳
| 위치 | 지금 | 바뀔 형태 |
| --- | --- | --- |
| 가문 | 신분 없음 | `fam.rank`(0~3, 가문 단위) · `fam.fame`(명성, 정수 ≥ 0) |
| 건물 얻기 | 계열 검사만(`callingBar`) | + 건물 수 상한(`rankBar`): 매입·신축, AI `ruleBuy` |
| 조작 정원 | 고정 `kin.seats = 4` | `seatsOf(s, family)` = 신분별 정원 |
| 혼인 | `marryPerson`이 호감만 올림 | + 친정 신분이 높으면 가문 신분 한 칸 상승 |
| 서당 | 학식 +, 경험치 | + 가문 명성 +1 |
| 장소 | 관청 없음 | 새 공용 장소 **한성 관아**(`gwana`, 유형 `office`, 소유 없음) |
| 시장 값 | `bid`가 재고로만 정함 | + 물가 고시가 걸린 물품은 기준값 |
| 판매 | 계열·짐 검사 | + 금난전이 걸린 물품은 다른 가문이 그 시장에 못 팖 |
| 관직 | 없음 | `s.offices`(자리 2), `s.edicts`(오늘 권한 효과) |

## 2. 파일 배치 (추가·변경)
```
data/ranks.mjs        새 파일: 신분 4칸(이름·건물 수·정원·납속 값·명성 조건), 명성 얻는 값
data/offices.mjs      새 파일: 관직 2자리(고을·회의 장소·필요 신분·학식·임명권자·권한·임기·면책), 낙점 수치, 바깥 후보 이름, 문구
engine/rank.mjs       새 파일: rankOf/buildingCap/ownedBuildings/rankBar/seatsOf, 납속 처리, 혼인 상승, 명성 더하기
engine/offices.mjs    새 파일: 빈자리·다음 낙점 시각, 천거인, 지원, 점수·발언, 삼망·낙점(일회용 난수), 임기 만료·사망·사직, 권한 효과(edicts) 조회, officeTick·edictDay
engine/actions.mjs    행동 napsok·apply·resign·ban·fixPrice, buyBuilding·commission에 rankBar, seatOut·wedding에 관직 막기
engine/steps.mjs      sell 단계에 금난전 검사
engine/market.mjs     bid에 물가 고시
engine/trade.mjs      수레 판매에 금난전 검사
engine/kin.mjs        seats → seatsOf, marryPerson 신분 상승, die → vacate, 서당 → 명성
engine/ai.mjs         납속·지원·출석·권한 규칙(5-3)
data/buildings.mjs    유형 office(관아, 운영 없음, 저장 칸 없음)
data/scenario-*.mjs   gwana 장소, families[*].rank(박 1, 나머지 0)
data/relations.mjs    소문 종류 appointed·ban
simulation.mjs        fresh/loadGame v12, tick 6-c, 읽기 rankView·officesView
office-panel.js       새 파일: 관직 패널(5-4)
family-panel.js · action-bar.js · market-sheet.js · floats.js · icons.js · architecture.js · scene.js   화면(5-4)
```

## 3. 데이터 형식

### 신분 (`data/ranks.mjs`, 처음 값, 5-3에서 조정)
```js
export const ranks = [
  {key:'commoner', name:'양인', buildings:2, seats:4},
  {key:'patent',   name:'첩지', buildings:3, seats:4, buy:{cost:60}},
  {key:'gentry',   name:'향품', buildings:4, seats:5, buy:{cost:150}},
  {key:'noble',    name:'사족', buildings:6, seats:6, buy:{cost:300, fame:8}}
];
export const fameGain = {school:1, term:3};
```
- `fam.rank`는 이 배열의 번호. `buy`는 **그 칸으로 오르는** 납속 조건.
- 건물 수 = 그 가문 소유(`s.properties`) 장소 중 운영 유형이거나 공사 중(`works`)인 곳. 본가·빈 터는 세지 않는다.
- 시작: player 0, rival(박) 1, choe 0. 시나리오 `families[*].rank`(없으면 0).

### 관직 (`data/offices.mjs`, 처음 값, 5-3에서 조정)
```js
export const offices = {
  haengsu:  {name:'시전 행수', short:'행수', town:'hanseong', place:'market', rank:1, letters:0,
             appointer:'시전 도중', power:'ban', term:720, immune:false},
  pyeongsi: {name:'평시서 관원', short:'평시서', town:'hanseong', place:'gwana', rank:2, letters:4,
             appointer:'한성 판윤', power:'fixPrice', term:720, immune:true}
};
export const appoint = {
  first:{haengsu:795, pyeongsi:1155},  // 3일째·4일째 12:00. 낮 12:00 = (일−1)×360 + 75
  lead:180,          // 빈자리가 난 뒤 이 초 이상 지난 첫 12:00이 다음 낙점
  sponsor:20,        // 천거인: 그 고을 이웃 중 이 호감 이상
  speak:10,          // 발언: 호감 ≥ 10 찬, ≤ −10 반. 점수 = trunc(발언자 호감 합 / 10)
  letters:2,         // 점수 + 2(학식−3)
  shortlist:3,
  outsider:{score:3, names:['한 진사','이 생원','정 첨지','조 주부']}
};
export const powers = {ban:{name:'금난전', at:'market'}, fixPrice:{name:'물가 고시', at:'gwana'}};
```
- 임기 720초 = 2일. `immune`은 6단계 송사가 읽는다(5단계 효과 없음).

## 4. 런타임 상태 (저장 v12)
v11에 더해:
```js
{
  version:12,
  families:{[id]:{...v11, rank:0..3, fame:int≥0}},
  offices:{[officeId]:{
    holder:null|personId, outsider:null|name,       // 둘 다 null = 빈자리
    since:int|null, until:int|null,                 // 재직 중일 때만
    next:int|null,                                  // 빈자리일 때만: 다음 낙점 시각
    applicants:[{person, sponsor:'nb-N'}],          // 빈자리일 때만, 가문당 1명
    used:null|day,                                  // 오늘 권한을 쓴 날(clock day)
    last:null|{at, list:[{person:null|id, name, family:null|id, score, yes, no}], chosen:int}
  }},
  edicts:[{kind:'ban'|'fixPrice', office, family, market, item, day}],   // 그날만, 새 날에 지움
  counters:{...v11, appointments}
}
```
- 불러오기 검사: 가문 `rank` 0~3 정수·`fame` 정수 ≥ 0. 관직 키가 `offices`와 정확히 같음. 재직(holder 또는 outsider 하나, since ≤ time < until, next null, applicants 빈 배열) 또는 빈자리(둘 다 null, since·until null, next > time − 1 정수). holder는 살아 있는 `kin` 인물, 한 사람 한 자리. applicants: 살아 있는 인물·중복 없음·가문 중복 없음·sponsor는 그 고을 이웃. `last.list` 길이 ≤ 3·chosen 범위 안. edicts: kind·office 일치(`power`)·가문 존재·시장·물품이 그 시장 물품·day = 오늘. id 번호 < counters.
- v11 이하는 읽지 않는다(확정 결정 그대로, 저장 v12).

## 5. 규칙

### 신분과 건물 수 (`engine/rank.mjs`)
- `buildingCap(s, family) = ranks[fam.rank].buildings`, `ownedBuildings(s, family)`(3절).
- `rankBar(s, family)`: 소유 수 ≥ 상한이면 "건물은 {상한}채까지입니다({신분 이름}). 신분을 올리세요.", 아니면 null.
- 매입(`buyBuilding`): 운영 유형 건물이면 `callingBar` 다음에 `rankBar`. 빈터 매입은 검사 안 함(건물 아님).
- 신축(`commission`, 빈터): `rankBar`(빈터는 아직 세지 않으므로 지을 때 막힘). 증축은 검사 안 함.
- AI `ruleBuy`: `rankBar`가 있으면 건너뜀.
- 신분은 내려가지 않는다. 상한을 넘게 가진 경우는 생기지 않는다(시나리오 시작이 상한 안).

### 정원
- `kin.seats` 상수 → `seatsOf(s, family) = ranks[rank].seats`. `seatJoin`·`seatIn` 문구의 `{seats}`도 이것.

### 납속 (`napsok`, 가주, 한성 관아에 서 있을 때, 즉시 exec)
- 선택지 하나: 다음 칸(`ranks[rank+1]`). label "납속 · {이름}", detail "곡식 {cost}말을 바치고 {이름} 첩지를 받습니다."
- 꺼짐(순서): 맨 위 "더 오를 신분이 없습니다." · 명성 "명성이 모자랍니다({fame}/{필요})." · 곡식 "곡식이 모자랍니다."
- exec: 지갑 −cost, `rank + 1`, 일지 "윤 가문이 곡식 60말을 바쳐 첩지가 되었다." 소문 없음.

### 혼인 상승 (`marryPerson`)
- 혼례 처리 끝에 `from = families[old].rank`가 `families[p.family].rank`보다 크면 한 칸 올린다(`from`을 넘지 않음). 일지 "혼맥으로 윤 가문이 첩지가 되었다." 후보(`marry`)는 양인이라 변화 없음.

### 명성
- 서당(`educate` school) +1, 관직 임기를 채우면 +3. 다른 길은 7단계.

### 빈자리와 낙점 시각 (`engine/offices.mjs`)
- `fresh`: 두 자리 빈자리, `next = appoint.first[id]`.
- `nextAppointment(t)` = `t + lead` 이상인 첫 `(일−1)×360 + 75`.
- 퇴임(아래)하면 즉시 빈자리, `next = nextAppointment(time)`.

### 지원 (`apply`, 즉시 exec)
- 누가: `kin` 성인, 플레이어 가문은 `seat === 'in'`(명령 조건 그대로). 그 자리 `place`에 서 있을 때(`parked`).
- 선택지: 그 장소를 회의 장소로 쓰는 빈자리마다. label "{자리 이름} 지원", detail "천거 {이웃 이름} · 낙점 {시각}".
- 꺼짐(순서): 가문 신분 < 필요 "{신분 이름} 이상만 지원할 수 있습니다." · 학식 "학식 {n} 이상이어야 합니다." · 이미 관직 "이미 관직에 있습니다." · 같은 가문 지원자 있음 "{이름}이 이미 지원했습니다." · 천거인 없음 "천거해 줄 사람이 없습니다(이웃 호감 20 이상)."
- 천거인 = 그 고을 이웃 중 그 가문 호감 ≥ 20인 사람 중 최고(동점은 이웃 순서). exec: applicants에 넣고 일지 "윤서진이 시전 행수에 지원했다. 천거: 억쇠."

### 낙점 (`officeTick`, tick 6-c)
`time ≥ next`인 빈자리마다:
1. **출석**: 지원자 중 그 순간 회의 장소에 서 있고(`at === place`, path 비어 있음) 아직 자격(신분·학식·관직 없음)이 되는 사람만 남긴다. 빠진 플레이어 가문 지원자는 일지 "윤서진이 낙점 자리에 없어 후보에서 빠졌다."
2. **발언·점수**: 발언자 = 그 고을 이웃 4명 + 다른 관직 재직 인물 + 다른 가문 가주(후보 가문 사람은 빼고). 후보마다 `yes`(호감 ≥ 10 수)·`no`(≤ −10 수), 점수 = trunc(호감 합 / 10) + 2(학식−3) + 가문 명성.
3. **삼망**: 점수 내림차순(동점은 지원 순) 3명, 모자라면 바깥 후보(점수 3, 이름은 `names`에서 아직 안 쓴 순서)로 채운다.
4. **낙점**: 가중치 `max(1, 점수)`로 하나. 난수는 `s.rng`를 쓰지 않고 시나리오 씨앗 + `counters.appointments`로 만든 일회용(부탁과 같은 방식). `counters.appointments += 1`.
5. 인물이면 holder·since·until(+term)·used null, 일지 "{이름}이 시전 행수에 낙점되었다. 임명: 시전 도중.", 소문 `appointed`(actor = 그 가문, 장소 = 회의 장소). 바깥 후보면 outsider·since·until, 일지 "시전 행수에 한 진사가 낙점되었다."
6. `last` 기록, applicants 비움, next null.

### 퇴임
- **임기 만료**(`time ≥ until`, officeTick에서 낙점보다 먼저): 인물이면 가문 명성 +3, 일지 "{이름}이 시전 행수 임기를 마쳤다." → 빈자리.
- **사망**: `die`에서 `vacate`(명성 없음). 지원자 명단에서도 지운다.
- **사직**(`resign`, 재직 인물, 위치 무관, 즉시): 명성 없음, 일지 "{이름}이 시전 행수에서 물러났다."
- 관직에 있는 사람은 조작 가족에서 뺄 수 없고(`seatOut` 꺼짐 "관직에 있는 사람은 뺄 수 없습니다."), 다른 가문으로 혼인해 갈 수 없다(`wedding` {person} 꺼짐 "관직을 내려놓아야 합니다.").
- 탄핵은 6단계.

### 권한 (재직 중 하루 한 번, `used`로 판정, 퇴임하면 선택지 없음·command 거부 "관직에 있지 않습니다.")
- **금난전** `ban`(행수, 종로 시전에 서 있을 때): target `{item}` = 종로 시전 물품. 둘째 단계 물품 고르기. exec: `edicts`에 `{kind:'ban', office, family, market:'market', item, day}`, `used = day`, 소문 `ban`(actor = 그 가문), 일지 "시전 행수 윤서진이 오늘 종로 시전의 한지 난전을 금했다."
  - 효과: 다른 가문이 그 시장에 그 물품을 파는 모든 길을 막는다. 손 판매 `sell` 선택지 꺼짐 "금난전: 오늘 종로 시전에서 한지를 팔 수 없습니다." · `sell` 단계(위임·노선 계획 포함)는 팔지 않고 끝남(재고 그대로, 일지 한 줄) · 수레 판매 같은 처리. 건물 판매 칸(손님 직판)은 시전이 아니라 막지 않는다. 사기(`buy`)는 막지 않는다.
- **물가 고시** `fixPrice`(평시서 관원, 한성 관아에 서 있을 때): target `{market, item}` = 두 시장의 물품 아무거나. exec: edicts에 넣고, `used = day`, 일지 "평시서 관원 …이 오늘 양주 장터 쌀값을 고시했다." 소문 없음.
  - 효과: 그날 그 시장 그 물품 `bid = base`(`ask = base + spread`). 재고·수요 계산은 그대로.
- 새 날(`requestDay` 다음 `edictDay`): edicts 비움.

### 소문 종류 (`data/relations.mjs` kinds에 추가)
```js
appointed:{seen:{actor:6}, heard:{actor:3}},
ban:      {seen:{actor:-3}, heard:{actor:-2}}   // 시전 횡포는 미움을 산다
```

### AI 규칙 (`engine/ai.mjs`, 5-3, 615초 이후, 관계 규칙 다음 자리, goal이 없을 때)
1. **납속**: 다음 칸이 명성 조건 없고 지갑 ≥ cost + 80이면 가주를 관아로 보내 납속.
2. **지원·출석**: 자격 되는 빈자리가 있고 천거인이 있고 가문 지원자가 없으면, `next − 120` 이후 가주(안 되면 학식 높은 성인)를 회의 장소로 보내 지원하고 낙점까지 그 자리에 머문다(goal `attend`). 낙점이 끝나면 goal을 푼다.
3. **금난전**: 행수 재직 AI 가문이 오늘 안 썼으면, 다른 가문도 종로 시전에 파는(그 가문 운영 건물 생산품 중 trade가 market인) 물품 가운데 자기 매대 재고가 가장 많은 것. 재직자를 종로로 보낸다.
4. **물가 고시**: 평시서 재직 AI 가문이 오늘 안 썼으면, 자기 운영 건물이 사는 재료(`operation.buy.item`) 중 `ask − (base + spread)`가 가장 큰 것(> 0일 때만).
- goal 모양은 4단계처럼 3키 `{action, target, at}`, `validGoal`이 `napsok`·`apply`·`attend`·`ban`·`fixPrice`를 받는다.

### 균형 기준 (5-3에서 수치 조정)
1. 플레이어가 첫 3~4일 안에 첩지를 살 수 있고(곡식 60), 향품(150)은 그 뒤 하루 이틀 벌이.
2. 이웃 호감이 고른 가문(평판 +20 안팎)은 바깥 후보 둘과 겨뤄 낙점 확률 50% 이상, 평판 0이면 30% 안팎.
3. 금난전 하루는 당한 가문의 그날 종로 판매를 눈에 띄게 줄이지만 행수 가문 평판도 내린다(−2 안팎).
4. 100일 무인: 예외·총량 오류 0, AI 두 가문 흑자 유지, 두 자리 모두 AI가 한 번 이상 낙점, 바깥 후보 낙점 비율 20~70%, 시간은 같은 기계 변경 전 대비 +10% 이내.

## 6. 엔진 등록부 확장
| 종류 | 인자 | 효과 |
| --- | --- | --- |
| 행동 `napsok` | 없음 | 5절 납속 |
| 행동 `apply` | `{office}` | 5절 지원 |
| 행동 `resign` | `{office}` | 5절 사직 |
| 행동 `ban` | `{item}` | 5절 금난전 |
| 행동 `fixPrice` | `{market, item}` | 5절 물가 고시 |
| 읽기 `rankView(s, family)` | | `{rank, name, fame, buildings, cap, seats, next:{name, cost, fame}|null}` |
| 읽기 `officesView(s)` | | 자리마다 `{id, name, power, rank, letters, holder:{id,name,family}|{outsider}|null, until, next, applicants:[{id,name,family,sponsor,score,yes,no}], last, usedToday}` |
| 읽기 `edictsAt(s, market)` | | 시장 시트용 `{item, kind, family}[]` |

tick 순서: 1. 시장 1-a. 판매 칸 1-b. 새 날이면 `payDay → lifeDay → decayDay → requestDay → edictDay` 2. 사건 3. 사용료 4. 인물 5. 관리인 6. 노선 6-b. 소문·부탁 기한 **6-c. `officeTick`(만료 → 낙점)** 7. AI.

## 7. 화면 (3.5~3.7 틀)
- **관직 패널**(`office-panel.js`, 새 HUD 버튼 `관직`, 아이콘 `seal`, 한성 관아·종로 시전 장소 시트에서도 열림): 자리마다 카드. 자리 이름·권한 한 줄·필요 신분/학식, 재직자(초상·이름·가문 + 임기 막대) 또는 "빈자리 · 낙점 12:00 (n초 뒤)", 지원자 줄(이름·가문·천거인·찬 n 반 n), 지난 낙점 삼망 3줄(이름·점수·찬/반) + 낙점 표시(붓 아이콘). 플레이어가 재직 중이면 권한 버튼과 `사직`.
- **가문 패널** 머리: 신분 칩 "첩지 · 명성 3", 칩 "건물 2/3", 기존 "조작 n/m"이 신분 정원을 따른다. 길게 누르면 다음 칸 조건 한 줄.
- **행동 바**: `납속`(관아), `지원`(빈자리 장소), `사직`, `금난전`(둘째 단계 = 물품 아이콘 줄 + 뒤로), `고시`(둘째 단계 = 시장 둘 → 셋째 단계 물품). 짧은 이름 ≤ 4자: 납속·지원·사직·금난전·고시.
- **시장 시트**: 금난전 물품 칸에 띠 "금난"(다른 가문 시점에서는 팔기 탭 줄이 꺼지고 이유), 고시 물품 값 옆 "고시".
- **떠오름**: 낙점 순간 회의 장소 표찰 위 칩 "낙점 {이름}"(바깥 후보면 회색).
- **3D**: 한성 관아 모델(`architecture.js`, 솟을대문·담장·팔작지붕 대청, 한옥 소재로 새로 그림). 기존 길 옆 빈자리에 문을 둔다(길 그래프는 바꾸지 않음, 문은 가까운 길에 투영됨).
- **아이콘**(`icons.js`): seal(관인), napsok(곡식 섬), ban(금줄), notice(방문), resign(관모 내려놓기), brush(낙점).

## 8. 성능
관직 2자리, 발언자 ≤ 10, 낙점은 하루 몇 번. edicts ≤ 2. `bid`의 고시 검사는 edicts가 비면 바로 넘어간다.
| 항목 | 기준 |
| --- | --- |
| I. `bench/frames.mjs hanji 20 4 low on` render 중앙값 | 변경 전 대비 +0.5ms 이내(관아 모델 포함) |
| K. `node bench/unattended.mjs 100` | 같은 기계 변경 전 대비 +10% 이내, 표에 가문별 신분·명성·낙점·권한 수, 바깥 후보 낙점 수 추가 |

## 9. 테스트·골든 정책
- **골든 5개 그대로여야 한다.** 근거: 낙점은 795초부터, AI 관직 규칙은 615초 이후, 낙점 난수는 일회용(`s.rng` 안 씀), 관아는 소유 없는 장소라 `properties`·길 그래프·사람 문 오프셋을 바꾸지 않음, 시작 가문 건물 수는 상한 안, edicts가 비면 판매·값 계산 그대로. 바뀌면 원인을 찾는다(재생성하지 않는다).
- 새 테스트:
  - `stage5-rank`: 신분 데이터, 건물 수 셈(본가·빈 터 제외, 공사 중 포함), 매입·신축 상한 꺼짐·exec 거부, 증축은 상한 무관, AI ruleBuy 건너뜀, 정원 = 신분 정원, 납속(관아·꺼짐 순서·명성 조건·지갑), 혼인 상승 한 칸(친정보다 못 넘음, 후보 혼례 무변화), 서당 명성 +1.
  - `stage5-office`: 빈자리 시작·첫 낙점 시각, 지원 자격·꺼짐 순서·천거인 고르기, 출석 탈락, 점수·찬반 계산, 삼망 채우기, 낙점 결정성(같은 순번 같은 결과, `s.rng` 불변), 임기 만료 명성 +3·다음 낙점 시각, 사망·사직 빈자리, seatOut·wedding 막기, **완료 기준 대본**(행수 낙점 → 금난전 → 박 가문 손 판매 꺼짐·위임 판매 안 됨·수레 판매 안 됨·판매 칸은 됨 → 새 날 풀림 → 하루 한 번 → 사직 뒤 선택지 없음·command 거부, 중간 저장·불러오기 뒤 같은 결과), 물가 고시 bid = base·그날만.
  - `stage5-ai-office`(5-3): 납속·지원·출석·금난전·고시 규칙, 615초 전엔 안 함.
  - `stage5-screen`(5-4): 관직 패널·신분 칩 뷰 모델 순수 함수, 짧은 이름 ≤ 4자·중복 없음.
  - `save-v12`: 왕복, 잘못된 rank·fame·offices·edicts 거부, v11 거부. `save-v11.test.mjs`는 v12로 고치거나 대체.
- 기존 테스트: 건물 둘 이상을 더 얻는 시험(`stage1-build`·`stage1-balance`·`support/operating.mjs`·`scenario-built.mjs` 등)은 상한에 걸리면 준비 단계에서 `families.player.rank`를 올린다(계열 때와 같은 우회, 시험 준비 전용). `kin.seats` 상수를 쓰는 시험은 `seatsOf`로.
- 총량 보존: 금난전으로 안 판 짐·재고는 그대로 남는다. 묶음마다 `node --test` 통과.

## 10. 작업 묶음
| # | 내용 | 담당 | 메인 권장 | 완료 확인 |
| --- | --- | --- | --- | --- |
| 5-1 | 신분 바탕: `data/ranks.mjs`, `engine/rank.mjs`, 가문 rank·fame, 저장 v12(offices·edicts는 빈자리 상태·빈 배열까지), 건물 수 상한(매입·신축·AI), 정원 연결, 한성 관아 장소(엔진 + 간단 3D 모델), 납속, 혼인 상승, 서당 명성, `rankView` | implementer | Opus · medium | `stage5-rank`·`save-v12`, 골든 동일 |
| 5-2 | 관직: `data/offices.mjs`, `engine/offices.mjs`(빈자리·지원·출석·발언·삼망·낙점·만료·사망·사직), 권한 2종과 효과 지점(sell 단계·손 판매·수레·bid), edictDay, 소문 2종, seatOut·wedding 막기, `officesView`·`edictsAt` | implementer | Opus · high | `stage5-office`(완료 기준 대본), 골든 동일 |
| 5-3 | AI 규칙 1~4, `bench/unattended.mjs` 신분·관직 표, 5절 균형 수치 조정 | implementer, 판단 규칙·수치는 메인 | Opus · high | `stage5-ai-office`, 100일 무인 표(5절 기준 4) |
| 5-4 | 화면: 관직 패널, 가문 패널 신분·건물 칩, 행동 바 5종(단계 고르기), 시장 시트 금난·고시 표시, 낙점 칩, 관아 3D 다듬기, 아이콘. 브라우저에서 완료 기준(금난전 → 다른 가문 판매 꺼짐 → 사직 뒤 선택지 없음) 확인 | implementer | Opus · medium | 390×844·844×390 스크롤 0, 스크린샷 `docs/screens/stage5-*.png`, 8절 I·K |

순서대로 한다(5-2가 5-1의 신분·관아를, 5-3이 둘을, 5-4가 모두를 쓴다).

## 11. 정한 선택
사용자 결정(2026-11-30):
1. 신분은 **가문 단위**(`fam.rank`). 가주가 바뀌어도 그대로.
2. 높은 신분 집안 사람이 혼인으로 들어오면 **한 칸만** 오른다(친정 신분을 넘지 않음).
3. 낙점은 **바깥 후보로 삼망을 채우고 출석을 요구**한다. 혼자 지원해도 떨어질 수 있다.
4. 첫 관직은 **한성 2자리**(시전 행수·평시서 관원), 새 장소는 한성 관아 1곳.

메인 세션이 정한 것(사용자가 바꿀 수 있음):
5. 신분 4칸 양인·첩지·향품·사족, 건물 2·3·4·6채, 정원 4·4·5·6. 시작 정원이 4라 지금 가족은 그대로.
6. 납속 하나로 오르고(공명첩은 따로 두지 않음), 맨 위 사족만 명성이 필요하다.
7. 명성은 서당 +1, 임기 채움 +3 두 길만.
8. 관직은 사람에게 붙고 한 사람 한 자리. 임기 2일, 녹봉 없음.
9. 발언자는 그 고을 이웃·다른 관원·다른 가문 가주. 발언 = 그 사람의 호감(4단계 값 재사용). 천거인은 이웃 중 호감 20 이상.
10. 권한은 하루 한 번, 효과는 그날 끝까지. 금난전은 시전 판매만(건물 판매 칸은 막지 않음).
11. 저장 v12로 올린다(새 단계, v11 읽지 않음).

## 12. 미정 (뒤 단계)
- 양주 향청 좌수 자리, 녹봉, 본가 등급(신분별 집): 7단계.
- 탄핵(송사로 퇴임), 관직 면책 효과: 6단계.
- 선비 계열 업종(서당·약방), 무예 효과: 6·7단계.
- AI가 혼맥(다른 가문 혼인)을 관직용으로 쓰는 판단, 이웃 나이·교체: 7단계.
- 4.6·4.5·4단계에서 넘어온 남은 것은 `docs/PROGRESS.md` 그대로.

## 구현 중 정한 것 (5-1)
- 임시 `officeTick`(`engine/offices.mjs`): 낙점 로직 전이라 `time ≥ next`면 `next = nextAppointment(time)`으로 미루기만 한다(불러오기 검사 `next > time − 1` 유지용, `s.rng` 안 씀). 5-2에서 만료·낙점으로 교체.
- 한성 관아 `gwana`: 문 `[-8,0]`(한성 가운데 길), 모델 `[-8,-4.6,7,4.2,0]`, `data/scenario-hanji.mjs` 장소 목록 **맨 끝**(장소 순서·길 그래프·`properties`·사람 문 오프셋 불변). built·family·stress는 hanji 복제라 따라온다. `freshBuildings`가 `{type:'office'}` 건물을 만든다(보관 칸 없음).
- 납속: 지갑(`purse`, 곡식 말)에서 직접 차감. 선택지는 가주가 관아에 `parked`일 때만, `management:true`(위임 안 멈춤). detail 문구는 "곡식 60말을 바치고 첩지에 오릅니다."로 바꿈(이름 겹침 방지).
- 아이콘 임시: 관아 건물 `scroll`, 납속 `coin`(5-4에서 seal·napsok로 교체).
- 기존 시험 우회: `tests/support/operating.mjs` `running()`·`stage1-build` "buy weaver"에서 `families.player.rank = 1`. 측정 시나리오 `scenario-built.mjs` prepare도 `rank = 1`. 버전 단언 11 → 12 다수.
- `familyView`에 `seats` 추가, 가족 패널 조작 칩이 이것을 쓴다.
- 테스트 525개(stage5-rank 11, save-v12), 골든 5개 동일.

## 구현 중 정한 것 (5-2)
- `engine/offices.mjs`는 `actions.mjs`·`kin.mjs`를 부르지 않는다(둘이 이 모듈을 부른다). 행동 `apply`·`resign`·`ban`·`fixPrice` 등록은 `actions.mjs` 끝(모두 즉시 exec, `management:true`). 판정·문구는 offices.mjs 함수.
- command 거부 문구: 행동 정의에 `refuse(s, p)` 훅을 두고, `act`에서 맞는 선택지가 없을 때 그 문구를 쓴다. 재직이 아니면 "관직에 있지 않습니다.", 재직인데 권한 장소가 아니면 "{장소}에 서 있어야 합니다."
- 권한 선택지는 권한 장소에 `parked`일 때만 나온다(납속과 같음). 오늘 썼으면 모두 꺼짐 "오늘은 이미 금난전을 했습니다." label: "한지 금난전", "양주 장터 쌀 고시". 사직 label "행수 사직".
- 낙점 시각 저장: `since = floor(time)`, `until = since + term`(저장 검사가 정수라서, 단계 시각은 1/64초). `last.at`은 실제 시각.
- 낙점 난수: `seedOf + imul(appointments + 1, 0x85EBCA6B)`(부탁은 0x9E3779B1). 가중치 `max(1, 점수)`.
- 바깥 후보 이름: 목록 순서, 지금 다른 자리에 앉은 바깥 후보 이름은 건너뛴다. 점수 3·찬반 0.
- 발언자: 그 고을 이웃 → 다른 관직 재직 인물 → 다른 가문 가주(중복 없음, 후보 가문 사람 제외).
- 금난전 효과 지점(`banBar`, 금한 가문 자신은 통과):
  - 손 `sell` 선택지 꺼짐(이유 문구).
  - `sell` 단계(손·위임 매대·수레 공통): 팔지 않고 0개, 재고 그대로, 다음 단계로 진행. 일지는 플레이어 가문만 "금난전: 오늘 종로 시전에서 한지를 팔지 못했다."
  - 관리인(`runMandate`): 금한 날은 매대 판매·매대 때문의 심부름을 시키지 않는다(매입은 한다).
  - 수레(`runRoutes`): 다음 판매지(남은 짐이면 그 내릴 곳)가 금한 시장이면 운행을 시작하지 않는다(짐 그대로, 반복 시도·일지 반복 없음).
- 물가 고시: `market.mjs` `edictOn`으로 `bid`가 base(재고 인자와 무관). edicts가 비면 바로 넘어간다. 수요 계산(`demandDue`)은 그대로.
- 지원자가 다른 가문으로 혼인해 가면 지원 명단에서 지운다(가문 단위 지원이라). 사망은 `vacatePerson`(자리 비움 + 명단 삭제).
- `personWeddingBlock` 맨 앞에 관직 검사, `seatOutBlock` 맨 앞에 관직 검사.
- 소문 문구: appointed 본 "{actor}에서 관직에 낙점되는"/들은 "{actor}에서 관직이 났다", ban 본 "{actor|이/가} 난전을 금하는"/들은 "{actor|이/가} 시전에서 난전을 금했다".
- 행동 바 임시: 짧은 이름 지원·사직·금난전·고시, 아이콘 apply·fixPrice `scroll`, resign·ban `close`(5-4에서 교체).
- `officesView`는 6절 필드에 `short`·`place`·`powerName`·`rankName`·`appointer`·`since`를 더 준다.
- 테스트 534개(stage5-office 9), 골든 5개 동일. `bench/unattended.mjs 100` 114초, 예외·총량 오류 없음(신분·관직 표는 5-3).

## 구현 중 정한 것 (5-3)
- AI 관직 규칙(`engine/ai.mjs` `officeRules`): 관계 규칙 다음·생애 규칙 앞, goal이 비고 정수 초를 넘는 step에서만. 순서: 복구(이 가문 지원자가 있으면 출석 goal) → 1 납속 → 2 지원 → 3 금난전 → 4 물가 고시.
- goal 모양: 납속은 3키 `{action:'napsok', target:null, at:'gwana'}`(가주). 나머지는 생애 goal처럼 4키 `person` — `apply`·`attend` `{office}`, `ban` `{item}`, `fixPrice` `{market, item}`. `attend`는 등록 행동이 아니라 `validGoal`이 따로 받는다. `apply`가 성공하면 `attend`로 바뀌고, 자리가 차거나 명단에서 빠지면 푼다.
- 출석 창 12:00 전 120초(04:00)는 새 날 00:00(12:00 전 180초) 뒤라 새 날 판단(`judge`)과 겹치지 않는다. 그래서 judge는 그대로 goal을 지운다.
- 지원자: 가주가 되면 가주, 아니면 직무·계획 없는 성인 가족 중 학식 최고. 수치 `appoint.ai = {napsokSpare:80, attendLead:120}`.
- 금난전: 자기 매대 재고가 0이면 걸지 않는다(최 가문은 종로 매대가 없어 안 씀).
- **물가 고시 규칙 바꿈**: 모든 물품이 `max = base`라 재료의 `ask − (base + spread)`는 늘 0 이하(규칙이 영영 안 걸림). 고시는 그날 `bid = base`로 값을 올리므로, 자기 운영 건물 **생산품** 중 그 장사 시장 `base − bid`가 가장 큰 것(> 0)을 고시한다.
- **점수 기본 3**(`appoint.base`, 바깥 후보 점수와 같음): 균형 기준 2(평판 0 → 33%, +20 → 65%, 시험 `balance 2`). `stage5-office` 점수 기대값 +3.
- 균형 기준 1: 플레이어 공방 위임만으로 1일 끝 지갑 164, 2일 끝 242(측정) → 첩지 60은 1~2일, 향품 150은 그 뒤 하루 이틀. 신분 수치 그대로.
- 균형 기준 3: 금난전 소문 수치(본 −3, 들은 −2) 그대로.
- 100일 무인(같은 기계 변경 전 140.0초 → 151.5초, +8%): 예외·총량 오류 0. 박 순자산 38411, 최 246(시작 42, 흑자). 박 향품·명성 123·낙점 48·권한 30, 최 향품·명성 21·낙점 0(한성 이웃 호감이 없어 천거인 없음). 낙점 73번 중 바깥 후보 25번(34%), 행수 AI 35/바깥 5, 평시서 AI 13/바깥 20.
- 남은 균형 문제(7단계): 명성이 점수에 그대로 더해져 박 가문이 행수를 거의 독차지한다(명성 상한·감쇠 검토). 최 가문 순자산이 변경 전(1010)보다 낮다(납속 210 + 흐름 변화).
- 기존 시험 `stage4-promise` "only the head promises": 박 가주가 615초 뒤 납속하러 걷는 중에 순간이동시키므로 `target`·`status`도 지운다(시험 준비만).
- 테스트 543개(stage5-ai-office 9), 골든 5개 동일.

## 구현 중 정한 것 (5-4)
- 순수 뷰 모델 `office-view.mjs`(관직 카드·신분 칩·권한 접기·낙점 칩 스냅숏), 패널 `office-panel.js`. 하단 도구 줄 6번째 `관직`(시장과 일지 사이, seal). 관아 장소 시트·종로 시전 시장 시트의 `관직 보기`가 같은 패널을 연다.
- 관직 패널 맨 위에 신분 줄(가문 · 신분 · 명성 / 건물 n/m). 빈자리 "빈자리 · 낙점 12:00 (n초 뒤)", 낙점이 오늘이 아니면 "낙점 4일 12:00 (…초 뒤)". 임기 막대는 남은 비율. 지원자 줄 "이름 · 가문 · 천거 X · 찬 n 반 n". 지난 삼망은 낙점 줄에 붓 + 강조.
- 권한 버튼은 패널에서 직접 실행하지 않고 가주를 골라 행동 바로 안내(꺼짐은 엔진 이유). 사직은 패널에서 바로 `command('resign')`.
- 가문 패널 칩 "첩지 · 명성 3"·"건물 1/3"(꽉 차면 붉게). 다음 칸 조건은 길게 누르기 = 기존 `data-tip` 툴팁("다음: 향품 · 곡식 150말", 맨 위 "더 오를 신분이 없습니다.").
- 행동 바: 금난전·고시는 `collapsePowers`로 한 칸. 고시 둘째 단계 시장 짧은 이름 `종로시전`·`양주장터`. 접힌 칸이 모두 꺼지면 엔진 이유를 detail로.
- 시장 시트: 금난 물품 칸 붉은 띠 "금난", 팔기 줄 메모에 엔진 이유 그대로(`sellRows`에 `banned`). 고시 물품 파는 값 옆 "고시".
- 낙점 칩: `offices[*].last.at` 변화를 `floats.js` `social()`이 감지, 회의 장소 표찰 위 "낙점 {이름}", 바깥 후보 회색(`data-outsider`).
- 아이콘 교체: 관아 scroll→seal, 납속 coin→napsok, 지원 scroll→seal, 사직 close→resign, 금난전 close→ban, 고시 scroll→notice, brush는 낙점 줄·칩.
- 관아 3D: 담장·솟을대문(현판·두 짝 문·돌계단)·박석길·월대, 상자만으로 기존 병합. 드로콜 51 그대로, 삼각형 +120.
- 스크린샷 대본 `bench/screens-stage5.mjs`: 두 방향 14시점 스크롤 0, 완료 기준 대본 통과(행수 자리는 시험 준비로 맞춤). AI 가문은 `command`로 움직일 수 없어 "다른 가문 판매 꺼짐"은 `banBar` 판정 + 윤 가문 시점 꺼짐 줄로 확인(AI 판매 단계는 `stage5-office`가 덮음). 바깥 후보 회색 칩은 대본에 없음(순수 함수 시험만).
- 성능: I render 중앙값 변경 전 6.7~7.7ms → 후 5.9~7.5ms(잡음 안). K 엔진 파일 무변경, 100일 표 출력 동일, 같은 기계 동시 실행 119.7초 → 124.7초(+4%).
- 넘어간 것: 관직 패널에 오늘 금난·고시 목록 없음(시장 시트에서 봄). 세로 화면 가문 패널 머리 "조작 n/m" 칩이 둘째 줄로 내려감(잘림 없음). 관직 카드 위 두 줄 간격이 조금 넓음.
- 테스트 551개(stage5-screen 8), 골든 5개 동일.
