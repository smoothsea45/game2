# 4.6단계 설계: 원작 구조 맞춤

목표: 참고 위키 대조(`docs/REVIEW-WIKI.md`) 결과와 사용자 결정(같은 문서 6절)을 5단계 전에 반영한다.
원칙: 구조만 따르고 이름·수치·문구·그림은 새로 만든다. 조선 배경에 맞지 않는 항목은 바꾸거나 뺀다. 묶음마다 상세 설계는 그 묶음을 시작하는 세션의 메인이 이 문서에 덧붙인다.

## 1. 작업 묶음
| 묶음 | 내용 | 권장 설정 | 저장 | 골든 |
| --- | --- | --- | --- | --- |
| 4.6-1 | R1 시장 사기·팔기 탭, 행동 바 정리, 짐 칸 공식(기본 1칸 + 체력) | Opus · medium | v10 | 짐 칸 때문에 바뀔 수 있음 |
| 4.6-2 | R6 능력 확장: 8종·1~10·경험치로 올림, 특성(짐 칸 보너스 포함) | Opus · high | v11 | 바뀜 |
| 4.6-3 | R5 계열: 인물·가문 계열이 운영 가능한 업종을 정함, 도제 = 계열 선택 | Opus · high | v11 | 확인 |
| 4.6-4 | R4 건물 3등급: 차액 증축·공사 시간·등급별 새 생산품 | Opus · high | v11 | 확인 |
| 4.6-5 | R2 판매 칸: 건물 판매 칸 + 지나가는 주민 손님 직판, 없으면 불만 | Opus · high | v11 | 바뀜 |
| 4.6-6 | R3 수레: 건물 소속(기본 1대 무료, 최대 3대), 종류별 칸 수 × 칸당 수량·속도·값, 유지비 없음. 노선 재설계 | Opus · high | v11 | 바뀜 |
| 4.6-7 | R7 혼담: 행동 3~4개, 같은 상대에게 같은 행동 연속 금지, 다른 가문 혼인(관계 상승·파혼 하락) | Opus · high | v11 | 확인 |
| 4.6-8 | R8 조작 가족 정원: 넣기·빼기(뺀 사람은 되돌릴 수 없음) | Opus · medium | v11 | 확인 |

- 저장 v11은 처음 바뀌는 묶음(4.6-2)에서 올리고, 뒤 묶음은 같은 v11에 필드를 더한다(이전 저장 호환 버림 결정 그대로).
- 4.6-8이 끝나면 5단계 설계(새 단계, 자동 진행 멈춤).

## 2. 4.6-1 상세
### 짐 칸 (`data/pack.mjs`, `engine/pack.mjs`)
- `pack = {slots:{base:1, ability:'vigor'}, stack:6, lot:3}`.
- 칸 수 = base + max(0, 체력 − 능력 기본값 3). 체력 1~3 → 1칸, 4 → 2칸, 5 → 3칸. 특성 보너스는 4.6-2에서 더한다(공식 자리만 `slotsOf(p)`로 둔다).
- 칸당 6개, 기본 매입 단위 3은 그대로. 관아 주문 한지 6장 = 1칸 가득.

### 시장 시트 탭 (`market-sheet.js`)
- 맨 위에 탭 둘: **사기** · **팔기**. 고른 탭은 시트를 닫았다 열어도 유지(화면 상태만, 저장 안 함).
- 사기 탭: 이 시장이 파는 물품 격자(값·재고, 지금 칸 모양 그대로). 물품을 고르면 `사기 n` 버튼 하나(+ 꺼진 이유).
- 팔기 탭: 선택 인물 짐 물품 줄(물품·수량·받을 값 = 선택지 detail의 합계) → `팔기 n`. 그 아래 "내 매대·인수대" 줄(가문의 이 시장 칸)에 `집기 n`, 짐 물품 줄에 `내려놓기 n`. 짐이 비면 "짐이 비었습니다. 매대나 공방에서 집어 오세요."
- 인물이 거래 인물이 아니거나 시장 밖이면 지금처럼 이유 버튼.

### 행동 바 (`action-bar.js`)
- buy·sell·pickUp·putDown은 행동 바에 넣지 않는다(시장 시트·건물 시트에서만). 시장에 서 있는 거래 인물에게는 시장 시트를 여는 버튼 하나(`장보기`, 아이콘 `sell`)를 둔다.

### 테스트
- `tests/stage4-5-pack.test.mjs`의 4칸 가정을 칸 공식으로 고친다. 체력별 칸 수(1·3·4·5) 테스트 추가.
- 시장 시트 탭 순수 함수(탭별 줄 만들기) 테스트, 행동 바에 거래 선택지가 없는지 테스트.
- 골든: 가주 체력에 따라 집기 수량이 줄 수 있다. 바뀌면 재생성하고 차이 종류를 확인한다. `mandate`·`opportunity-plot`은 그대로여야 한다.

## 3. 4.6-2 상세 (능력 확장·경험치·특성, 저장 v11)
원작 구조(능력 8종·1~10·경험치를 모아 원하는 능력에 씀·시작 경험치 배분)를 따르고 이름·수치는 새로 정한다.

### 능력 8종 (`data/kin.mjs`)
`abilityKeys = ['craft','trade','vigor','stamina','charm','insight','letters','martial']`, `abilityRange {min:1, max:10, base:3}`. 값 3은 기준이라 효과 함수는 3일 때 계산하지 않는다(기존 부동소수 그대로).

| 키 | 이름 | 지금 효과 (a = 능력값) | 뒤 단계 |
| --- | --- | --- | --- |
| craft | 손재주 | 제작 work 초 × (1 − 0.05(a−3)) | |
| trade | 셈 | 판매 합계 + floor(합계 × 0.03(a−3)), 0 미만 없음 | |
| vigor | 힘 | 짐 칸 = 1 + floor(max(0, a−3)/2) (+특성), 걷는 속도 × (1 + 0.03(a−3)) | 6단계 몸싸움 |
| stamina | 체질 | 수명 + (a−3)년 (사망 판정 때 현재 값으로 계산) | 6단계 질병 |
| charm | 말솜씨 | 혼담 마음 base + 3(a−3)(최소 1), 헐뜯기 들은 효과 − trunc((a−3)/2) | 6단계 변론 |
| insight | 눈치 | 선물 호감 gain + 2(a−3) (기존 말솜씨 자리를 옮김) | 6단계 증거 |
| letters | 학식 | 없음 | 5단계 관직 자격 |
| martial | 무예 | 없음 | 6단계 |

- 짐 칸: 힘 3 → 1칸, 5 → 2, 7 → 3, 9~10 → 4. 4.6-1의 "4 → 2칸, 5 → 3칸"은 이 공식으로 바꾼다.
- 수명: `kin.lifespan`은 **체질 보정 전 기본 수명**으로 저장하고, 사망·쇠약 판정(`engine/kin.mjs` lifeDay)에서 `lifespanFor(kin.lifespan, 체질)`을 쓴다. 출생·혼례·대리 가주 생성의 `lifespanFor(...)` 호출은 기본값만 저장하도록 바꾼다. 그래서 체질을 올리면 수명이 는다.
- `data/relations.mjs` `present.charm` → `present.insight: 2`, `slander.charm: 0.5`(trunc). `kin.court` gain은 그대로(10·18).
- 화면 효과 문구(`family-panel.js` `abilityEffects`): 뒤 단계 능력은 "관직(5단계)"·"송사(6단계)"처럼 적는다.

### 경험치 (`data/kin.mjs` `kin.xp`)
`xp: {workSeconds: 30, trade: 1, social: 1, school: 4, apprentice: 4, start: 6}`.
- 인물 필드 `growth: {xp, work}` — xp는 쓰지 않은 경험치(0 이상 정수), work는 다음 1점까지 쌓인 일 초(0 ≤ work < 단위 초). **가족(kin 있는 인물)만** 쌓는다. 고용 인물은 `{xp:0, work:0}`에 머문다.
- 얻는 길(새 모듈 `engine/growth.mjs`, 데이터만 불러온다 — 순환 방지):
  - 일: `work`·`construct` 단계에서 실제로 쓴 초를 `growth.work`에 더하고 단위 초(기본 30, 특성 총명 20)마다 xp +1.
  - 거래: `sell`(count > 0)·`buy`(qty > 0) 한 번마다 +1.
  - 사귐: `courtGain` 단계 한 번 +1, 선물(present) 한 번 +1(present 계획 끝에 새 즉시 단계 `xp {amount}`를 넣는다).
  - 교육: 서당 +4와 **학식 +1**(기존 말솜씨 +1에서 바꿈), 도제 +4와 고른 능력 +1(craft·trade 그대로).
  - 시작: 시나리오 인물 정의의 `xp`(플레이어 가주만 `xp: 6`). 시작 화면에서 바로 배분할 수 있다.
- 올리기: 능력 a → a+1 비용 = a xp(3→4는 3, 9→10은 9). 최대 10.
  - 새 행동 `raiseAbility` (`who: isHead, management: true`, 같은 가문 kin 인물 × 8능력 선택지, target `{person, ability}`). 꺼진 이유: "경험치가 n 필요합니다."·"이미 최고입니다." 즉시 실행, 일지 "OO의 손재주가 4가 되었다."
  - AI 가문(`player` 아닌 가문): 새 날(lifeDay 끝)에 가족마다 경험치를 다 쓴다. 고르는 순서: 직무가 건물(`job.place`)이면 손재주, 가주면 셈, 그 밖은 힘. 그 능력이 10이면 가장 낮은 능력(키 순서 먼저). 비용이 모자라면 멈춘다.

