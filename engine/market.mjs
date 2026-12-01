// 시장: 값(bid·ask), 여러 개 거래의 차례 값(quote), 하루 수요 소모, 날마다 입고.
// 수요는 값 따라 늘어난다: 단계 시작 때 bid가 base의 1/k 이하면 그 단계 소모가 k배(k = max(1, floor(base / bid))).
// 시장 재고 = 장부 주소 market:<시장>:seller:<물품>. 규칙은 data/markets.mjs, 인구는 data/towns.mjs.
import {markets} from '../data/markets.mjs';
import {towns} from '../data/towns.mjs';
import {address} from './ledger.mjs';
import {baseShift, lotScale, needScale, restockScale} from './event-layer.mjs';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const DAY = 360;   // 수요 계산의 하루(초)

export const stockOf = (s, market, item) => s.ledger.get(address('market', market, 'seller', item));
// 그날의 권한 효과(5단계 edicts) 중 kind·시장·물품이 맞는 것(없으면 null). edicts가 비면 바로 null.
export const edictOn = (s, kind, market, item) => (s.edicts?.length ? s.edicts.find(e => e.kind === kind && e.market === market && e.item === item) ?? null : null);
// 위임 매입 lot(7-3): AI 가문은 값 오름 사건(흉년) 중 그 물품 값이 base보다 비싸면 절반(최소 1). 그 밖엔 그대로.
export function buyLot(s, family, market, item, lot) {
  if (!s.families[family]?.ai || !s.incidents.active.length) return lot;
  const scale = lotScale(s, market, item);
  return scale < 1 && bid(s, market, item) > markets[market][item].base ? Math.max(1, Math.floor(lot * scale)) : lot;
}
// 파는 값(시장이 사 주는 값). stock이 몇 개일 때의 값인지 지정할 수 있다. 물가 고시(fixPrice)가 있으면 그날 base.
export function bid(s, market, item, stock = stockOf(s, market, item)) {
  const rule = markets[market][item];
  const d = s.incidents?.active.length ? baseShift(s, market, item) : 0;   // 사건 보정(없으면 0)
  const toll = s.edicts?.length && edictOn(s, 'toll', market, item) ? 1 : 0;   // 좌수 장세 감면 +1
  if (s.edicts?.length && edictOn(s, 'fixPrice', market, item)) return rule.base + d + toll;
  return clamp(rule.base + d - Math.floor(stock / rule.perUnits), d ? Math.max(1, rule.min + d) : rule.min, rule.max + d) + toll;
}
// 사는 값(시장이 파는 값) = bid + spread
export const ask = (s, market, item, stock = stockOf(s, market, item)) => bid(s, market, item, stock) + markets[market][item].spread;
// n개를 한 개씩 차례로 팔 때 합계. i번째는 재고가 (현재 + i)일 때 bid.
export function quoteSell(s, market, item, n) {
  const stock = stockOf(s, market, item);
  let total = 0;
  for (let i = 0; i < n; i++) total += bid(s, market, item, stock + i);
  return total;
}
// 살 수 있는 수: 시장 재고가 한도.
export const buyable = (s, market, item, n) => Math.min(n, stockOf(s, market, item));
// n개를 한 개씩 차례로 살 때 합계(재고가 모자라면 살 수 있는 만큼의 합). i번째는 재고가 (현재 − i)일 때 ask.
export function quoteBuy(s, market, item, n) {
  const stock = stockOf(s, market, item);
  let total = 0;
  for (let i = 0, k = buyable(s, market, item, n); i < k; i++) total += ask(s, market, item, stock - i);
  return total;
}

// 한 개씩 차례 ask를 치르며 qty개(재고 한도)를 사되 funds가 모자라면 살 수 있는 만큼만: {qty, total}
export function affordable(s, market, item, qty, funds) {
  const stock = stockOf(s, market, item);
  let count = 0, total = 0;
  for (let i = 0; i < Math.min(qty, stock); i++) {
    const price = ask(s, market, item, stock - i);
    if (total + price > funds) break;
    total += price; count++;
  }
  return {qty: count, total};
}

// 시장이 속한 고을의 하루 수요(물품 하루 소비량)
export function dailyDemand(market, item, s = null) {
  const rule = markets[market]?.[item];
  const town = Object.values(towns).find(t => t.markets.includes(market));
  return rule?.need && town ? town.population * rule.need / 100 * (s?.incidents?.active.length ? needScale(s, market, item) : 1) : 0;
}

// 한 단계의 수요 소모량. stock = 그 단계 시작 때(소모 전) 시장 재고. 값이 base의 절반 이하면 두 배, 1/3 이하면 세 배 사 간다.
export function demandDue(market, item, stock, oldTime, newTime, s = null) {
  const demand = dailyDemand(market, item, s);
  if (!demand) return 0;
  const rule = markets[market][item];
  const d = s?.incidents?.active.length ? baseShift(s, market, item) : 0;
  const k = d === 0 ? Math.max(1, Math.floor(rule.base / clamp(rule.base - Math.floor(stock / rule.perUnits), rule.min, rule.max)))
    : Math.max(1, Math.floor((rule.base + d) / clamp(rule.base + d - Math.floor(stock / rule.perUnits), Math.max(1, rule.min + d), rule.max + d)));
  return Math.min(stock, k * (Math.floor(newTime * demand / DAY) - Math.floor(oldTime * demand / DAY)));
}

// 시장 판매 칸 주소는 매 단계 쓰므로 한 번만 만든다(같은 문자열 객체라 장부 조회가 빠르다).
const sellers = {};
const sellerOf = (market, item) => (sellers[market] ??= {})[item] ??= address('market', market, 'seller', item);
// 한 단계의 시장 처리: 수요 소모, 새 날이면 입고. 일급 등 새 날 처리는 부르는 쪽 몫.
export function marketTurn(s, oldTime, newDay) {
  for (const [market, rules] of Object.entries(markets)) {
    for (const [item, rule] of Object.entries(rules)) {
      if (rule?.base === undefined) continue;
      const seller = sellerOf(market, item);
      const due = demandDue(market, item, s.ledger.get(seller), oldTime, s.time, s);
      if (due > 0) s.ledger.consume(seller, due);
    }
  }
  if (!newDay) return;
  for (const [market, rules] of Object.entries(markets)) {
    for (const [item, rule] of Object.entries(rules)) {
      if (!rule?.restockDaily) continue;
      const arriving = Math.min(s.incidents.active.length ? Math.floor(rule.restockDaily * restockScale(s, market, item)) : rule.restockDaily, rule.cap - stockOf(s, market, item));
      if (arriving > 0) s.ledger.produce(address('market', market, 'seller', item), arriving);
    }
  }
}
