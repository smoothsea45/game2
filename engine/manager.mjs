// 위임 관리인. mandates[건물 id].enabled인 건물마다, 그 건물에 job이 묶인 인물에게
// 건물 유형의 operation 데이터를 보고 행동을 준다. 인물 id는 쓰지 않는다.
import {places} from '../world.mjs';
import {address} from './ledger.mjs';
import {isCount, josa, currentStep} from './steps.mjs';
import {operationOf, ownerOf, startAction} from './actions.mjs';

export function freshMandates() {
  const out = {};
  for (const id of Object.keys(places)) {
    if (operationOf(id)) out[id] = {enabled: false, manualPause: false, budget: 0, sales: 0, spent: 0, lastSale: null};
  }
  return out;
}

export function validMandate(shop) {
  if (!shop || typeof shop.enabled !== 'boolean' || typeof shop.manualPause !== 'boolean') return false;
  if (![shop.budget, shop.sales, shop.spent].every(isCount)) return false;
  const sale = shop.lastSale;
  if (sale === null) return shop.sales === 0;
  return shop.sales > 0 && Number.isFinite(sale.time) && sale.time >= 0
    && Number.isSafeInteger(sale.quantity) && sale.quantity > 0
    && Number.isSafeInteger(sale.unitPrice) && sale.unitPrice > 0
    && sale.total === sale.unitPrice * sale.quantity;
}
export function validMandates(s) {
  const expected = Object.keys(places).filter(operationOf);
  const keys = Object.keys(s.mandates ?? {});
  return keys.length === expected.length && expected.every(id => validMandate(s.mandates[id]));
}

// 건물에 묶인 직원. job.as 로 역할을 구분한다.
export function staffOf(s, id) {
  const staff = {};
  for (const p of s.people) if (p.job?.place === id) staff[p.job.as] ??= p;
  return staff;
}

export function changeMandate(s, cmd, amount, id = 'workshop') {
  const shop = s.mandates[id];
  if (cmd === 'start' || cmd === 'stop') {
    const enable = cmd === 'start';
    if (shop.enabled === enable) return {ok: false, message: enable ? '이미 위임 중입니다.' : '이미 수동 운영 중입니다.'};
    shop.enabled = enable;
    shop.manualPause = false;
    const {crafter, hauler} = staffOf(s, id);
    const pair = crafter && hauler ? crafter.name + josa(crafter.name, '와/과') + ' ' + hauler.name : '직원';
    return {ok: true, message: enable ? '공방 운영을 ' + pair + '에게 맡겼습니다.' : '위임을 멈췄습니다. 진행 중인 일은 마무리합니다.'};
  }
  if (!['fund', 'withdraw'].includes(cmd) || !isCount(amount) || amount === 0) {
    return {ok: false, message: '옮길 운영비를 확인하세요.'};
  }
  const purse = s.families[ownerOf(s, id)];
  const deposit = cmd === 'fund';
  if ((deposit ? purse.purse : shop.budget) < amount) return {ok: false, message: deposit ? '가산이 부족합니다.' : '공방 운영비가 부족합니다.'};
  shop.budget += deposit ? amount : -amount;
  purse.purse += deposit ? -amount : amount;
  return {ok: true, message: deposit ? '공방 운영비에 ' + amount + '말을 맡겼습니다.' : '공방 운영비 ' + amount + '말을 가산에 돌렸습니다.'};
}

const shelfAt = (s, id, item) => s.ledger.get(address(ownerOf(s, id), id, 'shelf', item));
const stallAt = (s, id) => {
  const op = operationOf(id);
  return s.ledger.get(address(ownerOf(s, id), places[id].trade, op.sell.role, op.sell.item));
};
const pickupAt = (s, id) => s.ledger.get(address(ownerOf(s, id), places[id].trade, 'pickup', operationOf(id).buy.item, id));
const supplyAt = (s, id) => s.ledger.get(address('market', places[id].trade, 'seller', operationOf(id).buy.item));
const carryOf = (s, p, item) => s.ledger.get(address(p.family, '', p.id, item));

export function workshopStatus(s, id = 'workshop') {
  const w = s.mandates[id];
  if (!w.enabled) return w.manualPause ? '직원에게 직접 지시해 위임을 멈췄습니다.' : '수동 운영 중입니다.';
  const op = operationOf(id), {crafter, hauler} = staffOf(s, id);
  const bark = shelfAt(s, id, op.buy.item);
  const name = hauler.name + josa(hauler.name, '이/가');
  if (carryOf(s, hauler, op.buy.item)) return name + ' 닥을 공방으로 운송 중입니다.';
  if (pickupAt(s, id)) return '종로 시전에서 사 둔 닥을 받을 차례입니다.';
  if (bark <= op.buy.restockBelow && w.budget < op.buy.price) return '닥 매입 대기 · 운영비 ' + op.buy.price + '말이 필요합니다. 남은 한지는 판매합니다.';
  if (bark <= op.buy.restockBelow && supplyAt(s, id) < op.buy.lot) return '종로 닥이 부족합니다. 다음 날 시장 입고를 기다립니다.';
  const task = currentStep(hauler)?.tag ?? 'idle';
  if (task === 'toBarkShop') return name + ' 닥을 사러 종로 시전으로 가고 있습니다.';
  if (task === 'delivery' || task === 'toPickup') return name + ' 판매할 한지를 시전으로 운송 중입니다.';
  if (stallAt(s, id)) return '종로 판매대에 한지가 있습니다. ' + name + ' 도착하면 판매합니다.';
  return crafter.name + josa(crafter.name, '이/가') + ' 닥 한 묶음씩 한지를 뜨고, ' + name + ' 운송과 판매를 맡습니다.';
}

// 일 없는 직원에게만 일을 준다. 판매대에 쌓인 한지는 짐꾼이 시전에 가 있을 때만 판다.
function runMandate(s, id) {
  const w = s.mandates[id];
  if (!w.enabled) return;
  const op = operationOf(id), {crafter, hauler} = staffOf(s, id);
  if (crafter && crafter.plans.length === 0 && shelfAt(s, id, op.buy.item) > 0) startAction(s, crafter, 'produce');
  if (!hauler) return;
  const waiting = pickupAt(s, id);
  const canBuy = shelfAt(s, id, op.buy.item) <= op.buy.restockBelow && w.budget >= op.buy.price && supplyAt(s, id) >= op.buy.lot;
  // 없는 한지를 기다리는 일은 끊을 수 있다. 판매대에 이전 운송분이 있으면 판매가 먼저다.
  const waitingForPaper = currentStep(hauler)?.tag === 'waitPaper' && !shelfAt(s, id, op.sell.item);
  if (hauler.plans.length && !waitingForPaper) return;
  const held = item => carryOf(s, hauler, item);
  if (held(op.sell.item)) { startAction(s, hauler, 'haul'); return; }
  if (held(op.buy.item)) { startAction(s, hauler, 'haulBark'); return; }
  if (hauler.at === places[id].trade) {
    if (stallAt(s, id)) {
      startAction(s, hauler, 'sell', {mandate: id, shop: id});
      if (stallAt(s, id)) return;
    }
    if (!waiting && canBuy) startAction(s, hauler, 'buy', {funding: 'budget', shop: id});
    if (pickupAt(s, id)) { startAction(s, hauler, 'haulBark'); return; }
  }
  if (shelfAt(s, id, op.sell.item)) startAction(s, hauler, 'haul');
  else if (stallAt(s, id) || waiting || canBuy) startAction(s, hauler, 'marketErrand');
}
export function runMandates(s) {
  for (const id of Object.keys(s.mandates)) runMandate(s, id);
}