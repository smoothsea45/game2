# 3단계 설계: 인물과 세대

목표(PLAN 3단계): 능력·나이·혼인·자녀·사망·상속.
완료 기준: **후계자로 이어서 플레이.** 가주가 구혼 → 혼례 → 자녀 출생 → 자녀 성인 → 가주 사망 → 후계 승계 뒤, 새 가주가 이전 가주와 같은 선택지(거래·고용·위임·수레·약속 사건)로 계속 플레이하고 저장·불러오기가 된다. AI 두 가문도 100일 무인 실행에서 대가 끊기지 않는다.

사용자 확정(설계 질문, 2026-11-29): 나이·상속·후계 없음·혼인 모두 **"더 길드 2와 같은 방식"**. 장르 구조만 따르고 이름·수치·문구는 새로 만든다(PLAN 원칙).
- 나이: **턴(게임 하루) 하나에 4년**, 설정에서 1년(·2년)으로 바꿀 수 있다. 철(계절)·시장·시각은 그대로 하루 = 한 철.
- 아래 "참고한 구조" 중 확인된 것과 확인 못 한 것을 나눈다. 확인 못 한 것은 이 문서의 선택이며 사용자가 고칠 수 있다.

### 참고한 구조 (확인 정도)
| 항목 | 이 설계 | 근거 |
| --- | --- | --- |
| 자녀 8세 서당 · 12세 도제 · 16세 성인(직접 조작) | 그대로 | 위키 미러 문서에서 확인 |
| 가주 사망 → 자녀가 이어 플레이, 누구를 이을지 묻는다 | 그대로 | 사용자 경험담 1건(공식 설명 아님) |
| 턴당 연수 설정(4년 기본, 1년 선택) | 그대로 | 사용자 지정 |
| 성인 후계가 없으면 가문 단절 = 게임 끝 | 그대로 | **확실하지 않음** |
| 배우자도 이을 수 있음, 미성년 자녀만 있을 때의 처리 | 배우자 포함, 미성년만 있으면 단절 | **확실하지 않음** |
| 구혼: 마을의 미혼 인물에게 여러 번 공을 들여 마음을 얻은 뒤 혼례(비용) | 그대로(행동 2종·수치는 새로) | **확실하지 않음**(일반 기억, 자료 미확인) |
| 부부가 집에서 자녀를 가짐(시도·확률) | 그대로 | **확실하지 않음** |

## 1. 현재 구조에서 막히는 곳
| 위치 | 지금 | 바뀔 형태 |
| --- | --- | --- |
| 인물 | 나이·성별·능력 없음. 가주(`head`)·시나리오 직원·고용 일꾼(`hire-N`)뿐 | 모든 인물에 `abilities`. 가족(`kin`: 가주·배우자·자녀)만 나이·수명·성별·혼인을 가짐. 새 인물 id `kin-N` |
| 시간 | `clock`이 날·시각만. 연도 없음 | `s.year`(1600 시작), 새 날마다 `settings.yearsPerDay`(1·2·4, 기본 4)만큼 증가. 나이 = `s.year − born` |
| 무작위 | 없음(완전 결정적) | 저장되는 씨앗 난수 `s.rng`(`engine/random.mjs`). 생애 사건에서만 뽑는다 → 결정성 유지 |
| `opportunity.mjs` | 가주를 `'master'` id로 찾음(`a.id!=='master'`, `person(s,'master')`) | `headOf(s,'player')`. 승계 뒤에도 약속 사건이 돌아야 함 |
| 가주 전용 행동 | `p.head === true` | 그대로. 승계 때 `head`를 옮긴다. 성인 가족은 가주 아닌 "가족" 행동(직무·구혼·자녀) |
| 직무 | 고용 일꾼만 배정(일급) | 성인 가족도 배정 가능(**무급**). `isHired`(wage 있음) 기준이라 일급 규칙은 그대로 |
| 장식 주민(`data/walkers.mjs`) | 상태에 없음 | 그대로 둔다. 혼처 후보는 별도 상태 `s.residents`(11절) |
| 가문 | 지갑·premium·goal | + `home`(시나리오), `heir`, `lineage`, `succession`, `extinct` |