### 특성 (`data/kin.mjs` `traits`)
| 키 | 이름 | 효과 |
| --- | --- | --- |
| sturdy | 장골 | 짐 칸 +1 |
| deft | 잰손 | 제작 work 초 × 0.9 (손재주 보정 뒤) |
| swift | 발빠름 | 걷는 속도 × 1.1 |
| shrewd | 셈밝음 | 판매 합계 + floor(합계 × 0.05) (셈 보정 뒤) |
| bright | 총명 | 일 경험치 단위 20초 |

- 인물 필드 `traits: []`(키 배열, 중복 없음, 최대 2). 모든 인물이 갖는다(고용 인물은 빈 배열). 혼처 후보는 특성 없음, 혼례로 들어온 배우자는 `[]`.
- 얻는 때: 출생 — rng `int(s,0,3) === 0`(25%)이면 5종 중 `pick` 하나. 도제 — 고른 능력이 craft면 deft, trade면 shrewd를 rng `int(s,0,1) === 1`(50%)로, 이미 있거나 2개면 rng도 뽑지 않는다.
- 시나리오: 플레이어 가주 `traits: ['sturdy']`(4.6-1에서 넘어온 "가주 짐 1칸" 문제 해소). AI 가주 없음.

### 출생·후보 능력
- 혼처 후보: 8능력 각각 3 + int(−1,1)(뽑는 순서: 이름, 나이, 능력 8, 취향).
- 자녀: 능력마다 clamp(round((어머니+아버지)/4) + 1 + int(−1,1)). 부모 3·3 → 2~4(지금과 같음), 10·10 → 5~7. 키 순서대로 뽑고 그다음 특성.
- `defaultAbilities()`는 8능력 모두 3. 시나리오 인물 능력은 지금 값(가주 말솜씨 4) + 새 4종 3.

### 저장 v11 (`simulation.mjs`)
- `version: 11`, v10 이하는 읽지 않는다.
- 인물: `abilities` 8키 정확히·1~10 정수, `traits` 알려진 키·중복 없음·길이 ≤ 2, `growth` 정확히 `{xp, work}`(xp 0 이상 정수, work 0 이상 유한수 < 30). 혼처 후보 `abilities` 8키.
- `tests/save-v10.test.mjs`는 v11로 이름·내용을 바꾼다.

### 화면 (`family-panel.js`, `succession-panel.js`, `icons.js`)
- 가족 카드: 능력 8개를 2열 4줄 격자(아이콘·이름·값·효과 툴팁). 가주가 조작할 때 각 능력 옆 `+` 버튼(`raiseAbility` 선택지 그대로, 꺼지면 이유 알림). 카드 머리에 "경험치 n" 칩과 특성 칩(이름·효과 툴팁).
- 새 아이콘 4개(힘·체질은 지금 `stamina`를 체질로, 힘은 새로; 눈치·학식·무예 새로). `abilityIcons` 키를 능력 키와 같게 바꾸고 `tests/icons.test.mjs`가 8개 모두 확인.
- `succession-panel.js` `abilityLine`: 8개 다 쓰면 길어서 값 높은 순 4개만("손재주 5 · 셈 4 …").
- 가로·세로 화면 Playwright 스크린샷으로 가족 패널 넘침 확인.

### 테스트·골든
- 새 `tests/stage4-6-growth.test.mjs`: 효과 함수 1·3·10 값, 짐 칸(힘 3·5·7·10, 장골 +1), 일 30초 = xp 1(총명 20초), 거래·사귐·교육 xp, 올리기 비용·최대·꺼진 이유, AI 자동 배분 순서, 체질을 올리면 사망이 늦춰짐, 출생 능력 범위·특성 확률 경로, v11 저장 왕복·잘못된 traits/growth 거부.
- 기존 테스트의 4능력·1~5 가정, `presentGain` 말솜씨 가정, 서당 말솜씨 가정을 새 규칙으로 고친다.
- 골든: 전부 다시 만든다(혼처 후보 rng 뽑기 수가 8로 늘어 rng 흐름이 바뀜, 거래 보정 계수 변경, 가주 짐 2칸). 다시 만든 뒤 `manual` 대본의 "가주 짐 1칸 때문에 넣은 집기 한 줄"이 필요 없으면 뺀다. 차이 종류(rng 흐름·xp 필드·칸 수)를 커밋 메시지에 적는다.

### 정한 선택
- 경험치는 하나의 묶음으로 쌓아 원하는 능력에 쓴다(원작 구조). 능력별 경험치는 두지 않는다.
- 학식·무예는 지금 효과 없음(5·6단계에서 붙임). 말솜씨(혼담·헐뜯기)와 눈치(선물)를 나눴다.
- 체력(몸 상태 `health` 0~100)과 능력 체질(`stamina`)은 다른 것이다. 화면에서 능력은 "체질", 몸 상태는 "체력".

## 4. 4.6-3 상세 (계열, 저장 v11 필드 추가)
원작 구조(계열 4개·계열마다 업종·계열이 가질 수 있는 건물을 정함·도제 = 계열 선택·타고난 계열이면 추가 성장)를 따르고 이름·수치는 새로 정한다. 사용자 결정: 가주 계열 = 도제 계열.

### 계열 4종 (`data/kin.mjs` `callings`)
| 키 | 이름 | 대표 능력 | 도제 특성(50%) | 업종(`buildingTypes[*].calling`) |
| --- | --- | --- | --- | --- |
| artisan | 장인 | craft 손재주 | deft 잰손 | paperShop 한지 공방, clothShop 베 짜는 집 |
| victualer | 숙수 | trade 셈 | shrewd 셈밝음 | brewery 술도가 |
| scholar | 선비 | letters 학식 | 없음 | 없음(5단계 후보: 서당·약방) |
| rogue | 무뢰 | martial 무예 | 없음 | 없음(6단계 범죄와 함께) |

- `callingKeys = Object.keys(callings)`. **열린 계열** `openCallings()` = 업종이 하나 이상 있는 계열(키 순서) → 지금 `['artisan','victualer']`.
- `buildingTypes`의 운영 유형에 `calling` 필드를 더한다(home·market·countryMarket·lot에는 없음). `callingOfType(type)` 도우미.
- `traitRules.apprentice`({craft:'deft', trade:'shrewd'})는 `callings[*].trait`로 옮기고 지운다. `kin.educate.apprentice.choices`도 지운다(열린 계열이 선택지).

### 인물·가문 필드
- `p.kin.trade` → **`p.kin.calling`**(도제로 배운 계열 키 또는 null)로 이름을 바꾼다. 새 필드 **`p.kin.natural`**(타고난 계열 키 또는 null).
- 가문 필드 **`fam.calling`**(계열 키, 항상 값 있음). 제한 판정은 이것만 본다. 시나리오 `families[*].calling`에서 시작: player·rival `artisan`, choe `victualer`. 시나리오 가주의 `kin.calling`도 가문 계열과 같게 적는다(master·rival `artisan`, choe `victualer`). 시나리오 정의에 `calling`이 없는 가문은 `artisan`(stress·family는 hanji 복제라 그대로).
- 타고난 계열: **출생 때 rng 없이** 정한다. 아이 능력을 다 뽑은 뒤 4계열 대표 능력(craft·trade·letters·martial) 중 **혼자 가장 높은** 능력의 계열, 동점이면 null. 혼인 배우자·먼 친척·시나리오 인물은 null. rng 흐름이 바뀌지 않아 골든은 그대로여야 한다.

### 규칙
- 가문 계열 업종만 **매입·신축·증축**한다. 계열 밖 건물은 갖고 있으면 그대로 운영(생산·위임·판매)하고 팔 수도 있다.
  - `buyBuilding`: 운영 유형 건물이 가문 계열 밖이면 선택지는 보이되 꺼짐, detail "숙수 계열 건물입니다. 가문 계열(장인)만 살 수 있습니다." exec도 같은 이유로 거부. 빈터(운영 없음)는 계열 상관없이 산다.
  - `commission` 신축: 빈터 목록은 지금처럼 3종 모두 보이고, 계열 밖은 꺼짐(같은 꼴 문구). 증축: 계열 밖이면 꺼짐 "계열 밖 건물은 증축할 수 없습니다." exec 거부.
  - AI `ruleBuy`(`engine/ai.mjs`): 가문 계열 밖 건물은 건너뛴다.
- 도제(`educate` kind `apprentice`): 선택지 = 열린 계열마다 하나, target `{child, kind:'apprentice', choice: 계열 키}`. 효과: 대표 능력 +1, 타고난 계열과 같으면 **+1 더**(최대 10), 경험치 +4(그대로), 계열 특성 50%(지금 규칙 그대로: 이미 있거나 2개면 rng 안 뽑음). `kin.calling = choice`. 라벨 "OO 도제 · 장인", detail "손재주 +1 · 경험치 4"(타고난 계열이면 "손재주 +2 (타고난 계열) · 경험치 4"). 운영 건물이 있어야 한다는 조건은 그대로. 일지 "OO이 장인 도제로 들어 손재주가 늘었다."
- AI 도제 선택(`engine/ai.mjs`): 가문 계열(열린 계열이면) → 아니면 타고난 계열(열린 계열이면) → 아니면 열린 계열 첫째.
- 승계(`engine/kin.mjs` `promote`): 새 가주의 `kin.calling`이 null이 아니고 `fam.calling`과 다르면 `fam.calling = 새 가주 계열`, 일지 "윤 가문의 가업이 숙수로 바뀌었다." null이면(배우자·먼 친척·도제 안 배운 사람) 가문 계열을 그대로 잇는다(가업 계승). 계열 밖이 된 건물은 위 규칙대로 유지.

### 저장 v11 (`simulation.mjs`)
- `version`은 11 그대로. kin 필드 목록 `trade` → `calling`, `natural` 추가: 둘 다 null 또는 `callingKeys` 원소(`calling`은 열린 계열만). 가문 `calling` 필수, `callingKeys` 원소.
- 4.6-2 때 만든 v11 저장(kin.trade 있음)은 읽지 않는다(이전 저장 호환 버림 결정 그대로).

