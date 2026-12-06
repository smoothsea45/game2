// 장소마다 서 있는 건물의 상태: s.buildings[장소 id] = {type, level, invested, works, product, counter}.
// product: 운영 유형이 지금 만드는 생산품 키(유형 operation.products의 키, level <= 건물 규모), 아니면 null.
// counter: 운영 유형이면 판매 칸 상태 {open, day, served, missed}, 아니면 null(4.6-5).
// 업종의 자리는 여기 하나다. places는 땅·좌표와 시작 유형(initialType)만 가진다.
import {places} from '../world.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {items} from '../data/items.mjs';
import {recipes} from '../data/recipes.mjs';
import {fillText, josa, note} from './steps.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {hiddenItem, lockedProduct} from './mode.mjs';
import {address} from './ledger.mjs';

const isCount = n => Number.isSafeInteger(n) && n >= 0;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const sameKeys = (o, keys) => isObject(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));

// 유형의 생산품 목록 [[키, 정의], …](규모 순서). 운영 유형이 아니면 빈 목록.
// 데이터는 바뀌지 않으므로 유형별로 한 번 만들어 같은 배열을 돌려준다(부르는 쪽은 고치지 않는다).
// 핵심 모드(E-1)는 유형에 coreProducts가 있으면 그것을 쓴다(s를 넘겨야 한다).
const productLists = new Map();
const productTable = (type, s) => {
  const op = buildingTypes[type]?.operation;
  return (s?.mode === 'core' && op?.coreProducts) || op?.products || {};
};
export const productsOf = (type, s = null) => {
  const key = type + (s?.mode === 'core' ? '|core' : '');
  let list = productLists.get(key);
  if (!list) productLists.set(key, list = Object.freeze(Object.entries(productTable(type, s))));
  return list;
};
// 유형의 규모 1 생산품 키. 운영 유형이 아니면 null.
export const baseProduct = (type, s = null) => productsOf(type, s)[0]?.[0] ?? null;

// 판매 칸 상태: 받지 않음(open false), day = 그 숫자를 센 날, served·missed = 그날 산 손님·헛걸음 손님 수.
export const newCounter = () => ({open: false, day: 1, served: 0, missed: 0});
// 판매 칸이 있는 유형: 운영 유형, 또는 판매 칸만 있는 좌판(counterGoods). 좌판은 처음부터 손님을 받는다(open).
const hasCounterType = type => Boolean(buildingTypes[type].operation || buildingTypes[type].counterGoods);
const counterFor = type => (buildingTypes[type].counterGoods && !buildingTypes[type].operation ? {...newCounter(), open: true} : buildingTypes[type].operation ? newCounter() : null);
export const hasCounter = (s, id) => Boolean(s.buildings?.[id]?.counter);
export function freshBuildings() {
  return Object.fromEntries(Object.keys(places).map(id => [id,
    {type: places[id].initialType, level: 1, invested: 0, works: null, product: baseProduct(places[id].initialType), counter: counterFor(places[id].initialType)}]));
}
export const buildingOf = (s, id) => s.buildings?.[id];
export const typeOf = (s, id) => {
  const b = s.buildings && Object.hasOwn(s.buildings, id) ? s.buildings[id] : null;
  return b ? buildingTypes[b.type] : undefined;
};
const levelCount = type => buildingTypes[type].levels?.length ?? 1;

