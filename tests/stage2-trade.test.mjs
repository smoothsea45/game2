// 2-2 수레 무역: 수레 마련 -> 노선 -> 운행, 건물 실어 forgone, 돌아오는 짐, 취소 재개, 저장 왕복·노선 검사, 총량 보존, 수레꾼 속도.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {vehicles} from '../data/vehicles.mjs';
import {assignJob} from '../engine/payroll.mjs';
import {quoteSell} from '../engine/market.mjs';
import {carryAddress, cargoCount} from '../engine/steps.mjs';
import {command, fresh, loadGame, options, personView, routeCommand, tick, workshopCommand} from '../simulation.mjs';
import {conservedTick} from './support/conserved.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const seller = (market, item) => `market:${market}:seller:${item}`;
function setStock(s, market, item, n) {
  const addr = seller(market, item), have = s.ledger.get(addr);
  if (n > have) s.ledger.produce(addr, n - have); else s.ledger.consume(addr, have - n);
}
function goTo(s, id, place) {
  assert.ok(command(s, id, 'move', place).ok);
  for (let t = 0; t < 400 && person(s, id).at !== place; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, id).at, place);
}
const route = (s, cmd, args, id = 'route-0') => { const r = routeCommand(s, id, cmd, args); assert.ok(r.ok, r.message); return r; };
const clone = s => JSON.parse(JSON.stringify(s));
const reload = s => loadGame(JSON.stringify(s));
// 시전에서 수레를 마련하고 일꾼 갑돌(hire-0)을 수레꾼으로 세운 게임
function withCart(purse = 300) {
  const s = fresh();
  goTo(s, 'master', 'market');
  s.families.player.purse = purse;
  assert.ok(command(s, 'master', 'buyCart').ok);
  assert.ok(command(s, 'master', 'hire').ok);
  route(s, 'driver', {person: 'hire-0'});
  return s;
}
const goods = (over = {}) => ({from: 'market', to: 'yangju', item: 'cloth', qty: 6, back: null, ...over});
function until(s, cond, limit = 600, dt = 0.25) {
  for (let t = 0; t < limit && !cond(); t += dt) tick(s, dt);
  assert.ok(cond(), 'condition not reached by ' + limit + 's');
}

test('buyCart: needs the head on the market with enough grain; makes route-0 without a driver', () => {
  const s = fresh();
  s.families.player.purse = 100;
  assert.equal(command(s, 'master', 'buyCart').ok, false);            // 본가에 서 있음
  goTo(s, 'master', 'market');
  s.families.player.purse = vehicles.cart.price - 1;
  assert.equal(command(s, 'master', 'buyCart').ok, false);            // 곡식 부족
  assert.deepEqual(s.routes, {});
  s.families.player.purse = 100;
  assert.ok(options(s, 'master').find(o => o.id === 'buyCart')?.enabled);
  assert.ok(command(s, 'master', 'buyCart').ok);
  assert.equal(s.families.player.purse, 100 - vehicles.cart.price);
  assert.equal(s.counters.routes, 1);
  assert.deepEqual(s.routes['route-0'], {family: 'player', driver: null, from: null, to: null, item: null, qty: 0, back: null, budget: 0,
    enabled: false, income: 0, spent: 0, wages: 0, forgone: 0, trips: 0, lastTrip: null});
  assert.match(s.log[0].text, /수레를 마련했다\. 곡식 30말\./);
  assert.ok(reload(s));
});