### 화면
- `family-panel.js`: 가족 카드 칩 "도제 손재주" → **"장인"**(계열 이름, 아이콘 `make`). 타고난 계열이 있고 도제 전이면 칩 "타고남 장인"(툴팁 "이 계열로 도제를 들이면 능력이 하나 더 오릅니다"). 패널 머리에 가문 계열 "가업: 장인 · 한지 공방·베 짜는 집".
- `familyView`: 멤버 `trade` → `calling`, `natural` 추가, 반환에 `calling`(가문 계열) 추가.
- 건물 시트·행동 바는 선택지 detail(꺼진 이유)을 그대로 보여 주므로 따로 고치지 않는다.

### 테스트·골든
- 새 `tests/stage4-6-calling.test.mjs`: 열린 계열 목록, 업종 배정, 계열 밖 매입·신축·증축 꺼짐·exec 거부, 계열 밖 건물 계속 생산, 빈터 매입은 허용, 도제 선택지 2개·효과(대표 능력·타고난 +1 더·특성), 타고난 계열 판정(혼자 최고·동점 null), AI 도제 선택 순서, AI 매입이 계열 밖을 건너뜀(choe가 weaver를 안 삼, rival은 삼), 승계 때 가문 계열 바뀜·null이면 유지, v11 저장 왕복·잘못된 calling/natural/fam.calling 거부.
- 기존 테스트: `trade: null` → `calling: null, natural: null`, `choice:'craft'|'trade'` → `'artisan'|'victualer'`, `kin.trade` 단언 고침. 술도가를 짓는 테스트(`stage1-build`·`stage1-balance`·`support/operating.mjs` `running('brewery')`·`data/scenario-built.mjs` prepare)는 가주가 장인이라 신축이 꺼진다 → 시험 전에 `s.families.player.calling = 'victualer'`로 바꾸거나 `startWorks`로 직접 짓는다. 둘 다 짓는 경우(`running('brewery')` 뒤 `running('clothShop')`, `built`)는 직접 짓기/매입 전 계열 바꾸기로 맞춘다. 규칙 우회는 테스트·측정 준비에만 쓴다.
- 골든: rng 흐름·대본이 바뀌지 않으므로 **그대로여야 한다**. 바뀌면 원인을 찾아 고친다(재생성하지 않는다).

### 정한 선택
- "운영 가능"은 **얻기(매입·신축)와 증축**만 막는 것으로 해석했다. 승계로 계열이 바뀌어도 가진 건물을 빼앗거나 멈추지 않는다(원작에서 계열 밖 건물 처리 방식은 **확실하지 않음**).
- 가문 계열은 가문 필드로 둔다(후계 선택 화면 승계에는 죽은 가주 객체가 없어서). 도제를 안 배운 새 가주는 가업을 잇는다.
- 타고난 계열은 rng를 쓰지 않고 출생 능력에서 정한다(골든 보존, 부모 능력이 이어짐).
- 선비·무뢰는 이름·대표 능력만 두고 업종이 없어 도제로 고를 수 없다(5·6단계에서 업종을 붙임).

## 5. 4.6-4 상세 (건물 3등급·등급별 생산품, 저장 v11 필드 추가)
원작 구조(대부분 3등급·차액을 내고 한 등급씩 증축·공사 시간·등급마다 새 생산품)를 따르고 이름·수치는 새로 정한다.

### 생산품 (`data/items.mjs`, `data/recipes.mjs`)
한 건물의 생산품은 **모두 같은 재료**(그 건물의 `buy.item`)를 쓰고 **같은 거래 시장**(`places[id].trade`)에서 판다. 재료 매입·인수·운반 규칙은 바뀌지 않는다.

| 건물 | 규모 | 생산법 키 | 생산품(물품 키·이름·단위) | 재료 → 산출 | 초 | 작업 문구(`action`) |
| --- | --- | --- | --- | --- | --- | --- |
| paperShop | 1 | hanji | paper 한지 장 | 닥 1 → 4 | 9 | (그대로) |
| | 2 | jangji | thickPaper 장지 장 | 닥 2 → 3 | 24 | 두꺼운 장지를 뜨는 중 |
| | 3 | neunghwa | patternPaper 능화지 장 | 닥 3 → 2 | 40 | 능화판으로 무늬를 박는 중 |
| clothShop | 1 | weave | cloth 무명 필 | 목화 1 → 1 | 60 | (그대로) |
| | 2 | fineWeave | fineCloth 세목 필 | 목화 2 → 1 | 90 | 가는 실로 세목을 짜는 중 |
| | 3 | dyeWeave | dyedCloth 색무명 필 | 목화 3 → 1 | 120 | 쪽물 들인 실로 무명을 짜는 중 |
| brewery | 1 | brew | liquor 탁주 동이 | 쌀 1 → 2 | 45 | (그대로) |
| | 2 | clearBrew | clearWine 약주 병 | 쌀 2 → 2 | 60 | 술독 위 맑은 약주를 거르는 중 |
| | 3 | distill | soju 소주 병 | 쌀 3 → 1 | 90 | 소줏고리로 소주를 내리는 중 |

- 생산법 `name`: 장지 뜨기·능화지 뜨기·세목 짜기·색무명 짜기·약주 거르기·소주 내리기.
- 아이콘(`icons.js` `itemIcons`): thickPaper·patternPaper → `paper`, fineCloth·dyedCloth → `cloth`, clearWine·soju → `liquor`(새 그림 없음).

### 시세 (`data/markets.mjs`) — 새 물품은 입고(restockDaily) 없음
| 물품 | 종로 market {base, perUnits, min, max, need} | 양주 yangju {base, perUnits, min, max, need} |
| --- | --- | --- |
| thickPaper | 16, 3, 5, 16, 2 | 18, 2, 6, 18, 1 |
| patternPaper | 26, 2, 8, 26, 1 | 28, 2, 9, 28, 1 |
| fineCloth | 14, 2, 6, 14, 1 | 16, 2, 7, 16, 1 |
| dyedCloth | 22, 2, 9, 22, 1 | 24, 2, 10, 24, 1 |
| clearWine | 10, 3, 4, 10, 2 | 8, 3, 3, 8, 4 |
| soju | 18, 2, 7, 18, 1 | 16, 2, 6, 16, 2 |

spread는 모두 1. 시장마다 물품 수요가 따로라 같은 건물이 생산품을 바꿔 가며 팔면 수요를 더 쓴다(증축의 이득). 새 물품은 손 장사(두 고을 차익)에도 쓰인다.

### 건물 데이터 (`data/buildings.mjs`)
운영 유형의 `operation`을 다음 모양으로 바꾼다.
```js
operation:{
  buy:{item:'bark', lot:3, restockBelow:1},
  carry:{paper:4, thickPaper:3, patternPaper:2, bark:3},
  products:{
    hanji:{level:1, sell:{item:'paper', role:'stall', batch:4}},
    jangji:{level:2, sell:{item:'thickPaper', role:'stall', batch:3}, words:{optionCraft:'장지 뜨기', doneCrafted:'장지 완성'}},
    neunghwa:{level:3, sell:{item:'patternPaper', role:'stall', batch:2}, words:{optionCraft:'능화지 뜨기', doneCrafted:'능화지 완성'}}
  }
}
```
- products 키 = 생산법 키, 순서 = 규모 순서. 규모 1 생산품은 `words`가 없다(유형 words 그대로).
- clothShop carry `{cloth:3, fineCloth:2, dyedCloth:2, cotton:4}`, batch 세목 2·색무명 1, words 세목 짜기/세목 한 필 완성·색무명 짜기/색무명 한 필 완성.
- brewery carry `{liquor:6, clearWine:4, soju:3, rice:3}`, batch 약주 4·소주 3, words 약주 거르기/약주 완성·소주 내리기/소주 완성.
- `levels`에 3등급을 더한다: `{staff:{crafter:3, hauler:1}, cost, labor:150}`, cost paperShop 80·clothShop 90·brewery 70. 2등급은 그대로(40·45·35, 90초). 차액 = 그 등급 cost(지금 구조 그대로).
- **유형 words의 생산품 이름을 변수로 바꾼다**: 생산품을 말하는 문구의 물품 이름 → `{out}`, 단위 → `{unit}`(조사는 `{out|을/를}`, `{unit|을/를}`). 규모 1 생산품으로 채우면 **지금 문장과 한 글자도 다르지 않아야 한다**(골든 보존). 재료(닥·목화·쌀) 문구는 그대로 둔다.
  - 예: `toPickup:'공방으로 {out|을/를} 받으러 가는 중'`, `noteCrafted:'{name|이/가} {out} {made}{unit|을/를} 공방 선반에 올렸다.'`, `noteSold:'종로 시전에서 {out} {qty}{unit|을/를} 팔아 곡식 {total}말을 받았다.'`.

