// 핵심 모드 경제(E-1, docs/CORE2.md 2·4·9·10절). full 모드는 data/markets.mjs·옛 값을 그대로 쓴다.
// 돈 단위: 엽전 푼(정수). 화면은 "n냥 m푼"(1냥 = 100푼, engine/money.mjs). 하루 = 1440게임초(engine/time.mjs).
// 값은 출발점이다. 측정 기록은 docs/PROGRESS.md E-1 결과.

// 시장 규칙(core): markets.mjs와 같은 뜻 + step·season·fair·band.
//   bid(파는 값) = clamp(base − floor(재고 / perUnits) × step, min, max), 그다음 하루 띠(어제 마감값 ± band) 안으로.
//   ask(사는 값) = bid + spread. need = 인구 100명당 하루 소비량(시전이 열린 07~19시에 나눠 먹는다).
//   restockDaily·cap = 새벽 05:00 수레 입고(E-2에서 NPC 농가 수레로 바뀐다).
//   season = [봄, 여름, 가을, 겨울] 수요 배수(하루 = 한 철). restockSeason = 입고 배수.
export const coreMarketRules = {
  band: 0.15,          // 하루 값 변동 상한: 어제 마감값의 ±15%
  fair: 2,             // 오일장 날 수요(손님) 배수
  visits: 6            // 판매 칸 손님: 인구 100명당 하루(옛 1.5 × 하루 4배)
};
const raw = (base, min, perUnits, spread, restockDaily, cap, need = 0, extra = {}) =>
  ({base, perUnits, min, max: base, spread, need, restockDaily, cap, step: 1, ...extra});
const good = (base, min, perUnits, spread, need, extra = {}) => ({base, perUnits, min, max: base, spread, need, step: 1, ...extra});
export const coreMarkets = {
  market: {
    // 원재료: 새벽 수레가 들여온다.
    bark:     raw(14, 6, 4, 2, 40, 70),
    rice:     raw(20, 10, 6, 2, 60, 100, 8, {restockSeason: [1, 0.8, 1.5, 0.9]}),
    honey:    raw(60, 30, 2, 5, 12, 20, 1),
    sesame:   raw(24, 12, 3, 2, 24, 36, 1),
    charcoal: raw(30, 14, 3, 3, 24, 36, 3, {season: [0.8, 0.5, 1, 1.8]}),
    // 중간재
    paper:     good(80, 25, 2, 4, 30, {season: [1.3, 1, 1, 0.9]}),
    ricePaste: good(20, 8, 3, 2, 1),
    nuruk:     good(70, 35, 2, 4, 1),
    sesameOil: good(120, 60, 2, 6, 2),
    // 완제품
    thickPaper: good(280, 120, 1, 10, 6, {season: [1.3, 1, 1, 0.9]}),
    liquor:     good(70, 30, 2, 4, 10, {season: [1, 1.5, 1, 0.8]}),
    clearWine:  good(200, 90, 1, 8, 3, {season: [1, 0.9, 1.2, 1.1]}),
    soju:       good(520, 240, 1, 20, 1, {season: [0.8, 0.7, 1, 1.6]}),
    riceCake:   good(40, 18, 2, 3, 10, {season: [1, 0.9, 1.5, 1]}),
    jeolpyeon:  good(70, 30, 2, 4, 4, {season: [1.1, 1, 1.3, 0.9]}),
    yakgwa:     good(200, 90, 1, 8, 2, {season: [0.9, 0.8, 1.1, 1.5]}),
    // 품일: 60게임초(1시간) 일하고 60푼
    labor: {seconds: 60, pay: 60}
  }
};

// 물건 세 층(docs/CORE2.md 2절, 처음 업종 지물·양조·떡).
export const tiers = {
  raw: ['bark', 'rice', 'honey', 'sesame', 'charcoal'],
  middle: ['paper', 'ricePaste', 'nuruk', 'sesameOil'],
  final: ['thickPaper', 'liquor', 'clearWine', 'soju', 'riceCake', 'jeolpyeon', 'yakgwa']
};
// 업종별 생산법(data/recipes.mjs 키). 지물은 한지 공방이 쓰고, 양조·떡은 E-2 NPC 가게·E-7 새 사업이 쓴다.
export const trades = {
  paper: ['hanji', 'cookPaste', 'pasteJangji'],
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