test('route commands: driver rules, goods rules, fund/withdraw, start needs goods', () => {
  const s = withCart();
  const bad = (cmd, args) => assert.equal(routeCommand(s, 'route-0', cmd, args).ok, false, cmd + JSON.stringify(args));
  assert.equal(person(s, 'hire-0').role, '수레꾼');
  assert.deepEqual(person(s, 'hire-0').job, {route: 'route-0', as: 'carter'});
  bad('driver', {person: 'master'});                                  // 가주 아님
  bad('driver', {person: 'nobody'});
  bad('start');                                                       // 물품 없음
  bad('once');
  for (const g of [goods({from: 'yangju'}), goods({from: 'home'}), goods({from: 'weaver'}), goods({item: 'x'}), goods({back: 'x'}),
    goods({qty: 0}), goods({qty: 25}), goods({qty: 1.5}), goods({to: 'plot'}), goods({from: 'rival', to: 'yangju'})]) bad('goods', g);
  route(s, 'goods', goods({to: 'workshop', item: 'paper'}));          // 건물 끝 허용
  route(s, 'goods', goods());
  bad('fund', {amount: 0}); bad('fund', {amount: 9999}); bad('withdraw', {amount: 1});
  const purse = s.families.player.purse;
  route(s, 'fund', {amount: 20});
  assert.deepEqual([s.routes['route-0'].budget, s.families.player.purse], [20, purse - 20]);
  route(s, 'withdraw', {amount: 5});
  assert.equal(s.routes['route-0'].budget, 15);
  route(s, 'start'); bad('start'); route(s, 'stop'); bad('stop');
  assert.equal(routeCommand(s, 'route-9', 'stop').ok, false);
  // 운전자 교체: 이전 수레꾼은 일꾼으로 돌아간다
  assert.ok(command(s, 'master', 'hire').ok);
  route(s, 'driver', {person: 'hire-1'});
  assert.equal(person(s, 'hire-0').job, undefined);
  assert.equal(person(s, 'hire-0').role, '일꾼');
  assert.equal(s.routes['route-0'].driver, 'hire-1');
  route(s, 'driver', {person: null});
  assert.equal(s.routes['route-0'].driver, null);
  assert.equal(person(s, 'hire-1').job, undefined);
  bad('driver', {person: null});
  assert.ok(reload(s));
});

test('a round trip market -> yangju -> market: trips 1, spent/income/lastTrip, wages on the next day', () => {
  const s = withCart();
  setStock(s, 'market', 'cloth', 20);
  route(s, 'goods', goods());
  route(s, 'fund', {amount: 40});
  route(s, 'start');
  const purse0 = s.families.player.purse;
  until(s, () => s.routes['route-0'].trips === 1);
  const r = s.routes['route-0'];
  assert.ok(r.spent > 0 && r.spent <= 40);
  assert.equal(r.budget, 40 - r.spent);
  assert.ok(r.income > 0);
  assert.equal(s.families.player.purse, purse0 + r.income);           // 판매 대금은 가문 지갑으로
  assert.equal(r.lastTrip.qty, 6);
  assert.equal(r.lastTrip.income, r.income);
  assert.equal(r.forgone, 0);
  assert.equal(cargoCount(s, person(s, 'hire-0')), 0);
  // 날이 바뀌면 일급이 노선 wages로
  until(s, () => r.wages > 0, 400);
  assert.equal(r.wages, person(s, 'hire-0').wage);
  assert.equal(person(s, 'hire-0').owed, 0);
  assert.ok(reload(s));
});

test('a building end: loading the shelf records forgone = quoteSell at home, and the cart sells it in Yangju', () => {
  const s = withCart();
  s.ledger.produce('player:workshop:shelf:paper', 8);
  route(s, 'goods', goods({from: 'workshop', to: 'yangju', item: 'paper', qty: 8}));
  route(s, 'once');
  const r = s.routes['route-0'], hauler = person(s, 'hire-0');
  for (let i = 0; i < 64 * 200 && r.forgone === 0; i++) tick(s, 1 / 64);
  assert.ok(r.forgone > 0);
  // 실은 직후 시장 재고는 그대로이므로 지금 quoteSell이 실을 때 값이다
  assert.equal(r.forgone, quoteSell(s, 'market', 'paper', 8));
  assert.equal(cargoCount(s, hauler), 8);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 0);
  until(s, () => r.trips === 1);
  assert.equal(r.spent, 0);
  assert.equal(r.lastTrip.qty, 8);
  assert.ok(r.income > 0);
  assert.equal(r.enabled, false);                                     // once는 켜짐과 무관
  assert.ok(reload(s));
});

