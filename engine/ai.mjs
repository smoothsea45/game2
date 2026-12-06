// AI 가문. families[id].ai 이름으로 등록한 함수가 가문 단위로 매 tick 불린다(싸게 끝나야 한다).
// AI 가주는 플레이어와 같은 규칙의 명령 경로 act(s, p, cmd, target)로만 행동한다(simulation.mjs가 넘겨 준다).
//
// 'merchant'
//   상시(매 tick): 그 가문 운영 건물의 위임을 켜고 운영비가 재료 2회분보다 모자라면 지갑에서 채운다(예비 10말은 남김).
//     켜진 시장 출발 노선의 운영비도 같은 방식으로 채운다.
//   날마다 판단(t >= 615, 새 날 첫 tick, 가문마다 하루 하나): 규칙 1~5 중 실행할 수 있는 첫 규칙 하나.
//     장소가 필요한 일은 families[id].goal = {action, target, at}에 적고, 가주가 at으로 걸어가 도착하면 act로 실행한 뒤 goal = null.
//   생애 규칙(t >= 615, goal이 비었을 때, 정수 초를 넘는 step에서만): 4 교육 → 1 구혼 → 2 자녀. 구혼·자녀는 goal에 {…, person}을 적고 그 가족이 걸어가 행동한다.
//     3 빈 직무 자리는 고용 전에 놀고 있는 미혼 성인 가족을 무급 배정한다(ruleHire).
//   관직 규칙(5-3, t >= 615, 관계 규칙 다음·생애 규칙 앞): 출석 복구 → 1 납속 → 2 지원·출석 → 3 금난전 → 4 물가 고시(officeRules).
//   공작·송사 규칙(6-3, t >= 615): 1 출석(매 tick, 재판 120초 전 원고·피고를 관아로, goal을 덮어씀) · 관직 규칙 다음, goal이 비었을 때 정수 초에 한 번:
//     2 고소(피해 사건, 먼저 탐문 → 예상 점수 ≥ 4면 가주가 관아에서 sue) · 3 회유(피고로 잡힌 재판의 증인에게 선물, 재판 날까지 침묵 문턱에 닿을 수 있을 때만)
//     4 호위(당한 사건이 있으면 그 건물 guard 또는 당한 사람 escort 1명, 가문당 1) · 5 공작(하루 한 번, 상대 호감 ≤ -30 또는 순자산 2배·지갑 ≥ 60:
//     본 사람 없는 길 위 수레꾼이면 rob, 아니면 지킴 없는 건물 wreck — 7-3: 피해 가문 직원만 있으면 망친다). 형 집행 중인 사람은 모든 규칙에서 건너뛴다(ableHead, 각 pursue에서 goal을 버림).
//   경제 규칙(7-3, 날마다 판단 안) 순서: 1 해고(공사 끝난 목수 포함) → 장물(강탈 사건 다음 날 그 고을 시장에서 판다) → 역병 약 생산 → 3일 연속 적자 건물 매각(마지막 건물 제외) →
//     2 고용(공사 중 목수, 두 번째 수레) → 3 물품 → 증축(지갑 ≥ 증축비 + 80, 생산품이 하루 안에 빔) → 4 매입(판 건물은 되사지 않음).
//     판단 첫머리에 장부 하루 손익을 센다(tally: 위임 장부 mark·losing, 노선 mark·gain).
//   시나리오 가문의 aiFrom(초) 전에는 위 모두를 하지 않는다.
import {places, activeScenario, distance} from '../world.mjs';
import {items} from '../data/items.mjs';
import {markets} from '../data/markets.mjs';
import {coreMarkets} from '../data/core-economy.mjs';
import {labor} from '../data/labor.mjs';
import {capacityOf, cartRules, carts} from '../data/vehicles.mjs';
import {operationOf, ownerOf, askingOf, parked} from './actions.mjs';
import {courtOf, scoreParts, sueBar, askLeft} from './court.mjs';
import {isPatrol, patrolsNear} from './patrol.mjs';
import {deadlineOf, finished, guardOf, seenAt, serving, wreckable} from './crime.mjs';
import {exiled} from './body.mjs';
import {evidence, law} from '../data/law.mjs';
import {changeMandate} from './manager.mjs';
import {address} from './ledger.mjs';
import {cartsAt, changeRoute} from './trade.mjs';
import {bid, quoteBuy, quoteSell, stockOf} from './market.mjs';
import {salePrice} from './sale.mjs';
import {events as eventDefs} from '../data/events.mjs';
import {isHired, lendFee, lendGuard, vacancies, waitingGuard} from './payroll.mjs';
import {ageOf, courtPoints, fertileAge, isSuitor, marketOf, nextHeir, residentOf, spouseOf} from './kin.mjs';
import {courtWays, kin as kinRules, openCallings} from '../data/kin.mjs';
import {outputsOf, productsOf, typeOf} from './buildings.mjs';
import {rankBar} from './rank.mjs';
import {setCounterOpen} from './counter.mjs';
import {carried, cargoCount, carryAddress, clock, headOf} from './steps.mjs';
import {room} from './pack.mjs';
import {relations as relationRules} from '../data/relations.mjs';
import {towns} from '../data/towns.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {nearMarket} from '../walkers.mjs';
import {giftedToday, giftsToday, opinionOf, presentGain, reputation, townOfMarket, neighborHere, witnesses} from './relations.mjs';
import {slandered} from './rumors.mjs';
import {offices as officeDefs, appoint, powers as powersDef} from '../data/offices.mjs';
import {nextRank} from './rank.mjs';
import {applyBar, officeOf, sponsorOf} from './offices.mjs';
import {coreAi, isCore} from './mode.mjs';

const PURSE_RESERVE = 10;
const evidenceVerdict = evidence.verdict;
const JUDGE_FROM = 615;          // 3일째 아침(골든 대본 시간 밖)
const isMarket = id => typeof id === 'string' && Object.hasOwn(markets, id);

// 판단 기록(보고·시험용). 상태에는 넣지 않는다. setAiTrace(fn)로 받는다: fn({day, family, rule, text}).
let trace = null;
export const setAiTrace = fn => { trace = fn; };
const say = (s, family, rule, text) => trace?.({time: s.time, day: clock(s).day, family, rule, text});

// 형 집행 중이 아닌 가주(AI 규칙이 행동시킬 사람). 없으면 null.
const ableHead = (s, family) => { const h = headOf(s, family); return h && !serving(h) ? h : null; };
const awake = (s, family) => s.time >= (activeScenario.families[family]?.aiFrom ?? 0);
const shopsOf = (s, family) => Object.keys(s.buildings).filter(id => ownerOf(s, id) === family && operationOf(s, id));
const routesOf = (s, family) => Object.entries(s.routes).filter(([, r]) => r.family === family);

// ---- 순자산 (AI 판정용, 저장 안 함) -------------------------------------------------
// 지갑 + 위임 운영비 + 노선 운영비 + 그 가문 장부 칸(인물 짐 포함) 물품 x 종로 bid(없으면 다른 시장, 그것도 없으면 0). 건물 투자액은 뺀다.
export function netWorth(s, family) {
  let total = s.families[family].purse;
  for (const id of Object.keys(s.mandates)) if (ownerOf(s, id) === family) total += s.mandates[id].budget;
  for (const [, r] of routesOf(s, family)) total += r.budget;
  const worth = {};
  for (const e of s.ledger.entries({owner: family})) {
    if (!Object.hasOwn(worth, e.item)) {
      const table = s.mode === 'core' ? coreMarkets : markets;   // E-1: core는 core 시장 규칙
      const market = Object.keys(table).find(m => table[m][e.item]?.base !== undefined);
      worth[e.item] = market ? bid(s, market, e.item) : 0;
    }
    total += e.quantity * worth[e.item];
  }
  return total;
}

