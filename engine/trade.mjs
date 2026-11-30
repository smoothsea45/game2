// 수레 무역. 노선(routes) 하나 = 수레 하나. 수레꾼(job {route, as:'carter'})이 tradeRun 계획으로 두 끝 사이를 오간다.
// 끝(from/to)은 시장 id이거나 그 가문 소유 건물 id(선반이 있고 거래 시장이 있는 건물).
//   시장 끝: 싣기 = buy 단계(노선 운영비), 내리기 = sell 단계(차례 값)
//   건물 끝: 싣기 = load 단계(선반 -> 짐, 포기한 현지 판매값 forgone), 내리기 = move all(짐 -> 선반)
import {places} from '../world.mjs';
import {items} from '../data/items.mjs';
import {markets} from '../data/markets.mjs';
import {vehicles} from '../data/vehicles.mjs';
import {address} from './ledger.mjs';
import {typeOf} from './buildings.mjs';
import {parked, registerAction, startAction} from './actions.mjs';
import {affordable, quoteSell} from './market.mjs';
import {carried, carryAddress, cargoCount, isCount, josa, makePlan, note, registerStep} from './steps.mjs';
import {releaseCarter} from './payroll.mjs';

const cart = vehicles.cart;
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' && v.length > 0;

// ---- 끝(시장 또는 건물) ----------------------------------------------------
const isMarketEnd = id => typeof id === 'string' && Object.hasOwn(markets, id);
// 건물 끝: 그 가문 소유, 선반이 있고, 현지 시장이 있는 건물
const isBuildingEnd = (s, family, id) => typeof id === 'string' && Object.hasOwn(places, id) && Object.hasOwn(s.properties, id)
  && s.properties[id].owner === family && Boolean(typeOf(s, id)?.storage.includes('shelf')) && isMarketEnd(places[id].trade);
export const validEnd = (s, family, id) => isMarketEnd(id) || isBuildingEnd(s, family, id);
const shelfAt = (s, family, id, item) => address(family, id, 'shelf', item);

// ---- 새 노선·수레 마련 ---------------------------------------------------------
export const newRoute = family => ({family, driver: null, from: null, to: null, item: null, qty: 0, back: null, budget: 0,
  enabled: false, income: 0, spent: 0, wages: 0, forgone: 0, trips: 0, lastTrip: null});

export function buyCart(s, head) {
  if (!parked(head, cart.buyAt)) return {ok: false, message: '가주가 ' + places[cart.buyAt].name + '에 서 있어야 합니다.'};
  const purse = s.families[head.family];
  if (purse.purse < cart.price) return {ok: false, message: '곡식이 모자라 수레를 마련할 수 없습니다.'};
  purse.purse -= cart.price;
  s.routes['route-' + s.counters.routes++] = newRoute(head.family);
  note(s, '수레를 마련했다. 곡식 ' + cart.price + '말.');
  return {ok: true, message: '수레를 마련했습니다.'};
}
registerAction('buyCart', {
  who: p => p.head === true, management: true,
  option(s, p) {
    if (p.at !== cart.buyAt) return null;
    return {label: '수레 마련', detail: places[cart.buyAt].name + '에서 곡식 ' + cart.price + '말 · 짐 ' + cart.capacity + '까지 실음',
      enabled: parked(p, cart.buyAt) && s.families[p.family].purse >= cart.price};
  },
  exec: (s, p) => buyCart(s, p)
});

// ---- 읽기 ----------------------------------------------------------------------
const driverOf = (s, r) => (r.driver ? s.people.find(p => p.id === r.driver) : null);
// 지금 실을 수 있는 양: 시장 끝은 재고·운영비로 차례 ask를 치를 수 있는 수, 건물 끝은 선반 수량(용량 한도)
export function loadable(s, r, end, item, qty) {
  if (isMarketEnd(end)) return affordable(s, end, item, qty, r.budget).qty;
  return Math.min(qty, s.ledger.get(shelfAt(s, r.family, end, item)), cart.capacity);
}