test('a building end can also receive the cargo (to = workshop): the cart unloads onto the shelf, no income', () => {
  const s = withCart();
  setStock(s, 'yangju', 'paper', 10);
  route(s, 'goods', goods({from: 'yangju', to: 'workshop', item: 'paper', qty: 4}));
  route(s, 'fund', {amount: 60});
  route(s, 'once');
  until(s, () => s.routes['route-0'].trips === 1);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 4);
  assert.equal(s.routes['route-0'].income, 0);
  assert.ok(s.routes['route-0'].spent > 0);
});

test('a return load: buys the back goods at the far end and sells them at the start', () => {
  const s = withCart();
  setStock(s, 'market', 'cloth', 20);
  setStock(s, 'yangju', 'liquor', 30);
  route(s, 'goods', goods({back: 'liquor'}));
  route(s, 'fund', {amount: 80});
  route(s, 'once');
  const r = s.routes['route-0'], hauler = person(s, 'hire-0');
  let backSeen = 0;
  for (let t = 0; t < 600 && r.trips < 1; t += 0.25) {
    tick(s, 0.25);
    const v = personView(s, hauler);
    if (v.cargoItem === 'liquor') backSeen = Math.max(backSeen, v.cargo);
  }
  assert.equal(r.trips, 1);
  assert.equal(backSeen, 6);                                          // 돌아오는 짐 6동이
  assert.equal(r.lastTrip.qty, 6);                                    // lastTrip.qty는 처음 실은 수
  const cloth = 54, back = r.income - r.lastTrip.income;
  assert.equal(back, 0);
  assert.ok(r.income > 0 && r.income >= cloth - 20);
  assert.ok(r.spent > 30);                                            // 무명 + 탁주 매입
  assert.equal(cargoCount(s, hauler), 0);
});

test('cancel mid-run keeps the cargo; the next runRoutes tradeRun unloads it first (no trip)', () => {
  const s = withCart();
  setStock(s, 'market', 'cloth', 20);
  route(s, 'goods', goods());
  route(s, 'fund', {amount: 40});
  route(s, 'start');
  const r = s.routes['route-0'], hauler = person(s, 'hire-0');
  until(s, () => cargoCount(s, hauler) > 0 && personView(s, hauler).mode === 'walk');
  tick(s, 5);
  assert.ok(command(s, 'hire-0', 'cancel').ok);
  assert.equal(hauler.plans.length, 0);
  assert.equal(cargoCount(s, hauler), 6);
  assert.equal(r.income, 0);
  tick(s, 1 / 64);
  assert.equal(hauler.plans[0].action, 'tradeRun');
  assert.ok(!hauler.plans[0].steps.some(x => ['trip', 'buy', 'load'].includes(x.kind)), '짐이 있으면 내리기부터(싣지 않음)');
  const spent = r.spent;
  until(s, () => hauler.plans.length === 0);
  assert.equal(cargoCount(s, hauler), 0);
  assert.ok(r.income > 0);
  assert.equal(r.trips, 0);
  assert.equal(r.spent, spent);
});

test('save round trip mid-run continues exactly like the original', () => {
  const a = withCart();
  setStock(a, 'market', 'cloth', 20);
  setStock(a, 'yangju', 'liquor', 30);
  route(a, 'goods', goods({back: 'liquor'}));
  route(a, 'fund', {amount: 80});
  route(a, 'start');
  tick(a, 40);
  assert.ok(person(a, 'hire-0').plans.length > 0);
  const b = reload(a);
  assert.ok(b);
  assert.deepEqual(clone(b), clone(a));
  for (let i = 0; i < 40; i++) { tick(a, 5); tick(b, 5); }
  assert.deepEqual(clone(b), clone(a));
  assert.ok(a.routes['route-0'].trips >= 1);
});