// ---- 상시 규칙 ---------------------------------------------------------------------
function standing(s, family) {
  const purse = () => s.families[family].purse;
  for (const id of Object.keys(s.mandates)) {
    if (ownerOf(s, id) !== family) continue;
    const op = operationOf(s, id), mandate = s.mandates[id];
    if (!op) continue;
    if (!mandate.enabled && s.families[family].goal?.action !== 'deliver') changeMandate(s, 'start', undefined, id, family);
    if (!s.buildings[id].counter.open) setCounterOpen(s, id, true);
    const want = quoteBuy(s, places[id].trade, op.buy.item, 2 * op.buy.lot);
    const amount = Math.min(want - mandate.budget, purse() - PURSE_RESERVE);
    if (amount > 0) changeMandate(s, 'fund', amount, id, family);
  }
  // 켜진 시장 출발 노선: 운영비 < 한 번 싣는 값의 2배면 채운다.
  for (const [id, r] of routesOf(s, family)) {
    if (!r.enabled || !isMarket(r.from)) continue;
    const amount = Math.min(2 * quoteBuy(s, r.from, r.item, r.qty) - r.budget, purse() - PURSE_RESERVE);
    if (amount > 0) changeRoute(s, id, 'fund', {amount}, family);
  }
}

// ---- 날마다 판단 -------------------------------------------------------------------
const setGoal = (s, family, action, target, at) => { s.families[family].goal = {action, target, at}; };

// 1. 품삯 밀린 고용 인물 중 계획·짐이 없고 지갑이 밀린 품삯 이상이면 해고
function ruleDismiss(s, family, act) {
  for (const p of s.people) {
    // 공사가 끝난 목수는 일급만 나가므로 내보낸다(7-3)
    if (p.family === family && isHired(p) && p.job?.as === 'builder' && !s.buildings[p.job.place]?.works && !p.plans.length && !cargoCount(s, p) && s.families[family].purse >= p.owed) {
      if (act(s, p, 'dismiss').ok) return p.name + ' 해고(공사 끝)';
    }
    if (p.family !== family || !isHired(p) || !(p.owed > 0) || p.plans.length || cargoCount(s, p) || s.families[family].purse < p.owed) continue;
    const owed = p.owed;
    if (act(s, p, 'dismiss').ok) return p.name + ' 해고(밀린 품삯 ' + owed + '말)';
  }
  return null;
}
// 놀고 있는 가족: 미혼 성인·가주 아님·후계감 아님·직무·계획·짐 없음
const spareKin = (s, family) => {
  const heir = nextHeir(s, family);
  return s.people.filter(p => p.family === family && p.kin && isSuitor(s, p) && !p.head && !serving(p) && p.id !== heir && !p.job && !p.plans.length && !cargoCount(s, p));
};
// 2. 빈 장인·짐꾼 자리가 있으면 먼저 놀고 있는 가족을 무급 배정(규칙 3). 그다음 지갑이 일급 x 4 + 예비 이상이면 고용 goal.
function ruleHire(s, family, act) {
  const spare = spareKin(s, family);
  if (spare.length) {
    for (const id of shopsOf(s, family)) {
      const v = vacancies(s, id).find(x => x.as !== 'builder');
      if (v && act(s, spare[0], 'assignJob', {place: id, as: v.as}).ok) return '가족 배정: ' + spare[0].name + ' ' + places[id].name + ' ' + labor.roles[v.as];
    }
  }
  if (s.families[family].purse < labor.wage * 4 + PURSE_RESERVE) return null;
  for (const id of shopsOf(s, family)) {
    // 공사 중이고 목수가 하나도 없으면 목수 한 명을 먼저(7-3). 그 밖은 장인·짐꾼 빈자리.
    const vs = vacancies(s, id), v = vs.find(x => x.as === 'builder' && x.free === labor.builderSlots) ?? vs.find(x => x.as !== 'builder');
    if (v) { setGoal(s, family, 'hire', {place: id, as: v.as}, labor.hireAt); return '고용 goal: ' + places[id].name + ' ' + labor.roles[v.as]; }
  }
  // 수레꾼 있는 노선이 하나도 없으면 첫 노선(키 순서)에 수레꾼을 고용한다.
  const routes = routesOf(s, family), driven = routes.filter(([, r]) => r.driver !== null);
  if (!driven.length) {
    if (routes[0]) { setGoal(s, family, 'hire', {route: routes[0][0]}, labor.hireAt); return '고용 goal: ' + routes[0][0] + ' 수레꾼'; }
    return null;
  }
  // 두 번째 수레(7-3): 수레꾼 있는 노선이 하나뿐이고 그 노선의 하루 이익(gain)이 기준 이상이면 두 번째 노선에 수레꾼. 빈 노선이 없으면 손수레를 들인다.
  if (driven.length === 1 && (driven[0][1].gain ?? 0) >= labor.ai.secondCartGain) {
    let free = routes.find(([, r]) => r.driver === null)?.[0], bought = '';
    const head = ableHead(s, family), kind = cartRules.free;
    if (!free && head && cartsAt(s, driven[0][1].base).length < cartRules.max && s.families[family].purse >= carts[kind].price + labor.wage * 4 + PURSE_RESERVE
      && act(s, head, 'buyCart', {place: driven[0][1].base, kind}).ok) { free = 'route-' + (s.counters.routes - 1); bought = carts[kind].name + ' 들임, '; }
    if (free) { setGoal(s, family, 'hire', {route: free}, labor.hireAt); return '두 번째 수레: ' + bought + free + ' 수레꾼 고용 goal (첫 수레 하루 이익 ' + driven[0][1].gain + ')'; }
  }
  return null;
}
// 3. 노선 물품 고르기
// 기대 차익 = to에서 팔 값 - (시장 출발이면 from에서 살 값, 건물 출발이면 현지 시장에 바로 팔 값) - 일급
function appraise(s, from, to, item, qty) {
  if (!isMarket(to)) return -Infinity;
  const cost = isMarket(from) ? quoteBuy(s, from, item, qty) : quoteSell(s, places[from].trade, item, qty);
  return quoteSell(s, to, item, qty) - cost - labor.wage;
}
// 지금 실을 수 있는 양: 시장이면 재고, 건물이면 그 가문 선반. 용량의 절반 미만이면 runRoutes가 보내지 않는다.
const halfOf = kind => Math.ceil(capacityOf(kind) / 2);
const ready = (s, family, from, item, kind) => Math.min(capacityOf(kind),
  isMarket(from) ? stockOf(s, from, item) : s.ledger.get(address(family, from, 'shelf', item)));