### 건물 상태: 생산품 선택 (`engine/buildings.mjs`)
- `s.buildings[id]`에 필드 **`product`**: 운영 유형이면 그 유형 products 키(그 키의 level ≤ b.level), 아니면 `null`. 키 순서 `{type, level, invested, works, product}`.
- `freshBuildings`: 운영 유형이면 규모 1 생산품 키, 아니면 null. `finishWorks`: 신축이면 새 유형의 규모 1 생산품(운영 없으면 null), 증축이면 그대로 두고 기록 끝에 새로 열린 생산품을 적는다: "…증축을 마쳤다(규모 2). 이제 장지도 만들 수 있다."
- 새 도우미(여기 한 곳에 두고 `actions`·`manager`·`pack`·`ai`·`simulation`·`building-panel`이 같이 쓴다. `pack.mjs`의 자체 `operationOf`는 지운다):
  - `operationOf(s, id)` → 고른 생산품으로 편 운영 `{recipe: b.product, buy, sell, carry}`(유형·생산품마다 한 번 만들어 재사용). 운영 없으면 null. 지금 소비자(`op.recipe`·`op.buy`·`op.sell`·`op.carry`)는 그대로 돈다.
  - `productsOf(type)` → `[[키, def], …]`(규모 순서), `baseProduct(type)` → 규모 1 키 또는 null.
  - `outputsOf(s, id)` → 이 건물 유형 생산품의 물품 키 목록, **지금 생산품 먼저**.
  - `wordsOf(s, id, key, vars = {}, item = 지금 생산품 물품)` → `fillText({...유형 words, ...생산품 words}[key], {out: items[item].name, unit: items[item].unit, ...vars})`. `actions.mjs`·`manager.mjs`의 `words`, `simulation.mjs`의 `.words.mandateManual`이 이것을 쓴다.
- 검증(`validBuilding`): 다섯 키 정확히, `product`는 위 규칙(운영 유형이 아니면 null, 공사 중인 빈터도 null).

### 규칙
- **생산품 바꾸기** 새 행동 `setProduct` (`who: isHead`, `management: true`, 시트 전용 — `action-bar.js` `sheetOnly`에 넣음).
  - 선택지: 가문 소유·운영 유형이고 products가 2개 이상인 건물마다, 그 유형 생산품마다 하나. target `{place, product}`, label "한지 공방 · 장지", detail 열려 있으면 "장지 3장 · 닥 2묶음 · 작업 24초", 꺼진 이유 "규모 2에서 만들 수 있습니다." · "지금 만드는 생산품입니다." 가주 위치·공사 여부와 무관.
  - exec: `b.product = product`, 일지 "한지 공방에서 이제 장지를 만든다."(장소 이름), 메시지 같은 문장. 하던 계획은 끊지 않는다(계획 단계에 이미 물품·수량이 들어 있어 옛 생산품으로 끝난다).
  - 계열 밖 건물도 열린 생산품끼리는 바꿀 수 있다(운영으로 봄).
- **옛 생산품 재고가 남지 않게** 운반·판매를 생산품 목록 전체로 넓힌다(바꾼 뒤 선반·매대·짐꾼 짐에 남은 옛 물건도 위임이 판다).
  - `haul`: plan args `{item}`(없으면 고른다: 짐꾼이 진 생산품 → 선반에 지금 생산품이 있으면 그것 → 선반에 있는 다른 생산품(outputsOf 순서) → 지금 생산품). 문구는 그 물품으로 채운다(`wordsOf(..., item)`). `deliverSteps`·`waitFor`·move 모두 그 item.
  - `haul`·`haulBark` 꺼짐 판정의 "생산품을 지고 있음"은 생산품 목록 중 하나라도.
  - `stallSell`: 매대에 있는 생산품마다 sell 단계 하나(지금 생산품 먼저, 계획을 만들 때 매대 수량 > 0인 것만, 하나도 없으면 지금 생산품 하나). batch는 각 생산품의 batch, 플레이어 판매 기록은 그 물품으로 채운 `noteSold`.
  - 위임(`runMandate`): 짐꾼이 진 생산품이 있으면 haul, `stallAt` = 매대 생산품 합, "기다림 끊기"(`waitingForPaper`)는 선반에 생산품이 하나도 없을 때, 선반 운반은 노선이 싣지 않는 생산품 중 선반에 있는 첫 물품으로 `haul {item}`.
  - 재료 보충 기준: `shelf ≤ max(buy.restockBelow, need − 1)`(need = 지금 생산법 재료 수). 규모 1 생산품은 need 1이라 지금과 같다. `canBuy`·`workshopStatus`의 `statusNoBudget`·`statusNoSupply` 판정이 같은 기준을 쓴다.
  - `pack.mjs` `sources`의 매대(stall) 출처: 그 건물 생산품 목록 전체.
- **증축** (`commissions`): detail에 새 생산품을 덧붙인다 "규모 1 → 2 · 곡식 40말 · 공사 90초 · 새 생산품 장지". 계열 밖 증축 꺼짐 규칙 그대로. 3등급 공사는 2등급과 같은 공사(목수·직접 공사) 경로.
- **AI**: 증축하지 않는다(7단계 균형). AI 건물의 생산품은 규모 1 그대로. 플레이어가 판 2·3등급 건물을 AI가 사면 생산품도 그대로 쓴다.

### 저장 v11 (`simulation.mjs`)
- `version` 11 그대로. 건물 `product` 필드 검증(위). 4.6-3 때 만든 v11 저장(product 없음)은 읽지 않는다. 가문 `premiums`는 새 물품까지 시장 물품 전부(지금 규칙 그대로 따라감).

### 화면
- `building-panel.js` 건물 시트: 운영 건물이면 생산과 위임 줄 위에 **생산품 줄**(`bs-products`, role group "생산품"). 유형 생산품마다 칩 버튼(물품 아이콘 + 이름), 지금 생산품 `aria-pressed=true`, 잠긴 것은 꺼짐 + 툴팁 "규모 3에서 만들 수 있습니다". 누르면 가주에게 `setProduct {place, product}`. 생산품이 하나뿐인 유형은 줄을 숨긴다.
- 시트의 `op`는 `operationOf(game, id)`로 읽는다(생산 버튼 숫자·운송 라벨이 고른 생산품을 따른다). 규모 표시 `b.level/3`은 levels 길이 그대로.
- 시장 시트 물품 격자가 6 → 12개로 는다. 세로·가로 화면 Playwright 스크린샷으로 넘침 확인.
- 3D 모델은 규모를 쓰지 않으므로 그대로.

### 테스트·골든
- 새 `tests/stage4-6-grade.test.mjs`: 세 유형 levels 3개·3등급 cost/staff, products 규모 순서·같은 재료·시세 행 있음, 1→2→3 증축(차액·공사 초·기록 문구에 새 생산품), 규모 3 이후 증축 선택지 없음, `setProduct` 선택지(잠김·지금 것 꺼짐 이유)·exec·일지, 바꾼 뒤 생산이 새 물품을 만들고 재료를 need만큼 씀, 위임이 옛 생산품(선반·매대)을 팔고 새 생산품도 만든다, 재료 보충 기준(need 3이면 선반 2에서 매입), `wordsOf` 규모 1 문구가 바꾸기 전 문장과 같음(유형마다 몇 키 문자열 비교), v11 저장 왕복·잘못된 product(없는 키·규모 넘은 키·비운영 유형에 값) 거부.
- 기존 테스트의 건물 객체 deepEqual에 `product`를 더한다. `tests/stage1-data.test.mjs`·`stage1-engine`의 operation 모양 가정을 새 모양으로 고친다. `bench/unattended.mjs` 총량 검사는 생산법별이 아니라 **재료 물품별**(같은 재료 생산법들의 산출 합)로 바꾼다.
- 골든: AI가 증축하지 않고 rng·대본·문구가 그대로라 **그대로여야 한다**. 바뀌면 원인을 찾아 고친다(재생성하지 않는다).

### 정한 선택
- 한 건물은 한 번에 생산품 하나(건물 필드 `product`). 장인마다 다른 것을 만들게 하지 않는다. 바꾸기는 위치 제한 없는 관리 행동.
- 생산품마다 재료를 달리하지 않는다(재료 매입·인수·운반·노선 규칙을 그대로 쓰려고). 상위 생산품은 재료를 더 먹고 시간이 더 들지만 값이 높고 **수요가 따로**라서 바꿔 가며 팔면 이득이다.
- 원작의 등급별 생산품이 다른 재료를 요구하는지는 **확실하지 않음**. 다른 재료가 필요하면 R2·R3(판매 칸·수레) 뒤에 다시 본다.
- AI 증축은 7단계 균형으로 미룬다.

## 6. 4.6-5 상세 (건물 판매 칸·손님 직판, 저장 v11 필드 추가)
원작 구조(건물 저장 칸과 별도인 판매 칸·지나가는 손님이 바로 사 감·찾는 물건이 없으면 불만)를 따르고 이름·수치는 새로 정한다.

### 데이터 (`data/counter.mjs` 새 파일, `data/buildings.mjs`)
```js
export const counter = {cap: 6, visits: 1.5, refill: 0.5, seconds: 3, miss: 1};
```
- `cap`: 판매 칸 한도 = cap × 건물 규모(물품 합계, 규모 1·2·3 → 6·12·18). 한도는 **채울 때(계획을 만들 때)만** 본다. 장부는 한도를 모른다.
- `visits`: 고을 인구 100명당 건물 하나에 하루 손님 수(한성 600 → 9명, 양주 300 → 4.5명). 하루 = 360초(시장 수요와 같은 `DAY`).
- `refill`: 위임 장인이 판매 칸 합계 ≤ floor(한도 × refill)이면 채운다.
- `seconds`: 채우기 작업 초. `miss`: 헛걸음 한 번에 깎이는 이웃 호감.
- 운영 유형 셋의 `storage`에 `'counter'`를 더한다: `['shelf','reserved','counter']`. 장부 주소 `가문:건물id:counter:물품`.

### 건물 상태 (`engine/buildings.mjs`)
- `s.buildings[id]`에 여섯째 필드 **`counter`**: 운영 유형이면 `{open, day, served, missed}`, 아니면 `null`. 키 순서 `{type, level, invested, works, product, counter}`.
  - open: 손님을 받는가(기본 false). day: served·missed를 센 날(`clock(s).day`). served·missed: 그날 산 손님·헛걸음 손님 수.
