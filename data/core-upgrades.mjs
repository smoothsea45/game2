// 핵심 모드 개선 나무(E-5, docs/CORE2.md 5·7절). 유형별 3단 나무(E-6 `trees`: 한지 공방 → 지소 → 큰 지소 / 주막 → 술도가 → 큰 술도가 / 떡집 → 큰 떡집 → 떡전)와 단마다 돈으로 사는 개선.
// 값은 푼(1냥 = 100푼). 로직은 engine/upgrades.mjs, 상태는 s.upgrades = {장소 id: [개선 id…]}(core 전용).
//   tier = 그 단이 되어야 살 수 있다 · after = 먼저 산 개선 · effect 합치기: rate·need·visits = 곱, lot = 최댓값(기본 1), cap = 합, product = 열린 생산품 목록.
//   line = 효과 한 줄 · icon = icons.js 글리프 · prop = C-7 내부에 놓이는 소품 키(interior.js).
const paperShop = {
  tiers: {
    1: {name: '한지 공방', cost: 5000},   // 1단 cost = 빈터에 새로 지을 때 값(E-7)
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

// 술집 출신 주막 나무(E-6). 단값·별은 한지 공방과 같은 틀(측정은 E-8).
const brewery = {
  tiers: {
    1: {name: '주막', cost: 5000},
    2: {name: '술도가', cost: 7000, star: 3},
    3: {name: '큰 술도가', cost: 30000, star: 5}
  },
  upgrades: {
    nurukRoom:    {tier: 1, cost: 1500, name: '누룩방', icon: 'nurukCake', prop: 'nurukRoom', effect: {rate: 1.25}, line: '빚기 공수 +25%'},
    jarStore:     {tier: 1, cost: 1200, name: '독 창고', icon: 'shelves', prop: 'jarStore', effect: {lot: 2}, line: '재료를 한 번에 2배 사 옴'},
    counterStall: {tier: 1, cost: 2000, name: '술청', icon: 'stall', prop: 'counterStall', effect: {cap: 6, visits: 1.5}, line: '판매칸 +6 · 손님 +50%'},
    bigJar:       {tier: 2, cost: 3500, name: '큰 술독', icon: 'liquor', prop: 'bigJar', effect: {need: 0.8}, line: '한 분량 공수 −20%'},
    nurukRoom2:   {tier: 2, cost: 3500, name: '누룩방 하나 더', after: 'nurukRoom', icon: 'nurukCake', prop: 'nurukRoom2', effect: {rate: 1.2}, line: '빚기 공수 +20%'},
    jarStore2:    {tier: 2, cost: 3000, name: '큰 독 창고', after: 'jarStore', icon: 'shelves', prop: 'jarStore2', effect: {lot: 3}, line: '재료를 한 번에 3배 사 옴'},
    sojuStill:    {tier: 3, cost: 6000, name: '소줏고리', icon: 'gourd', prop: 'sojuStill', effect: {product: 'distillSoju'}, line: '소주 내리기를 할 수 있다'},
    bigCounter:   {tier: 3, cost: 8000, name: '큰 술청', after: 'counterStall', icon: 'stall', prop: 'bigCounter', effect: {cap: 12, visits: 1.5}, line: '판매칸 +12 · 손님 +50%'},
    bigJar2:      {tier: 3, cost: 8000, name: '술독 하나 더', after: 'bigJar', icon: 'liquor', prop: 'bigJar2', effect: {need: 0.8}, line: '한 분량 공수 −20%'}
  },
  tierItems: {clearWine: 2, soju: 3},
  productUnlock: {distillSoju: 'sojuStill'}
};

// 떡집 출신 떡집 나무(E-6).
const riceCake = {
  tiers: {
    1: {name: '떡집', cost: 5000},
    2: {name: '큰 떡집', cost: 7000, star: 3},
    3: {name: '떡전', cost: 30000, star: 5}
  },
  upgrades: {
    bigSiru:      {tier: 1, cost: 1500, name: '큰 시루', icon: 'layerCake', prop: 'bigSiru', effect: {rate: 1.25}, line: '찌기 공수 +25%'},
    riceStore:    {tier: 1, cost: 1200, name: '쌀 광', icon: 'riceSack', prop: 'riceStore', effect: {lot: 2}, line: '재료를 한 번에 2배 사 옴'},
    counterStall: {tier: 1, cost: 2000, name: '떡 판매대', icon: 'stall', prop: 'counterStall', effect: {cap: 6, visits: 1.5}, line: '판매칸 +6 · 손님 +50%'},
    poundBoard:   {tier: 2, cost: 3500, name: '떡판 추가', icon: 'bench', prop: 'poundBoard', effect: {need: 0.8}, line: '한 분량 공수 −20%'},
    bigSiru2:     {tier: 2, cost: 3500, name: '시루 하나 더', after: 'bigSiru', icon: 'layerCake', prop: 'bigSiru2', effect: {rate: 1.2}, line: '찌기 공수 +20%'},
    riceStore2:   {tier: 2, cost: 3000, name: '큰 쌀 광', after: 'riceStore', icon: 'riceSack', prop: 'riceStore2', effect: {lot: 3}, line: '재료를 한 번에 3배 사 옴'},
    yakgwaMold:   {tier: 3, cost: 6000, name: '약과판', icon: 'flowerCake', prop: 'yakgwaMold', effect: {product: 'fryYakgwaCore'}, line: '약과 지지기를 할 수 있다'},
    bigCounter:   {tier: 3, cost: 8000, name: '큰 판매대', after: 'counterStall', icon: 'stall', prop: 'bigCounter', effect: {cap: 12, visits: 1.5}, line: '판매칸 +12 · 손님 +50%'},
    poundBoard2:  {tier: 3, cost: 8000, name: '떡판 하나 더', after: 'poundBoard', icon: 'bench', prop: 'poundBoard2', effect: {need: 0.8}, line: '한 분량 공수 −20%'}
  },
  tierItems: {jeolpyeon: 2, sesameOil: 2, yakgwa: 3},
  productUnlock: {fryYakgwaCore: 'yakgwaMold'}
};

export const coreUpgrades = {
  trees: {paperShop, brewery, riceCake},
  // 옛 이름(E-5): 한지 공방 나무. 한지 공방 쪽 코드·테스트는 그대로 읽는다.
  ...paperShop
};
// 이 건물 유형의 개선 나무(없으면 null: 나무 없는 유형은 단·개선이 없다).
export const treeOf = type => (Object.hasOwn(coreUpgrades.trees, type) ? coreUpgrades.trees[type] : null);
export const treeTypes = Object.keys(coreUpgrades.trees);
// 모든 나무의 개선 id(합집합). 저장 검증은 유형별 나무로 한다.
export const upgradeIds = [...new Set(Object.values(coreUpgrades.trees).flatMap(t => Object.keys(t.upgrades)))];
export const MAX_TIER = 3;
export const maxTier = type => Object.keys(treeOf(type)?.tiers ?? {}).length;

export const upgradeWords = {
  tierUp: '{place}을 {name}(으)로 증축했다. 곡식 {cost}말.',
  bought: '{place}에 {name}{name|을/를} 들였다. 곡식 {cost}말.'
};