function candidates(s, family, kind) {
  const list = [], half = halfOf(kind);
  const sold = (m, item) => markets[m][item]?.base !== undefined;
  for (const id of shopsOf(s, family)) {
    const item = operationOf(s, id).sell.item, here = places[id].trade;
    if (!typeOf(s, id).storage.includes('shelf') || !isMarket(here)) continue;
    for (const to of Object.keys(markets)) {
      if (to === here || !sold(to, item)) continue;
      const qty = ready(s, family, id, item, kind);
      if (qty < half) continue;
      list.push({from: id, to, item, qty, profit: appraise(s, id, to, item, qty)});
    }
  }
  for (const from of Object.keys(markets)) {
    for (const to of Object.keys(markets)) {
      if (from === to) continue;
      for (const item of Object.keys(items)) {
        if (!sold(from, item) || !sold(to, item)) continue;
        const qty = ready(s, family, from, item, kind);
        if (qty < half) continue;
        list.push({from, to, item, qty, profit: appraise(s, from, to, item, qty)});
      }
    }
  }
  return list;
}
function ruleGoods(s, family) {
  for (const [id, r] of routesOf(s, family)) {
    if (r.driver === null) continue;
    const list = candidates(s, family, r.kind);
    if (!list.length) continue;
    const best = list.reduce((a, b) => (b.profit > a.profit ? b : a));
    const set = r.from !== null;
    // 지금 노선이 실을 짐이 없어 못 달리면 미정과 같이 본다(마진 없이 교체).
    const now = set && ready(s, family, r.from, r.item, r.kind) >= halfOf(r.kind) ? appraise(s, r.from, r.to, r.item, r.qty) : null;
    const same = set && best.from === r.from && best.to === r.to && best.item === r.item;
    const better = best.profit > 0 && !same && (now === null || now <= 0 || best.profit >= now + best.qty);
    if (better) {
      const goods = changeRoute(s, id, 'goods', {from: best.from, to: best.to, item: best.item, qty: best.qty, back: null}, family);
      if (!goods.ok) continue;
      if (!r.enabled) changeRoute(s, id, 'start', {}, family);
      return id + ' 물품 변경: ' + items[best.item].name + ' ' + places[best.from].name + ' → ' + places[best.to].name + ' ' + best.qty + '개, 기대 차익 ' + best.profit
        + (now === null ? '' : ' (전 ' + now + ')');
    }
    // 꺼진 노선이 지금도 가장 좋은 선택이면 다시 켠다(예전에 모두 0 이하여서 멈췄던 노선).
    if (same && best.profit > 0 && !r.enabled && changeRoute(s, id, 'start', {}, family).ok) return id + ' 운행 재개: 기대 차익 ' + best.profit;
    if (best.profit <= 0 && r.enabled) {
      changeRoute(s, id, 'stop', {}, family);
      return id + ' 운행 중지: 기대 차익 모두 0 이하';
    }
  }
  return null;
}
// 4. 매물 중 운영 유형이 있는 건물(빈터는 제외)을 지갑 >= 값 + 30이면 매입 goal
export function ruleBuy(s, family) {   // 시험에서 직접 부른다
  if (rankBar(s, family)) return null;
  for (const id of Object.keys(s.properties)) {
    const price = askingOf(s, id);
    if (s.properties[id].seller === family) continue;   // 적자로 판 건물을 곧바로 되사지 않는다(7-3)
    if (price > 0 && typeOf(s, id)?.operation && typeOf(s, id).calling === s.families[family].calling && s.families[family].purse >= price + 30) {
      setGoal(s, family, 'buyBuilding', null, id);
      return '매입 goal: ' + places[id].name + ' ' + price + '말';
    }
  }
  return null;
}

// ---- 경제 규칙(7-3) ----------------------------------------------------------------
// 새 날 첫 tick 판단 때 하루 손익을 장부 차이로 센다. 건물: 하루 이익 = Δ(수입 − 재료비 − 임금)가 0 미만이면 losing + 1, 아니면 0.
// 노선: gain = Δ(수입 − 포기한 현지 판매값 − 임금 − 재료비)(수레 하루 이익). 처음 센 날은 기준만 잡는다. 둘 다 장부에 선택 칸으로 남는다.
function tally(s, family) {
  for (const id of Object.keys(s.mandates)) {
    if (ownerOf(s, id) !== family) continue;
    const m = s.mandates[id], net = m.income - m.spent - m.wages;
    if (m.mark === undefined) { m.mark = net; m.losing = 0; continue; }
    m.losing = net < m.mark ? m.losing + 1 : 0;
    m.mark = net;
  }
  for (const [, r] of routesOf(s, family)) {
    const profit = r.income - r.forgone - r.wages - r.spent;
    r.gain = r.mark === undefined ? 0 : profit - r.mark;
    r.mark = profit;
  }
}
// 강탈 장물: 사건 다음 날부터 가주가 아직 들고 있으면 그 사건 고을 시장에 가서 판다(판 뒤엔 장물 증거가 없다).
function ruleFence(s, family) {
  const head = ableHead(s, family);
  if (!head) return null;
  const day = clock(s).day, held = carried(s, head);
  for (const c of s.cases) {
    if (c.crime !== 'rob' || !c.loot || c.family !== family || clock({time: c.at}).day >= day || !(held[c.loot.item] > 0)) continue;
    const market = marketOfTown(c.town);
    if (markets[market][c.loot.item]?.base === undefined) continue;
    setGoal(s, family, 'sell', {item: c.loot.item}, market);
    return '장물 판매 goal: ' + items[c.loot.item].name + ' ' + held[c.loot.item] + items[c.loot.item].unit + ' → ' + places[market].name;
  }
  return null;
}
// 역병: 그 고을 약방은 역병 때 수요가 오르는 물품 생산으로 바꾼다(수요 배수가 큰 것, 같으면 높은 규모).
function ruleEvent(s, family, act) {
  const head = ableHead(s, family);
  if (!head || !s.incidents.active.length) return null;
  for (const a of s.incidents.active) {
    const effect = eventDefs[a.key].effect;
    if (!effect.health || !(a.from <= s.time && s.time < a.until)) continue;
    for (const id of shopsOf(s, family)) {
      if (a.town !== null && places[id].town !== a.town) continue;
      const b = s.buildings[id];
      let pick = null;
      for (const [product, def] of productsOf(b.type)) {
        const k = effect.need[def.sell.item];
        if (k === undefined || def.level > b.level || (pick && pick.k > k)) continue;
        pick = {product, k, item: def.sell.item};
      }
      if (pick && b.product !== pick.product && act(s, head, 'setProduct', {place: id, product: pick.product}).ok) return '역병 약 생산: ' + places[id].name + ' ' + items[pick.item].name;
    }
  }
  return null;
}
// 3일 연속 적자 건물을 판다. 가문의 마지막 운영 건물과 공사 중인 건물은 팔지 않는다.
function ruleSell(s, family, act) {
  const head = ableHead(s, family), shops = shopsOf(s, family);
  if (!head || shops.length < 2) return null;
  for (const id of shops) {
    if (s.mandates[id].losing >= labor.ai.loseDays && !s.buildings[id].works) {
      const price = salePrice(s, id);
      if (act(s, head, 'sellBuilding', {place: id}).ok) return '매각: ' + places[id].name + ' ' + labor.ai.loseDays + '일 연속 적자, ' + price + '말';
    }
  }
  return null;
}
// 생산품 재고(선반 + 판매 칸 + 시장 매대)가 한 번 생산분 이하이면 하루 안에 빈다고 본다.
function runsDry(s, family, id) {
  const op = operationOf(s, id), item = op.sell.item;
  const stock = s.ledger.get(address(family, id, 'shelf', item)) + s.ledger.get(address(family, id, 'counter', item)) + s.ledger.get(address(family, places[id].trade, op.sell.role, item));
  return stock <= op.sell.batch;
}
// 증축: 가문에 공사 중인 건물이 없고, 지갑 ≥ 증축비 + 여유이며 생산품이 하루 안에 빌 것 같은 건물로 가주가 가서 commission.
function ruleExpand(s, family) {
  if (!ableHead(s, family) || Object.keys(s.buildings).some(id => ownerOf(s, id) === family && s.buildings[id].works)) return null;
  const fam = s.families[family];
  for (const id of shopsOf(s, family)) {
    const type = typeOf(s, id), step = type.levels?.[s.buildings[id].level];
    if (!step || (type.calling && type.calling !== fam.calling) || fam.purse < step.cost + labor.ai.expandSpare || !runsDry(s, family, id)) continue;
    setGoal(s, family, 'commission', null, id);
    return '증축 goal: ' + places[id].name + ' ' + step.cost + '말';
  }
  return null;
}
// 번호는 기존 규칙 1~4(시험이 읽는다), 새 규칙은 이름. 순서: 해고 → 장물 → 역병 → 매각 → 고용 → 물품 → 증축 → 매입.
const rules = [[1, ruleDismiss], ['fence', ruleFence], ['event', ruleEvent], ['sell', ruleSell], [2, ruleHire], [3, ruleGoods], ['expand', ruleExpand], [4, ruleBuy]];
function judge(s, family, act) {
  s.families[family].goal = null;      // 남은 goal은 조용히 버린다(관직 출석 창 12:00 전 120초는 새 날 00:00 뒤라 겹치지 않는다)
  tally(s, family);
  for (const [id, rule] of rules) {
    const text = rule(s, family, act);
    if (text) { say(s, family, id, text); return; }
  }
}

