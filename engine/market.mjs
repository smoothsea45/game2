// 시장: 값(bid·ask), 여러 개 거래의 차례 값(quote), 하루 수요 소모, 날마다 입고.
// 수요는 값 따라 늘어난다: 단계 시작 때 bid가 base의 1/k 이하면 그 단계 소모가 k배(k = max(1, floor(base / bid))).
// 시장 재고 = 장부 주소 market:<시장>:seller:<물품>. 규칙은 data/markets.mjs, 인구는 data/towns.mjs.
import {markets} from '../data/markets.mjs';
import {towns} from '../data/towns.mjs';
import {address} from './ledger.mjs';
import {baseShift, layered, lotScale, needScale, restockScale} from './event-layer.mjs';
import {coreMarketRules, coreMarkets} from '../data/core-economy.mjs';
import {coreAbilities, shiftOf} from '../data/core-abilities.mjs';
import {FULL_DAY, clockAt, isFairDay, openPerDay, openSeconds, seasonIndex} from './time.mjs';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const DAY = FULL_DAY;   // full 수요 계산의 하루(초)
const core = s => s?.mode === 'core';

// 모드별 시장 규칙(E-1): core는 data/core-economy.mjs(푼), full은 data/markets.mjs(말).
export const rulesOf = (s, market) => (core(s) ? coreMarkets[market] : markets[market]);
export const ruleOf = (s, market, item) => rulesOf(s, market)?.[item];
// 값 공식의 날값(띠·보정 전): clamp(base + d − floor(재고/perUnits) × step, min + d, max + d)
const rawBid = (rule, stock, d = 0) => clamp(rule.base + d - Math.floor(stock / rule.perUnits) * (rule.step ?? 1), d ? Math.max(1, rule.min + d) : rule.min, rule.max + d);
// core 하루 띠: 어제 마감값(s.quotes) ± band. 없으면 띠 없음.
function banded(s, market, item, price) {
  const anchor = s.quotes?.[market]?.[item];
  if (anchor === undefined) return price;
  const b = coreMarketRules.band;
  // 값이 작으면(닥 6푼) ±15%가 1푼도 안 돼 값이 멈춘다: 적어도 하루 ±1푼은 움직이게 한다(E-2).
  return clamp(price, Math.max(1, Math.min(anchor - 1, Math.ceil(anchor * (1 - b)))), Math.max(anchor + 1, Math.floor(anchor * (1 + b))));
}

export const stockOf = (s, market, item) => s.ledger.get(address('market', market, 'seller', item));
// 그날의 권한 효과(5단계 edicts) 중 kind·시장·물품이 맞는 것(없으면 null). edicts가 비면 바로 null.
export const edictOn = (s, kind, market, item) => (s.edicts?.length ? s.edicts.find(e => e.kind === kind && e.market === market && e.item === item) ?? null : null);
// 위임 매입 lot(7-3): AI 가문은 값 오름 사건(흉년) 중 그 물품 값이 base보다 비싸면 절반(최소 1). 그 밖엔 그대로.
export function buyLot(s, family, market, item, lot) {
  if (!s.families[family]?.ai || !s.incidents.active.length) return lot;
  const scale = lotScale(s, market, item);
  return scale < 1 && bid(s, market, item) > ruleOf(s, market, item).base ? Math.max(1, Math.floor(lot * scale)) : lot;
}
// 파는 값(시장이 사 주는 값). stock이 몇 개일 때의 값인지 지정할 수 있다. 물가 고시(fixPrice)가 있으면 그날 base.
// core: 날값을 하루 띠 안으로 넣은 뒤 카드 보정 d를 더한다(장날 좋은 자리 등은 띠 밖 웃돈).
export function bid(s, market, item, stock = stockOf(s, market, item)) {
  const rule = ruleOf(s, market, item);
  const d = layered(s) ? baseShift(s, market, item) : 0;   // 사건·카드 보정(없으면 0)
  if (core(s)) return Math.max(1, banded(s, market, item, rawBid(rule, stock)) + d);
  const toll = s.edicts?.length && edictOn(s, 'toll', market, item) ? 1 : 0;   // 좌수 장세 감면 +1
  if (s.edicts?.length && edictOn(s, 'fixPrice', market, item)) return rule.base + d + toll;
  return rawBid(rule, stock, d) + toll;
}
// 사는 값(시장이 파는 값) = bid + spread
export const ask = (s, market, item, stock = stockOf(s, market, item)) => bid(s, market, item, stock) + ruleOf(s, market, item).spread;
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

