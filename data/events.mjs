// 7단계 사건(7-2): 종류·철 가중치·효과·문구. 로직은 engine/events.mjs, 상태는 s.incidents.
// 하루 시작(날 바뀜, from일째부터)에 최대 한 사건. weight는 철([봄, 여름, 가을, 겨울], 철 = (날 − 1) % 4)별 가중치.
// days: 이어지는 날 수(0 = 그 자리에서 한 번). town: true면 고을 하나를 뽑는다, 문자열이면 그 고을, 없으면 모든 고을.
// effect(원본 데이터 위 보정 층, 사건이 끝나면 사라진다):
//   restock {물품: 배수} 시장 날마다 입고 × 배수(내림) · base {물품: 더하기} 시장 값 곡선을 위아래로(min·max도 같이, min ≥ 1)
//   aiLot 흉년 같은 값 오름 사건에서 AI 위임 매입 lot 배수(그 물품 값이 base보다 비쌀 때만, 7-3)
//   need {물품: 배수} 그 고을 시장 하루 수요 × 배수 · pace 걷기 속도 배수 · health 4초마다 그 고을 사람 체력 −n(최저 1) · shelfLoss 화재 선반 소실 비율
export const events = {
  famine:  {name: '흉년', days: 2, weight: [0, 1, 3, 1], effect: {restock: {rice: 0.5}, base: {rice: 2}, aiLot: 0.5}},
  harvest: {name: '풍년', days: 1, weight: [0, 0, 3, 0], effect: {restock: {rice: 1.5}, base: {rice: -1}}},
  plague:  {name: '역병', days: 2, weight: [1, 2, 0, 1], town: true, effect: {health: 2, need: {decoction: 3, pill: 3}}},
  envoy:   {name: '사신 행차', days: 1, weight: [1, 1, 1, 0], town: 'hanseong', effect: {need: {patternPaper: 2, clearWine: 2, copybook: 2}}},
  monsoon: {name: '장마', days: 1, weight: [0, 3, 0, 0], effect: {pace: 0.7}},
  fire:    {name: '화재', days: 0, weight: [1, 0, 0, 2], effect: {shelfLoss: 0.5, guarded: 0.25, itemCap: 8}}   // 지킴 호위꾼이 있으면 guarded, 물품당 최대 itemCap개(7-3)
};
// from: 사건이 날 수 있는 첫 날, chance: 그날 사건 확률, gap: 사건이 끝난 날 뒤 쉬는 날 수, keep: history 길이, plagueEvery: 역병 체력 간격(초)
export const eventRules = {from: 3, chance: 0.5, gap: 1, keep: 16, plagueEvery: 4};
export const eventWords = {
  start: '{town}에 {name|이/가} 들었다.', end: '{town}의 {name|이/가} 끝났다.',
  fire: '{place}에 불이 나 선반 물건 {n}개가 탔다.', fireNone: '{town}에 불이 났으나 큰 피해는 없었다.',
  everywhere: '온 고을',
  // eventsView 효과 한 줄
  lines: {famine: '쌀 입고 절반 · 쌀값 +2', harvest: '쌀 입고 1.5배 · 쌀값 −1', plague: '체력이 조금씩 줄어듦 · 탕약·환약 수요 3배',
    envoy: '문양지·청주·법첩 수요 2배', monsoon: '걸음이 느려짐(0.7배)', fire: '선반 물건 절반이 탐'}
};