- `newCounter() = {open: false, day: 1, served: 0, missed: 0}`. `freshBuildings`: 운영 유형이면 newCounter(), 아니면 null. `finishWorks`: 신축이면 새 유형 기준으로 같은 규칙, 증축이면 그대로.
- 검증(`validBuilding`): 여섯 키 정확히. counter는 운영 유형이면 네 키 정확히·open boolean·day 1 이상 정수·served/missed 0 이상 정수, 아니면 null.

### 손님 (`engine/counter.mjs` 새 모듈, simulation `tick`에서 `marketTurn` 바로 뒤 `counterTurn(s, oldTime)`)
- 대상: counter.open이고 주인(`s.properties[id].owner`)이 있는 운영 건물. 공사 중이어도 받는다.
- 하루 손님 V = 그 건물 고을(`places[id].town`) 인구 × visits / 100. 손님 번호 k = floor(time × V / 360). 단계에서 floor(old) < k ≤ floor(new)인 k마다 손님 한 명(난수 안 씀).
- 손님이 찾는 물품: 이 유형 생산품 중 level ≤ 건물 규모인 것을 거래 시장(`places[id].trade`)의 need만큼 되풀이한 목록(생산품 순서, need 0은 뺌)에서 `list[k % 길이]`. 예) 규모 3 한지 공방(종로): 한지 6·장지 2·능화지 1 → 9개 목록. (유형·규모·시장마다 한 번 만들어 재사용.)
- 먼저 counter.day ≠ 오늘이면 `day = 오늘, served = missed = 0`.
- 판매 칸에 그 물품이 있으면: 1개를 **소비**(`ledger.consume`, 시장 재고로 가지 않음 → 시세 안 내려감). 값 = 거래 시장 `ask`(시전이 파는 값 = bid + spread, 지금 시장 재고 기준), 그 고을 평판 보정(sell 단계와 같은 식: total + trunc(total × 평판 / 1000), 0 미만 없음). 셈 능력·특성·premiums는 쓰지 않는다(파는 사람이 없음). 대금 → 주인 가문 purse, `mandates[id].income += 값`, served++. 플레이어 가문(ai 아님)이면 `s.counters.sold += 1`. 일지·경험치 없음.
- 없으면 **헛걸음**: missed++, 그 고을 이웃(`neighborsOfTown(town)`)의 `[k % 이웃 수]`가 주인 가문 호감 −miss(`addOpinion`). 플레이어 가문이고 그날 missed가 1이 된 순간에만 일지 "한지 공방에 장지를 찾는 손님이 빈손으로 돌아갔다."(장소 이름·물품 이름·조사). AI는 일지 없음.

### 행동 (`engine/actions.mjs`)
- **`setCounter`** (`who: isHead`, `management: true`, 시트 전용 — `sheetOnly`에 넣음): 가문 소유 운영 건물마다 선택지 하나, target `{place, open: !지금}`. label "한지 공방 판매 칸 열기/닫기", detail(열기) "지나가는 손님이 판매 칸 물건을 시전 값으로 사 갑니다. 찾는 물건이 없으면 이웃이 불평합니다.", (닫기) "손님을 받지 않습니다. 판매 칸 물건은 그대로 둡니다." 늘 켜짐(가주 위치·공사 무관). exec: 같은 값이면 실패 "이미 열려 있습니다./이미 닫혀 있습니다.", 아니면 `setCounterOpen(s, id, open)`(counter.mjs, AI도 이것을 씀), 일지 "한지 공방 판매 칸을 열었다./닫았다." 메시지 같은 문장.
- **`stock`** 판매 칸 채우기 (`who: isCrafter`, 시트 전용): 선택지 label "판매 칸 채우기", detail "선반의 {물품 n단위, …}을 판매 칸으로 · 작업 3초"(채울 양), 꺼진 이유 "선반에 생산품이 없습니다."·"판매 칸이 찼습니다."(+ interruptible 아니면 꺼짐). 닫혀 있어도 채울 수 있다.
  - 채울 양(계획 만들 때): 남은 자리 = cap × 규모 − 판매 칸 생산품 합. `outputsOf` 순서(지금 생산품 먼저)로 n = min(선반 수량, 남은 자리)씩.
  - 계획 `makePlan('stock', …)`: walk to shop(tag `toCraft`) → work `seconds`(tag `stock`, label "판매 칸에 물건을 늘어놓는 중") → 물품마다 move shelf→counter `{max: n}` → (플레이어만) note "{name|이/가} 판매 칸에 한지 4장을 늘어놓았다."(여러 물품이면 ", "로 이음). done "판매 칸 채움".
- **집기**(`engine/pack.mjs` `sources`): 자기 운영 건물 안에서는 선반 다음에 판매 칸 생산품도 출처(holder `'counter'`). `HOLDER.counter = '판매 칸'`. 내려놓기는 그대로 선반.

### 위임 (`engine/manager.mjs` `runMandate`)
- 놀고 있는(계획 없음·체불 없음) 장인마다, **counter.open이고 다른 장인이 `stock` 계획 중이 아니고 판매 칸 생산품 합 ≤ floor(한도 × refill)이고 선반 생산품이 있으면** 먼저 `stock`. 그 장인은 이번에 생산하지 않는다. 아니면 지금처럼 `produce`.
- 짐꾼·노선 규칙은 그대로(선반에 남은 것은 짐꾼이 시전으로 나른다).
- 판매 칸 대금은 `income`에만 더한다(`sales`·`lastSale`은 짐꾼 매대 판매 기록 그대로).

### AI (`engine/ai.mjs` `standing`)
- 위임을 켜는 자리에서 그 건물 counter가 닫혀 있으면 `setCounterOpen(s, id, true)`(일지 없음). 그래서 AI 건물도 손님을 받고, 비면 이웃 호감을 잃는다.

### 저장 v11 (`simulation.mjs`)
- `version` 11 그대로. 건물 `counter` 검증(위). 4.6-4 때 만든 v11 저장(counter 없음)은 읽지 않는다. 장부 검증은 storage에 counter가 더해져 그대로 돈다.

### 화면 (`building-panel.js`)
- 운영 건물 시트의 생산·위임 줄 아래 **판매 칸 줄**(`bs-counter`, role group "판매 칸"): 열기/닫기 버튼(아이콘 `sell`, `aria-pressed` = open, 가주 `setCounter`), 채우기 버튼(아이콘 `load`, 숫자 = 채울 양, 장인 `stock` — 생산 버튼처럼 지시 가능한 장인을 고른다), 상태 글 "판매 칸 n/한도 · 오늘 손님 served · 헛걸음 missed"(닫혀 있으면 "판매 칸 닫힘 · n/한도").
- 재고 줄: `keeperNames.counter = '판매 칸'`. 판매 칸 칸에도 집기 버튼(선택 인물이 이 건물 안 거래 인물일 때, holder counter 선택지).
- 3D 손님 연출은 하지 않는다(장식 주민 그대로).
- 가로·세로 Playwright 스크린샷으로 시트 넘침 확인.

### 테스트·골든
- 새 `tests/stage4-6-counter.test.mjs`: 운영 유형 storage에 counter·본가는 없음(장부가 본가 counter 주소 거부), fresh counter 모양, `setCounter` 선택지·exec·일지·이미 같은 값 실패, `stock` 양(한도 6×규모·지금 생산품 먼저)·꺼진 이유, 손님 수(한성 건물 360초에 9명·양주 4~5명), 산 손님 값 = ask + 평판 보정·시장 재고 그대로·purse·income·served·sold, 헛걸음 호감 −1·이웃 돌림·플레이어 일지 하루 한 번·AI 일지 없음, 날 바뀌면 served/missed 0, 규모 3 찾는 물품 목록(한지 6·장지 2·능화지 1), 닫힌 판매 칸·주인 없는 건물은 손님 없음, 위임 장인 채우기(열림·반 이하에서만, 둘이 동시에 안 함), AI가 판매 칸을 연다, 집기 출처에 판매 칸, v11 왕복·잘못된 counter 거부(키 빠짐·open 문자열·본가에 객체).
- 기존 테스트의 건물 객체 deepEqual·키 목록에 `counter`를 더한다. `bench/unattended.mjs` 총량 검사는 손님 소비를 생산품 소비로 센다.
- 골든: AI가 판매 칸을 열어 AI 장인 일·판매·이웃 호감·지갑이 바뀐다 → 재생성하고 차이 종류(AI 판매 칸 채우기·손님 대금·헛걸음 호감)를 커밋 메시지에 적는다. 플레이어 판매 칸은 닫혀 시작하므로 플레이어 행동 줄은 그대로여야 한다.

### 정한 선택
- 손님 수요는 시장 수요와 **따로**(시장 수요에서 빼지 않는다). 판매 칸 판매는 시장 재고를 늘리지 않아 시세를 떨어뜨리지 않고 값도 시전 파는 값(ask)이다. 대신 손님 수가 적고 찾는 물건이 없으면 평판을 잃는다.
- 판매 칸은 건물마다 열고 닫는다(플레이어 기본 닫힘). 닫으면 불만도 없다.
- 손님·찾는 물품은 시각만으로 정한다(난수 흐름 그대로).
- 건물 매각 때 남은 선반·판매 칸 재고는 옛 주인 장부에 남는다(지금 선반 규칙 그대로, 정리는 미정).

## 7. 4.6-6 상세 (수레: 건물 소속·종류·칸 모델, 저장 v11 필드 추가)
원작 구조(수레는 건물 소속·건물마다 기본 1대 무료·최대 3대·종류별 값/속도/칸 수 1~3/칸당 20~40·유지비 없음)를 따르고 이름·수치는 새로 정한다. 노선(`s.routes`) 하나 = 수레 하나는 그대로 두고, 수레에 **소속 건물(`base`)과 종류(`kind`)**를 붙인다.