## 2. 파일 배치 (추가·변경)
```
data/kin.mjs          새 파일: 성인·서당·도제 나이, 수명 범위, 가임 나이·확률, 이름 목록(성별), 능력 범위, 구혼 행동·혼례 비용, 교육 비용
engine/random.mjs     새 파일: 씨앗 난수(mulberry32, 상태는 uint32 하나) next/int/pick
engine/kin.mjs        새 파일: 나이·연도(lifeDay), 능력 효과(abilityFactor), 출생·사망·승계·단절, 혼처 후보(residents) 갱신, 행동 court·gift·wedding·seekChild·designateHeir·educate·chooseSuccessor
engine/ai.mjs         생애 규칙(혼인·자녀·가족 배치·자동 승계·먼 친척)
data/scenario-hanji.mjs  가주 3명에 kin(born·sex·lifespan), 가문 home, 시작 혼처 후보 씨앗
simulation.mjs        fresh/loadGame v8, tick 순서, setYearsPerDay, familyView 읽기 함수
opportunity.mjs       'master' → headOf
family-panel.js       새 파일: 가문(족보·나이·능력·후계 지명·교육)
settings-panel.js     새 파일: 설정(턴당 연수)
characters.js         아이 모델(축소)·여성 모습 look
```

## 3. 데이터 형식

### 능력 (모든 인물 `p.abilities`)
`{craft, trade, vigor, charm}` = 손재주·셈·기력·말솜씨, 정수 1~5, **3이 기준(효과 없음)**.
| 능력 | 효과 (값 a) | 적용 위치 |
| --- | --- | --- |
| 손재주 craft | 제작 `work` 초 × (1 − 0.08(a−3)) | `craftPlan`·위임 제작 계획을 만들 때 |
| 셈 trade | 그 인물이 한 `sell` 합계 + floor(합계 × 0.05(a−3)) (음수면 빼되 0 아래로 안 내려감) | `sell` 단계 |
| 기력 vigor | 걷는 속도 × (1 + 0.05(a−3)), 수명 + 2(a−3)년 | `walk` 단계, 출생 시 수명 |
| 말솜씨 charm | 구혼 행동 얻는 마음 + 5(a−3) | 구혼 행동 |
- **a = 3이면 곱셈·덧셈을 하지 않는다**(부동소수 결과까지 지금과 같게 → 골든 바이트 동일).
- 시나리오 직원·고용 일꾼은 모두 3(고용 후보 능력 고르기는 11절). 시나리오 가주: 윤서진 `{3,3,3,4}`, 박만길·최덕보 `{3,3,3,3}`.
- 유전: 자녀 능력 = round((아버지 + 어머니)/2) + `rng.int(−1..1)`, 1~5로 자름. 교육(서당·도제)이 +1.

### 가족 (`p.kin`, 가족 인물만)
```js
kin:{born:1580, sex:'m'|'f', lifespan:60, spouse:null|personId, parents:[이름, 이름]|[],
     expecting:false, triedDay:0, school:false, trade:null|'craft'|'trade'}
```
- `lifespan`은 숨은 값(화면에 안 보임). 출생 시 `kin.lifespan.min + rng.int(0..span)` + 기력 보정. 시나리오 가주는 고정값.
- 성별은 혼인 상대(이성)와 모습에만 쓴다.

### `data/kin.mjs` (처음 값, 3-3에서 조정)
```js
kin:{
  adult:16, school:8, apprentice:12,
  lifespan:{min:52, span:20},            // 52~72세 + 기력 보정
  fertile:{min:16, max:40, chance:[[30,0.6],[40,0.35]]},   // 어머니 나이 < 30: 60%, < 40: 35%
  names:{m:[…8개], f:[…8개]},             // 새로 지은 이름
  residents:{perTown:4, age:[16,28], leaveAt:32},
  court:{need:100, talk:{seconds:20, gain:10}, gift:{seconds:10, gain:18, cost:3}, taste:2, repeat:0.5},
  wedding:{cost:12},
  educate:{school:{cost:6, ability:'charm'}, apprentice:{cost:0, choices:['craft','trade']}}
}
```
- 데이터 검사: 나이 school < apprentice < adult, 확률 0~1, 이름 목록 비지 않음, 구혼 수치 양수.

### 시나리오 추가
- 가문 `home`: player `home`(본가), rival `rival`, choe `tavern`. 가족이 사는 곳(아이·배우자 시작 위치, 자녀 갖기 장소).
- 가주 kin: 윤서진 `{born:1580, sex:'m', lifespan:60}`(시작 20세 → 4년/턴이면 11일째 사망 무렵), 박만길 `{born:1566, sex:'m', lifespan:58}`, 최덕보 `{born:1572, sex:'m', lifespan:64}`. 모두 미혼으로 시작.

