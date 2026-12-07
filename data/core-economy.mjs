// 핵심 모드 경제(E-1, docs/CORE2.md 2·4·9·10절). full 모드는 data/markets.mjs·옛 값을 그대로 쓴다.
// 돈 단위: 엽전 푼(정수). 화면은 "n냥 m푼"(1냥 = 100푼, engine/money.mjs). 하루 = 1440게임초(engine/time.mjs).
// 값은 출발점이다. 측정 기록은 docs/PROGRESS.md E-1 결과.

// 시장 규칙(core): markets.mjs와 같은 뜻 + step·season·fair·band.
//   bid(파는 값) = clamp(base − floor(재고 / perUnits) × step, min, max), 그다음 하루 띠(어제 마감값 ± band) 안으로.
//   ask(사는 값) = bid + spread. need = 인구 100명당 하루 소비량(시전이 열린 07~19시에 나눠 먹는다).
//   restockDaily·cap = 새벽 05:00 농가 수레가 실어 오는 양·시전 상한(engine/npc.mjs, E-2).
//   season = [봄, 여름, 가을, 겨울] 수요 배수(하루 = 한 철). restockSeason = 입고 배수.
export const coreMarketRules = {
  band: 0.15,          // 하루 값 변동 상한: 어제 마감값의 ±15%
  fair: 2,             // 오일장 날 수요(손님) 배수
  visits: 6            // 판매 칸 손님: 인구 100명당 하루(옛 1.5 × 하루 4배)
};
const raw = (base, min, perUnits, spread, restockDaily, cap, need = 0, extra = {}) =>
  ({base, perUnits, min, max: base, spread, need, restockDaily, cap, step: 1, ...extra});
const good = (base, min, perUnits, spread, need, extra = {}) => ({base, perUnits, min, max: base, spread, need, step: 1, ...extra});
// E-8 균형(docs/CORE2.md 18절): 술·떡 수요를 한지만큼 키우고(탁주 20·시루떡 24), 쌀 수레를 늘리고(220), NPC 술도가·떡전 일손을 줄였다(4·3) — 쌀을 오전에 다 사 가 술집·떡집이 오후에 멈추던 것.
export const coreMarkets = {
  market: {
    // 원재료: 새벽 수레가 들여온다.
    bark:     raw(14, 6, 4, 2, 80, 110, 3, {restockSeason: [1.3, 1, 1, 0.6]}),
    rice:     raw(20, 10, 6, 2, 220, 300, 4, {restockSeason: [1, 0.8, 1.5, 0.9]}),
    honey:    raw(60, 30, 2, 5, 30, 45, 1, {restockSeason: [1, 1.3, 1, 0.5]}),
    sesame:   raw(24, 12, 3, 2, 30, 48, 1, {restockSeason: [0.8, 1, 1.6, 0.6]}),
    charcoal: raw(30, 14, 3, 3, 24, 36, 3, {season: [0.8, 0.5, 1, 1.8], restockSeason: [1, 0.8, 1, 1.3]}),
    // 중간재
    paper:     good(80, 25, 2, 4, 20, {season: [1.3, 1, 1, 0.9]}),
    ricePaste: good(20, 8, 3, 2, 1),
    nuruk:     good(70, 35, 2, 4, 0.5),
    sesameOil: good(120, 60, 2, 6, 1),
    // 완제품
    patternPaper: good(420, 180, 1, 16, 1.5, {season: [1, 1, 1.2, 1.1]}),
    thickPaper: good(280, 120, 1, 10, 3, {season: [1.3, 1, 1, 0.9]}),
    liquor:     good(80, 30, 2, 4, 20, {season: [1, 1.5, 1, 0.8]}),
    clearWine:  good(220, 100, 1, 8, 4, {season: [1, 0.9, 1.2, 1.1]}),
    soju:       good(600, 280, 1, 20, 1.2, {season: [0.8, 0.7, 1, 1.6]}),
    riceCake:   good(70, 24, 2, 3, 24, {season: [1, 0.9, 1.5, 1]}),
    jeolpyeon:  good(120, 50, 2, 4, 8, {season: [1.1, 1, 1.3, 0.9]}),
    yakgwa:     good(200, 90, 1, 8, 3, {season: [0.9, 0.8, 1.1, 1.5]}),
    // 품일: 60게임초(1시간) 일하고 60푼
    labor: {seconds: 60, pay: 60}
  }
};

// 물건 세 층(docs/CORE2.md 2절, 처음 업종 지물·양조·떡).
export const tiers = {
  raw: ['bark', 'rice', 'honey', 'sesame', 'charcoal'],
  middle: ['paper', 'ricePaste', 'nuruk', 'sesameOil'],
  final: ['thickPaper', 'patternPaper', 'liquor', 'clearWine', 'soju', 'riceCake', 'jeolpyeon', 'yakgwa']
};
// 업종별 생산법(data/recipes.mjs 키). 지물은 한지 공방이 쓰고, 양조·떡은 E-2 NPC 가게·E-7 새 사업이 쓴다.
export const trades = {
  paper: ['hanji', 'cookPaste', 'pasteJangji', 'pressPattern'],
  brew: ['makeNuruk', 'brewTakju', 'strainYakju', 'distillSoju'],
  cake: ['steamSiru', 'poundJeol', 'pressOil', 'fryYakgwaCore']
};