### 데이터 (`data/vehicles.mjs` 다시 씀)
```js
export const carts = {
  handcart: {name:'손수레', price:20,  slots:1, stack:20, pace:{empty:2.3, loaded:1.8}},
  barrow:   {name:'짐수레', price:40,  slots:2, stack:20, pace:{empty:2.1, loaded:1.5}},
  oxcart:   {name:'소달구지', price:60, slots:2, stack:40, pace:{empty:1.6, loaded:1.2}},
  horsecart:{name:'말수레', price:100, slots:3, stack:30, pace:{empty:2.5, loaded:1.9}}
};
export const cartRules = {free:'handcart', max:3, refund:0.5};
export const capacityOf = kind => carts[kind].slots * carts[kind].stack;   // 한 물품만 실을 때 최대
```
- `vehicles.cart`(옛 단일 수레)와 `buyAt`은 지운다. 쓰던 곳(`engine/trade.mjs`·`engine/ai.mjs`·`engine/steps.mjs` 걷기 속도·`route-panel.js`·`building-panel.js`·`screen.mjs` 직판 비교)은 모두 종류 데이터로 바꾼다. `screen.mjs` 직판·운송 비교의 "수레 용량"은 그 건물 첫 수레 종류의 `capacityOf`.

### 수레 상태 (`engine/trade.mjs`)
- 노선 키 `['family','base','kind','driver','from','to','item','qty','back','budget','enabled','income','spent','wages','forgone','trips','lastTrip']`. `newRoute(family, base, kind)`.
- **소속 건물(base)**: 저장 칸 `shelf`가 있는 건물(본가·운영 건물 셋, 빈터·시장 아님). `isCartBase(s, id)` 도우미. `family` = 만들 때 base 주인(건물 매각 경로가 없어 주인이 바뀌지 않는다).
- **무료 지급** `grantCarts(s)`: 주인 있는 base 중 수레가 0대인 건물마다 `cartRules.free` 수레 하나를 만든다(키 `route-N`, `counters.routes++`, 일지 없음). `fresh` 끝과 `tick`의 `runRoutes` 직전에 부른다(시작 소유·매입 `transfer`·빈터 신축 완료를 모두 덮음, 난수 없음). hanji 시작: route-0 본가·route-1 한지 공방(플레이어)·route-2 경쟁 지물전(rival)·route-3 최가 술도가(choe) — `Object.keys(s.buildings)` 순서.
- 수레는 지우지 않는다(키가 route-0..N-1 연속이라는 검증 그대로).

### 칸 모델
- 수레 짐 = 수레꾼 짐 칸(`carryAddress`) 그대로. 칸 규칙은 인물 짐과 같다: 칸마다 한 물품, 칸당 `stack`개, 같은 물품은 여러 칸을 쓸 수 있다. 쓴 칸 = Σ ceil(수량 / stack).
- `engine/pack.mjs`: `room(s, p, item)`이 수레꾼(`p.job?.as === 'carter'`)이면 그 수레 종류의 `{slots, stack}`으로 계산한다(아니면 지금처럼 `slotsOf(p)`·`pack.stack`). `cartSpec(s, p)` 도우미로 둔다. 가족 수레꾼이 손 거래를 하면 수레 칸을 쓴다.
- `load` 단계: n = min(qty, 선반, `room(s, p, item)`). 노선 `qty`는 1..`capacityOf(kind)`. 시장 끝 `buy`는 지금처럼 qty(빈 수레에서 시작하므로 용량 안).
- 걷기 속도(`engine/steps.mjs`): 수레꾼이면 `carts[s.routes[p.job.route].kind].pace[loaded ? 'loaded' : 'empty']`.

### 행동·명령
- **`buyCart`**(옛 행동을 바꿈) `who: isHead`, `management: true`, **시트 전용**(`sheetOnly`). 선택지: 가문 소유 base × 종류 4개, target `{place, kind}`. label "본가 · 짐수레 들이기", detail "곡식 40말 · 2칸 × 20 · 빈 수레 2.1 · 실으면 1.5". 꺼진 이유 "수레는 건물마다 3대까지입니다."·"곡식이 모자랍니다." 가주 위치 무관. exec: purse −= price, 새 노선(base·kind), 일지·메시지 "본가에 짐수레를 들였다. 곡식 40말."
- **수레 바꾸기** `changeRoute(s, id, 'kind', {kind})`: 수레꾼이 없어야 한다("수레꾼을 먼저 내리세요."), 같은 종류면 실패. 값 = 새 값 − floor(옛 값 × refund). 양수면 지갑에서 내고(모자라면 "곡식이 모자랍니다."), 음수면 받는다. 노선 qty가 새 용량보다 크면 새 용량으로 줄인다. 메시지 "손수레를 말수레로 바꿨습니다. 곡식 90말." 수레를 없애는 명령은 두지 않는다.
- 노선 끝 규칙·수레꾼(`setDriver`)·운영비·켜기/끄기·한 번 보내기·`tradeRun`·`trip`은 그대로. `setGoods` 수량 한도만 `capacityOf(r.kind)`. 수레꾼은 짐꾼과 겸하지 않는다(직무 하나).
- 위임 짐꾼과의 관계(`runMandate`의 `cartTakes`)는 그대로: 켜진 노선이 이 건물 선반에서 싣는 생산품은 짐꾼이 나르지 않는다.

### AI (`engine/ai.mjs`)
- 규칙 3 `ruleCart`(수레 마련 goal)를 지운다(무료 수레가 있음). `rules = [ruleDismiss, ruleHire, ruleGoods, ruleBuy]`, 규칙 번호(trace)는 1·2·3·4로 당긴다.
- `ruleHire` 노선 부분: 가문 노선 중 **수레꾼이 있는 노선이 하나도 없을 때만**, 지갑 ≥ 일급 × 4 + 예비이면 첫 노선(키 순서)의 수레꾼 고용 goal. AI는 수레 하나만 운행하고 더 사거나 바꾸지 않는다(7단계 균형).
- `ruleGoods`의 `HALF`·`ready` 용량은 그 노선 종류의 `capacityOf`(노선마다 계산).

### 저장 v11 (`simulation.mjs`, `validRoutes`)
- `version` 11 그대로. 노선 검증에 base(`isCartBase`)·kind(알려진 키)·family === base 주인·qty ≤ `capacityOf(kind)`·base마다 수레 ≤ `cartRules.max` 추가. 4.6-5 때 만든 v11 저장(base 없음)은 읽지 않는다.

### 화면
- `route-panel.js`: 카드 제목 "짐수레 · 수레꾼 이름"(종류 이름), 상태 줄 앞에 "2칸 × 20". 수량 입력 max = `capacityOf(kind)`, 라벨 "수량 (최대 40)". 카드에 **바꾸기 줄**: 종류 select(지금 것 제외) + "바꾸기" 버튼(값 차이를 툴팁, 수레꾼이 있으면 꺼짐). 빈 안내 문구는 "수레가 없습니다."만.
- `building-panel.js` 건물 시트·본가 시트: 수레 줄은 **base가 이 건물인 수레**(지금 `from === id`·`homeRoute` 필터를 바꿈). 줄 머리에 "수레 n/3"과 종류 4개 들이기 버튼(아이콘 `haul`, 가주 `buyCart {place, kind}` 선택지의 enabled·detail 그대로). 본가 시트의 옛 `newCart` 버튼은 이것으로 바뀐다. 수레가 1대 이상이면 줄은 늘 보인다.
- 3D(`scene.js`)는 종류 구분 없이 지금 수레 모델 그대로.
- 튜토리얼 문구(`app.js` "본가를 누르면 … 시장에서 출발하는 수레")는 "본가·건물마다 수레가 있습니다"로 고친다.
- 가로·세로 Playwright 스크린샷으로 시트 넘침 확인.

### 테스트·골든
- 새 `tests/stage4-6-cart.test.mjs`: 종류 데이터(칸 1~3·칸당 20~40·값 오름), fresh 무료 수레 4대(base·family·kind), 빈터 매입 후 신축 완료·건물 매입 뒤 다음 tick에 무료 수레, `buyCart` 선택지(시트 전용·3대 한도·곡식 부족 꺼짐)·exec, 바꾸기(값 차이·환불·수레꾼 있으면 실패·qty 줄임), 칸 모델(수레꾼 `room`: 손수레 20·짐수레 한 물품 40·두 물품 섞임 칸 계산), `load`가 남은 칸까지만 싣기, 걷기 속도가 종류를 따름, AI가 수레를 사지 않고 첫 노선에 수레꾼을 고용·수레꾼 있는 노선이 있으면 더 고용 안 함, v11 왕복·잘못된 base(빈터·시장)/kind/family/qty 초과/4대 거부.
- `tests/stage2-trade.test.mjs`·`stage2-ai`·`stage2-rules`·`stage2-screen`·`stage2-balance`·`save-v11`의 `buyCart`(시장에서 사기)·`vehicles.cart`·노선 0개 시작 가정을 새 모델로 고친다(시작 수레를 쓰거나 `buyCart {place, kind}`).
- 골든: 무료 수레는 수레꾼이 없어 움직이지 않고 AI 판단은 615초부터라 **그대로여야 한다**. 바뀌면 원인을 찾고, 설명되는 차이만 재생성해 커밋 메시지에 적는다.
- `bench/unattended.mjs` 100일이 돌고 노선 수가 찍히는지 확인(시간은 적는다).

### 정한 선택
- 노선과 수레를 따로 두지 않는다(수레 하나에 노선 설정 하나, 지금 구조 유지). 소속 건물은 소유·대수 한도·화면 위치만 정하고, 노선 끝은 지금처럼 시장이나 우리 건물이면 어디든.
- 본가도 소속 건물이다(시장↔시장 노선을 본가 수레로 돌린다).
- 무료 지급은 "수레 0대인 주인 있는 base"를 tick마다 채우는 방식(지급 시점을 하나로 모음). 수레를 없애는 길은 두지 않고 종류 바꾸기(반값 환불)로 업그레이드한다.
- 한 노선은 지금처럼 가는 물품 하나 + 돌아올 물품 하나. 칸 모델은 남은 짐·손 거래·싣기 한도에 쓴다. 여러 물품을 한 번에 싣는 노선은 미정.
- 수레꾼 고용 유지비(일급)는 그대로 있다(위키의 "유지비 없음"은 수레 자체에 대한 것으로 봄, **확실하지 않음**).