## 4. 런타임 상태 (저장 v8)
v7에 더해:
```js
{
  version:8,
  year:1600, settings:{yearsPerDay:4}, rng:<uint32>,
  residents:[{id:'res-N', name, sex, born, abilities, taste:'talk'|'gift', town, court:null|{by, progress, last}}],
  families:{[id]:{...v7, heir:null|personId, lineage:[{name, born, died, head}], succession:null|{candidates:[id]}, extinct:null|time}},
  counters:{...v7, kin, residents},
  people:[{...v7, abilities:{craft,trade,vigor,charm}, kin?:{…3절}}]
}
```
- v7은 읽지 않는다(원본 보존, 지금까지와 같은 처리).
- 가족 인물 id: 시나리오 가주 또는 `kin-N`(N < `counters.kin`). 혼처 후보 `res-N`. 혼례로 가족이 된 후보는 `kin-N` 새 id로 `s.people`에 들어가고 `residents`에서 빠진다.
- `lineage`는 그 가문의 죽은 가족(최근 16명까지). `succession`은 플레이어 가문이 후계 선택을 기다리는 동안만. `extinct`는 단절 시각.
- 불러오기 검사: 능력 범위, kin 필드, 배우자 쌍방(같은 가문·이성·성인), `expecting`은 배우자 있는 여성만, `heir`는 같은 가문 살아 있는 가족, `succession.candidates`는 성인 가족, 단절 가문은 가주 없음·그 밖의 가문은 가주 정확히 1명, `settings.yearsPerDay ∈ {1,2,4}`, `rng` uint32, `court.by`는 미혼 성인 가족.

## 5. 규칙

### 시간과 나이 (`lifeDay`, 새 날 첫 tick, 일급 다음)
순서: `year += yearsPerDay` → 사망 → 출생 → 혼처 후보 갱신 → 성장 기록.
- 사망: 나이 ≥ `lifespan`인 가족. 나이 ≥ `lifespan − yearsPerDay`가 된 날 "기력이 쇠했다" 기록 한 줄(예고). 죽은 인물: 계획 undo → `releaseCarter` → 짐은 체불 이탈과 같은 규칙으로 선반 → `s.people`에서 제거 → 배우자 `spouse = null` → `lineage` 추가 → 기록. 가주면 승계(아래).
- 출생: `expecting`인 어머니마다 아이 하나(`kin-N`, 나이 0, 성별·이름·능력·수명 `rng`), 집(`home`)에 선다. 계획·명령 없음. `expecting = false`.
- 성장: 나이가 8·12·16을 넘은 아이마다 기록 한 줄("서당에 갈 나이", "도제를 배울 나이", "어른이 되었다"). 턴당 연수 1·2·4는 모두 8·12·16을 정확히 밟는다.
- 설정 변경(`setYearsPerDay(s, n)`)은 다음 새 날부터. 나이는 `born` 기준이라 어긋나지 않는다.

### 혼처 후보 (`residents`)
- 고을(`towns`)마다 미혼 후보 `perTown`명(성별 반반), 나이 16~28, `rng`로 이름·능력·취향. fresh에서 만든다.
- 새 날마다 나이 ≥ `leaveAt`이거나 빠진 자리를 새 후보로 채운다(구혼 중인 후보는 그대로).
- 후보는 그 고을 시장(종로 시전·양주 장터) 장소 패널에 보이고, 거기서 구혼한다.

### 구혼과 혼례 (가족 행동, 미혼 성인 가족이 그 시장에 서 있을 때)
- `court`(덕담, 20초 작업) / `gift`(선물, 10초, 곡식 3): 얻는 마음 = gain + 5(말솜씨 − 3), 후보 취향과 같으면 ×2, 직전과 같은 행동이면 ×0.5(내림, 최소 1). `progress` 누적.
- 한 후보에게 구혼자는 한 명(`court.by`). 다른 사람이 이미 구혼 중이면 선택지 꺼짐("다른 집안과 혼담 중").
- `progress ≥ need`(100)이면 `wedding`(혼례, 곡식 12): 후보가 `kin-N` 가족이 되어 그 가문 `home`으로 걷는다. 부부 `spouse` 쌍방. 기록.
- 이성만, 둘 다 16세 이상.

### 자녀 (`seekChild`, 가족 행동)
- 부부가 둘 다 `home`에 서 있고 계획이 없을 때, 아내 나이 16~39, `expecting` 아님, 오늘 시도 안 함(`triedDay ≠ clock.day`): 30초 작업 뒤 `rng.next() < chance(아내 나이)`면 `expecting = true`("아이를 가졌다"). 다음 새 날 출생.
- 한 사람이 행동하면 배우자도 그 30초 동안 같은 자리에서 쉼(배우자 계획은 따로 넣지 않음 — 둘 다 `home`·무계획 조건만 본다).

### 교육 (`educate`, 가주 행동 또는 가문 패널)
- 8~11세 아이: 서당(곡식 6, 한 번) → `school = true`, 말솜씨 +1.
- 12~15세 아이: 도제(가문 운영 건물이 하나 이상, 한 번) → `trade = 'craft'|'trade'`, 그 능력 +1.
- 놓치면 그만이다(지난 나이대는 선택지 없음).

