// 2-5 화면이 읽는 함수(screen.mjs, walkers.mjs): 시세판 행, 직판·운송 비교, 운송 이익, 위임 장부 합계, 일지 가문 머리, 장식 주민.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, routeCommand, tick} from '../simulation.mjs';
import {buildingBooks, haulComparison, logFamily, logLine, marketBoard, routeProfit} from '../screen.mjs';
import {quoteSell, bid, ask, stockOf, dailyDemand} from '../engine/market.mjs';
import {vehicles} from '../data/vehicles.mjs';
import {labor} from '../data/labor.mjs';
import {walkers} from '../data/walkers.mjs';
import {walkerAt, walkerPaths} from '../walkers.mjs';
import {roads} from '../world.mjs';
import {goTo, ok, running} from './support/operating.mjs';

test('market board: two towns x twelve goods, bid/ask/stock/daily demand match the engine', () => {
  const s = fresh();
  const board = marketBoard(s);
  assert.deepEqual(board.map(t => t.market), ['market', 'yangju']);
  for (const t of board) {
    assert.equal(t.rows.length, 12);
    for (const r of t.rows) {
      assert.equal(r.bid, bid(s, t.market, r.item)); assert.equal(r.ask, ask(s, t.market, r.item));
      assert.equal(r.stock, stockOf(s, t.market, r.item)); assert.equal(r.daily, dailyDemand(t.market, r.item));
      assert.equal(r.ask - r.bid, 1);
    }
  }
});

test('market board: demand multiplier follows the price (half -> x2, third -> x3)', () => {
  const s = fresh();
  const paper = () => marketBoard(s)[0].rows.find(r => r.item === 'paper');
  assert.equal(paper().multiplier, 1);
  s.ledger.produce('market:market:seller:paper', 30);   // 재고가 쌓이면 값이 내린다
  const m = paper();
  assert.equal(m.multiplier, Math.max(1, Math.floor(11 / m.bid)));
  assert.ok(m.multiplier >= 2, 'bid ' + m.bid);
});

test('haul comparison: local quoteSell vs other market quoteSell minus the carter day wage', () => {
  const s = fresh();
  const rows = haulComparison(s);
  assert.deepEqual(rows.map(r => r.id).sort(), ['workshop']);
  const r = rows[0], n = vehicles.cart.capacity;
  assert.equal(r.qty, n);
  assert.equal(r.direct, quoteSell(s, 'market', 'paper', n));
  assert.equal(r.best.market, 'yangju');
  assert.equal(r.best.net, quoteSell(s, 'yangju', 'paper', n) - labor.wage);
  assert.equal(r.diff, r.best.net - r.direct);
});

test('route profit = income - forgone - wages - spent; building books add mandate profit and route income', () => {
  assert.equal(routeProfit({income: 120, forgone: 50, wages: 9, spent: 20}), 41);
  const {s} = running('brewery');
  s.families.player.purse = 200;
  goTo(s, 'master', 'market');
  ok(s, 'master', 'buyCart'); ok(s, 'master', 'hire');
  const driver = s.people.filter(p => p.id.startsWith('hire-')).at(-1).id;
  for (const [cmd, args] of [['driver', {person: driver}], ['goods', {from: 'plot', to: 'market', item: 'liquor', qty: 12, back: null}], ['fund', {amount: 20}], ['start', {}]]) {
    const r = routeCommand(s, 'route-0', cmd, args); assert.ok(r.ok, cmd + ': ' + r.message);
  }
  assert.equal(buildingBooks(s, 'plot').active, true);
  assert.deepEqual(buildingBooks(s, 'plot').routes, ['route-0']);
  for (let t = 0; t < 2 * 360; t += 0.5) tick(s, 0.5);
  const books = buildingBooks(s, 'plot'), m = s.mandates.plot, r = s.routes['route-0'];
  assert.equal(books.mandateProfit, m.income - m.spent - m.wages);
  assert.equal(books.routeIncome, r.income);
  assert.equal(books.total, books.mandateProfit + r.income);
  assert.equal(buildingBooks(s, 'workshop').active, false);
});

test('log head: AI family lines get the family name, player lines stay as they are', () => {
  const s = fresh();
  assert.equal(logFamily(s, '경쟁 지물전이 한지 4장을 풀었다. 시세 9말 → 8말.'), '박 가문');
  assert.equal(logLine(s, '두칠이 닥을 샀다.'), '박 가문 · 두칠이 닥을 샀다.');
  assert.equal(logFamily(s, '삼식이 탁주를 빚었다.'), '최 가문');
  assert.equal(logLine(s, '분이가 한지를 떴다.'), '분이가 한지를 떴다.');
});

test('walkers: four per town, on the roads, position by time only; low quality keeps four in total', () => {
  assert.equal(walkerPaths().length, 8);
  assert.equal(walkerPaths(4).length, 4);
  for (const list of Object.values(walkers)) assert.equal(list.length, 4);
  const onRoad = ([x, z]) => roads.some(([a, b]) => Math.abs((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) < 1e-6
    && x >= Math.min(a.x, b.x) - 1e-6 && x <= Math.max(a.x, b.x) + 1e-6 && z >= Math.min(a.z, b.z) - 1e-6 && z <= Math.max(a.z, b.z) + 1e-6);
  for (const path of walkerPaths()) for (const p of path.slice(0, -1)) assert.ok(onRoad(p), 'off road ' + p);
  const path = walkerPaths()[0], first = path[0], last = path.at(-1);
  const a = walkerAt(path, 0, 0), b = walkerAt(path, 0, 0);
  assert.deepEqual(a, b);
  assert.deepEqual([a.x, a.z], first);
  let seenEnd = false;
  for (let t = 0; t < 400; t += 1) {
    const w = walkerAt(path, t, 0);
    if (Math.hypot(w.x - last[0], w.z - last[1]) < 1e-6) seenEnd = true;
    assert.ok(Number.isFinite(w.x) && Number.isFinite(w.z) && Number.isFinite(w.heading));
  }
  assert.ok(seenEnd);
});
