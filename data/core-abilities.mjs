// core 능력치 효과·레벨업·일꾼 후보 수치(E-3). 데이터만 둔다(순환 방지). core 모드에서만 쓴다. full은 data/kin.mjs effects 옛 값 그대로.
export const coreAbilities = {
  // 능력 a의 변화율: a<3 → low × (3−a)/2, a>3 → high × (a−3)/7, 3 → 0. (1에서 low, 10에서 high)
  shift: {
    craft: {low: .20, high: -.35},   // 생산 시간(초) 비율 변화
    buy:   {low: .10, high: -.12},   // 셈: 사는 값
    sell:  {low: -.10, high: .15},   // 셈: 파는 값
    walk:  {low: -.10, high: .25},   // 기력: 걷는 속도
    charm: {low: -.20, high: .60}    // 매력: 판매 칸 손님 수
  },
  carryPerSlot: 2,                   // 짐꾼 운반량: 기본 + 2 × (짐 칸 − 1)
  forecast: {insight: 5, band: .05}, // 눈치 5 이상이면 시장 카드에 내일 방향
  level: {step: 12},                 // 단계 L에 닿는 누적 경험치 = step × L(L+1)/2 → 12, 36, 72, 120, 180 …
  // 일꾼 후보: 일당 = wage × (1 + up·Σ(a−3)+ − down·Σ(3−a)+ + trait·특성 수), round푼 단위 반올림
  hire: {count: 3, up: .10, down: .05, trait: .15, round: 10, traitChance: 3, minWage: .8}
};
export const shiftOf = (a, {low, high}) => a === 3 ? 0 : a < 3 ? low * (3 - a) / 2 : high * (a - 3) / 7;

// core 화면 능력 이름(full의 abilityName은 그대로)
export const coreAbilityName = {craft: '손재주', trade: '셈', vigor: '기력', stamina: '체력', charm: '매력', insight: '눈치', letters: '학식', martial: '무예'};
// 레벨업·후보에서 다루는 능력(학식·무예는 core에서 쓰지 않는다)
export const coreAbilityKeys = ['craft', 'trade', 'vigor', 'stamina', 'charm', 'insight'];
