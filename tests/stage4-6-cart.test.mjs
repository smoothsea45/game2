// 4.6-6 수레: 종류 데이터, 건물 소속·무료 수레, buyCart(시트 전용), 수레 바꾸기, 칸 모델, 걷기 속도, AI, 저장.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {setAiTrace} from '../engine/ai.mjs';
import {command, fresh, loadGame, options, routeCommand, tick} from '../simulation.mjs';
import {carts, cartRules, capacityOf} from '../data/vehicles.mjs';
import {finishWorks, startWorks} from '../engine/buildings.mjs';
import {room, cartSpec} from '../engine/pack.mjs';
import {carryAddress, cargoCount} from '../engine/steps.mjs';
import {goTo, ok, person} from './support/operating.mjs';

const find = (s, target, who = 'master') => options(s, who).filter(o => o.id === 'buyCart').find(o => JSON.stringify(o.target) === JSON.stringify(target));
const edit = (s, fn) => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
// 본가 무료 수레(route-0)에 수레꾼 hire-0을 세운다
function withDriver(kind = 'handcart') {
  const s = fresh();
  s.families.player.purse = 500;
  goTo(s, 'master', 'market');
  ok(s, 'master', 'hire');
  if (kind !== 'handcart') { s.routes['route-0'].kind = kind; }
  assert.ok(routeCommand(s, 'route-0', 'driver', {person: 'hire-0'}).ok);
  return s;
}