## 8. 4.6-7 상세 (혼담: 행동 4개·연속 금지·다른 가문 혼인·파혼, 저장 v11 필드 추가)
위키 구조(행동 여럿·돈 드는 것이 효과 큼·같은 상대에게 같은 행동 연속 금지·혼인하면 관계 상승·파혼하면 하락)를 따르고 이름·수치는 새로 정한다. 혼처 후보(`s.residents`)는 그대로 두고, **다른 가문 인물**도 혼담 상대가 된다(플레이어만 건다).

### 데이터 (`data/kin.mjs`, `data/relations.mjs`)
```js
court: {need: 100, taste: 2, ways: {
  talk:   {name: '덕담', seconds: 20, gain: 10, cost: 0, taste: 'talk', ability: 'charm',   label: '덕담 건네기', doing: '덕담을 건네는 중'},
  letter: {name: '시문', seconds: 25, gain: 12, cost: 0, taste: 'talk', ability: 'letters', label: '시문 보내기', doing: '시문을 짓는 중'},
  gift:   {name: '예물', seconds: 10, gain: 18, cost: 3, taste: 'gift', ability: 'charm',   label: '예물 건네기', doing: '예물을 건네는 중'},
  feast:  {name: '대접', seconds: 40, gain: 32, cost: 8, taste: 'gift', ability: 'charm',   label: '한 상 대접하기', doing: '상을 차려 대접하는 중'}
}},
```
- `repeat: 0.5`는 지운다(연속 금지로 바뀜). `courtWays = Object.keys(kin.court.ways)`.
- 후보 취향은 지금처럼 `pick(s, ['talk','gift'])`(rng·골든 그대로). 취향은 "말(talk)·물건(gift)" 갈래로 읽어 `way.taste === r.taste`면 ×2. 다른 가문 인물은 취향 없음(×1).
- 마음 = `courtGain(way.gain, ability(p, way.ability))` → 취향 ×2 → 호감 보정(`trunc(opinion / courtBonus)`, 지금 그대로) → 최소 1. 시문만 학식(letters)을 쓴다(학식의 첫 효과).
- `data/relations.mjs`: `marriage: 20`(혼인 시 두 가문 가족끼리 호감 +), `breakOff: -20`(정혼 깨기), `consent: 0`(상대 가문 가주 호감이 이 값 이상이어야 혼례). 비용 있는 방법(예물·대접)은 지금 예물처럼 그 상대 호감 `courtGift` +4.

### 연속 금지
- 상대의 `court = {by, progress, last}`(지금 모양). `court.by === p.id && court.last === way`이면 그 방법은 꺼짐, detail "방금 같은 방법을 썼습니다." 후보·다른 가문 인물 모두 같다(위키는 다른 가문만이지만 후보도 같은 규칙으로 단순화).
- `applyCourt`도 같은 조건이면 헛걸음(마음·경험치 없음).

### 행동 (`engine/actions.mjs`, 단계 `courtGain`)
- 행동 4개 `court`(덕담, 기존 이름 유지)·`letter`·`gift`·`feast`. 모두 `who: suitor`, 같은 option·plan 틀(`courtOption(way)`·`courtPlan(way)`), 비용 있으면 pay·undo(되돌려 받음). 단계 `courtGain` validate: `how ∈ courtWays`, `resident` 또는 `person` 중 하나.
- target: 후보 `{resident}`(지금처럼 후보 고을 시장에서) 또는 **다른 가문 인물 `{person}`**: `q.family !== p.family`, `q.kin`, `isSuitor(s, q)`, 성별 다름, `q.at === p.at`, `parked(p, p.at)`. 꺼진 이유(순서대로): 가주 "가주는 혼담 상대가 될 수 없습니다." · 그 가문 `nextHeir`이거나 `succession.candidates`에 있음 "그 집안 후계라 보낼 수 없다고 합니다." · 다른 사람이 혼담 중 "다른 집안과 혼담 중" · 다 참 "마음을 얻었습니다. 혼례를 올릴 수 있습니다." · 연속 · 곡식 부족.
- label "{이름} {way.label}", detail "{이름} · {way.name} {초}초[ · 곡식 n말]"(다른 가문이면 이름 뒤에 " ({가문 이름})").
- 인물의 혼담 상태는 `q.kin.court = {by, progress, last} | null`(새 필드, 후보와 같은 모양).
- **wedding**: target `{resident}`(지금 그대로) 또는 `{person}`. 인물 조건 추가: `progress ≥ need`, 같은 장소, 혼례 비용, 상대 가문 가주의 `opinionOf(가주, p.family) ≥ consent`("그 집안 가주가 허락하지 않습니다."), `q.job === null`("맡은 일을 내려놓아야 합니다."), 짐 0("짐을 내려놓아야 합니다."), `interruptible(q)`, 가주·후계 아님(위와 같은 문구).
- **인물 혼례 처리** `marryPerson(s, p, q)` (`engine/kin.mjs`): 지갑 −cost · `old = q.family` · `q.family = p.family`, `q.kin.from = old`, 서로 spouse, `q.kin.court = null` · 이전 가문 `fam.goal?.person === q.id`면 goal = null · `delete s.opinions[q.id]?.[p.family]` · 관계 상승: `old` 가문 살아 있는 가족마다 `addOpinion(그 사람, p.family, marriage)`, `p.family` 가족(q 제외)마다 `addOpinion(그 사람, old, marriage)` · 소문 `spread(s, 'wedding', {actor: p.family, place: p.at})` · q 계획 비우고 새 집으로 걷기(후보 혼례와 같은 move 계획) · 일지 "다온이 박 가문 나린과 혼례를 올렸다. 곡식 12말." 메시지 "나린과 혼례를 올렸습니다."
- 혼례(후보·인물 공통) 뒤: p가 걸어 둔 다른 혼담과 q가 걸어 둔 혼담을 모두 접는다. 그중 **다른 가문 인물이고 progress ≥ need**(정혼)였던 것은 파혼으로 친다(아래 하락 적용).
- **breakOff**(새 행동, 이름 "파혼") `who: suitor`, 위치 무관, 즉시 exec. 선택지: `court.by === p.id`인 후보·인물마다. label "{이름} 혼담 접기", detail 정혼(인물·progress ≥ need)이면 "정혼을 깹니다. {가문} 호감 −20." 아니면 "혼담을 접습니다." exec: court = null, 정혼이면 그 가문 살아 있는 가족마다 `addOpinion(그 사람, p.family, breakOff)`, 일지 "다온이 박 가문 나린과의 정혼을 깼다."
- 정리: 혼담 건 사람이 죽거나(지금 `kin.mjs` 234줄 자리) 혼인하면 그가 건 인물 혼담도 null. 상대 인물이 죽거나 다른 사람과 혼인하면 그 court도 사라진다(인물 필드라 자연히). 상대가 가주·후계가 되어도 court는 남고 혼례만 꺼진다(파혼 가능).

### AI (`engine/ai.mjs`)
- `lifeCourt`는 후보만 상대한다(다른 가문 인물에게 구혼하지 않음, 혼맥 판단은 5단계·균형은 7단계). 지갑 조건의 `court.gift.cost`는 `ways.gift.cost`.
- `pursueLife` 방법 고르기: `last`가 아닌 방법 중 `cost + wedding.cost + PURSE_RESERVE ≤ purse`인 것에서 `courtPoints` 최대(동점이면 `courtWays` 순서). 없으면 goal = null.
- 플레이어가 AI 가족에게 혼담을 걸어도 AI는 따로 반응하지 않는다(그 사람에게 직무·goal을 주면 혼례가 꺼질 뿐).

### 저장 v11 (`simulation.mjs`)
- 인물 `kin.court`(null 또는 `{by: 살아 있는 다른 가문 인물 id, progress: 정수 ≥ 0, last ∈ courtWays}`)·`kin.from`(null 또는 있는 가문 키, 자기 가문이 아님) 필수. 후보 `court.last`도 `courtWays`로 검증. 4.6-6 v11 저장(필드 없음)은 읽지 않는다.

### 화면
- `place-panel.js` 혼처 구혼 버튼 필터에 `letter`·`feast`·`breakOff` 추가.
- `action-bar.js` 아이콘·짧은 이름: `letter` 'scroll'·'시문', `feast` 아이콘(새로 그리거나 기존 것)·'대접', `breakOff` 기존 아이콘·'파혼'. `gift` 짧은 이름 '예물' 그대로. 다른 가문 인물 곁에 서면 행동 바에 혼담 선택지가 뜬다(넘치면 지금 "더 보기").
- `family-panel.js` 칩: 혼담 거는 가족에 "혼담 · 나린 62/100"(후보·인물 중 `court.by === m.id`인 것 첫 하나), 들어온 가족에 "친정 박 가문"(`kin.from`). 읽기 함수(가족 보기)에 필드를 더한다.
- 가로·세로 Playwright 스크린샷 1장씩(행동 바 혼담 선택지) 확인.