### 성인 가족
- 16세 이상 가족(가주 아님)은 플레이어가 선택·명령할 수 있다: 이동, 직무 배정(`assignJob` — 무급, 역할 이름만 바뀜), 수레꾼, 구혼, 자녀 갖기. 가주 전용(거래·고용·매입·신축·위임·노선 명령·약속 사건)은 못 한다.
- 무급 가족 직원도 위임 관리인이 일을 준다(지금 직원과 같음).

### 후계와 승계
- `designateHeir(personId)`(가주 행동, 언제든): 같은 가문 가족 중 하나를 후계로 지명. 지명 없으면 기본 = 성인 자녀 중 나이 많은 순 → 배우자.
- 가주 사망 시 후보 = 성인 가족(자녀·배우자).
  - 지명 후계가 살아 있는 성인이면 그가 바로 가주.
  - 아니고 후보가 있으면(플레이어) `succession = {candidates}`, `speed = 0`, 명령 막힘 → `chooseSuccessor(id)`로 정한다. AI는 기본 순서로 바로.
  - 후보가 없으면: 플레이어 = **단절**(`extinct = time`, 기록, 화면 "가문이 끊겼다" → 새 게임). AI = "먼 친척"(30세, 능력 3, `kin-N`) 새 가주(AI만의 규칙, 무인 실행을 끊지 않으려고).
- 승계: 새 가주 `head = true`, `role = '가주'`(AI는 '경쟁 상인'), 직무가 있었으면 해제(가주는 직무 없음), `heir = null`. 가문 재산(지갑·건물·장부·노선·위임)은 가문 소유라 그대로 이어진다.
- 단절 뒤 tick은 계속 돈다(AI·시장). 플레이어 인물 `options`는 빈 목록.

### AI 생애 규칙 (`engine/ai.mjs`)
**3일째 아침(t ≥ 615)부터**, 모든 AI 가문(골든 시간 밖). 상시 규칙과 같은 자리에서, 가주가 경영 `goal`이 없을 때:
1. 미혼 성인 가주(또는 성인 후계감 자녀)가 있고 지갑 ≥ 혼례 + 선물 2회 + 예비 10: 구혼할 수 있는 후보 중 취향이 맞는 첫 후보에게 `goal`(court/gift → wedding)을 이어 건다.
2. 부부가 있고 아이 < 3명이고 아내 가임: `seekChild` goal(집).
3. 경영 판단 2(빈자리)에서 **성인 가족을 먼저** 무급 배정, 없으면 고용(기존).
4. 교육: 아이가 서당·도제 나이에 들고 지갑에 여유(비용 + 예비 10)가 있으면 한다(도제는 craft).

### 균형 기준 (3-3에서 수치 조정)
1. 기본 설정(4년/턴)에서 혼인을 서두른 플레이어(1일째 구혼 → 2일째 혼례 → 2~3일째 자녀)가 가주 수명 안에 성인 후계를 얻을 수 있다: 시작 가주 수명 60(10일)·자녀 16세(4일).
2. 1년/턴에서도 같은 대본이 성립(시간만 늘어남).
3. 100일 무인: AI 두 가문 단절 0, 가문별 세대 수 ≥ 3, 살아 있는 인물 수 상한(가문당 가족 ≤ 8) 유지, 예외·총량 오류 0, 60초 이내.
4. 능력 효과: 손재주 5 장인은 3 장인보다 같은 시간에 더 많이 뜬다(약 1.19배), 셈 5 가주 판매 합계는 1.1배(내림).

## 6. 엔진 등록부 확장
| 종류 | 인자 | 효과 |
| --- | --- | --- |
| 행동 `court`·`gift`·`wedding` | `{resident}` | 5절 구혼 |
| 행동 `seekChild` | 없음 | 5절 자녀 |
| 행동 `educate` | `{child, kind, choice?}` | 5절 교육(가주) |
| 행동 `designateHeir` | `{person}` | 가주, 즉시(`exec`) |
| 명령 `chooseSuccessor(s, id)` | 공개 함수 | `succession` 대기 해소 |
| 단계 `courtGain` | `{resident, kind}` | 즉시, `rng` 없음 |
| 단계 `conceive` | 없음 | 즉시, `rng` 한 번 |
| 읽기 `familyView(s, family)` | | 살아 있는 가족(나이·능력·배우자·후계 표시)·`lineage`·후보 |

tick 순서: 1. 시장(수요·입고·일급·이탈) **1-b. 새 날이면 `lifeDay`** 2. 사건 3. 사용료 4. 인물 5. 관리인 6. 노선 7. AI(상시 + 생애 + 새 날 판단).