// ---- 데이터 -----------------------------------------------------------------------
test('data: four kinds with 1-3 slots, 20-40 per slot, rising prices; rules free/max/refund', () => {
  const kinds = Object.keys(carts);
  assert.equal(kinds.length, 4);
  for (const k of kinds) {
    assert.ok(carts[k].slots >= 1 && carts[k].slots <= 3, k);
    assert.ok(carts[k].stack >= 20 && carts[k].stack <= 40, k);
    assert.ok(carts[k].pace.loaded < carts[k].pace.empty, k);
    assert.equal(capacityOf(k), carts[k].slots * carts[k].stack);
  }
  const prices = kinds.map(k => carts[k].price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  assert.equal(new Set(prices).size, 4);
  assert.deepEqual(cartRules, {free: 'handcart', max: 3, refund: 0.5});
});

// ---- 무료 수레 --------------------------------------------------------------------
test('fresh: one free handcart per owned building (home, workshop, rival, tavern, herbShop), in building order', () => {
  const s = fresh();
  assert.deepEqual(Object.entries(s.routes).map(([id, r]) => [id, r.base, r.family, r.kind]), [
    ['route-0', 'home', 'player', 'handcart'], ['route-1', 'workshop', 'player', 'handcart'],
    ['route-2', 'rival', 'rival', 'handcart'], ['route-3', 'tavern', 'choe', 'handcart'], ['route-4', 'herbShop', 'han', 'handcart']]);
  assert.equal(s.counters.routes, 5);
  assert.ok(Object.values(s.routes).every(r => r.driver === null && !r.enabled && r.from === null));
  roundTrip(s);
});

test('a building bought later gets its free cart on the next tick; a lot built on gets one when the work finishes; never twice', () => {
  const s = fresh();
  s.properties.weaver.owner = 'player';
  assert.equal(Object.keys(s.routes).length, 5);
  tick(s, 0.5);
  assert.equal(Object.keys(s.routes).length, 6);
  assert.deepEqual([s.routes['route-5'].base, s.routes['route-5'].family, s.routes['route-5'].kind], ['weaver', 'player', 'handcart']);
  // 빈터: 주인이 있어도 건물이 서기 전엔 수레가 없다
  s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  tick(s, 0.5);
  assert.equal(Object.keys(s.routes).length, 6);
  startWorks(s, 'plot', {type: 'brewery', level: 1}, 1); finishWorks(s, 'plot');
  tick(s, 0.5);
  assert.equal(s.routes['route-6'].base, 'plot');
  for (let i = 0; i < 20; i++) tick(s, 0.5);
  assert.equal(Object.keys(s.routes).length, 7);
});

// ---- buyCart ----------------------------------------------------------------------
test('buyCart: sheet-only, one choice per owned building x kind; detail shows price, slots and pace; any head position works', () => {
  assert.match(readFileSync(new URL('../action-bar.js', import.meta.url), 'utf8'), /sheetOnly = new Set\([^)]*'buyCart'/);
  const s = fresh();
  s.families.player.purse = 500;
  const list = options(s, 'master').filter(o => o.id === 'buyCart');
  assert.equal(list.length, 2 * 4);                                   // 본가·한지 공방 × 4종
  assert.deepEqual([...new Set(list.map(o => o.target.place))], ['home', 'workshop']);
  const barrow = find(s, {place: 'home', kind: 'barrow'});
  assert.equal(barrow.label, '본가 · 짐수레 들이기');
  assert.equal(barrow.detail, '곡식 40말 · 2칸 × 20 · 빈 수레 2.1 · 실으면 1.5');
  assert.equal(barrow.enabled, true);                                 // 가주는 본가에 있어도 된다
  assert.equal(s.people.find(p => p.id === 'master').at, 'home');
});

test('buyCart exec: pays the price, adds a driverless route with base and kind, logs; three per building, grain check', () => {
  const s = fresh();
  s.families.player.purse = 500;
  const r = ok(s, 'master', 'buyCart', {place: 'workshop', kind: 'oxcart'});
  assert.match(r.message, /한지 공방에 소달구지를 들였다\. 곡식 60말\./);
  assert.equal(s.families.player.purse, 440);
  assert.deepEqual(s.routes['route-5'], {family: 'player', base: 'workshop', kind: 'oxcart', driver: null, from: null, to: null, item: null, qty: 0, back: null,
    budget: 0, enabled: false, income: 0, spent: 0, wages: 0, forgone: 0, trips: 0, lastTrip: null});
  assert.equal(s.counters.routes, 6);
  assert.match(s.log[0].text, /한지 공방에 소달구지를 들였다/);
  ok(s, 'master', 'buyCart', {place: 'workshop', kind: 'handcart'});
  assert.equal(command(s, 'master', 'buyCart', {place: 'workshop', kind: 'handcart'}).ok, false);   // 4번째
  const full = find(s, {place: 'workshop', kind: 'horsecart'});
  assert.equal(full.enabled, false);
  assert.equal(full.detail, '수레는 건물마다 3대까지입니다.');
  s.families.player.purse = 39;
  const poor = find(s, {place: 'home', kind: 'barrow'});
  assert.deepEqual([poor.enabled, poor.detail], [false, '곡식이 모자랍니다.']);
  assert.equal(command(s, 'master', 'buyCart', {place: 'home', kind: 'barrow'}).ok, false);
  assert.equal(command(s, 'master', 'buyCart', {place: 'rival', kind: 'handcart'}).ok, false);      // 남의 건물
  assert.equal(command(s, 'master', 'buyCart', {place: 'home', kind: 'nope'}).ok, false);
  assert.equal(s.families.player.purse, 39);
  roundTrip(s);
});

// ---- 수레 바꾸기 ------------------------------------------------------------------
test('change kind: pays new minus half the old price (or gets the difference back), needs no driver, trims qty', () => {
  const s = fresh();
  s.families.player.purse = 100;
  const up = routeCommand(s, 'route-0', 'kind', {kind: 'horsecart'});
  assert.ok(up.ok);
  assert.match(up.message, /손수레를 말수레로 바꿨습니다\. 곡식 90말/);
  assert.equal(s.families.player.purse, 100 - (100 - 10));
  assert.equal(s.routes['route-0'].kind, 'horsecart');
  assert.equal(routeCommand(s, 'route-0', 'kind', {kind: 'horsecart'}).ok, false);                   // 같은 종류
  assert.equal(routeCommand(s, 'route-0', 'kind', {kind: 'nope'}).ok, false);
});

test('change kind: refund when going down, grain shortage fails, driver blocks, qty shrinks to the new capacity', () => {
  const s = fresh();
  s.families.player.purse = 200;
  s.routes['route-0'].kind = 'horsecart';
  Object.assign(s.routes['route-0'], {from: 'market', to: 'yangju', item: 'cloth', qty: 90});
  const down = routeCommand(s, 'route-0', 'kind', {kind: 'handcart'});
  assert.ok(down.ok);
  assert.equal(s.families.player.purse, 200 - (20 - 50));              // 20 - floor(100/2) = -30 → 30 돌려받음
  assert.equal(s.routes['route-0'].qty, 20);
  assert.match(down.message, /곡식 30말 돌려받았습니다/);
  s.families.player.purse = 5;
  const poor = routeCommand(s, 'route-0', 'kind', {kind: 'oxcart'});                                   // 60 - 10 = 50
  assert.deepEqual([poor.ok, poor.message], [false, '곡식이 모자랍니다.']);
  assert.equal(s.routes['route-0'].kind, 'handcart');
  const t = withDriver();
  const blocked = routeCommand(t, 'route-0', 'kind', {kind: 'barrow'});
  assert.deepEqual([blocked.ok, blocked.message], [false, '수레꾼을 먼저 내리세요.']);
  assert.ok(routeCommand(t, 'route-0', 'driver', {person: null}).ok);
  assert.ok(routeCommand(t, 'route-0', 'kind', {kind: 'barrow'}).ok);
  assert.equal(routeCommand(t, 'route-9', 'kind', {kind: 'barrow'}).ok, false);
  assert.equal(routeCommand(t, 'route-2', 'kind', {kind: 'barrow'}).ok, false);                        // 남의 수레
  roundTrip(t);
});

test('setGoods: qty limit follows the kind capacity', () => {
  const s = fresh();
  const goods = qty => routeCommand(s, 'route-0', 'goods', {from: 'market', to: 'yangju', item: 'cloth', qty, back: null}).ok;
  assert.equal(goods(20), true);
  assert.equal(goods(21), false);
  s.routes['route-0'].kind = 'oxcart';
  assert.equal(goods(80), true);
  assert.equal(goods(81), false);
});

// ---- 칸 모델 ----------------------------------------------------------------------
test('room: a carter counts cart slots x stack; one item fills handcart 20, barrow 40, oxcart 80; two items split the slots', () => {
  for (const [kind, max] of [['handcart', 20], ['barrow', 40], ['oxcart', 80], ['horsecart', 90]]) {
    const s = withDriver(kind), c = person(s, 'hire-0');
    assert.equal(cartSpec(s, c), carts[kind]);
    assert.equal(room(s, c, 'cloth'), max, kind);
  }
  const s = withDriver('barrow'), c = person(s, 'hire-0');               // 2칸 × 20
  s.ledger.produce(carryAddress(c, 'cloth'), 5);                        // 칸 1 사용(덜 찬 칸 15 남음)
  assert.equal(room(s, c, 'cloth'), 35);
  assert.equal(room(s, c, 'paper'), 20);                                 // 새 물품은 남은 빈 칸 1개
  s.ledger.produce(carryAddress(c, 'paper'), 1);
  assert.equal(room(s, c, 'cloth'), 15);                                 // 칸이 다 찼으니 덜 찬 칸만
  assert.equal(room(s, c, 'cotton'), 0);
  // 수레꾼이 아니면 인물 짐 규칙 그대로
  assert.equal(cartSpec(s, person(s, 'master')), null);
});

test('load step: takes only what the remaining slots hold', () => {
  const s = withDriver('handcart'), c = person(s, 'hire-0');
  s.ledger.produce('player:workshop:shelf:paper', 50);
  Object.assign(s.routes['route-0'], {from: 'workshop', to: 'yangju', item: 'paper', qty: 20});
  assert.ok(routeCommand(s, 'route-0', 'once').ok);
  for (let i = 0; i < 64 * 30 && cargoCount(s, c) === 0; i++) tick(s, 1 / 64);
  assert.equal(cargoCount(s, c), 20);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 30);
  // 이미 7개 실린 수레는 13개만 더 싣는다
  const t = withDriver('handcart'), d = person(t, 'hire-0');
  t.ledger.produce('player:home:shelf:paper', 50);
  t.ledger.produce(carryAddress(d, 'paper'), 7);
  assert.equal(room(t, d, 'paper'), 13);
});