// ---- goal 이동·실행 ----------------------------------------------------------------
function assignNew(s, family, target, act) {
  const hired = s.people.find(p => p.id === 'hire-' + (s.counters.hired - 1));
  if (!hired || !target) return;
  const done = target.route ? changeRoute(s, target.route, 'driver', {person: hired.id}, family) : act(s, hired, 'assignJob', target);
  if (!done.ok) act(s, hired, 'dismiss');
}
function pursue(s, family, act) {
  const fam = s.families[family], goal = fam.goal, head = headOf(s, family);
  if (goal && LIFE_GOALS.includes(goal.action)) { pursueLife(s, family, act); return; }
  if (goal && RELATION_GOALS.includes(goal.action)) { pursueRelation(s, family, act); return; }
  if (goal && (OFFICE_GOALS.includes(goal.action) || goal.action === 'napsok')) { pursueOffice(s, family, act); return; }
  if (goal && CRIME_GOALS.includes(goal.action)) { pursueCrime(s, family, act); return; }
  if (goal && head && serving(head)) { fam.goal = null; return; }
  if (!goal || !head || head.plans.length) return;
  if (head.at !== goal.at) { act(s, head, 'move', goal.at); return; }
  const sell = goal.action === 'sell', held = sell ? carried(s, head)[goal.target.item] ?? 0 : 0;
  const result = act(s, head, goal.action, sell ? goal.target : undefined);
  fam.goal = null;
  if (result.ok && (goal.action === 'hire' || goal.action === 'hireGuard')) assignNew(s, family, goal.target, act);
  if (result.ok && goal.action === 'commission') say(s, family, 'economy', '증축 시작: ' + places[goal.at].name);
  if (result.ok && sell) say(s, family, 'economy', '장물 판매: ' + items[goal.target.item].name + ' ' + held + items[goal.target.item].unit + ' @ ' + places[goal.at].name);
  say(s, family, 0, 'goal ' + goal.action + (result.ok ? ' 성공' : ' 실패: ' + result.message));
}

// ---- 생애 규칙 ---------------------------------------------------------------------
// goal {action, target, at, person}: person(가족)이 at으로 걸어가 행동한다. 정수 초를 넘는 step에서만 새로 건다(성능).
const LIFE_GOALS = ['court', 'gift', 'wedding', 'seekChild'];
const courtAction = {talk: 'court', letter: 'letter', gift: 'gift', feast: 'feast'};   // 혼담 방법 → 행동 이름
const crossesSecond = s => Math.floor(s.time) !== Math.floor(s.time - 1 / 64);
const kinOf = (s, family) => s.people.filter(p => p.family === family && p.kin);
const setLifeGoal = (s, family, action, target, at, person) => { s.families[family].goal = {action, target, at, person}; };

// 규칙 4. 서당·도제 나이 아이를 가르친다(즉시, goal 없음).
function lifeEducate(s, family, act) {
  const head = ableHead(s, family), purse = s.families[family].purse;
  if (!head || head.plans.length) return null;
  for (const c of kinOf(s, family)) {
    if (c.head) continue;
    const age = ageOf(s, c);
    if (age >= kinRules.school && age < kinRules.apprentice && !c.kin.school && purse >= kinRules.educate.school.cost + PURSE_RESERVE) {
      if (act(s, head, 'educate', {child: c.id, kind: 'school'}).ok) return '교육: ' + c.name + ' 서당';
    } else if (age >= kinRules.apprentice && age < kinRules.adult && c.kin.calling === null) {
      const open = openCallings(), own = s.families[family].calling;
      const choice = open.includes(own) ? own : open.includes(c.kin.natural) ? c.kin.natural : open[0];
      if (act(s, head, 'educate', {child: c.id, kind: 'apprentice', choice}).ok) return '교육: ' + c.name + ' 도제';
    }
  }
  return null;
}
// 규칙 1. 구혼자(미혼 가주, 아니면 직무 없는 미혼 후계감)가 후보의 고을 시장으로 가서 마음을 얻고 혼례를 올린다.
function lifeCourt(s, family) {
  const fam = s.families[family], head = ableHead(s, family), members = kinOf(s, family);
  // 혼인으로 한 명이 더 들어오므로 태어날 아이(expecting)까지 세어 상한을 넘지 않게 한다.
  if (!head || fam.purse < kinRules.wedding.cost + 2 * kinRules.court.ways.gift.cost + PURSE_RESERVE || members.length + members.filter(p => p.kin.expecting).length > kinRules.ai.familyCap - 1) return null;
  let suitor = isSuitor(s, head) ? head : null;
  if (!suitor) {
    const heir = s.people.find(p => p.id === nextHeir(s, family));
    if (heir && isSuitor(s, heir) && !heir.job && !serving(heir)) suitor = heir;
  }
  if (!suitor) return null;
  const mate = r => r.sex !== suitor.kin.sex;
  const r = s.residents.find(x => mate(x) && x.court?.by === suitor.id) ?? s.residents.find(x => mate(x) && x.court === null);
  if (!r) return null;
  setLifeGoal(s, family, 'court', {resident: r.id}, marketOf(r), suitor.id);
  return '구혼 goal: ' + suitor.name + ' → ' + r.name;
}
// 규칙 2. 가임 아내가 있는 가문 안 부부가 집에서 자녀를 시도한다.
function lifeChild(s, family) {
  const fam = s.families[family], members = kinOf(s, family);
  if (members.length + members.filter(p => p.kin.expecting).length >= kinRules.ai.familyCap) return null;
  for (const wife of members) {
    if (wife.kin.sex !== 'f' || wife.kin.spouse === null || wife.kin.expecting || !fertileAge(ageOf(s, wife)) || wife.kin.triedDay === clock(s).day) continue;
    const husband = spouseOf(s, wife);
    if (serving(wife) || (husband && serving(husband))) continue;
    const kids = members.filter(c => c.kin.parents[1] === wife.name && c.kin.born > wife.kin.born).length;
    if (!husband || kids >= kinRules.ai.children) continue;
    setLifeGoal(s, family, 'seekChild', null, fam.home, husband.id);
    return '자녀 goal: ' + husband.name + ' · ' + wife.name;
  }
  return null;
}
function life(s, family, act) {
  const text = lifeEducate(s, family, act) ?? lifeCourt(s, family) ?? lifeChild(s, family);
  if (text) say(s, family, 'life', text);
}
function pursueLife(s, family, act) {
  const fam = s.families[family], goal = fam.goal, person = s.people.find(p => p.id === goal.person && p.family === family && p.kin);
  if (!person || serving(person)) { fam.goal = null; return; }
  if (goal.action === 'seekChild') {
    const mate = spouseOf(s, person);
    if (!mate || serving(mate)) { fam.goal = null; return; }
    if (person.plans.length || mate.plans.length) return;
    let moved = false;
    for (const q of [person, mate]) if (q.at !== goal.at) { act(s, q, 'move', goal.at); moved = true; }
    if (moved) return;
    const result = act(s, person, 'seekChild');
    fam.goal = null;
    say(s, family, 0, 'goal seekChild ' + (result.ok ? '성공' : '실패: ' + result.message));
    return;
  }
  const r = residentOf(s, goal.target.resident);
  if (!r || !isSuitor(s, person) || r.sex === person.kin.sex || (r.court && r.court.by !== person.id)) { fam.goal = null; return; }
  if (person.plans.length) return;
  if (person.at !== goal.at) { act(s, person, 'move', goal.at); return; }
  if ((r.court?.progress ?? 0) >= kinRules.court.need) {
    // 구혼하는 동안 다른 부부가 아이를 가졌을 수 있다: 혼례 직전에 상한(태어날 아이 포함)을 다시 본다(7-3, 100일 무인에서 9명이 됨).
    const members = kinOf(s, family);
    if (members.length + members.filter(p => p.kin.expecting).length >= kinRules.ai.familyCap) { fam.goal = null; return; }
    const result = act(s, person, 'wedding', {resident: r.id});
    fam.goal = null;
    say(s, family, 0, 'goal wedding ' + (result.ok ? '성공' : '실패: ' + result.message));
    return;
  }
  // 마지막과 다른 방법 중 곡식이 되는 것에서 마음이 가장 큰 것(동점이면 courtWays 순서)
  let best = null, bestGain = 0;
  for (const how of courtWays) {
    const way = kinRules.court.ways[how];
    if (r.court?.last === how || fam.purse < way.cost + kinRules.wedding.cost + PURSE_RESERVE) continue;
    const gain = courtPoints(person, r, how, s);
    if (gain > bestGain) { best = how; bestGain = gain; }
  }
  if (best === null) { fam.goal = null; return; }
  const result = act(s, person, courtAction[best], {resident: r.id});
  if (!result.ok) fam.goal = null;
}