// 고른 생산품으로 편 운영 {recipe, buy, sell, carry}. 유형·생산품마다 한 번 만들어 재사용한다. 운영 없으면 null.
const operations = new WeakMap();
const productDef = (s, id) => {
  const b = s.buildings && Object.hasOwn(s.buildings, id) ? s.buildings[id] : null, op = b && buildingTypes[b.type]?.operation;
  if (!op) return null;
  const table = productTable(b.type, s);
  const key = Object.hasOwn(table, b.product) ? b.product : baseProduct(b.type, s);
  return {op, key, def: table[key]};
};
export function operationOf(s, id) {
  const found = productDef(s, id);
  if (!found) return null;
  const {op, key, def} = found;
  let made = operations.get(def);
  if (!made) operations.set(def, made = {recipe: key, buy: def.buys?.[0] ?? def.buy ?? op.buy, buys: def.buys ?? [def.buy ?? op.buy], sell: def.sell, carry: op.carry});
  return made;
}
// 이 건물 유형 생산품의 물품 키 목록, 지금 생산품 먼저.
// 좌판(counterGoods)은 core에서 보이는(hiddenItem 아님) 물건 중 시전이 사고파는(need > 0) 것 전부.
const stallGoods = (s, id) => (s.mode === 'core' ? Object.keys(coreMarkets[places[id].trade] ?? {}).filter(item => items[item] && coreMarkets[places[id].trade][item].need > 0 && !hiddenItem(s, item)) : []);
export function outputsOf(s, id) {
  if (buildingTypes[s.buildings?.[id]?.type]?.counterGoods) return stallGoods(s, id);
  const op = operationOf(s, id);
  if (!op) return [];
  return [op.sell.item, ...productsOf(s.buildings[id].type, s).map(([, d]) => d.sell.item).filter(item => item !== op.sell.item)];
}
// ---- 핵심 모드 연쇄 생산(E-8) --------------------------------------------------
// 같은 건물이 만들 수 있는 중간재가 모자라면 그 생산법을 먼저 돌린다(소주 <- 약주 <- 탁주 <- 누룩 <- 쌀).
const shelfOf = (s, id, item) => s.ledger.get(address(s.properties[id]?.owner ?? null, id, 'shelf', item));
// 이 건물이 지금 쓸 수 있는 core 생산법 중 item을 내는 것(exclude 제외).
function feedersOf(s, id, item, exclude) {
  const b = s.buildings[id];
  return productsOf(b.type, s).filter(([key, d]) => key !== exclude && d.level <= b.level && !lockedProduct(s, key, id) && Object.hasOwn(recipes[key]?.outputs ?? {}, item)).map(([key]) => key);
}
const MAX_DEPTH = 3;
// 연쇄로 닿는 생산법 키 배열(지금 생산법 먼저). full·운영 없음이면 지금 생산법만(또는 빈 배열).
export function chainOf(s, id) {
  const op = operationOf(s, id);
  if (!op) return [];
  if (s.mode !== 'core') return [op.recipe];
  const seen = [op.recipe];
  const walk = (key, depth) => {
    if (depth >= MAX_DEPTH) return;
    for (const item of Object.keys(recipes[key].inputs)) for (const f of feedersOf(s, id, item, key)) if (!seen.includes(f)) { seen.push(f); walk(f, depth + 1); }
  };
  walk(op.recipe, 0);
  return seen;
}
const stocked = (s, id, key) => Object.entries(recipes[key].inputs).every(([item, qty]) => shelfOf(s, id, item) >= qty);
// 지금 선반으로 돌릴 생산법: 지금 생산법 재료가 다 있으면 그것, 모자라면 모자란 재료를 만드는 생산법(재귀 3), 못 하면 지금 생산법(재료 대기).
export function batchRecipe(s, id) {
  const op = operationOf(s, id);
  if (!op) return null;
  if (s.mode !== 'core') return op.recipe;
  const pick = (key, depth, seen) => {
    if (stocked(s, id, key)) return key;
    if (depth >= MAX_DEPTH) return null;
    for (const [item, qty] of Object.entries(recipes[key].inputs)) {
      if (shelfOf(s, id, item) >= qty) continue;
      for (const f of feedersOf(s, id, item, key)) {
        if (seen.includes(f)) continue;
        const r = pick(f, depth + 1, [...seen, f]);
        if (r) return r;
      }
    }
    return null;
  };
  return pick(op.recipe, 0, [op.recipe]) ?? op.recipe;
}
// 핵심 모드(E-6·E-8): 연쇄의 어느 생산법이든 재료가 되는 이 건물 생산품(누룩·탁주·약주·한지 등)은 위임 짐꾼·판매 칸 채우기가 팔러 가져가지 않고 선반에 남긴다.
export function keptOnShelf(s, id, item) {
  return s.mode === 'core' && chainOf(s, id).some(key => Object.hasOwn(recipes[key].inputs, item));
}
// 매입 후보 목록(지금 생산품). full은 op.buy 하나.
export const buysOf = (s, id) => {
  const op = operationOf(s, id);
  return op ? (s.mode === 'core' ? op.buys : [op.buy]) : [];
};
// 선반이 이 수량 이하면 그 재료를 다시 산다: 연쇄 생산법들의 그 물품 재료 최대 수보다 하나 적게는 한 번 분량이 못 된다.
export function restockLevel(s, id, buy) {
  const most = Math.max(0, ...chainOf(s, id).map(key => recipes[key].inputs[buy.item] ?? 0));
  return Math.max(buy.restockBelow, (most || 1) - 1);
}
// 지금 사 올 재료 한 가지. full은 operationOf(...).buy. core는 인수대에 물건이 있는 첫 항목 → 선반이 모자란 첫 항목 → 첫 항목.
export function buyOf(s, id) {
  const op = operationOf(s, id);
  if (!op) return null;
  if (s.mode !== 'core') return op.buy;
  const owner = s.properties[id]?.owner ?? null, list = op.buys;
  return list.find(b => s.ledger.get(address(owner, places[id].trade, 'pickup', b.item, id)) > 0)
    ?? list.find(b => shelfOf(s, id, b.item) <= restockLevel(s, id, b)) ?? list[0];
}
// 유형 문구(words)에 지금 생산품의 문구를 덮고, {out}·{unit}(물품 이름·단위)과 vars를 채운다. item: 말하는 물품(기본 지금 생산품).
export function wordsOf(s, id, key, vars = {}, item = null) {
  const found = productDef(s, id), thing = items[item ?? found.def.sell.item];
  const type = typeOf(s, id);
  return fillText({...(s.mode === 'core' && type.coreWords ? type.coreWords : type.words), ...found.def.words}[key], {out: thing.name, unit: thing.unit, ...vars});
}