// ---- 계획 단계 만들기 ---------------------------------------------------------------
const walkTo = end => ({kind: 'walk', to: end, tag: 'trade', interruptible: true,
  label: '수레를 끌고 ' + places[end].name + josa(places[end].name, '으로/로') + ' 가는 중'});
function loadSteps(s, p, id, r, end, item, qty, {ifNone, noted = true} = {}) {
  const name = items[item].name, unit = items[item].unit;
  if (isMarketEnd(end)) {
    return [{kind: 'buy', market: end, item, qty, to: carryAddress(p, item), wallet: 'route:' + id, route: id,
      ...(ifNone ? {ifNone} : {}), text: places[end].name + '에서 ' + name + ' {qty}' + unit + josa(unit, '을/를') + ' 곡식 {total}말에 샀다.'}];
  }
  return [{kind: 'load', route: id, from: end, item, qty, ...(ifNone ? {ifNone} : {})},
    ...(noted ? [{kind: 'note', text: '{name|이/가} ' + places[end].name + '에서 ' + name + ' {moved}' + unit + josa(unit, '을/를') + ' 수레에 실었다.'}] : [])];
}
function unloadSteps(s, p, id, r, end, item, {noted = true} = {}) {
  const name = items[item].name, unit = items[item].unit;
  if (isMarketEnd(end)) {
    return [{kind: 'sell', market: end, item, from: carryAddress(p, item), all: true, family: r.family, route: id,
      text: '{name|이/가} ' + places[end].name + '에서 ' + name + ' {qty}' + unit + josa(unit, '을/를') + ' 곡식 {total}말에 팔았다.'}];
  }
  return [{kind: 'move', from: carryAddress(p, item), to: shelfAt(s, r.family, end, item), all: true},
    ...(noted ? [{kind: 'note', text: '{name|이/가} ' + places[end].name + '에 ' + name + ' {moved}' + unit + josa(unit, '을/를') + ' 내렸다.'}] : [])];
}

// 취소로 짐이 남았으면 먼저 내린다(trip 단계 없음). 아니면 한 번 운행. 값은 계획을 만들 때 노선에서 복사한다.
function tradeRunPlan(s, p, {route: id}) {
  const r = s.routes[id], {from, to, item, qty, back} = r;
  const held = Object.keys(carried(s, p))[0];
  if (held) {
    const dest = held === back ? from : to;
    return makePlan('tradeRun', [walkTo(dest), ...unloadSteps(s, p, id, r, dest, held)], {args: {route: id}, done: '남은 짐을 내렸다.'});
  }
  const steps = [walkTo(from), ...loadSteps(s, p, id, r, from, item, qty, {ifNone: '실을 짐이 없어 수레를 세웠다.'}),
    walkTo(to), ...unloadSteps(s, p, id, r, to, item)];
  if (back) steps.push(...loadSteps(s, p, id, r, to, back, qty, {noted: false}), walkTo(from), ...unloadSteps(s, p, id, r, from, back, {noted: false}));
  else steps.push(walkTo(from));
  steps.push({kind: 'trip', route: id});
  return makePlan('tradeRun', steps, {args: {route: id}, done: '수레 운행을 마쳤다.'});
}
registerAction('tradeRun', {plan: tradeRunPlan});

// ---- 새 단계: load, trip --------------------------------------------------------------
// 즉시: 건물 선반 -> 수레꾼 짐. n = min(qty, 선반, 수레 남은 자리). forgone += 현지 시장에 바로 팔았을 값(quoteSell).
// plan.vars.moved = n, plan.vars.loaded = 처음 실은 수. ifNone이 있고 0개면 계획을 그 문구로 끝낸다.
registerStep('load', {
  wait: false,
  validate: (step, s) => Object.hasOwn(s.routes, step.route) && isBuildingEnd(s, s.routes[step.route].family, step.from)
    && Object.hasOwn(items, step.item) && isCount(step.qty) && (step.ifNone === undefined || text(step.ifNone)),
  run(s, p, step, plan) {
    const r = s.routes[step.route], shelf = shelfAt(s, r.family, step.from, step.item);
    const n = Math.max(0, Math.min(step.qty, s.ledger.get(shelf), cart.capacity - cargoCount(s, p)));
    r.forgone += quoteSell(s, places[step.from].trade, step.item, n);
    s.ledger.move(shelf, carryAddress(p, step.item), n);
    plan.vars.moved = n;
    plan.vars.loaded ??= n;
    if (n === 0 && step.ifNone !== undefined) return {end: step.ifNone};
  }
});
// 즉시: 운행 한 번을 장부에 적는다. lastTrip.qty = 처음 실은 수, income = 이 운행의 판매 합.
registerStep('trip', {
  wait: false,
  validate: (step, s) => Object.hasOwn(s.routes, step.route),
  run(s, p, step, plan) {
    const r = s.routes[step.route];
    r.trips++;
    r.lastTrip = {time: s.time, qty: plan.vars.loaded ?? 0, income: plan.vars.tripIncome ?? 0};
  }
});