## 7. 화면
- 상단 시계 옆 연도·철: `1604년 · 여름`(철 = (날−1) mod 4).
- 가문 패널(`family-panel.js`, 하단·상단 도구 `가문`): 살아 있는 가족 줄(이름·나이·성별·능력 4칸·배우자·직무·후계 표시·임신), 후계 지명, 아이 교육 버튼, 족보(죽은 가족: 이름·생몰년·가주였는지).
- 혼처: 종로 시전·양주 장터 장소 패널에 후보 목록(이름·나이·취향은 감춤·마음 진행 막대·구혼 중 표시), 선택한 가족의 구혼 선택지.
- 승계 창: 가주 사망 시 게임 멈춤, 후보 카드(나이·능력) 중 하나 고르기. 단절 화면: 가문 기록 요약 + 새 게임.
- 설정 패널(`settings-panel.js`): 턴당 연수 1·2·4년(기본 4), 저장에 들어감.
- 장면: 아이는 같은 모델을 0.65배로, 여성 가족·후보는 새 look 하나(치마 실루엣, `characters.js`). 성인 가족은 일반 인물처럼 클릭·선택.
- 2-5 넘겨받은 "장식 주민·수레 움직임 없음": 3-4에서 걷는 인물에 가벼운 위아래 흔들림(셰이더 없이 y 오프셋)만 넣고, 비용이 8절 기준을 넘으면 뺀다.

## 8. 성능
인물 9명 → 가족 포함 최대 약 25명(가문당 가족 ≤ 8), 혼처 후보 8(상태만, 장면에 안 그림).
| 항목 | 기준 |
| --- | --- |
| I. `hanji` on render 중앙값(`bench/frames.mjs hanji 20 4 low on`) | 2-5 값 대비 +1.0ms 이내 |
| L. 가족 12명 추가 상태 render(`bench/frames.mjs` 새 시나리오 `family`) | I 대비 +1.5ms 이내 |
| K. 100일 무인 실행(`node bench/unattended.mjs 100`) | 60초 이내, 표에 가문별 세대 수·살아 있는 가족 수 추가 |

## 9. 테스트·골든 정책
- **골든 5개 바이트 동일**(재기록 없음). 근거: 생애 사건은 새 날(255초·615초)에도 기록 줄을 남기지 않는다(시작 가주 수명이 충분히 김, 아이 없음, 혼처 후보는 스냅숏 밖), 능력 3은 계산을 건드리지 않음, AI 생애 규칙은 615초 이후. 바뀌면 버그로 본다.
- 스냅숏 `people`은 지금처럼 플레이어·박 가문만. 가족이 생기는 대본은 골든에 넣지 않는다.
- 새 테스트 `tests/stage3-*.test.mjs`: `kin`(연도·나이·설정 변경·능력 효과·유전·난수 결정성: 같은 씨앗 → 같은 결과), `marriage`(구혼 얻는 마음·취향·반복·한 구혼자·혼례·이성/성인 조건), `children`(시도 하루 한 번·확률·출생·성장 기록·교육), `succession`(사망 예고·사망 처리·지명·대기·선택·단절·AI 자동·먼 친척·약속 사건이 새 가주로 동작), `save-v8`(왕복·잘못된 문서 거부), `generation`(**완료 기준 대본**: 구혼 → 혼례 → 자녀 → 성인 → 사망 → 승계 → 새 가주가 판매·위임 명령 → 저장·불러오기).
- 총량 보존: 사망 시 짐 이동 포함.
- 묶음마다 `node --test` 통과.

## 10. 작업 묶음
| # | 내용 | 담당 | 메인 권장 | 완료 확인 |
| --- | --- | --- | --- | --- |
| 3-1 | 인물 바탕: `data/kin.mjs`, `engine/random.mjs`, 모든 인물 `abilities`·가족 `kin`, `s.year`·`settings.yearsPerDay`·`setYearsPerDay`, `lifeDay` 틀(연도 증가·성장 기록만), 능력 효과 4종(3이면 계산 생략), 가문 `home`·`heir`·`lineage`·`succession`·`extinct` 필드, `opportunity.mjs` `'master'` → `headOf`, 저장 v8 | implementer | Opus · high | `node --test` 통과, 골든 바이트 동일, `stage3-kin`·`save-v8` |
| 3-2 | 혼인과 자녀: 혼처 후보(생성·갱신), `court`·`gift`·`wedding`, 성인 가족 명령·무급 배정, `seekChild`·`conceive`·출생, 교육, `familyView` | implementer | Opus · medium | `stage3-marriage`·`stage3-children`, 골든 동일 |
| 3-3 | 사망과 상속: 사망 예고·처리, `designateHeir`, 승계 대기·`chooseSuccessor`, 단절, AI 생애 규칙 1~4·먼 친척, `bench/unattended.mjs` 세대 표, 완료 기준 대본, 5절 균형 수치 조정 | implementer, 판단 규칙·수치는 메인 | Opus · high | `stage3-succession`·`stage3-generation`, 100일 무인 표(5절 기준 3), 골든 동일 |
| 3-4 | 화면: 연도·철 표시, 가문 패널, 혼처 목록·구혼, 승계 창·단절 화면, 설정 패널, 아이·여성 모델, 걷기 흔들림, 8절 측정. 브라우저에서 완료 기준 대본 직접 플레이(빨리 감기 허용) | implementer | Opus · medium | 휴대폰 크기 화면에서 구혼 → 혼례 → 출생 → 승계, 8절 I·L·K |