// 공사 계획: 신축(지금 빈터 -> build가 있는 유형, 규모 1) 또는 증축(같은 유형, 규모 + 1).
function validWorks(b, works) {
  if (!sameKeys(works, ['to', 'left', 'total']) || !sameKeys(works.to, ['type', 'level'])) return false;
  const {to, left, total} = works;
  if (!Number.isFinite(left) || !Number.isFinite(total) || !(left > 0 && left <= total)) return false;
  if (typeof to.type !== 'string' || !Object.hasOwn(buildingTypes, to.type)) return false;
  if (b.type === 'lot') return to.type !== 'lot' && Boolean(buildingTypes[to.type].build) && to.level === 1;
  return to.type === b.type && Number.isSafeInteger(to.level) && to.level === b.level + 1 && to.level <= levelCount(b.type);
}
// 핵심 모드 생산품 표(coreProducts)가 있는 유형(양조·떡)은 옛 full 생산품 키를 쓰던 건물의 생산품을 core 첫 생산품으로 바꾼다.
// fresh(freshBuildings는 모드를 몰라 full 표로 만든다)와 옛 core 저장(E-6 앞)을 불러올 때 쓴다.
export function settleCoreProducts(s) {
  for (const b of Object.values(s.buildings)) {
    const op = buildingTypes[b.type]?.operation;
    if (op?.coreProducts && !Object.hasOwn(op.coreProducts, b.product) && (b.product === null || Object.hasOwn(op.products, b.product))) b.product = baseProduct(b.type, s);
  }
}
const BUILDING_KEYS = ['type', 'level', 'invested', 'works', 'product', 'counter'];
function validBuilding(b, s) {
  if (!isObject(b) || typeof b.type !== 'string' || !Object.hasOwn(buildingTypes, b.type)) return false;
  // 호위패(7-1)만 빌려주기 lend(boolean)를 가진다.
  if (!sameKeys(b, b.type === 'guardHouse' ? [...BUILDING_KEYS, 'lend'] : BUILDING_KEYS) || (b.type === 'guardHouse' && typeof b.lend !== 'boolean')) return false;
  if (!Number.isSafeInteger(b.level) || b.level < 1 || b.level > levelCount(b.type) || !isCount(b.invested)) return false;
  const products = buildingTypes[b.type].operation ? productTable(b.type, s) : undefined, counting = hasCounterType(b.type);
  if (!products ? b.product !== null : typeof b.product !== 'string' || !Object.hasOwn(products, b.product) || products[b.product].level > b.level) return false;
  const c = b.counter;
  if (!counting ? c !== null : !sameKeys(c, ['open', 'day', 'served', 'missed']) || typeof c.open !== 'boolean'
    || !Number.isSafeInteger(c.day) || c.day < 1 || !isCount(c.served) || !isCount(c.missed)) return false;
  return b.works === null || validWorks(b, b.works);
}
export function validBuildings(s) {
  const b = s.buildings;
  if (!isObject(b)) return false;
  const ids = Object.keys(places), keys = Object.keys(b);
  return keys.length === ids.length && ids.every(id => Object.hasOwn(b, id) && validBuilding(b[id], s));
}

// 운영 유형 건물의 위임 장부(꺼진 상태). freshMandates와 finishWorks가 같은 모양을 쓴다.
export const newMandate = () => ({enabled: false, manualPause: false, budget: 0, refill: true, sales: 0, spent: 0, income: 0, wages: 0, lastSale: null});

// 공사 시작: works만 설정한다(비용·투자액·기록은 부르는 쪽 몫). labor = 공사 노동초.
export function startWorks(s, place, to, labor) {
  const b = s.buildings[place];
  if (b.works) throw new Error('Works already under way: ' + place);
  b.works = {to: {type: to.type, level: to.level}, left: labor, total: labor};
}
// 증축으로 새로 열린 생산품 문장(없으면 빈 문자열).
function opened(b, s) {
  const fresh = productsOf(b.type, s).find(([, d]) => d.level === b.level);
  return fresh ? ' 이제 ' + items[fresh[1].sell.item].name + '도 만들 수 있다.' : '';
}
// 공사 완료: 업종·규모 교체, works = null, 운영 유형이 되면 위임 장부 생성, 기록.
export function finishWorks(s, place) {
  const b = s.buildings[place], {to} = b.works, built = to.type !== b.type;
  Object.assign(b, {type: to.type, level: to.level, works: null});
  if (built) { b.product = baseProduct(b.type, s); b.counter = counterFor(b.type); }
  if (b.type === 'guardHouse') b.lend ??= Boolean(s.families[s.properties[place]?.owner]?.ai);   // 새 호위패: AI 소유는 빌려줌, 플레이어 소유는 끔
  else delete b.lend;
  if (buildingTypes[b.type].operation && !s.mandates[place]) s.mandates[place] = newMandate();
  const name = buildingTypes[b.type].name;
  note(s, built ? places[place].name + '에 ' + name + josa(name, '이/가') + ' 지어졌다.'
    : places[place].name + '의 ' + name + ' 증축을 마쳤다(규모 ' + b.level + ').' + opened(b, s));
}