### 테스트·골든
- 새 `tests/stage4-6-court.test.mjs`: 방법 4개 데이터(비용 있는 쪽이 gain 큼), 시문이 학식을 씀, 취향 갈래 ×2, 연속 금지(꺼짐·applyCourt 헛걸음·다른 방법 뒤엔 다시 됨), 다른 가문 인물 선택지(같은 장소·가주/후계 꺼짐·다른 사람 혼담 중), 인물 혼례(가문 이동·from·spouse·두 가문 호감 +20·goal 정리·새 집으로 걷기·직무/짐/허락 꺼짐), 파혼(정혼이면 −20, 아니면 변화 없음), 혼례 시 다른 정혼 자동 파혼, AI 방법 고르기(연속 피함·지갑), v11 왕복·잘못된 kin.court/from 거부.
- `stage3-marriage`·`stage3-kin`·`stage4-opinion` 등 `repeat`·`court.talk/gift` 가정은 새 모양으로 고친다.
- 골든: 골든 대본엔 혼담이 없고 후보 취향 rng가 그대로라 **그대로여야 한다**. 바뀌면 원인을 찾는다.

### 정한 선택
- 연속 금지는 후보에도 적용(규칙 하나). `repeat 0.5` 폐지.
- 다른 가문 혼인은 **상대가 플레이어 가문으로 들어온다**(후보 혼례와 같은 방향). 가주·후계·직무·짐 있는 사람은 못 데려온다(장부·직무·후계 정리를 피하는 조건). 혼맥 기록은 `kin.from` 하나(5단계에서 읽음).
- "장소 대접"은 건물과 잇지 않고 곡식만 든다(술도가 소유 할인 등은 미정).
- 파혼 하락은 정혼(마음 다 얻음) 상태의 다른 가문 인물만. AI는 다른 가문 인물에게 구혼하지 않는다.

## 9. 4.6-8 상세 (조작 가족 정원, 저장 v11 필드 추가)
위키 구조(16세부터 조작, 조작 가족 정원, 넣고 빼기, 뺀 사람은 못 되돌림)를 따른다. 정원은 고정 4명(신분·가문 규모 연결은 5단계에서 판단).

### 데이터 (`data/kin.mjs`)
- `kin.seats = 4`. 인물 `kin.seat`: `'in'`(조작) · `'wait'`(아이이거나 정원이 차서 대기, 넣을 수 있음) · `'out'`(뺌, 되돌릴 수 없음).
- 정원 셈 `seatsUsed(s, family)` = 그 가문 살아 있는 가족 중 성인이고 `seat === 'in'`인 수(가주 포함). `engine/kin.mjs`에 둔다.

### 기본값·옮김 (`engine/kin.mjs`, `simulation.mjs`)
- `fresh`: 시나리오 가족은 성인 `'in'`, 아이 `'wait'`. 출생(`bear`) `'wait'`. 먼 친척(`distantRelative`, AI 전용) `'in'`. `data/scenario-family.mjs` prepare: 아이 `'wait'`, 성인 `'in'`(정원 초과 허용, 측정 전용).
- `seatJoin(s, p)`: 플레이어 가문(`!fam.ai`)이면 `seatsUsed < seats`일 때 `'in'` + 일지 "{이름}이 조작 가족이 되었다.", 아니면 `'wait'` + 일지 "조작 가족 정원이 차서 {이름}은 기다린다.". AI 가문이면 `'in'`(AI는 정원을 쓰지 않는다).
- 부르는 곳: ① `lifeDay` 어른이 되는 순간(`was < adult ≤ now`, 기존 "어른이 되었다" 일지 뒤), seat가 `'wait'`일 때만. ② `marry`(새 가족) ③ `marryPerson`(들어온 사람, 이전 seat 무시). 그 밖에는 자동으로 넣지 않는다(자리가 나도 기다리는 사람은 그대로).
- `promote`(새 가주): `seat = 'in'`(가주는 늘 조작, 정원 초과 허용). 뺀 사람이 가주가 되는 경우가 유일한 되돌림.

### 공개 명령 (`simulation.mjs`)
- `options`: 플레이어 가족(`p.kin`, 가문 `!ai`)이 성인이고 `seat !== 'in'`이면 `[]`. `command`: 같은 조건이면 `result(false, '조작 가족이 아닙니다.')`(minor 검사 뒤). AI 경로(`act`)는 그대로.

### 행동 (`engine/actions.mjs`, 둘 다 `who: isHead, management: true`, 즉시 exec, target `{person}`)
- **seatIn**(넣기): 선택지 = 같은 가문 성인 가족 중 `seat === 'wait'`. label "{이름} 조작 가족에 넣기", detail 자리 있으면 "조작 가족 {used}/{seats}" · 없으면 꺼짐 "정원이 찼습니다 ({used}/{seats})." exec: `seat = 'in'`, 일지·메시지 "{이름}을 조작 가족에 넣었습니다."
- **seatOut**(빼기): 선택지 = 같은 가문 성인 가족 중 `seat === 'in'`이고 가주 아님. 꺼진 이유(순서): 지명 후계(`fam.heir`) "후계는 늘 조작합니다." · 짐 있음 "짐을 내려놓아야 합니다." · 혼담을 거는 중(`court.by === c.id`인 후보·인물) "혼담을 먼저 접어야 합니다." · `!interruptible(c)` "하던 일을 마쳐야 합니다." 켜졌을 때 detail "다시 넣을 수 없습니다." exec: 계획 undo 후 비움(`marryPerson`의 정리와 같은 틀), `seat = 'out'`, 직무가 없으면 가문 집으로 걷는 move 계획(라벨 "집으로 가는 중"). **직무는 유지**(직원처럼 위임으로 일한다). 일지 "{이름}을 조작 가족에서 뺐다."
- **designateHeir**: `seat !== 'in'`인 성인은 꺼짐 "조작 가족만 후계로 지명할 수 있습니다." 아이는 지금처럼 지명 가능(어른이 되면 seatJoin; 정원이 차면 'wait'인 채 후계 — 승계 때 promote가 넣는다).
- 승계 후보·기본 후계 순서는 seat를 보지 않는다(뺀 사람도 가주가 될 수 있다).

### 저장 v11 (`simulation.mjs` `validKinFields` 등)
- 인물 `kin.seat ∈ {'in','wait','out'}` 필수. 가주는 `'in'`. 아이는 `'wait'`. 4.6-7 v11 저장(필드 없음)은 읽지 않는다. 정원 초과는 검증하지 않는다(가주 승계로 넘칠 수 있음).

### 화면
- `app.js` 명단(roster): 플레이어 가족 중 `seat === 'in'`인 성인 + 아이(지금처럼). 기다림·뺀 사람은 명단에서 빠진다(가족 패널에만).
- `family-panel.js`: 요약 줄에 칩 "조작 {used}/{seats}"(아이콘 `family`). 가족 카드 칩: `'wait'` 성인 "대기", `'out'` "뺌". 버튼: seatIn(아이콘 `plus`, 캡션 "넣기"), seatOut(아이콘 `close`, 캡션 "빼기", 누르면 바로 실행 — 되돌릴 수 없음은 툴팁/detail로 알림). `familyView` 멤버에 `seat` 추가. `familySignature`의 options 필터에 seatIn·seatOut 추가.
- `action-bar.js`: `actionIcon`/`actionShort`에 seatIn 'plus'·'넣기', seatOut 'close'·'빼기'. 두 행동은 `sheetOnly`에 넣어 행동 바에서 뺀다(가족 패널에서만).
- 기다림·뺀 사람을 장면에서 눌러 고르면 행동 바 note "조작 가족이 아닙니다."(아이 note 자리와 같은 틀; 없으면 options [] 그대로).

### 행동 바 혼담 묶기 (4.6-7 화면 고침, `action-bar.js`)
- 혼담 선택지(`court`·`letter`·`gift`·`feast`·`wedding`·`breakOff`) 대상(target의 `resident` 또는 `person`)이 **둘 이상**이면 한 칸 "혼담"(아이콘 `propose`, run `pickCourt`)으로 접는다. 하나면 지금처럼 펼친다.
- 둘째 단계: 대상마다 버튼(아이콘 `family`, 짧은 이름 = 대상 이름 앞 4자, label = 이름(다른 가문이면 "(가문)"은 선택지 label에서 뽑은 대로), enabled = 그 대상 선택지 중 하나라도 켜짐) + 뒤로. 셋째 단계: 그 대상의 선택지들(원래 아이콘·짧은 이름) + 뒤로(둘째 단계로).
- `bar.slanderStep`을 `bar.step`(null · 'slander' · 'court' · {court: 대상키})으로 일반화. 인물이 바뀌거나 해당 선택지가 사라지면 null. 순수 함수(`collapseCourt`, `courtTargets`, `courtWaysFor`)로 두고 테스트한다.

### 테스트·골든
- 새 `tests/stage4-6-seat.test.mjs`: 시작 seat(성인 in·아이 wait), 어른 될 때 자리 있으면 in·없으면 wait(일지), 혼례 들어온 사람 seatJoin, 넣기(정원 찼을 때 꺼짐), 빼기(가주 없음·후계·짐·혼담 꺼짐, 직무 유지, 직무 없으면 집으로), 뺀 사람·대기 options []·command 거부, 뺀 사람 다시 넣기 선택지 없음, 후계 지명 꺼짐, promote가 in으로, v11 왕복·잘못된 seat 거부, AI 가문은 정원 무관.
- `tests/action-bar.test.mjs`: 혼담 대상 둘 이상이면 한 칸, 하나면 펼침, 단계 함수.
- 골든: 골든 대본 가족은 정원 안이라 **그대로여야 한다**. 바뀌면 원인을 찾는다.

### 정한 선택
- 정원 고정 4(5단계에서 신분 연결 판단). 넣기·빼기는 가주 관리 행동(가족 패널 버튼).
- 뺀 사람·대기 성인은 명령을 받지 않고 직무는 유지(위임으로 일함), 직무 없으면 집에 머문다. 가주가 되면 다시 조작(유일한 예외).
- 어른이 될 때·혼인으로 들어올 때만 자동으로 넣는다. 아이는 정원을 쓰지 않는다.