test('walking pace follows the cart kind (empty and loaded)', () => {
  for (const kind of ['oxcart', 'horsecart']) {
    const s = withDriver(kind), c = person(s, 'hire-0');
    const speed = dest => {
      assert.ok(command(s, c.id, 'move', dest).ok);
      const from = {x: c.x, z: c.z};
      tick(s, 0.5);
      return Math.hypot(c.x - from.x, c.z - from.z) / 0.5;
    };
    assert.ok(Math.abs(speed('yangju') - carts[kind].pace.empty) < 1e-6, kind + ' empty');
    s.ledger.produce(carryAddress(c, 'cloth'), 3);
    assert.ok(Math.abs(speed('workshop') - carts[kind].pace.loaded) < 1e-6, kind + ' loaded');
  }
});

// ---- AI ---------------------------------------------------------------------------
test('AI hires a carter on its first route in key order; a second cart only by the 7-3 rule (logged 두 번째 수레)', () => {
  const s = fresh();
  s.families.rival.purse = 200;
  const log = [];
  setAiTrace(e => log.push(e));
  try { while (s.time < 2200) tick(s, 0.5); } finally { setAiTrace(null); }
  const second = f => log.some(e => e.family === f && e.text.startsWith('두 번째 수레'));
  for (const [id, r] of Object.entries(s.routes)) if (!['route-0', 'route-1', 'route-2', 'route-3', 'route-4'].includes(id)) assert.ok(second(r.family), id);
  for (const family of ['rival', 'choe', 'han']) {
    const driven = Object.values(s.routes).filter(r => r.family === family && r.driver);
    assert.equal(driven.length, second(family) ? 2 : 1, family);
  }
  assert.notEqual(s.routes['route-2'].driver, null);                 // 박 가문 첫 노선
  assert.notEqual(s.routes['route-3'].driver, null);                 // 최 가문 첫 노선
  assert.notEqual(s.routes['route-4'].driver, null);                 // 한 가문 첫 노선
});