// ---- 관계 규칙 ---------------------------------------------------------------------
// 615초 이후, 경영 goal이 없을 때 생애 규칙보다 먼저: 1 부탁(약속 → 납품) 2 선물 3 헐뜯기. 모두 가주가 act 경로로 한다.
// goal {action: promise|deliver, target: {request}} | {present, {holder}} | {slander, {family}}, at: 시장.
const RELATION_GOALS = ['promise', 'deliver', 'present', 'slander'];
const marketOfTown = town => towns[town].markets[0];
const townOfFamily = (s, family) => places[s.families[family].home].town;
// t = 지금부터 span초까지 1초 간격으로 fn(t)가 참인 때가 있는가(이웃 위치는 시각만으로 정해진다).
const soon = (s, fn, span = 60) => { for (let t = s.time; t <= s.time + span; t += 1) if (fn(t)) return true; return false; };
const crowd = (s, town, t = s.time) => neighbors.filter(n => n.town === town && nearMarket(n.town, n.walker, t)).length;
const requestOf = (s, id) => s.requests.find(r => r.id === id);
// 그 시장에서 팔 물품 req.item을 가진 수량: 이 가문 운영 건물 선반 + 시장 매대 + 가주 짐. 그런 건물이 없으면 null.
const haulShops = (s, family, req) => shopsOf(s, family).filter(id => places[id].trade === marketOfTown(req.town) && operationOf(s, id).sell.item === req.item);
function holdings(s, family, req, head) {
  const shops = haulShops(s, family, req);
  if (!shops.length) return null;
  const market = marketOfTown(req.town);
  return shops.reduce((a, id) => a + s.ledger.get(address(family, id, 'shelf', req.item)), 0)
    + s.ledger.get(address(family, market, 'stall', req.item)) + s.ledger.get(carryAddress(head, req.item));
}
const setRelationGoal = (s, family, action, target, at) => setGoal(s, family, action, target, at);

function relate(s, family, act) {
  const head = ableHead(s, family);
  if (!head || head.plans.length) return;
  const fam = s.families[family], day = clock(s).day;
  // 복구: 이 가문이 받은 열린 부탁이 있는데 goal이 없으면 납품을 다시 건다.
  const taken = s.requests.find(r => r.taker === family && s.time < r.due - 5);
  if (taken) { setRelationGoal(s, family, 'deliver', {request: taken.id}, marketOfTown(taken.town)); say(s, family, 'relation', '납품 goal 복구: ' + taken.id); return; }
  // 규칙 1 부탁
  for (const req of s.requests) {
    if (req.taker !== null || opinionOf(s, req.from, family) < relationRules.request.minOpinion) continue;
    const market = marketOfTown(req.town);
    if (req.reward < bid(s, market, req.item) * req.qty) continue;
    const have = holdings(s, family, req, head);
    if (have === null || have < req.qty) continue;
    setRelationGoal(s, family, 'promise', {request: req.id}, market);
    say(s, family, 'relation', '부탁 약속 goal: ' + req.id + ' ' + items[req.item].name + ' ' + req.qty);
    return;
  }
  // 규칙 2 선물
  const town = townOfFamily(s, family), mine = neighbors.filter(n => n.town === town);
  if (fam.purse >= relationRules.present.cost + PURSE_RESERVE && reputation(s, town, family) < 0 && !mine.some(n => giftedToday(s, n.id, family, day))) {
    let pick = null;
    for (const n of mine) {
      if (!soon(s, t => nearMarket(n.town, n.walker, t), 120)) continue;
      if (pick === null || opinionOf(s, n.id, family) < opinionOf(s, pick.id, family)) pick = n;
    }
    if (pick) {
      setRelationGoal(s, family, 'present', {holder: pick.id}, marketOfTown(town));
      say(s, family, 'relation', '선물 goal: ' + pick.name);
      return;
    }
  }
  // 규칙 3 헐뜯기
  if (slandered(s, family, day) || slandered(s, family, day - 1)) return;
  const order = [town, ...Object.keys(towns).filter(t => t !== town)];
  const place = order.map(marketOfTown).find(m => crowd(s, townOfMarket(m)) <= 1);
  if (!place || Math.floor(s.time) % 4 !== 0) return;      // 순자산 계산이 비싸므로 4초에 한 번만
  const mineWorth = netWorth(s, family);
  let target = null;
  for (const f of Object.keys(s.families)) {
    if (f === family || Number.isFinite(s.families[f].extinct)) continue;
    if (netWorth(s, f) < 1.2 * mineWorth) continue;
    if (target === null || opinionOf(s, head.id, f) < opinionOf(s, head.id, target)) target = f;
  }
  if (target === null) return;
  setRelationGoal(s, family, 'slander', {family: target}, place);
  say(s, family, 'relation', '헐뜯기 goal: ' + s.families[target].name + ' @ ' + places[place].name);
}

function pursueRelation(s, family, act) {
  const fam = s.families[family], goal = fam.goal, head = ableHead(s, family), day = clock(s).day;
  const drop = () => { fam.goal = null; };
  if (!head) { drop(); return; }
  const target = goal.target;
  let req = null;
  if (goal.action === 'promise' || goal.action === 'deliver') {
    req = requestOf(s, target.request);
    if (!req) { drop(); return; }
    if (goal.action === 'promise' ? req.taker !== null : req.taker !== family) { drop(); return; }
    if (goal.action === 'deliver' && s.time >= req.due - 5) { say(s, family, 'relation', '납품 포기(기한 임박): ' + req.id); drop(); return; }
  } else if (goal.action === 'present') {
    if (giftedToday(s, target.holder, family, day) || fam.purse < relationRules.present.cost) { drop(); return; }
    // 회유(6-3): holder가 인물이면 그 사람이 선 장소로 가서 같은 장소에 서 있을 때만 건넨다.
    if (!neighbors.some(n => n.id === target.holder)) {
      const q = s.people.find(x => x.id === target.holder);
      if (!q || q.family === family || exiled(q) || serving(q)) { drop(); return; }
      if (head.plans.length) return;
      if (head.at !== goal.at) { act(s, head, 'move', goal.at); return; }
      if (!parked(head, goal.at)) return;
      if (q.at === head.at && q.path.length === 0) {
        const r = act(s, head, 'present', {holder: q.id});
        say(s, family, 'crime', '회유 ' + (r.ok ? '성공: ' : '실패: ') + q.name);
      }
      drop();
      return;
    }
  } else if (slandered(s, family, day) || slandered(s, family, day - 1) || Number.isFinite(s.families[target.family]?.extinct) || !s.families[target.family]) { drop(); return; }
  if (head.plans.length) return;
  if (head.at !== goal.at) { act(s, head, 'move', goal.at); return; }
  if (!parked(head, goal.at)) return;
  const town = townOfMarket(goal.at);
  if (goal.action === 'promise') {
    const r = act(s, head, 'promise', {request: req.id});
    if (r.ok) { setRelationGoal(s, family, 'deliver', {request: req.id}, goal.at); say(s, family, 'relation', '약속함: ' + req.id); } else { say(s, family, 'relation', '약속 실패: ' + r.message); drop(); }
  } else if (goal.action === 'deliver') {
    const stall = s.ledger.get(address(family, goal.at, 'stall', req.item)), carried = s.ledger.get(carryAddress(head, req.item));
    if (stall + carried >= req.qty) {
      const r = act(s, head, 'deliver', {request: req.id});
      say(s, family, 'relation', '납품 ' + (r.ok ? '성공: ' : '실패: ') + req.id);
      drop();
      return;
    }
    for (const id of haulShops(s, family, req)) {
      if (s.mandates[id]?.enabled) changeMandate(s, 'stop', undefined, id, family);   // 위임 관리인이 매대 물건을 바로 팔지 않게
      const hauler = s.people.find(p => p.job?.as === 'hauler' && p.job.place === id && !(p.owed > 0) && p.family === family && (p.plans.length === 0 || p.plans[0].action !== 'haul'));
      if (hauler && act(s, hauler, 'haul').ok) return;
    }
  } else if (goal.action === 'present') {
    const nb = neighbors.find(n => n.id === target.holder);
    if (nb && neighborHere(s, nb)) {
      const r = act(s, head, 'present', {holder: nb.id});
      if (target.soothe) say(s, family, 'crime', '회유 ' + (r.ok ? '성공: ' : '실패: ') + nb.name);
      else say(s, family, 'relation', '선물 ' + (r.ok ? '성공: ' : '실패: ') + nb.name);
      drop();
    } else if (!nb || !soon(s, t => nearMarket(nb.town, nb.walker, t), 60)) drop();
  } else {
    if (crowd(s, town) <= 1) {
      const r = act(s, head, 'slander', {family: target.family});
      say(s, family, 'relation', '헐뜯기 ' + (r.ok ? '성공: ' : '실패: ') + s.families[target.family].name);
      drop();
    } else if (!soon(s, t => crowd(s, town, t) <= 1, 60)) drop();
  }
}

