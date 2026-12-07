// 위임 관리인. mandates[건물 id].enabled인 건물마다, 그 건물에 job이 묶인 인물에게
// 건물 유형의 operation 데이터를 보고 행동을 준다. 인물 id는 쓰지 않는다.
import {inCrew} from './crew.mjs';
import {places, activeScenario} from '../world.mjs';
import {isCore} from './mode.mjs';
import {recipes} from '../data/recipes.mjs';
import {address} from './ledger.mjs';
import {keptOnShelf, newMandate, outputsOf, wordsOf, buyOf, buysOf, chainOf, restockLevel} from './buildings.mjs';
import {isCount, josa, currentStep, fillText, note, clock} from './steps.mjs';
import {operationOf, ownerOf, startAction} from './actions.mjs';
import {buyLot, quoteBuy} from './market.mjs';
import {lotAt} from './upgrades.mjs';
import {fillAmounts, needsFill} from './counter.mjs';
import {banBar} from './offices.mjs';
import {mandateFee} from '../data/core-economy.mjs';

// core 위임 수수료 안내(E-9b). 공방 시트도 같은 문구를 쓴다.
export const feeNotice = '위임하면 시전 매출의 ' + Math.round(mandateFee * 100) + '%를 관리 수수료로 뗍니다.';

// 운영 유형인 건물마다 위임 장부 하나.
export function freshMandates(s) {
  const out = {};
  for (const id of Object.keys(s.buildings)) {
    if (operationOf(s, id)) out[id] = newMandate();
  }
  return out;
}

export function validMandate(shop) {
  if (!shop || typeof shop.enabled !== 'boolean' || typeof shop.manualPause !== 'boolean') return false;
  if (typeof shop.refill !== 'boolean') return false;
  if (![shop.budget, shop.sales, shop.spent, shop.income, shop.wages].every(isCount)) return false;
  // AI는 날마다 판단 때 하루 손익 기록 mark(정수)·losing(연속 적자 일수)을 붙인다(7-3). 둘 다 있거나 둘 다 없다.
  if (Object.hasOwn(shop, 'mark') ? !(Number.isSafeInteger(shop.mark) && isCount(shop.losing)) : Object.hasOwn(shop, 'losing')) return false;
  const sale = shop.lastSale;
  if (sale === null) return shop.sales === 0;
  return shop.sales > 0 && Number.isFinite(sale.time) && sale.time >= 0
    && Number.isSafeInteger(sale.quantity) && sale.quantity > 0
    && Number.isSafeInteger(sale.unitPrice) && sale.unitPrice > 0
    && Number.isSafeInteger(sale.total) && sale.unitPrice === Math.floor(sale.total / sale.quantity);
}
export function validMandates(s) {
  const expected = Object.keys(s.buildings ?? {}).filter(id => operationOf(s, id));
  const keys = Object.keys(s.mandates ?? {});
  return keys.length === expected.length && expected.every(id => validMandate(s.mandates[id]));
}

// 건물에 묶인 직원 목록. job.as 로 역할을 구분하고 s.people 순서를 따른다.
export function staffOf(s, id) {
  const staff = {crafter: [], hauler: [], builder: []};
  for (const p of s.people) if (p.job?.place === id) staff[p.job.as]?.push(p);
  return staff;
}