// ---- 저장 -------------------------------------------------------------------------
test('save: v11 round trip with extra carts; bad base, kind, family, qty and a fourth cart are refused', () => {
  const s = fresh();
  s.families.player.purse = 500;
  ok(s, 'master', 'buyCart', {place: 'home', kind: 'horsecart'});
  ok(s, 'master', 'buyCart', {place: 'home', kind: 'barrow'});
  Object.assign(s.routes['route-5'], {from: 'market', to: 'yangju', item: 'cloth', qty: 90});
  const back = roundTrip(s);
  assert.equal(back.routes['route-5'].kind, 'horsecart');
  const bad = fn => assert.equal(edit(s, fn), null);
  bad(r => { r.routes['route-0'].base = 'market'; });                   // 시장
  bad(r => { r.routes['route-0'].base = 'yangju'; });
  bad(r => { r.routes['route-0'].base = 'plot'; });                     // 빈터
  bad(r => { r.routes['route-0'].base = 'rival'; });                    // 남의 건물(family 불일치)
  bad(r => { delete r.routes['route-0'].base; });
  bad(r => { r.routes['route-0'].kind = 'nope'; });
  bad(r => { delete r.routes['route-0'].kind; });
  bad(r => { r.routes['route-0'].family = 'rival'; });
  bad(r => { r.routes['route-5'].qty = 91; });
  bad(r => { r.routes['route-1'].base = 'home'; r.routes['route-6'].base = 'home'; r.routes['route-3'].base = 'home'; r.routes['route-3'].family = 'player'; });
  assert.ok(edit(s, r => { r.routes['route-5'].qty = 90; }));
  assert.equal(edit(s, r => { r.routes['route-5'].qty = 91; }), null);
});