// ---- 관직 규칙(5-3) -----------------------------------------------------------------
// 615초 이후, 관계 규칙 다음 자리(goal이 비었을 때, 정수 초를 넘는 step에서만): 복구(지원자 출석) → 1 납속 → 2 지원 → 3 금난전 → 4 물가 고시.
// goal: napsok {target null, at 관아}(가주) · apply·attend {office} · ban·toll {item} · fixPrice {market, item} + person(행동할 가족).
const OFFICE_GOALS = ['apply', 'attend', 'ban', 'fixPrice', 'toll'];
const setOfficeGoal = (s, family, action, target, at, person) => { s.families[family].goal = {action, target, at, person}; };
const adultKin = (s, p) => Boolean(p.kin) && ageOf(s, p) >= kinRules.adult;
const vacant = r => r.holder === null && r.outsider === null;
const todayUsed = (s, id) => s.offices[id].used === clock(s).day;
// 지원할 사람: 가주가 되면 가주, 아니면 직무·계획 없는 성인 가족 중 학식이 가장 높은 사람(동점은 인물 순서).
function applicantFor(s, family, id) {
  const head = headOf(s, family);
  if (head && !serving(head) && adultKin(s, head) && applyBar(s, head, id) === null) return head;
  let best = null;
  for (const p of kinOf(s, family)) {
    if (p.head || serving(p) || p.job || p.plans.length || !adultKin(s, p) || applyBar(s, p, id) !== null) continue;
    if (!best || p.abilities.letters > best.abilities.letters) best = p;
  }
  return best;
}
// 다른 가문도 종로 시전에 파는 물품(그 가문 운영 건물 생산품, 장사 시장이 종로) 가운데 자기 매대 재고가 가장 많은 것(> 0).
function banPick(s, family) {
  const market = 'market', theirs = new Set();
  for (const f of Object.keys(s.families)) {
    if (f === family) continue;
    for (const id of shopsOf(s, f)) if (places[id].trade === market) theirs.add(operationOf(s, id).sell.item);
  }
  let pick = null, most = 0;
  for (const item of theirs) {
    if (markets[market][item]?.base === undefined) continue;
    const n = s.ledger.get(address(family, market, 'stall', item));
    if (n > most) { pick = item; most = n; }
  }
  return pick;
}
// 장세 감면(7-2): 자기 운영 건물 중 양주 장터에 파는 곳의 생산품 하나(시장 규칙에 base 있는 것, 건물 순서 첫째).
function tollPick(s, family) {
  const market = powersDef.toll.at;
  for (const id of shopsOf(s, family)) {
    if (places[id].trade !== market) continue;
    const item = operationOf(s, id).sell.item;
    if (markets[market][item]?.base !== undefined) return item;
  }
  return null;
}
// 자기 운영 건물 생산품 중 그 장사 시장 bid가 기준값보다 가장 많이 낮은 것(base − bid > 0). 고시하면 그날 bid = base.
function pricePick(s, family) {
  let pick = null, gap = 0;
  for (const id of shopsOf(s, family)) {
    const market = places[id].trade, item = operationOf(s, id).sell.item;
    if (!isMarket(market) || markets[market][item]?.base === undefined) continue;
    const g = markets[market][item].base - bid(s, market, item);
    if (g > gap) { pick = {market, item}; gap = g; }
  }
  return pick && {...pick, gap};
}
function officeRules(s, family) {
  const fam = s.families[family], head = ableHead(s, family);
  if (!head) return null;
  // 복구: 이 가문 지원자가 있으면 그 사람을 낙점 자리에 세운다.
  for (const id of Object.keys(officeDefs)) {
    const r = s.offices[id];
    if (!vacant(r)) continue;
    const a = r.applicants.find(x => s.people.find(p => p.id === x.person)?.family === family);
    if (a && !serving(s.people.find(p => p.id === a.person))) { setOfficeGoal(s, family, 'attend', {office: id}, officeDefs[id].place, a.person); return '출석 goal: ' + officeDefs[id].name; }
  }
  // 1 납속: 다음 칸이 명성 조건 없고 지갑 ≥ 값 + 80
  const next = nextRank(s, family);
  if (next && !next.buy.fame && fam.purse >= next.buy.cost + (activeScenario.families[family]?.napsokSpare ?? appoint.ai.napsokSpare) && !head.plans.length) {
    setGoal(s, family, 'napsok', null, 'gwana');
    return '납속 goal: ' + next.name + ' ' + next.buy.cost + '말';
  }
  // 2 지원: 낙점 120초 전부터, 자격 되는 사람과 천거인이 있을 때
  for (const id of Object.keys(officeDefs)) {
    const r = s.offices[id], def = officeDefs[id];
    if (!vacant(r) || s.time < r.next - appoint.ai.attendLead || !sponsorOf(s, def.town, family)) continue;
    const p = applicantFor(s, family, id);
    if (p) { setOfficeGoal(s, family, 'apply', {office: id}, def.place, p.id); return '지원 goal: ' + p.name + ' → ' + def.name; }
  }
  // 3 금난전 · 4 물가 고시: 재직 가족이 오늘 안 썼으면
  for (const id of Object.keys(officeDefs)) {
    const r = s.offices[id], def = officeDefs[id], holder = r.holder && s.people.find(p => p.id === r.holder && p.family === family);
    if (!holder || serving(holder) || todayUsed(s, id)) continue;
    if (def.power === 'ban') {
      const item = banPick(s, family);
      if (item) { setOfficeGoal(s, family, 'ban', {item}, 'market', holder.id); return '금난전 goal: ' + items[item].name; }
    } else if (def.power === 'toll') {
      const item = tollPick(s, family);
      if (item) { setOfficeGoal(s, family, 'toll', {item}, powersDef.toll.at, holder.id); return '장세 감면 goal: ' + items[item].name; }
    } else {
      const pick = pricePick(s, family);
      if (pick) { setOfficeGoal(s, family, 'fixPrice', {market: pick.market, item: pick.item}, 'gwana', holder.id); return '고시 goal: ' + places[pick.market].name + ' ' + items[pick.item].name + ' (+' + pick.gap + ')'; }
    }
  }
  return null;
}
function pursueOffice(s, family, act) {
  const fam = s.families[family], goal = fam.goal;
  const person = goal.person ? s.people.find(p => p.id === goal.person && p.family === family && p.kin) : ableHead(s, family);
  const drop = text => { fam.goal = null; if (text) say(s, family, 'office', text); };
  if (!person || serving(person)) { drop(); return; }
  if (goal.action === 'attend' || goal.action === 'apply') {
    const r = s.offices[goal.target.office];
    if (!vacant(r)) { drop('출석 끝: ' + officeDefs[goal.target.office].name); return; }
    if (goal.action === 'attend' && !r.applicants.some(a => a.person === person.id)) { drop('출석 끝(명단 없음)'); return; }
  } else if (goal.action === 'ban' || goal.action === 'fixPrice' || goal.action === 'toll') {
    const id = officeOf(s, person.id);
    if (!id || officeDefs[id].power !== goal.action || todayUsed(s, id)) { drop(); return; }
  }
  if (person.plans.length) return;
  if (person.at !== goal.at) { act(s, person, 'move', goal.at); return; }
  if (goal.action === 'attend') return;       // 낙점까지 그 자리에 머문다
  const result = act(s, person, goal.action, goal.target ?? undefined);
  if (result.ok && goal.action === 'apply') { setOfficeGoal(s, family, 'attend', goal.target, goal.at, person.id); say(s, family, 'office', '지원함: ' + officeDefs[goal.target.office].name); return; }
  drop('goal ' + goal.action + (result.ok ? ' 성공' : ' 실패: ' + result.message));
}
function office(s, family) {
  const text = officeRules(s, family);
  if (text) say(s, family, 'office', text);
}