test('route checks on load: keys, family, driver/job links, amounts, goods, lastTrip', () => {
  const base = withCart();
  setStock(base, 'market', 'cloth', 20);
  route(base, 'goods', goods({back: 'liquor'}));
  route(base, 'fund', {amount: 40});
  route(base, 'once');
  tick(base, 3);
  assert.equal(person(base, 'hire-0').plans[0].action, 'tradeRun');
  assert.ok(reload(base));
  const bad = (name, fn) => {
    const raw = clone(base);
    fn(raw);
    assert.equal(loadGame(JSON.stringify(raw)), null, name);
  };
  const r = raw => raw.routes['route-0'];
  bad('key beyond counters', raw => { raw.routes['route-5'] = raw.routes['route-0']; delete raw.routes['route-0']; });
  bad('bad key', raw => { raw.routes.cart = raw.routes['route-0']; delete raw.routes['route-0']; });
  bad('counter higher than routes', raw => { raw.counters.routes = 2; });
  bad('counter lower than routes', raw => { raw.counters.routes = 0; });
  bad('unknown family', raw => { r(raw).family = 'nobody'; });
  bad('driver missing', raw => { r(raw).driver = 'hire-9'; });
  bad('driver job mismatch', raw => { person(raw, 'hire-0').job = {route: 'route-0', as: 'hauler'}; });
  bad('driver job gone', raw => { delete person(raw, 'hire-0').job; });
  bad('driver cleared but job remains', raw => { r(raw).driver = null; });
  bad('job points nowhere', raw => { person(raw, 'hire-0').job = {route: 'route-3', as: 'carter'}; });
  bad('other person claims the route', raw => { person(raw, 'apprentice').job = {route: 'route-0', as: 'carter'}; });
  bad('head as carter', raw => { person(raw, 'master').job = {route: 'route-0', as: 'carter'}; });
  bad('negative amount', raw => { r(raw).spent = -1; });
  bad('fractional amount', raw => { r(raw).income = 1.5; });
  bad('negative budget', raw => { r(raw).budget = -2; });
  bad('enabled not boolean', raw => { r(raw).enabled = 1; });
  bad('extra field', raw => { r(raw).extra = 1; });
  bad('from = to', raw => { r(raw).to = r(raw).from; });
  bad('end not a market or building', raw => { r(raw).to = 'home'; });
  bad('rival building end', raw => { r(raw).from = 'rival'; });
  bad('qty over capacity', raw => { r(raw).qty = 25; });
  bad('item unknown', raw => { r(raw).item = 'gold'; });
  bad('back unknown', raw => { r(raw).back = 'gold'; });
  bad('partial goods', raw => { r(raw).item = null; });
  bad('enabled without goods', raw => { Object.assign(r(raw), {from: null, to: null, item: null, qty: 0, back: null, enabled: true}); });
  bad('lastTrip but no trips', raw => { r(raw).lastTrip = {time: 1, qty: 1, income: 1}; });
  bad('trips but no lastTrip', raw => { r(raw).trips = 1; });
  // 저장 값 일부 교체(운행 뒤)
  const done = clone(base);
  Object.assign(done.routes['route-0'], {trips: 1, lastTrip: {time: 1, qty: 6, income: 10}});
  assert.ok(loadGame(JSON.stringify(done)));
  done.routes['route-0'].lastTrip.time = -1;
  assert.equal(loadGame(JSON.stringify(done)), null);
  done.routes['route-0'].lastTrip = {time: 1, qty: -1, income: 10};
  assert.equal(loadGame(JSON.stringify(done)), null);
  // 계획 단계도 노선을 확인한다
  const dangling = clone(base);
  dangling.counters.routes = 1;
  const plan = person(dangling, 'hire-0').plans[0];
  plan.steps.find(x => x.kind === 'trip').route = 'route-7';
  assert.equal(loadGame(JSON.stringify(dangling)), null);
});

test('conservation: a whole route with a building load, a return load and a cancel loses nothing', () => {
  const s = withCart();
  setStock(s, 'market', 'cloth', 20);
  setStock(s, 'yangju', 'liquor', 30);
  s.ledger.produce('player:workshop:shelf:paper', 8);
  const hauler = person(s, 'hire-0');
  route(s, 'fund', {amount: 100});
  const step = n => { for (let i = 0; i < n * 64; i++) conservedTick(s); };
  // 시장 싣기 + 돌아오는 짐, 도중에 취소
  route(s, 'goods', goods({back: 'liquor'}));
  route(s, 'start');
  for (let t = 0; t < 600 && !(cargoCount(s, hauler) > 0 && personView(s, hauler).mode === 'walk'); t += 0.25) step(0.25);
  step(4);
  assert.ok(command(s, 'hire-0', 'cancel').ok);
  step(300);
  route(s, 'stop');
  step(100);
  assert.equal(hauler.plans.length, 0);
  assert.equal(cargoCount(s, hauler), 0);
  // 건물 싣기
  route(s, 'goods', goods({from: 'workshop', item: 'paper', qty: 8}));
  route(s, 'once');
  step(150);
  assert.ok(s.routes['route-0'].forgone > 0);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 0);
});