// family: 이 명령을 내리는 가문(기본 플레이어). 그 가문 소유 건물만 받는다(매물은 mandates를 가져도 명령 불가).
export function changeMandate(s, cmd, amount, id = 'workshop', family = 'player') {
  const shop = s.mandates[id];
  if (!shop || ownerOf(s, id) !== family) return {ok: false, message: '우리 가문 건물이 아닙니다.'};
  if (cmd === 'start' || cmd === 'stop') {
    const enable = cmd === 'start';
    if (shop.enabled === enable) return {ok: false, message: enable ? '이미 위임 중입니다.' : '이미 수동 운영 중입니다.'};
    shop.enabled = enable;
    shop.manualPause = false;
    const [crafter] = staffOf(s, id).crafter, [hauler] = staffOf(s, id).hauler;
    const pair = crafter && hauler ? crafter.name + josa(crafter.name, '와/과') + ' ' + hauler.name : '직원';
    const feeLine = enable && isCore(s) ? ' ' + feeNotice : '';
    return {ok: true, message: enable ? words(s, id, 'mandateStart', {pair}) + feeLine : '위임을 멈췄습니다. 진행 중인 일은 마무리합니다.'};
  }
  if (cmd === 'refill') {
    if (typeof amount !== 'boolean') return {ok: false, message: '자동 보충을 켜거나 끄세요.'};
    shop.refill = amount;
    return {ok: true, message: amount ? '운영비를 자동으로 보충합니다.' : '운영비 자동 보충을 껐습니다.'};
  }
  if (!['fund', 'withdraw'].includes(cmd) || !isCount(amount) || amount === 0) {
    return {ok: false, message: '옮길 운영비를 확인하세요.'};
  }
  const purse = s.families[family];
  const deposit = cmd === 'fund';
  if ((deposit ? purse.purse : shop.budget) < amount) return {ok: false, message: deposit ? '가산이 부족합니다.' : words(s, id, 'mandateShort')};
  shop.budget += deposit ? amount : -amount;
  purse.purse += deposit ? -amount : amount;
  return {ok: true, message: words(s, id, deposit ? 'mandateFund' : 'mandateWithdraw', {amount})};
}

const words = wordsOf;
const shelfAt = (s, id, item) => s.ledger.get(address(ownerOf(s, id), id, 'shelf', item));
// 매대·선반의 생산품 수량: 이 건물 유형 생산품 전부의 합(바꾸기 전 옛 생산품도 센다).
const stallOf = (s, id, item) => s.ledger.get(address(ownerOf(s, id), places[id].trade, operationOf(s, id).sell.role, item));
const stallAt = (s, id) => outputsOf(s, id).reduce((sum, item) => sum + stallOf(s, id, item), 0);
const shelfOutputs = (s, id) => outputsOf(s, id).reduce((sum, item) => sum + shelfAt(s, id, item), 0);
// 재료를 다시 살 선반 기준: 생산법 재료 수보다 하나 적게는 남아 있어도 한 번 분량이 못 되므로 사 온다.
const restockAt = (s, id) => restockLevel(s, id, buyOf(s, id));
const pickupAt = (s, id) => s.ledger.get(address(ownerOf(s, id), places[id].trade, 'pickup', buyOf(s, id).item, id));
const supplyAt = (s, id) => s.ledger.get(address('market', places[id].trade, 'seller', buyOf(s, id).item));
const carryOf = (s, p, item) => s.ledger.get(address(p.family, '', p.id, item));

export function workshopStatus(s, id = 'workshop') {
  const w = s.mandates[id];
  if (!w.enabled) return w.manualPause ? '직원에게 직접 지시해 위임을 멈췄습니다.' : '수동 운영 중입니다.';
  const [crafter] = staffOf(s, id).crafter, [hauler] = staffOf(s, id).hauler;
  if (!crafter || !hauler) return words(s, id, 'statusNoStaff');
  const buy = buyOf(s, id), bark = shelfAt(s, id, buy.item);
  const vars = {hauler: hauler.name, crafter: crafter.name, price: quoteBuy(s, places[id].trade, buy.item, lotAt(s, id, buy.lot))};
  if (buysOf(s, id).some(b => carryOf(s, hauler, b.item))) return words(s, id, 'statusBarkHauling', vars);
  if (pickupAt(s, id)) return words(s, id, 'statusBarkPickup', vars);
  if (bark <= restockAt(s, id) && w.budget < vars.price) return words(s, id, 'statusNoBudget', vars);
  if (bark <= restockAt(s, id) && supplyAt(s, id) < lotAt(s, id, buy.lot)) return words(s, id, 'statusNoSupply', vars);
  const task = currentStep(hauler)?.tag ?? 'idle';
  if (task === 'toBarkShop') return words(s, id, 'statusToBuy', vars);
  if (task === 'delivery' || task === 'toPickup') return words(s, id, 'statusHauling', vars);
  if (stallAt(s, id)) return words(s, id, 'statusStall', vars);
  return words(s, id, 'statusIdle', vars);
}