순서대로 한다(3-2가 3-1 상태를, 3-3이 둘을, 3-4가 모두를 쓴다).

## 11. 미정 (구현 중 결정)
- 일하며 능력이 느는 경험치 체계: 3단계는 유전·교육만. 7단계 균형에서 판단.
- 학식(관직용 능력): 5단계 신분과 관직에서 추가.
- 다른 가문(AI) 인물과의 혼인·혼맥, 호감에 따른 구혼 난이도: 4단계 관계와 평판.
- 고용 후보의 능력 고르기(일꾼마다 다른 능력): 골든의 고용 일꾼 작업 시간이 바뀌므로 골든 재기록과 함께 7단계에서.
- 질병·부상으로 인한 사망: 6단계 부상.
- 관직·품계 승계: 5단계.
- 2단계 넘겨받은 것 중 이번에 하지 않는 것: 박 가문 지물전 직원 일급(골든 지갑이 바뀜 → 7단계 균형), AI 건물 출발 노선 후보(a) 개선(7단계), 장식 주민을 실제 구매자로 바꾸기(혼처 후보와 장식 주민을 잇는 것 포함, 7단계).
- 미성년 자녀만 남은 사망의 처리(지금 설계: 단절), 배우자 승계 허용 여부: 참고 게임 규칙을 확인하지 못했다. 사용자가 바꾸라고 하면 5절 "후계와 승계"만 고친다.

## 구현 중 정한 것 (3-1)
- 난수 씨앗: `scenario.seed ?? 0x5eed1600`, `>>> 0`. 3-1에서는 어디서도 뽑지 않아 진행해도 `s.rng`가 변하지 않는다. mulberry32 한 번 뽑을 때 상태에 0x6D2B79F5를 더한다.
- 능력 효과 함수는 `engine/kin.mjs`(`craftSeconds`·`tradeTotal`·`walkPace`·`lifespanFor`·`courtGain`). 값 3이면 입력을 그대로 돌려준다. 능력 값이 없는 인물도 3으로 본다.
- 셈(trade) 보너스는 `sell` 단계 안에서 합계를 바꾼다(`total = max(0, total + floor(total × 0.05(a−3)))`). 그 다음에 평균가·지갑·위임 `lastSale`·노선 수입을 계산하므로 `unitPrice = floor(total/quantity)` 검사가 그대로 맞는다. 보너스 돈은 시장이 치르는 대금과 같은 자리에서 지갑에 더해진다(지갑 총량 보존 검사는 없다. 장부 물품 총량 검사는 영향 없음). 장소 선택지의 판매 예상액(`quoteSell`)에는 아직 보정이 없다(3-4 화면에서 맞출 것).
- 손재주는 `craftPlan`의 work 초에만 적용한다(위임 제작도 같은 `produce` 행동이라 한 곳). 선택지 문구의 "작업 N초"는 기본값 그대로.
- `lifeDay`: 성장 기록은 이름 + 조사로 "…이/가 서당에 갈 나이가 되었다" 등. 사망·출생·혼처 후보 갱신 자리는 주석만 있다.
- 인물 정렬(불러오기): 시나리오 인물은 시나리오 순서, 그 밖(고용·가족)은 같은 순위라 저장된 순서 그대로(안정 정렬). 예전의 "고용 순번 오름차순"은 없어졌다.
- 불러오기 검사에서 정한 것: 시나리오 인물은 시나리오 정의에 `kin`이 있을 때만 `kin`을 가진다. `succession.candidates`는 배열이면 되고 비어 있어도 받는다(같은 가문의 성인 가족만). `parents`는 [] 또는 이름 둘. `lifespan`은 양의 정수. 가주 수는 가문마다 검사(단절 0, 그 밖 정확히 1). `res-N`의 `town`은 `data/towns.mjs`에 있는 고을.
- `opportunity.mjs`: 가주 판정은 `headOf(s,'player')`와 같은 인물인지로 하고, 기록 문구의 이름도 가주 이름이다. 가주가 없으면(단절) 대기 중이던 접수는 취소로 처리되어 오류 없이 지나간다. 경쟁 상인은 여전히 id `'rival'`로 찾는다(AI 가주 교체는 3-3에서 같이 고칠 것).
- **3-3으로 넘김**: 불러오기의 "시나리오 인물이 모두 있어야 한다" 검사(`loadGame`)는 시나리오 가주가 죽어 목록에서 빠지면 그 저장을 거부한다. 가주 사망을 넣는 3-3에서 시나리오 가주·직원 존재 검사를 풀거나 죽은 시나리오 인물 목록을 따로 둘 것. 같은 이유로 `opportunity.mjs`의 `person(s,'rival')`·`validOpportunity`도 AI 가주 승계 뒤 점검이 필요하다.