test('carter walks at 2.1 empty and 1.5 loaded; other people keep 2.55 and 1.85', () => {
  const s = withCart();
  const hauler = person(s, 'hire-0');
  const speed = (p, dest) => {
    assert.ok(command(s, p.id, 'move', dest).ok);
    const from = {x: p.x, z: p.z};
    tick(s, 0.5);
    return Math.hypot(p.x - from.x, p.z - from.z) / 0.5;
  };
  assert.ok(Math.abs(speed(hauler, 'yangju') - vehicles.cart.pace.empty) < 1e-6);
  s.ledger.produce(carryAddress(hauler, 'cloth'), 3);
  assert.ok(Math.abs(speed(hauler, 'workshop') - vehicles.cart.pace.loaded) < 1e-6);
  const master = person(s, 'master');
  assert.ok(Math.abs(speed(master, 'yangju') - 2.55) < 1e-6);
  s.ledger.produce(carryAddress(master, 'cloth'), 3);
  assert.ok(Math.abs(speed(master, 'workshop') - 1.85) < 1e-6);
});

test('a carter leaves the route when reassigned or dismissed; a full load is the cart capacity', () => {
  const s = withCart();
  assert.ok(command(s, 'hire-0', 'dismiss').ok);
  assert.equal(s.routes['route-0'].driver, null);
  assert.ok(reload(s));
  const t = withCart();
  assignJob(t, person(t, 'hire-0'), {place: 'workshop', as: 'builder'});
  assert.equal(t.routes['route-0'].driver, null);
  assert.deepEqual(person(t, 'hire-0').job, {place: 'workshop', as: 'builder'});
  assert.ok(reload(t));
  // 짐이 한도를 넘을 수 없다
  assert.ok(command(t, 'master', 'hire').ok);
  route(t, 'driver', {person: 'hire-1'});
  setStock(t, 'market', 'cloth', 40);
  route(t, 'goods', goods({qty: vehicles.cart.capacity}));
  route(t, 'fund', {amount: 250});
  route(t, 'once');
  until(t, () => cargoCount(t, person(t, 'hire-1')) > 0);
  assert.equal(cargoCount(t, person(t, 'hire-1')), vehicles.cart.capacity);
});

// 2-4: 건물 노선이 켜져 있으면 위임 짐꾼은 선반 생산물을 시장으로 나르지 않는다(수레 몫). 노선을 끄면 다시 나른다.
test('a running route from a mandated shop: the hauler leaves the shelf to the cart; with the route off it hauls again', () => {
  const carried = s => s.ledger.get('player::porter:paper');
  const setup = enabled => {
    const s = withCart();
    s.ledger.consume('player::porter:paper', carried(s)); s.ledger.consume('player::porter:bark', s.ledger.get('player::porter:bark'));
    route(s, 'goods', goods({from: 'workshop', to: 'market', item: 'paper', qty: 8}));
    if (enabled) route(s, 'start');
    s.ledger.produce('player:workshop:shelf:paper', 6);
    s.families.player.purse = 100;
    assert.ok(workshopCommand(s, 'fund', 20, 'workshop').ok && workshopCommand(s, 'start', 0, 'workshop').ok);
    return s;
  };
  const porterTakes = s => { let took = false; for (let t = 0; t < 40; t += 0.25) { tick(s, 0.25); if (carried(s) > 0) took = true; } return took; };
  assert.equal(porterTakes(setup(true)), false, 'cart route on: the shelf is the cart\'s');
  assert.equal(porterTakes(setup(false)), true, 'route off: the porter carries paper to the market');
});