// ---- 공작·송사 규칙(6-3) -------------------------------------------------------------
// 615초 이후. 1 출석은 매 tick(goal을 덮어씀), 2~5는 관직 규칙 다음 자리(goal이 비었을 때, 정수 초에 한 번).
// goal {action, target, at, person}: appear {case} 'gwana' · inquire {case} 사건 고을 시장 · sue {case, accused} 'gwana' ·
// rob {person, until} 대상 노선 도착지 · wreck {place, until} 그 건물. hireGuard {place, as:'guard'}|{person, as:'escort'}는 person 없이 고용 장소(3키).
const CRIME_GOALS = ['appear', 'inquire', 'sue', 'rob', 'wreck'];
const HARM = ['beat', 'rob', 'wreck'];
const personOf = (s, id) => s.people.find(p => p.id === id);
const livingFamily = (s, id) => Object.hasOwn(s.families, id) && !Number.isFinite(s.families[id].extinct);
const setCrimeGoal = (s, family, action, target, at, person) => { s.families[family].goal = {action, target, at, person}; };
const stands = p => p.at !== null && p.path.length === 0;

// 규칙 1. 열린 재판의 원고·피고가 이 가문 사람이면 재판 lead초 전부터 관아로.
function appear(s, family) {
  for (const c of s.cases) {
    if (!c.suit || c.verdict !== null || c.suit.trial - law.ai.lead > s.time) continue;
    const mine = [c.suit.plaintiff, c.suit.accused].map(id => personOf(s, id)).filter(p => p && p.family === family && !serving(p));
    const who = mine.find(p => !(p.at === courtOf(c) && p.path.length === 0)) ?? mine[0];
    if (!who) continue;
    const g = s.families[family].goal;
    if (g?.action === 'appear' && g.target.case === c.id && g.person === who.id) return;
    setCrimeGoal(s, family, 'appear', {case: c.id}, courtOf(c), who.id);
    say(s, family, 'crime', '출석 goal: ' + who.name + ' → 관아 (' + c.id + ')');
    return;
  }
}
// 규칙 2. 고소: 먼저 탐문, 그다음 예상 점수 ≥ 판결 문턱이면 가주가 관아에서 진범을 고소.
function crimeSue(s, family, head) {
  const day = clock(s).day;
  for (const c of s.cases) {
    if (c.victimFamily !== family || c.suit !== null || c.verdict !== null || s.time > deadlineOf(c) - law.ai.sueMargin) continue;
    // 매리(7-3): 가주 호감이 slanderOpinion 이하인 가문의 매리만 고소(탐문도 같은 조건)
    if (c.crime === 'slander') {
      const who = personOf(s, c.culprit);
      if (!who || opinionOf(s, head.id, who.family) > law.ai.slanderOpinion) continue;
    }
    if (askLeft(c).length && c.asked !== day) {
      setCrimeGoal(s, family, 'inquire', {case: c.id}, marketOfTown(c.town), head.id);
      return '탐문 goal: ' + c.id;
    }
    const culprit = personOf(s, c.culprit);
    if (!culprit || !livingFamily(s, culprit.family) || culprit.family === family || exiled(culprit) || (!c.found.length && !c.caught)) continue;
    if (sueBar(s, c, culprit) !== null) continue;
    const parts = scoreParts(s, c, head, culprit, true), score = parts.witness + parts.caught + parts.loot + parts.plea;
    if (score < evidenceVerdict) continue;
    setCrimeGoal(s, family, 'sue', {case: c.id, accused: culprit.id}, courtOf(c), head.id);
    return '고소 goal: ' + culprit.name + ' (' + c.id + ', 예상 ' + score + ')';
  }
  return null;
}
// 규칙 3. 회유: 피고로 잡힌 재판의 증인에게, 재판 날까지 침묵 문턱에 닿을 수 있을 때만 선물.
function crimeSoothe(s, family, head) {
  const day = clock(s).day, cost = relationRules.present.cost;
  if (s.families[family].purse < cost + PURSE_RESERVE) return null;
  for (const c of s.cases) {
    if (!c.suit || c.verdict !== null || c.suit.accused !== c.culprit || personOf(s, c.suit.accused)?.family !== family) continue;
    const left = clock({time: c.suit.trial}).day - day + 1;
    for (const id of c.found) {
      if (isPatrol(id)) continue;       // 포졸은 회유할 수 없다
      const q = personOf(s, id), nb = neighbors.find(n => n.id === id);
      if ((!q && !nb) || (q && (q.family === family || exiled(q) || serving(q))) || giftedToday(s, id, family, day)) continue;
      // 하루 두 번(7-3): 남은 날 × 2 − 오늘 이미 준 횟수만큼 닿을 수 있는가
      const op = opinionOf(s, id, family), reach = presentGain(head, nb?.taste ?? null) * (2 * left - giftsToday(s, id, family, day));
      if (op >= law.silence || op + reach < law.silence) continue;
      if (nb) {
        if (!soon(s, t => nearMarket(nb.town, nb.walker, t), 120)) continue;
        setRelationGoal(s, family, 'present', {holder: id, soothe: c.id}, marketOfTown(nb.town));
      } else {
        if (!stands(q)) continue;
        setRelationGoal(s, family, 'present', {holder: id, soothe: c.id}, q.at);
      }
      return '회유 goal: ' + (q ?? nb).name + ' (' + c.id + ')';
    }
  }
  return null;
}
// 규칙 4. 호위: 당한 사건이 있고 호위꾼이 없으면 훼방은 그 건물 guard, 구타·강탈은 당한 사람 escort 1명.
// 7-1: 건물 지킴이고 다른 가문이 빌려주기를 켠 호위패에 대기 직원이 있으면 일급 × fee를 내고 하루 빌린다(수행 escort는 빌리지 않는다).
function crimeGuard(s, family) {
  const fam = s.families[family];
  if (s.people.some(p => (p.family === family && ['guard', 'escort'].includes(p.job?.as)) || p.job?.lent?.family === family)) return null;
  const c = s.cases.findLast(x => x.victimFamily === family && HARM.includes(x.crime));
  if (!c) return null;
  let target = null;
  if (c.crime === 'wreck') {
    if (c.building && ownerOf(s, c.building) === family && !guardOf(s, c.building)) target = {place: c.building, as: 'guard'};
  } else {
    const v = personOf(s, c.victim);
    if (v && v.family === family && !serving(v)) target = {person: v.id, as: 'escort'};
  }
  if (!target) return null;
  if (target.place && s.time - c.at < law.guardHouse.lendSeconds && fam.purse >= lendFee() + PURSE_RESERVE) {   // 7-3: 빌리기는 훼방당한 뒤 하루 안에만(돌아오자마자 또 빌리지 않게)
    for (const id of Object.keys(s.buildings)) {
      const owner = ownerOf(s, id);
      if (s.buildings[id].type !== 'guardHouse' || !s.buildings[id].lend || !owner || owner === family || !livingFamily(s, owner)) continue;
      const guard = waitingGuard(s, id);
      if (!guard || guard.family !== owner) continue;
      lendGuard(s, guard, target.place, family);
      return '호위 대여: ' + guard.name + ' (' + places[id].name + ') → ' + places[target.place].name + ' 지킴';
    }
  }
  if (fam.purse < law.guard.wage * 4 + PURSE_RESERVE) return null;
  setGoal(s, family, 'hireGuard', target, labor.hireAt);
  return '호위 goal: ' + (target.place ? places[target.place].name + ' 지킴' : personOf(s, target.person).name + ' 수행');
}
// 규칙 5. 공작: 하루 한 번.
function crimeSabotage(s, family, head) {
  const fam = s.families[family], day = clock(s).day;
  if (fam.purse < law.ai.purse) return null;
  if (s.cases.some(c => c.family === family && HARM.includes(c.crime) && clock({time: c.at}).day === day)) return null;
  // 7-3: 이 가문이 범인인 공작 사건이 아직 끝나지 않았거나(고소 기한 안·재판 전) 그 뒤 law.ai.rest일이 안 지났으면 새 공작을 하지 않는다.
  if (s.cases.some(c => c.family === family && HARM.includes(c.crime) && (!finished(s, c) || s.time - c.at < law.ai.rest * 360))) return null;
  const others = Object.keys(s.families).filter(f => f !== family && livingFamily(s, f)).sort((a, b) => opinionOf(s, head.id, a) - opinionOf(s, head.id, b));
  let mine = null;
  const own = s.people.filter(p => p.family === family).map(p => p.id);
  for (const f of others) {
    if (opinionOf(s, head.id, f) > law.ai.opinion) {
      if (Math.floor(s.time) % 4 !== 0) continue;      // 순자산 계산이 비싸므로 시기 판정은 4초에 한 번만
      mine ??= netWorth(s, family);
      if (netWorth(s, f) < law.ai.envy * mine) continue;
    }
    const exclude = [...own, ...s.people.filter(p => p.family === f).map(p => p.id)];
    for (const q of s.people) {
      if (q.family !== f || !q.job?.route || q.at !== null || !q.path.length || exiled(q) || serving(q)) continue;
      const item = Object.keys(carried(s, q))[0], r = s.routes[q.job.route], end = r?.to ?? r?.from;
      if (!item || room(s, head, item) <= 0 || !end || !Object.hasOwn(places, end) || seenAt(s, {place: null, pos: q}, exclude).length) continue;
      setCrimeGoal(s, family, 'rob', {person: q.id, until: Math.floor(s.time) + law.ai.chase}, end, head.id);
      return '강탈 goal: ' + q.name + ' (' + s.families[f].name + ')';
    }
    let best = null, most = 0;
    for (const id of Object.keys(s.buildings)) {
      if (ownerOf(s, id) !== f || !wreckable(s, head, id) || guardOf(s, id)) continue;
      const stock = outputsOf(s, id).reduce((a, item) => a + s.ledger.get(address(f, id, 'shelf', item)), 0);
      if (stock > most) { best = id; most = stock; }
    }
    if (best) {
      setCrimeGoal(s, family, 'wreck', {place: best, until: Math.floor(s.time) + law.ai.wait}, best, head.id);
      return '훼방 goal: ' + places[best].name + ' (' + s.families[f].name + ')';
    }
  }
  return null;
}
function crime(s, family) {
  const head = ableHead(s, family);
  if (!head || head.plans.length) return;
  const text = crimeSue(s, family, head) ?? crimeSoothe(s, family, head) ?? crimeGuard(s, family) ?? crimeSabotage(s, family, head);
  if (text) say(s, family, 'crime', text);
}
function pursueCrime(s, family, act) {
  const fam = s.families[family], goal = fam.goal, person = personOf(s, goal.person);
  const drop = text => { fam.goal = null; if (text) say(s, family, 'crime', text); };
  if (!person || person.family !== family || serving(person)) { drop(); return; }
  const c = goal.target.case ? s.cases.find(x => x.id === goal.target.case) : null;
  let q = null;
  if (goal.action === 'appear') {
    if (!c || !c.suit || c.verdict !== null) { drop(); return; }
  } else if (goal.action === 'inquire') {
    if (!c || c.verdict !== null || c.victimFamily !== family) { drop(); return; }
  } else if (goal.action === 'sue') {
    if (!c || c.suit !== null || c.verdict !== null || c.victimFamily !== family) { drop(); return; }
  } else if (s.time > goal.target.until) { drop('공작 포기(시간 초과): ' + goal.action); return; }
  else if (goal.action === 'rob') {
    q = personOf(s, goal.target.person);
    if (!q || q.family === family || q.at !== null || exiled(q) || serving(q)) { drop('강탈 포기'); return; }
  } else if (!wreckable(s, person, goal.target.place) || guardOf(s, goal.target.place)) { drop('훼방 포기'); return; }
  if (goal.action === 'rob') {
    if (distance(person, q) > law.ai.near) {
      if (crossesSecond(s)) act(s, person, 'move', {x: q.x, z: q.z});
      return;
    }
    const own = s.people.filter(p => p.family === family || p.family === q.family).map(p => p.id);
    if (seenAt(s, {place: null, pos: q}, own).length) return;
    const r = act(s, person, 'rob', {person: q.id});
    drop('강탈 ' + (r.ok ? '시도: ' : '실패: ') + q.name + (r.ok ? '' : ' ' + r.message));
    return;
  }
  if (goal.action === 'appear') {
    if (person.at === goal.at && person.path.length === 0) return;      // 판결까지 머문다
    if (!person.plans.some(pl => pl.action === 'move')) act(s, person, 'move', goal.at);
    return;
  }
  if (person.plans.length) return;
  if (person.at !== goal.at) { act(s, person, 'move', goal.at); return; }
  if (goal.action === 'wreck') {
    // 7-3: 제3자(이웃·다른 가문)가 서 있으면 기다린다. 피해 가문 사람(건물 직원)은 기다리지 않는다 — 그들이 증인이 된다(위험 감수).
    const victim = ownerOf(s, goal.at), own = s.people.filter(p => p.family === family || p.family === victim).map(p => p.id);
    if (witnesses(s, goal.at).some(id => !own.includes(id))) return;
    if (patrolsNear(s, places[goal.at], law.patrol.seen).length) return;     // 포졸이 곁이면 기다린다
    const r = act(s, person, 'wreck');
    drop('훼방 ' + (r.ok ? '시도: ' : '실패: ') + places[goal.at].name);
    return;
  }
  if (!parked(person, goal.at)) return;
  const r = goal.action === 'sue' ? act(s, person, 'sue', {case: goal.target.case, accused: goal.target.accused}) : act(s, person, 'inquire', {case: goal.target.case});
  drop('goal ' + goal.action + (r.ok ? ' 성공' : ' 실패: ' + r.message));
}