## 구현 중 정한 것 (3-2)
- 혼처 후보: 능력 = 3 + `int(−1..1)`(2~4), 뽑는 순서 이름·나이·능력 4(craft, trade, vigor, charm)·취향. 성별은 고을 안에서 적은 쪽(같으면 남자)부터. fresh가 `fillResidents`로 채우므로 `s.rng`는 시작부터 바뀐다(스냅숏 밖, 골든 동일 확인). `lifeDay`는 나이 ≥ leaveAt인 미구혼 후보를 빼고 채운다(기록 없음). 구혼 중(`court` 있음)은 계속 남는다. 후보 장소 = `towns[town].markets[0]`.
- 구혼 단계 이름은 `courtGain {resident, how:'talk'|'gift'}`(`kind`는 단계 종류 필드와 겹쳐서 `how`). 행동 이름은 `court`(덕담)·`gift`·`wedding`. 선물값 3은 계획 시작에 내고 취소하면 돌려준다(undo). 얻는 마음 = courtGain 함수 → 취향 ×2 → 직전과 같으면 floor(×0.5) → 최소 1. `progress`는 need를 넘어도 자르지 않는다. 같은 후보를 두 사람이 동시에 시작하면 먼저 끝난 사람이 구혼자, 나중 사람은 헛걸음(기록 없음). 같은 성별 후보는 선택지에 안 나온다. 혼례 때 그 구혼자의 다른 구혼(`court.by`)은 접힌다(`court = null`).
- 혼례 후보는 `kin-N`(look: 남 porter·여 apprentice, 3-4에서 바꿀 것), role '가족', 새 수명 rng 한 번(후보 기력 보정), `kin.born`은 후보 출생 연도. 새 집(`families.home`)으로 `move` 계획으로 걷는다.
- `seekChild`(30초): 부부 어느 쪽이든 시작할 수 있고 둘 다 집·무계획이어야 한다. `conceive`는 아내가 가임 범위(16~39)가 아니어도 rng를 한 번 뽑고 확률 0이 된다(선택지는 꺼져 있어 평소 닿지 않음). 실패 기록 "아직 아이 소식이 없다". 출생 rng 순서: 성별 `int(0,1)`(1=여), 이름, 능력 4, 수명. 아이 look은 구혼과 같은 규칙, role '자녀', `parents = [아버지 이름, 어머니 이름]`(아버지 없으면 어머니 둘).
- `educate`: 가주 행동(`management`라 위임을 멈추지 않음). 선택지는 8~15세 가족마다(서당 1, 도제 2종), 이미 했으면 꺼진 채 사유만 보인다. 도제는 가문 운영 건물이 하나 이상(소유한 `operation` 건물).
- 성인 가족: `who`로 막지 않고 `options`/`command`(공개 경로)가 미성년 `kin`을 거부한다(options 빈 목록, 명령은 "아직 어려서…"). `assignJob`은 `!head`라 성인 가족이 그대로 받는다(무급, `isHired` 아님 → 일급·해고 대상 아님).
- 읽기: `familyView(s, family)`(members: id·name·age·sex·adult·head·abilities·spouse 이름·role·job·heir·expecting·school·trade, lineage, succession, heir, extinct)와 `residentsAt(s, place)`(= `engine/kin.mjs`의 `residentsView`; id·name·age·sex·progress·courted·suitor 이름·need, 취향 없음)를 `simulation.mjs`에서 export.
- loadGame: 3-1에서 이미 spouse 쌍방·expecting·court.by·resident 필드를 검사하고 있어 새 검사는 넣지 않았다(확인만).
- 3-1 시험 두 개(`stage3-kin`의 씨앗·fresh 상태)는 "fresh에서 아직 안 뽑는다"를 전제했던 부분만 새 사실(후보 8명, `counters.residents` 8)에 맞췄다.
- **3-3으로 넘김**: `lifeDay`의 사망 자리(주석만), 혼례·출생 뒤 `heir` 자동 갱신 없음, AI는 구혼·자녀·교육·성인 가족 배정을 아직 쓰지 않음. 후보 `court.by`가 죽으면(사망 처리) 그 후보의 `court`를 `null`로 풀 것(불러오기 검사가 거부함). **3-4로 넘김**: 구혼 선택지 detail은 취향이 드러나지 않게 기본 초 수만 보인다(진행 막대는 `residentsAt`), 아이·여성 look, 후보·가족 클릭.