// 저장에 refill이 없으면 켬(8-1).
export function fillRefill(s) {
  for (const shop of Object.values(s.mandates ?? {})) if (shop && typeof shop === 'object' && !Object.hasOwn(shop, 'refill')) shop.refill = true;
}
// 자동 보충: 위임 중이고 운영비가 매입 한 번 값(기준) 아래면 가산에서 기준만큼 옮긴다. 가산이 모자라면 안 옮긴다.
export function refillBase(s, id) {
  const buy = buyOf(s, id);
  return quoteBuy(s, places[id].trade, buy.item, buyLot(s, ownerOf(s, id), places[id].trade, buy.item, lotAt(s, id, buy.lot)));
}
export function refillShort(s, id) {
  const w = s.mandates[id];
  if (!w?.enabled || !w.refill) return false;
  const base = refillBase(s, id);
  return ownerOf(s, id) === 'player' && base > 0 && w.budget < base && s.families.player.purse < base;
}
const loggedToday = (s, text) => s.log.some(l => l.text === text && clock(s).day === clock({time: l.time}).day);
function refillMandate(s, id) {
  const w = s.mandates[id];
  if (!w.enabled || !w.refill || ownerOf(s, id) !== 'player') return;   // AI 가문은 ai.mjs가 자기 예비금 규칙으로 보충한다
  const base = refillBase(s, id), purse = s.families.player;
  if (base <= 0 || w.budget >= base || purse.purse < base) return;
  w.budget += base; purse.purse -= base;
  const text = words(s, id, 'mandateFund', {amount: base}) + ' (자동 보충)';
  if (!loggedToday(s, text)) note(s, text);
}
// 품삯이 밀린 직원은 일을 받지 않는다. core(E-8)는 밀려도 계속 일한다(멈추면 수입이 끊겨 빚만 쌓이는 악순환이라, 3일치 밀리면 떠나는 것만 남긴다).
const stopsUnpaid = (s, p) => p.owed > 0 && !isCore(s);
// 일 없는 직원에게만 일을 준다. 판매대에 쌓인 한지는 짐꾼이 시전에 가 있을 때만 판다.
function runMandate(s, id) {
  const w = s.mandates[id];
  if (!w.enabled) return;
  refillMandate(s, id);
  const op = operationOf(s, id), {crafter: crafters, hauler: haulers} = staffOf(s, id);
  // 놀고 있는 제작자마다 선반 재료가 한 번 분량 이상이면 생산을 시킨다. 시작하면 재료가 예약돼 다음 사람은 남은 것으로 판단한다.
  // core(E-8): 연쇄의 어느 생산법이든 재료가 선반에 다 있으면 시작한다.
  const startable = () => (isCore(s) ? chainOf(s, id) : [op.recipe]).some(key => Object.entries(recipes[key].inputs).every(([item, qty]) => shelfAt(s, id, item) >= qty));
  // 판매 칸이 열려 있고 반 이하이며 선반에 생산품이 있으면 놀고 있는 장인 한 명이 먼저 채운다(그 장인은 이번에 생산하지 않는다).
  const stocking = () => crafters.some(c => c.plans[0]?.action === 'stock');
  // 핵심 모드(C-6 균형): AI 선반 생산품이 core.aiShelfCap장 이상이면 더 뜨지 않는다(팔리지 않는 재고가 쌓이지 않게).
  const cap = isCore(s) && s.families[ownerOf(s, id)]?.ai ? activeScenario.core?.aiShelfCap ?? Infinity : Infinity;
  for (const crafter of crafters) {
    // 핵심 모드 공동 작업: 배정된 장인은 계속 공수를 쌓는다. 선반 한도에 닿으면 일에서 뺀다.
    if (isCore(s) && inCrew(s, crafter) && shelfOutputs(s, id) >= cap) { crafter.plans = []; crafter.status = '명령 대기'; continue; }
    if (crafter.plans.length !== 0 || stopsUnpaid(s, crafter)) continue;
    if (shelfOutputs(s, id) >= cap) continue;
    if (s.buildings[id].counter.open && !stocking() && needsFill(s, id) && fillAmounts(s, id).length > 0 && startAction(s, crafter, 'stock')) continue;
    if (startable()) startAction(s, crafter, 'produce');
  }
  const hauler = haulers.find(h => !stopsUnpaid(s, h));
  if (!hauler) return;
  const waiting = pickupAt(s, id);
  const buy = buyOf(s, id);
  const lot = buyLot(s, ownerOf(s, id), places[id].trade, buy.item, lotAt(s, id, buy.lot));   // AI 가문은 흉년에 절반(7-3)
  const canBuy = shelfAt(s, id, buy.item) <= restockAt(s, id) && supplyAt(s, id) >= lot
    && w.budget >= quoteBuy(s, places[id].trade, buy.item, lot);
  // 없는 한지를 기다리는 일은 끊을 수 있다. 판매대에 이전 운송분이 있으면 판매가 먼저다.
  const waitingForPaper = currentStep(hauler)?.tag === 'waitPaper' && !shelfOutputs(s, id);
  if (hauler.plans.length && !waitingForPaper) return;
  // 핵심 모드(C-6 균형): AI 짐꾼은 매대에서 판 뒤 시나리오 core.aiRest초 쉰다(플레이어가 따라잡을 수 있게).
  const rest = isCore(s) && s.families[ownerOf(s, id)]?.ai ? activeScenario.core?.aiRest ?? 0 : 0;
  if (rest && w.lastSale && s.time - w.lastSale.time < rest) return;
  const held = item => carryOf(s, hauler, item);
  // 금난전이 걸린 날은 매대 판매를 시키지 않는다(재고 그대로, 매입은 한다).
  const stallSale = () => stallAt(s, id) && !banBar(s, ownerOf(s, id), places[id].trade, op.sell.item);
  if (outputsOf(s, id).some(held)) { startAction(s, hauler, 'haul'); return; }
  if (buysOf(s, id).some(b => held(b.item))) { startAction(s, hauler, 'haulBark'); return; }
  if (hauler.at === places[id].trade) {
    if (stallSale()) {
      startAction(s, hauler, 'stallSell', {mandate: id, shop: id});
      if (stallAt(s, id)) return;
    }
    if (!waiting && canBuy) startAction(s, hauler, 'stallBuy', {funding: 'budget', shop: id});
    if (pickupAt(s, id)) { startAction(s, hauler, 'haulBark'); return; }
  }
  // 같은 가문의 켜진 수레 노선이 이 건물 선반에서 생산물을 싣는 동안은 짐꾼이 선반을 시장으로 나르지 않는다(수레 몫).
  const cartTakes = item => Object.values(s.routes ?? {}).some(r => r.family === ownerOf(s, id) && r.enabled && r.driver !== null && r.from === id && r.item === item);
  const shelved = outputsOf(s, id).find(item => shelfAt(s, id, item) && !cartTakes(item) && !keptOnShelf(s, id, item));   // E-6: 재료가 되는 중간재는 싣지 않는다
  if (shelved) startAction(s, hauler, 'haul', {item: shelved});
  else if (stallSale() || waiting || canBuy) startAction(s, hauler, 'marketErrand');
}
// 공사 중인 자기 터에 목수로 배정된 놀고 있는 인물에게 공사를 시킨다(위임 여부와 무관). 품삯이 밀린 인물은 건너뛴다.
function runBuilders(s) {
  for (const p of s.people) {
    if (p.job?.as !== 'builder' || p.plans.length || p.owed > 0) continue;
    if (s.buildings[p.job.place]?.works && ownerOf(s, p.job.place) === p.family) startAction(s, p, 'construct');
  }
}
export function runMandates(s) {
  for (const id of Object.keys(s.mandates)) runMandate(s, id);
  runBuilders(s);
}