// 셈(E-3, core 전용): 사는 값·파는 값 변화율. full·셈 3은 0.
export function tradeShiftOf(s, p) {
  const a = p?.abilities?.trade ?? 3;
  if (s?.mode !== 'core' || a === 3) return {buy: 0, sell: 0};
  return {buy: shiftOf(a, coreAbilities.shift.buy), sell: shiftOf(a, coreAbilities.shift.sell)};
}
// 사기 값 배수(1 + 셈 사기 변화율). full은 1.
export const buyMult = (s, p) => (s?.mode === 'core' ? 1 + tradeShiftOf(s, p).buy : 1);
// p가 n개를 살 때 내는 합계(core 셈 보정 포함). full·셈 3은 quoteBuy와 같다.
export function quoteBuyFor(s, p, market, item, n) {
  const total = quoteBuy(s, market, item, n), mult = buyMult(s, p);
  return mult === 1 ? total : Math.ceil(total * mult - 1e-9);
}
// 한 개씩 차례 ask를 치르며 qty개(재고 한도)를 사되 funds가 모자라면 살 수 있는 만큼만: {qty, total}
// mult(core 셈 보정): 낼 값 = ceil(Σask × mult), funds를 넘지 않는 데까지.
export function affordable(s, market, item, qty, funds, mult = 1) {
  const stock = stockOf(s, market, item);
  let count = 0, total = 0, raw = 0;
  for (let i = 0; i < Math.min(qty, stock); i++) {
    const price = ask(s, market, item, stock - i);
    const cost = mult === 1 ? total + price : Math.ceil((raw + price) * mult - 1e-9);
    if (cost > funds) break;
    raw += price; total = cost; count++;
  }
  return {qty: count, total};
}

// core 수요 배수: 철(하루 = 한 철) × 오일장.
export function coreDemandScale(s, market, item, day = clockAt(s.time, true).day) {
  const rule = ruleOf(s, market, item);
  return (rule?.season?.[seasonIndex(day)] ?? 1) * (isFairDay(day) ? coreMarketRules.fair : 1);
}
// 시장이 속한 고을의 하루 수요(물품 하루 소비량)
export function dailyDemand(market, item, s = null) {
  const rule = core(s) ? coreMarkets[market]?.[item] : markets[market]?.[item];
  const town = Object.values(towns).find(t => t.markets.includes(market));
  if (!rule?.need || !town) return 0;
  return town.population * rule.need / 100 * (layered(s) ? needScale(s, market, item) : 1) * (core(s) ? coreDemandScale(s, market, item) : 1);
}

// 한 단계의 수요 소모량. stock = 그 단계 시작 때(소모 전) 시장 재고. 값이 base의 절반 이하면 두 배, 1/3 이하면 세 배 사 간다.
// core: 시전이 열린 시간(07~19시)에만 하루 수요를 나눠 먹는다. 값은 띠를 거친 bid로 본다.
export function demandDue(market, item, stock, oldTime, newTime, s = null) {
  const demand = dailyDemand(market, item, s);
  if (!demand) return 0;
  const rule = core(s) ? coreMarkets[market][item] : markets[market][item];
  const d = layered(s) ? baseShift(s, market, item) : 0;
  if (core(s)) {
    const k = Math.max(1, Math.floor(rule.base / Math.max(1, bid(s, market, item, stock) - d)));
    return Math.min(stock, k * (Math.floor(openSeconds(newTime) * demand / openPerDay) - Math.floor(openSeconds(oldTime) * demand / openPerDay)));
  }
  const k = Math.max(1, Math.floor((rule.base + d) / rawBid(rule, stock, d)));
  return Math.min(stock, k * (Math.floor(newTime * demand / DAY) - Math.floor(oldTime * demand / DAY)));
}

// 시장 판매 칸 주소는 매 단계 쓰므로 한 번만 만든다(같은 문자열 객체라 장부 조회가 빠르다).
const sellers = {};
const sellerOf = (market, item) => (sellers[market] ??= {})[item] ??= address('market', market, 'seller', item);
// 한 단계의 시장 처리: 수요 소모, 새 날이면 입고. 일급 등 새 날 처리는 부르는 쪽 몫.
export function marketTurn(s, oldTime, newDay) {
  if (core(s)) return coreMarketTurn(s, oldTime, newDay);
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
      const arriving = Math.min(layered(s) ? Math.floor(rule.restockDaily * restockScale(s, market, item)) : rule.restockDaily, rule.cap - stockOf(s, market, item));
      if (arriving > 0) s.ledger.produce(address('market', market, 'seller', item), arriving);
    }
  }
}

// core(E-1): 수요는 열린 시간에만, 자정에 하루 띠 기준(어제 마감값)을 새로 잡는다.
const priced = rules => Object.entries(rules).filter(([, rule]) => rule?.base !== undefined);
function coreMarketTurn(s, oldTime, newDay) {
  for (const [market, rules] of Object.entries(coreMarkets)) {
    for (const [item] of priced(rules)) {
      const seller = sellerOf(market, item);
      const due = demandDue(market, item, s.ledger.get(seller), oldTime, s.time, s);
      if (due > 0) s.ledger.consume(seller, due);
    }
  }
  if (newDay) closeQuotes(s);   // 새벽 원재료 입고는 NPC 농가 수레(engine/npc.mjs, E-2)
}
// 하루 띠 기준값: 지금 값(띠 안, 카드 보정 빼고)을 오늘의 기준으로. 새 판·불러오기에서 없으면 지금 날값.
export function closeQuotes(s) {
  const next = {};
  for (const [market, rules] of Object.entries(coreMarkets)) {
    next[market] = {};
    for (const [item, rule] of priced(rules)) next[market][item] = banded(s, market, item, rawBid(rule, stockOf(s, market, item)));
  }
  s.quotes = next;
}
export function validQuotes(s) {
  if (!core(s)) return s.quotes === undefined;
  if (s.quotes === undefined) { closeQuotes(s); return true; }
  return Object.entries(coreMarkets).every(([market, rules]) => priced(rules).every(([item]) => Number.isSafeInteger(s.quotes?.[market]?.[item]) && s.quotes[market][item] > 0));
}