// ---- 노선 명령 ---------------------------------------------------------------------
const fail = message => ({ok: false, message});
function setDriver(s, r, id, args) {
  const old = driverOf(s, r);
  if (old && (old.plans.length || cargoCount(s, old))) return fail('수레꾼이 운행을 마치고 짐을 내린 뒤 바꿀 수 있습니다.');
  const p = args.person === null ? null : s.people.find(q => q.id === args.person);
  if (args.person !== null && !p) return fail('수레꾼으로 세울 사람을 고르세요.');
  if (p === null && !old) return fail('수레꾼이 없습니다.');
  if (p) {
    if (p === old) return fail(p.name + '은(는) 이미 이 수레의 수레꾼입니다.');
    if (p.family !== r.family || p.head === true) return fail('가주 아닌 우리 가문 사람이어야 합니다.');
    if (p.plans.length || cargoCount(s, p) || p.owed > 0) return fail('일을 마치고 짐이 없으며 품삯이 밀리지 않은 사람이어야 합니다.');
  }
  if (old) { delete old.job; old.role = '일꾼'; }
  if (p) {
    releaseCarter(s, p);
    Object.assign(p, {job: {route: id, as: 'carter'}, role: '수레꾼'});
  }
  r.driver = p ? p.id : null;
  return {ok: true, message: p ? p.name + josa(p.name, '을/를') + ' 수레꾼으로 세웠습니다.' : '수레꾼을 내렸습니다.'};
}
function setGoods(s, r, {from, to, item, qty, back = null}) {
  if (!validEnd(s, r.family, from) || !validEnd(s, r.family, to) || from === to) return fail('출발지와 도착지는 서로 다른 시장이거나 우리 건물이어야 합니다.');
  if (!Object.hasOwn(items, item) || (back !== null && !Object.hasOwn(items, back))) return fail('물품을 확인하세요.');
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > cart.capacity) return fail('수량은 1부터 ' + cart.capacity + '까지입니다.');
  Object.assign(r, {from, to, item, qty, back});
  return {ok: true, message: places[from].name + ' → ' + places[to].name + ' · ' + items[item].name + ' ' + qty + items[item].unit + ' 노선을 정했습니다.'};
}
// 노선 명령. 기록은 남기지 않고 {ok, message}만 돌려준다(부르는 쪽이 note). family: 명령을 내리는 가문.
export function changeRoute(s, id, action, args = {}, family = 'player') {
  const r = Object.hasOwn(s.routes, id) ? s.routes[id] : null;
  if (!r || r.family !== family) return fail('우리 가문 수레가 아닙니다.');
  const hasGoods = r.from !== null;
  if (action === 'driver') return setDriver(s, r, id, args);
  if (action === 'goods') return setGoods(s, r, args ?? {});
  if (action === 'fund' || action === 'withdraw') {
    const amount = args.amount, deposit = action === 'fund';
    if (!isCount(amount) || amount === 0) return fail('옮길 운영비를 확인하세요.');
    if ((deposit ? s.families[family].purse : r.budget) < amount) return fail(deposit ? '가산이 부족합니다.' : '수레 운영비가 모자랍니다.');
    r.budget += deposit ? amount : -amount;
    s.families[family].purse += deposit ? -amount : amount;
    return {ok: true, message: deposit ? '수레 운영비로 곡식 ' + amount + '말을 넣었습니다.' : '수레 운영비에서 곡식 ' + amount + '말을 거뒀습니다.'};
  }
  if (action === 'start' || action === 'stop') {
    const enable = action === 'start';
    if (enable && !hasGoods) return fail('먼저 출발지·도착지·물품을 정하세요.');
    if (r.enabled === enable) return fail(enable ? '이미 운행 중입니다.' : '이미 멈춰 있습니다.');
    r.enabled = enable;
    return {ok: true, message: enable ? '수레 운행을 시작합니다.' : '수레 운행을 멈춥니다. 진행 중인 운행은 마칩니다.'};
  }
  if (action === 'once') {
    const p = driverOf(s, r);
    if (!hasGoods) return fail('먼저 출발지·도착지·물품을 정하세요.');
    if (!p) return fail('수레꾼이 없습니다.');
    if (p.plans.length || p.owed > 0) return fail('수레꾼이 쉬고 있어야 합니다.');
    if (!startAction(s, p, 'tradeRun', {route: id})) return fail('수레꾼이 앓아누웠습니다.');
    return {ok: true, message: '수레를 한 번 보냅니다.'};
  }
  return fail('알 수 없는 수레 명령입니다.');
}

