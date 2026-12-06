// 인물 짐 규칙(4.5단계). 짐은 장부 칸 carryAddress(p, item)이고, 여기는 칸 수·거래 인물·집기 출처·내려놓을 곳만 정한다.
// 칸 규칙은 거래 인물(가주·성인 가족)의 사기·집기에만 건다. 짐꾼 운반량은 직무 규칙으로 따로다.
import {places} from '../world.mjs';
import {items} from '../data/items.mjs';
import {markets} from '../data/markets.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {pack} from '../data/pack.mjs';
import {carts} from '../data/vehicles.mjs';
import {kin as kinRules} from '../data/kin.mjs';
import {address} from './ledger.mjs';
import {operationOf, outputsOf, typeOf, hasCounter, buysOf} from './buildings.mjs';
import {ability, ageOf} from './kin.mjs';
import {carried} from './steps.mjs';

const ownerOf = (s, id) => s.properties[id]?.owner ?? null;
const familyShops = (s, family) => Object.keys(s.buildings).filter(id => operationOf(s, id) && ownerOf(s, id) === family);

// 거래 인물: 가주 또는 성인 가족. 미성년·고용인은 아니다.
export const isTrader = (p, s) => p.head === true || (Boolean(p.kin) && ageOf(s, p) >= kinRules.adult);

// 짐 칸 수: 기본 칸 + floor(힘이 기본값을 넘은 만큼 / 2) + 장골 특성 1칸. 능력이 없는 인물은 기본 칸.
export const slotsOf = p => pack.slots.base
  + Math.floor(Math.max(0, (p?.abilities ? ability(p, pack.slots.ability) : kinRules.abilityRange.base) - kinRules.abilityRange.base) / pack.slots.per)
  + (p?.traits?.includes(pack.slots.trait) ? 1 : 0);
export const slotsUsed = (s, p) => Object.values(carried(s, p)).reduce((a, n) => a + Math.ceil(n / pack.stack), 0);
// 수레꾼이면 그 수레 종류의 {slots, stack}, 아니면 null.
export const cartSpec = (s, p) => {
  const kind = p.job?.as === 'carter' ? s.routes?.[p.job.route]?.kind : null;
  return kind && Object.hasOwn(carts, kind) ? carts[kind] : null;
};
// 이 물품을 더 담을 수 있는 수: 빈 칸 × stack + 그 물품의 덜 찬 칸 남은 수. 수레꾼은 수레의 칸·stack으로 센다.
export function room(s, p, item) {
  const spec = cartSpec(s, p), stack = spec?.stack ?? pack.stack, slots = spec?.slots ?? slotsOf(p);
  const held = carried(s, p), have = held[item] ?? 0;
  const used = Object.values(held).reduce((a, n) => a + Math.ceil(n / stack), 0);
  return Math.max(0, slots - used) * stack + (Math.ceil(have / stack) * stack - have);
}

export const marketHere = p => (p.at && Object.hasOwn(markets, p.at) ? p.at : null);
export const hasShelf = (s, p) => Boolean(p.at) && ownerOf(s, p.at) === p.family && Boolean(typeOf(s, p.at)?.storage.includes('shelf'));
// 시장이 사고 파는 물품인지.
// core(E-1)는 data/core-economy.mjs 규칙으로 본다.
export const tradedAt = (market, item, s = null) => (s?.mode === 'core' ? coreMarkets : markets)[market]?.[item]?.base !== undefined;
// 이 시장에서 그 물품의 매입 단위: 가문 공방 중 이 시장에서 그 물품을 사는 곳의 buy.lot, 없으면 pack.lot.
export function lotOf(s, family, market, item) {
  for (const id of familyShops(s, family)) {
    const buy = buysOf(s, id).find(b => b.item === item);
    if (places[id].trade === market && buy) return buy.lot;
  }
  return pack.lot;
}

// 집기 출처: 서 있는 곳의 자기 가문 칸. [{holder:'shelf'|'counter'|'stall'|'pickup', item, tag?, from, count}] (수량 0인 칸은 뺀다)
export function sources(s, p) {
  const out = [], push = (holder, item, from, tag) => {
    const count = s.ledger.get(from);
    if (count > 0 && !out.some(o => o.from === from)) out.push({holder, item, ...(tag ? {tag} : {}), from, count});
  };
  if (!p.at) return out;
  if (hasShelf(s, p)) for (const item of Object.keys(items)) push('shelf', item, address(p.family, p.at, 'shelf', item));
  if (hasShelf(s, p) && hasCounter(s, p.at)) for (const item of outputsOf(s, p.at)) push('counter', item, address(p.family, p.at, 'counter', item));
  const market = marketHere(p);
  if (market) for (const shop of familyShops(s, p.family)) {
    if (places[shop].trade !== market) continue;
    const op = operationOf(s, shop);
    for (const item of outputsOf(s, shop)) push('stall', item, address(p.family, market, op.sell.role, item));
    for (const b of buysOf(s, shop)) push('pickup', b.item, address(p.family, market, 'pickup', b.item, shop), shop);
  }
  return out;
}
// 내려놓을 곳: 장부 주소 또는 null. 자기 건물 → 선반, 시장 → 판매 물품이면 매대, 매입 물품이면 인수대.
export function dropTarget(s, p, item) {
  if (!p.at) return null;
  // 좌판(판매 칸만 있는 자기 건물): 팔 물건은 곧장 판매 칸에 올린다(한도는 채울 때만 보므로 일단 올림).
  if (hasShelf(s, p)) return typeOf(s, p.at).counterGoods && outputsOf(s, p.at).includes(item) ? address(p.family, p.at, 'counter', item) : address(p.family, p.at, 'shelf', item);
  const market = marketHere(p);
  if (!market) return null;
  const shops = familyShops(s, p.family).filter(id => places[id].trade === market);
  const sells = shops.find(id => outputsOf(s, id).includes(item));
  if (sells) return address(p.family, market, operationOf(s, sells).sell.role, item);
  const buys = shops.find(id => buysOf(s, id).some(b => b.item === item));
  return buys ? address(p.family, market, 'pickup', item, buys) : null;
}