## 구현 중 정한 것 (3-3)
- 코드 위치: 사망·후계·승계(`die`·`succeed`·`promote`·`defaultHeirOrder`·`nextHeir`·`chooseHeir`)는 `engine/kin.mjs`, `chooseSuccessor`는 `simulation.mjs`가 `chooseHeir`를 부른다. `payroll.mjs`에 `shelveCargo(s, p)`를 내어 체불 이탈과 사망이 같이 쓴다.
- `chooseSuccessor`는 죽은 가주 정보가 상태에 없어(`succession`은 후보만 가짐) 역할을 '가주', `portrait`를 시나리오의 그 가문 가주 정의에서 가져온다. 대기 중 다시 열면 항상 속도 1로 재개한다.
- `designateHeir`는 기록 줄을 남기지 않는다(결과 문구만). 이미 지명한 사람은 꺼진 선택지.
- 먼 친척의 `look`은 'porter', `role`은 승계 때 죽은 가주의 role(AI '경쟁 상인'). 뽑는 순서 이름 → 수명.
- 불러오기: 가주 수 검사는 단절 0명, 후계 대기 0~1명(3-1 시험이 대기 중 가주가 있는 문서도 받음), 그 밖 정확히 1명. 대기와 단절을 함께 가진 문서는 거부. 시나리오 정의에 `kin`이 있는 인물은 없어도 된다. AI 생애 goal의 `person`은 `validKin`에서 같은 가문 살아 있는 가족인지 검사한다. `validGoal`의 `person`은 court·gift·wedding·seekChild에만 허용(경영 goal 꼴은 그대로).
- 생애 규칙은 `s.time ≥ 615`·`goal === null`·정수 초를 넘는 step(`floor(time) ≠ floor(time − 1/64)`)에서 `교육 → 구혼 → 자녀` 순으로 하나만. 판단 기록(trace) 규칙 번호는 `'life'`, goal 실행 결과 줄은 규칙 0(기존과 같음). 교육은 가주가 계획이 없을 때만.
- 규칙 3(가족 무급 배정)은 지갑 검사보다 앞에 있다(무급이라 돈이 필요 없음). 같은 판단에서 배정에 성공하면 고용 goal은 걸지 않는다.
- 규칙 2는 가임·`expecting` 아님·오늘 시도 안 함인 아내가 있고 아이 수·가족 상한(`kin.ai`) 안일 때만 goal을 건다(헛걸음 방지). 구혼 goal은 구혼자의 직무 있는 후계감은 제외.
- 약속 사건: 박 가문 가주가 없으면(`headOf` 없음) 우회는 시작하지 않고(`detour=false`) 문서 검사도 그것을 맞는 상태로 본다. 가주가 우회 중 죽으면 사건 tick이 다음 단계에 `detour=false`·`readyAt=null`로 맞춘다.
- 기존 `tests/stage2-ai.test.mjs`는 박 가문 가주를 id `'rival'`로 찾았는데 7일째에 박만길이 죽어 `headOf`로 바꿨다(그 밖의 기대값은 그대로).
- 벤치: 플레이어 가문이 후계를 기다리면(속도 0) 첫 후보로 자동 승계해 무한 대기를 막는다. 세대 수는 1초 표본의 가주 id 변화로 센다.
- 3-4로 넘김: 승계 창·단절 화면(`familyView.succession`·`extinct`·`nextHeir`), 가주 사망 때 선택된 인물(`selected`)이 사라지면 화면이 새 가주를 고르는 처리, 승계 대기 중 `speed = 0`이라 속도 버튼이 재개하지 않도록 막을 것.
- 균형(메인 판단): `data/kin.mjs` 수치는 처음 값 그대로 둔다. 100일 무인(4년/턴) 결과 AI 단절 0·먼 친척 0·세대 18·가족 최댓값 8(상한에 붙음)·오류 0·36.5초. 기준 1·2는 `stage3-generation` 대본(4년·1년/턴)이 공개 명령만으로 성립함을 확인. 세대가 많은 것은 배우자 승계·재혼이 잦아서이며 기준(≥ 3) 위반이 아니다.
- 3-4로 넘김(메인): 이름 목록이 성별 8개라 같은 가문 안에서 이름이 겹친다("곱단이 곱단을 낳았다"). 3-4에서 이름 목록을 늘리거나 살아 있는 가문 사람 이름을 피해 뽑을 것(rng 뽑는 횟수는 그대로 한 번).
