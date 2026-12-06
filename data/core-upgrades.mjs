// 핵심 모드 개선 나무(E-5, docs/CORE2.md 5·7절). 한지 공방 3단(한지 공방 → 지소 → 큰 지소)과 단마다 돈으로 사는 개선.
// 값은 푼(1냥 = 100푼). 로직은 engine/upgrades.mjs, 상태는 s.upgrades = {장소 id: [개선 id…]}(core 전용).
//   tier = 그 단이 되어야 살 수 있다 · after = 먼저 산 개선 · effect 합치기: rate·need·visits = 곱, lot = 최댓값(기본 1), cap = 합, product = 열린 생산품 목록.
//   line = 효과 한 줄 · icon = icons.js 글리프 · prop = C-7 내부에 놓이는 소품 키(interior.js).
export const coreUpgrades = {
  tiers: {
    1: {name: '한지 공방'},
    2: {name: '지소', cost: 7000, star: 3},
    3: {name: '큰 지소', cost: 30000, star: 5}
  },
  upgrades: {
    balTeul:      {tier: 1, cost: 1500, name: '발틀 개량', icon: 'vat', prop: 'balTeul', effect: {rate: 1.25}, line: '뜨기 공수 +25%'},
    storeroom:    {tier: 1, cost: 1200, name: '창고 확장', icon: 'shelves', prop: 'storeroom', effect: {lot: 2}, line: '재료를 한 번에 2배 사 옴'},
    counterStall: {tier: 1, cost: 2000, name: '판매칸', icon: 'stall', prop: 'counterStall', effect: {cap: 6, visits: 1.5}, line: '판매칸 +6 · 손님 +50%'},
    workbench:    {tier: 2, cost: 3500, name: '작업대 추가', icon: 'bench', prop: 'workbench', effect: {need: 0.8}, line: '한 분량 공수 −20%'},
    balTeul2:     {tier: 2, cost: 3500, name: '발틀 하나 더', after: 'balTeul', icon: 'vat', prop: 'balTeul2', effect: {rate: 1.2}, line: '뜨기 공수 +20%'},
    storeroom2:   {tier: 2, cost: 3000, name: '큰 창고', after: 'storeroom', icon: 'shelves', prop: 'storeroom2', effect: {lot: 3}, line: '재료를 한 번에 3배 사 옴'},
    patternBoard: {tier: 3, cost: 6000, name: '능화판', icon: 'stampPaper', prop: 'patternBoard', effect: {product: 'pressPattern'}, line: '능화지 박기를 할 수 있다'},
    bigCounter:   {tier: 3, cost: 8000, name: '큰 판매대', after: 'counterStall', icon: 'stall', prop: 'bigCounter', effect: {cap: 12, visits: 1.5}, line: '판매칸 +12 · 손님 +50%'},
    workbench2:   {tier: 3, cost: 8000, name: '작업대 하나 더', after: 'workbench', icon: 'bench', prop: 'workbench2', effect: {need: 0.8}, line: '한 분량 공수 −20%'}
  },
  // 플레이어 공방이 이 단이 되기 전에는 core 시장에서 숨기는 물품(item → 단)
  tierItems: {thickPaper: 2, patternPaper: 3},
  // 개선을 사야 고를 수 있는 생산품(product → 개선 id)
  productUnlock: {pressPattern: 'patternBoard'}
};
export const upgradeIds = Object.keys(coreUpgrades.upgrades);
export const MAX_TIER = Object.keys(coreUpgrades.tiers).length;
export const upgradeWords = {
  tierUp: '{place}을 {name}(으)로 증축했다. 곡식 {cost}말.',
  bought: '{place}에 {name}{name|을/를} 들였다. 곡식 {cost}말.'
};