// ---- 관리: 켜진 노선의 수레꾼에게 운행을 준다 -----------------------------------------------
export function runRoutes(s) {
  for (const [id, r] of Object.entries(s.routes)) {
    if (!r.enabled || r.from === null) continue;
    const p = driverOf(s, r);
    if (!p || p.plans.length || p.owed > 0) continue;
    if (cargoCount(s, p) || loadable(s, r, r.from, r.item, r.qty) >= Math.ceil(r.qty / 2)) startAction(s, p, 'tradeRun', {route: id});
  }
}

// ---- 불러오기 검사 -------------------------------------------------------------------
const sameKeys = (o, keys) => isObject(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));
const ROUTE_KEYS = ['family', 'driver', 'from', 'to', 'item', 'qty', 'back', 'budget', 'enabled', 'income', 'spent', 'wages', 'forgone', 'trips', 'lastTrip'];
function validRoute(s, id, r) {
  if (!sameKeys(r, ROUTE_KEYS) || !Object.hasOwn(s.families, r.family) || typeof r.enabled !== 'boolean') return false;
  if (![r.budget, r.income, r.spent, r.wages, r.forgone, r.trips, r.qty].every(isCount)) return false;
  const none = r.from === null && r.to === null && r.item === null && r.qty === 0 && r.back === null;
  if (none) { if (r.enabled) return false; }
  else if (!validEnd(s, r.family, r.from) || !validEnd(s, r.family, r.to) || r.from === r.to || !Object.hasOwn(items, r.item)
    || r.qty < 1 || r.qty > cart.capacity || (r.back !== null && !Object.hasOwn(items, r.back))) return false;
  const trip = r.lastTrip;
  if (trip === null ? r.trips !== 0 : !(r.trips > 0 && sameKeys(trip, ['time', 'qty', 'income']) && Number.isFinite(trip.time) && trip.time >= 0
    && isCount(trip.qty) && isCount(trip.income))) return false;
  if (r.driver === null) return true;
  const p = s.people.find(q => q.id === r.driver);
  return Boolean(p) && p.family === r.family && p.job?.route === id && p.job.as === 'carter';
}
// 노선 키는 route-0 .. route-(counters.routes - 1) 전부. 수레꾼 job과 노선 driver는 서로 가리킨다.
export function validRoutes(s) {
  if (!isObject(s.routes) || !isCount(s.counters?.routes)) return false;
  const ids = Object.keys(s.routes);
  if (ids.length !== s.counters.routes) return false;
  for (const id of ids) {
    const m = /^route-(0|[1-9]\d*)$/.exec(id);
    if (!m || Number(m[1]) >= s.counters.routes || !validRoute(s, id, s.routes[id])) return false;
  }
  return s.people.every(p => !p.job?.route || s.routes[p.job.route]?.driver === p.id);
}
