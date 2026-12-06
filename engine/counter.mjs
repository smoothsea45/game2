// 건물 판매 칸·손님 직판(4.6-5). 판매 칸 = 장부 칸 가문:건물:counter:물품. 규칙 수치는 data/counter.mjs.
// 손님은 시각만으로 정한다(난수 없음): 하루 V명, 번호 k = floor(time × V / 360).
import {places} from '../world.mjs';
import {items} from '../data/items.mjs';
import {markets} from '../data/markets.mjs';
import {towns} from '../data/towns.mjs';
import {counter as rules} from '../data/counter.mjs';
import {relations as relationRules} from '../data/relations.mjs';
import {address} from './ledger.mjs';
import {outputsOf, productsOf} from './buildings.mjs';
import {ask} from './market.mjs';
import {addOpinion, neighborsOfTown, reputation, townOfMarket} from './relations.mjs';
import {clock, josa, note} from './steps.mjs';
import {FULL_DAY, openPerDay, openSeconds} from './time.mjs';
import {coreMarketRules, coreMarkets} from '../data/core-economy.mjs';
import {coreAbilities, shiftOf} from '../data/core-abilities.mjs';
import {upgradeEffect} from './upgrades.mjs';
import {coreUpgrades} from '../data/core-upgrades.mjs';

const DAY = FULL_DAY;   // full 시장 수요와 같은 하루(초). core는 시전이 열린 시간에만 손님이 온다(E-1).
const ownerOf = (s, id) => s.properties[id]?.owner ?? null;

export const counterAddress = (s, id, item) => address(ownerOf(s, id), id, 'counter', item);
// 판매 칸 한도: cap × 건물 규모(물품 합계). 채울 때만 본다.
export const counterCap = (s, id) => rules.cap * s.buildings[id].level + upgradeEffect(s, id).cap;   // E-5 판매칸 개선
// 판매 칸의 생산품 합(이 유형 생산품 전부).
export const counterTotal = (s, id) => outputsOf(s, id).reduce((sum, item) => sum + s.ledger.get(counterAddress(s, id, item)), 0);
export const shelfOutputs = (s, id) => outputsOf(s, id).reduce((sum, item) => sum + s.ledger.get(address(ownerOf(s, id), id, 'shelf', item)), 0);
// 채울 양: [[물품, n], …] (생산품 순서, 지금 생산품 먼저). n = min(선반 수량, 남은 자리).
export function fillAmounts(s, id) {
  let room = counterCap(s, id) - counterTotal(s, id);
  const out = [];
  for (const item of outputsOf(s, id)) {
    const n = Math.min(s.ledger.get(address(ownerOf(s, id), id, 'shelf', item)), Math.max(0, room));
    if (n > 0) { out.push([item, n]); room -= n; }
  }
  return out;
}
// 위임 장인이 채울 때인가: 판매 칸 합 <= floor(한도 × refill).
export const needsFill = (s, id) => counterTotal(s, id) <= Math.floor(counterCap(s, id) * rules.refill);

export function setCounterOpen(s, id, open) { s.buildings[id].counter.open = open; }

const townOf = id => places[id].town ?? townOfMarket(places[id].trade);
// 하루 손님 수.
// core(E-3): 그 건물 주인 가문 가주의 매력이 손님 수를 바꾼다(1 → −20% … 10 → +60%, 없으면 3).
export const charmShift = (s, id) => {
  const head = s.people.find(p => p.family === ownerOf(s, id) && p.head === true);
  return shiftOf(head?.abilities?.charm ?? 3, coreAbilities.shift.charm);
};
export const visitsPerDay = (id, s = null) => {
  const V = (towns[townOf(id)]?.population ?? 0) * (s?.mode === 'core' ? coreMarketRules.visits : rules.visits) / 100;
  if (s?.mode !== 'core') return V;
  const k = charmShift(s, id), v = V * upgradeEffect(s, id).visits;
  return k === 0 ? v : v * (1 + k);
};
// 손님이 찾는 물품 목록: 열린 생산품을 거래 시장 need만큼 되풀이(생산품 순서). 유형·규모·시장마다 한 번 만든다.
const wantCache = new Map();
export function wantedList(type, level, market, s = null, id = null) {
  const core = s?.mode === 'core', open = core && id ? upgradeEffect(s, id).products : [], key = type + '|' + level + '|' + market + (core ? '|core' : '') + open.join(',');
  let list = wantCache.get(key);
  if (!list) {
    list = [];
    for (const [key0, def] of productsOf(type, s)) {
      if (def.level > level) continue;
      if (core && Object.hasOwn(coreUpgrades.productUnlock, key0) && !open.includes(key0)) continue;   // 능화판을 들이기 전엔 능화지 손님이 없다(E-5)
      const need = Math.round((core ? coreMarkets : markets)[market]?.[def.sell.item]?.need ?? 0);
      for (let i = 0; i < need; i++) list.push(def.sell.item);
    }
    wantCache.set(key, list);
  }
  return list;
}

// 한 단계의 손님 처리(marketTurn 바로 뒤).
export function counterTurn(s, oldTime) {
  for (const id of Object.keys(s.buildings)) {
    const b = s.buildings[id], c = b.counter;
    if (!c?.open) continue;
    const family = ownerOf(s, id);
    if (family === null) continue;
    const V = visitsPerDay(id, s), core = s.mode === 'core';
    const first = core ? Math.floor(openSeconds(oldTime) * V / openPerDay) : Math.floor(oldTime * V / DAY);
    const last = core ? Math.floor(openSeconds(s.time) * V / openPerDay) : Math.floor(s.time * V / DAY);
    for (let k = first + 1; k <= last; k++) visit(s, id, b, family, k);
  }
}
function visit(s, id, b, family, k) {
  const c = b.counter, today = clock(s).day, market = places[id].trade, town = townOf(id);
  if (c.day !== today) Object.assign(c, {day: today, served: 0, missed: 0});
  const list = wantedList(b.type, b.level, market, s, id);
  if (!list.length) return;
  const item = list[k % list.length], from = counterAddress(s, id, item);
  if (s.ledger.get(from) > 0) {
    let total = ask(s, market, item);
    const rep = reputation(s, town, family);
    if (rep !== 0) total = Math.max(0, total + Math.trunc(total * rep / relationRules.reputation.price));
    s.ledger.consume(from, 1);
    s.families[family].purse += total;
    s.mandates[id].income += total;
    c.served++;
    if (!s.families[family].ai) s.counters.sold += 1;
    return;
  }
  c.missed++;
  const neighborList = neighborsOfTown(town);
  if (neighborList.length) addOpinion(s, neighborList[k % neighborList.length].id, family, -rules.miss);
  if (c.missed === 1 && !s.families[family].ai) {
    const name = items[item].name;
    note(s, places[id].name + '에 ' + name + josa(name, '을/를') + ' 찾는 손님이 빈손으로 돌아갔다.');
  }
}