// 돈(푼): 시작 지갑, 일꾼 일급(하루), 경쟁 가문 시작 지갑.
export const coreMoney = {purse: {player: 2000, rival: 4000}, wage: 300};
// 새 판 core 시작 재고(시나리오 stock에 더한다): 시전 원재료와 공방 닥.
export const coreStock = [
  ['market:market:seller:bark', 36], ['market:market:seller:rice', 60], ['market:market:seller:honey', 8],
  ['market:market:seller:sesame', 16], ['market:market:seller:charcoal', 16], ['player:workshop:shelf:bark', 8]
];

// ---- NPC 생산자(E-2, docs/CORE2.md 3절) -----------------------------------------
// 농가 수레: 원재료는 저절로 생기지 않고 성 밖 농가 수레가 새벽에 시전으로 실어 온다(engine/npc.mjs).
//   04:00 성 밖(동쪽 큰길)을 떠나 05:00 시전에 닿아 짐을 부린다. 양 = 시장 규칙 restockDaily × 철 restockSeason × 카드 흉작 배수,
//   시전 재고가 cap을 넘지 않을 만큼만. 07:00 빈 수레로 돌아간다. 수레마다 싣는 원재료가 정해져 있다(3D 수레 수).
export const farmCarts = [
  {id: 'east', name: '동쪽 농가 수레', items: ['bark', 'rice']},
  {id: 'hill', name: '산골 수레', items: ['honey', 'sesame', 'charcoal']}
];
// NPC 가게: 가문이 아니다(인물·건물 없음). 지갑(푼)·창고(물품 → 수)·지금 하는 일만 가진다(s.npc.shops).
//   일하는 시각(06~19시)에 생산법 하나를 골라 공수를 쌓고(hands = 초당 공수, 공방 공동 작업과 같은 생산법 초 × crewScale),
//   재료는 창고에 있으면 쓰고 모자라면 시전에서 산다(시전 07~19시, 사면 시전 재고가 줄어 값이 오른다).
//   만든 물건은 keep(제 다음 단계 재료로 남길 수)을 넘는 만큼 시전에 판다(sellEvery 게임초마다 물품별 1개, 값이 floor 미만이면 안 판다).
//   recipes = data/recipes.mjs 키(core 생산법). 고르기: (산출 시전 값 − 재료 값) / 생산법 초가 가장 큰 것(0 이하면 쉼).
export const npcShops = {
  brewer:  {name: '김 주부 술도가', trade: 'brew', recipes: ['makeNuruk', 'brewTakju', 'strainYakju', 'distillSoju'], purse: 3000, hands: 4,
            keep: {nuruk: 2, liquor: 4, clearWine: 4}},
  baker:   {name: '떡전 이씨',      trade: 'cake', recipes: ['steamSiru', 'poundJeol', 'pressOil', 'fryYakgwaCore'], purse: 3000, hands: 3,
            keep: {sesameOil: 2}},
  pasteur: {name: '풀집 장씨',      trade: 'paper', recipes: ['cookPaste', 'pasteJangji'], purse: 2000, hands: 1,
            keep: {ricePaste: 2}}
};
// 바깥 흐름(사용자 2026-12-07: 한성 시전이 세상 전부가 아니다): 시전이 열린 매 정시(07~19시)마다
//   재고가 평소 재고(값이 최저~평소 값 가운데가 되는 재고)를 넘으면 그 넘친 몫의 pull만큼 바깥 장사꾼(객상)이 사 가고,
//   이미 시전에 나온 적 있는 물건이 평소 재고 × importTo보다 적으면 모자란 몫의 pull만큼 들여온다.
//   그래서 플레이어·NPC 없이도 값은 큰 흐름(평소 값 근처)으로 돌아오고, 플레이어·NPC는 그 위에서 하루쯤 값을 흔든다.
//   들여오는 쪽은 평소의 importTo까지만이라 생산자(플레이어) 몫을 남긴다.
export const outsideTrade = {pull: 0.1, importTo: 0.25};
export const npcRules = {
  sellEvery: 20,      // 물품 하나를 시전에 내놓는 간격(게임초 = 분)
  floor: 1.15,        // 시전 값이 최저값(min) × floor 미만이면 팔지 않고 쌓아 둔다
  stockCap: 12,       // 제 창고에 keep 밖으로 이만큼 쌓이면 그 물건은 더 만들지 않는다
  buyCap: 0.5,        // 한 번에 재료를 살 때 지갑의 이 비율까지만 쓴다
  purseKeep: 2        // 자정에 지갑을 시작 지갑의 이 배수로 줄인다(번 돈은 주인 집으로)
};

// 위임 수수료(E-9b): 위임(manager)이 시전에 판 매출에서 이 비율을 관리 수수료로 뗀다(뗀 돈은 사라짐).
// 사용자 2026-12-07 "짐꾼이 너무 자동이면 재미없다 → 위임은 두되 손해 보게". 판매 칸 손님 판매·손으로 하는 심부름에는 없다.
export const mandateFee = 0.2;
// 셈(교역 능력)이 이 값 이상이면 시장 카드에 싼지·비싼지가 보인다. (사용자 2026-12-07: 정확한 되팔이 값은 밸붕, 셈이 높으면 싼지 비싼지만 보임)
export const priceSense = 6;
