// 화면이 읽는 함수(상태를 바꾸지 않는다). 시세판·수레 장부·위임 장부 합계·일지 가문 머리.
import {places} from './world.mjs';
import {items} from './data/items.mjs';
import {markets} from './data/markets.mjs';
import {towns} from './data/towns.mjs';
import {capacityOf, cartRules} from './data/vehicles.mjs';
import {labor} from './data/labor.mjs';
import {ask, bid, dailyDemand, quoteSell, stockOf, ruleOf} from './engine/market.mjs';
import {operationOf, ownerOf} from './engine/actions.mjs';
import {clock} from './engine/steps.mjs';
import {daysToFair} from './engine/time.mjs';
import {kin as kinRules} from './data/kin.mjs';


// ---- 시세판 -----------------------------------------------------------------------------
// 값 따라 늘어나는 수요 배수: 단계 시작 때 bid가 base의 1/k 이하면 k배(engine/market.mjs demandDue와 같은 식).
export function demandMultiplier(s, market, item) {
  return Math.max(1, Math.floor(ruleOf(s, market, item).base / bid(s, market, item)));
}
// 고을마다 {town, market, rows[{item, name, unit, bid, ask, stock, daily, multiplier}]}
export function marketBoard(s) {
  return Object.values(towns).map(town => ({
    town: town.name,
    market: town.markets[0],
    rows: Object.keys(markets[town.markets[0]]).filter(item => markets[town.markets[0]][item]?.base !== undefined).map(item => {
      const market = town.markets[0];
      return {item, name: items[item].name, unit: items[item].unit, bid: bid(s, market, item), ask: ask(s, market, item),
        stock: stockOf(s, market, item), daily: dailyDemand(market, item), multiplier: demandMultiplier(s, market, item)};
    })
  }));
}
// 직판·운송 비교: 가문 운영 건물마다 생산물 수레 용량만큼을 현지에서 팔 때와, 다른 고을 시장에서 팔고 수레꾼 하루 일급을 뺄 때.
// diff = (다른 시장 quoteSell − 일급) − 현지 quoteSell. 다른 시장 후보가 없으면 null.
export function haulComparison(s, family = 'player') {
  const rows = [];
  for (const id of Object.keys(s.buildings)) {
    const op = operationOf(s, id);
    if (!op || ownerOf(s, id) !== family || !places[id].trade) continue;
    const first = Object.values(s.routes).find(r => r.base === id), item = op.sell.item, qty = capacityOf(first?.kind ?? cartRules.free), local = places[id].trade;
    let best = null;
    for (const market of Object.keys(markets)) {
      if (market === local || markets[market][item]?.base === undefined) continue;
      const total = quoteSell(s, market, item, qty), net = total - labor.wage;
      if (!best || net > best.net) best = {market, total, wage: labor.wage, net};
    }
    const direct = quoteSell(s, local, item, qty);
    rows.push({id, item, qty, local, direct, best, diff: best ? best.net - direct : null});
  }
  return rows;
}

// ---- 수레 장부 ----------------------------------------------------------------------------
// 운송 이익 = 수입 − 포기한 현지 판매값 − 임금 − 매입
export const routeProfit = r => r.income - r.forgone - r.wages - r.spent;
export const playerRoutes = (s, family = 'player') => Object.entries(s.routes).filter(([, r]) => r.family === family);
// 건물 위임 장부 + 노선 수입. 수레가 건물 생산물을 싣고 가면 판매가 노선 수입으로만 잡혀 위임 income이 0일 수 있다.
export function buildingBooks(s, id) {
  const m = s.mandates[id];
  const routes = Object.entries(s.routes).filter(([, r]) => r.from === id && r.family === ownerOf(s, id));
  const routeIncome = routes.reduce((sum, [, r]) => sum + r.income, 0);
  const mandateProfit = m.income - m.spent - m.wages;
  return {mandateProfit, routeIncome, total: mandateProfit + routeIncome, routes: routes.map(([rid]) => rid),
    active: routes.some(([, r]) => r.enabled && r.driver !== null)};
}

// ---- 일지 가문 머리 -------------------------------------------------------------------------
// 엔진 기록 줄 문구는 그대로 두고 화면에서만 붙인다. 줄에 AI 가문 건물 이름이나 그 가문 사람 이름이 나오면 그 가문 이름.
export function logFamily(s, text) {
  let found = null, at = Infinity;
  const consider = (family, word) => {
    const i = word ? text.indexOf(word) : -1;
    if (i >= 0 && i < at) { at = i; found = family; }
  };
  for (const [family, f] of Object.entries(s.families)) {
    if (!f.ai) continue;
    for (const id of Object.keys(s.properties)) if (s.properties[id].owner === family) consider(family, places[id].name);
    for (const p of s.people) if (p.family === family) consider(family, p.name);
  }
  return found ? s.families[found].name : null;
}
export const logLine = (s, text) => { const head = logFamily(s, text); return head ? head + ' · ' + text : text; };

// ---- 3-4 연도·철, 인물 모습 -------------------------------------------------------------------
export const seasons = ['봄', '여름', '가을', '겨울'];
// 철 = (날 − 1) mod 4. 한 날이 한 철이다.
export const seasonOf = day => seasons[(((day - 1) % 4) + 4) % 4];
export const yearText = s => s.year + '년 · ' + seasonOf(clock(s).day);
// 핵심 모드 달력(E-1): 하루 = 한 철, 4일 = 1년(연도는 화면 표시만, 노화 없음) · 오일장.
export function calendarText(s) {
  const day = clock(s).day, left = daysToFair(day);
  return seasonOf(day) + ' · ' + (left === 0 ? '장날' : left === 1 ? '내일 장날' : '장날 ' + left + '일 뒤');
}
// 핵심 모드 연도(화면 표시만): 4일 = 1년.
export const coreYear = s => s.year + Math.floor((clock(s).day - 1) / 4);
// 장면에 그릴 모습: 여성 가족은 'woman', 성인 기준 미만 아이는 0.65배. 엔진 상태(look)는 건드리지 않는다.
export function appearance(s, p) {
  if (!p.kin) return {look: p.look, scale: 1};
  return {look: p.kin.sex === 'f' ? 'woman' : p.look, scale: s.year - p.kin.born < kinRules.adult ? 0.65 : 1};
}