export const ai = {
  merchant(s, family, act, newDay) {
    if (!awake(s, family)) return;
    // 핵심 모드(C-1): 경쟁 지물전 하나만 시장에서 사고판다(상시 규칙: 위임 켜기·판매 칸·운영비). 공작·고소·회유·혼담·관직·노선·증축·매입은 하지 않는다.
    if (isCore(s)) { if (coreAi()?.includes(family) ?? true) standing(s, family); return; }
    standing(s, family);
    if (newDay && s.time >= JUDGE_FROM) judge(s, family, act);
    if (s.time >= JUDGE_FROM) appear(s, family);
    pursue(s, family, act);
    if (s.time >= JUDGE_FROM && s.families[family].goal === null && crossesSecond(s)) {
      relate(s, family, act);
      if (s.families[family].goal === null) office(s, family);
      if (s.families[family].goal === null) crime(s, family);
      if (s.families[family].goal === null) life(s, family, act);
    }
  }
};

export const isAiPerson = (s, p) => Boolean(ai[s.families[p.family]?.ai]);

// act: 공정한 명령 경로(simulation.mjs의 내부 명령). newDay: 이번 tick이 새 날 첫 tick인가.
export function runAi(s, act, newDay = false) {
  for (const [id, family] of Object.entries(s.families)) ai[family.ai]?.(s, id, act, newDay);
}
