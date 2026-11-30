// 3.6-2 읽기 함수: staffOf(건물 직원)·buildingsOf(가문 건물과 상태). 상태를 바꾸지 않는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildingsOf, command, fresh, marketView, staffOf} from '../simulation.mjs';
import {markets} from '../data/markets.mjs';
import {marketBoard} from '../screen.mjs';
import {address} from '../engine/ledger.mjs';

test('staffOf: 건물에 묶인 직원을 사람 순서대로(가문 무관)', () => {
  const s = fresh();
  assert.deepEqual(staffOf(s, 'workshop').map(p => p.id), ['apprentice', 'porter']);
  assert.deepEqual(staffOf(s, 'rival').map(p => p.id), ['rivalCrafter', 'rivalHauler']);
  assert.deepEqual(staffOf(s, 'home'), []);
  assert.deepEqual(staffOf(s, 'nowhere'), []);
});

test('buildingsOf: 플레이어는 본가와 공방만, 경쟁 건물·매물은 빠진다', () => {
  const s = fresh();
  const mine = buildingsOf(s, 'player');
  assert.deepEqual(mine.map(b => b.id), ['home', 'workshop']);
  assert.deepEqual(mine.map(b => b.type), ['home', 'paperShop']);
  assert.ok(mine.every(b => b.level === 1));
  assert.deepEqual(buildingsOf(s, 'rival').map(b => b.id), ['rival']);
  assert.ok(!buildingsOf(s, 'player').some(b => ['rival', 'weaver', 'plot', 'tavern'].includes(b.id)));
});

test('buildingsOf status: idle / working / noInput / works', () => {
  const s = fresh();
  const status = id => buildingsOf(s, 'player').find(b => b.id === id).status;
  assert.equal(status('home'), 'idle');
  assert.equal(status('workshop'), 'idle');
  assert.ok(command(s, 'apprentice', 'produce').ok);
  assert.equal(status('workshop'), 'working');
  const t = fresh();
  t.ledger.consume(address('player', 'workshop', 'shelf', 'bark'), 4);
  assert.equal(buildingsOf(t, 'player').find(b => b.id === 'workshop').status, 'noInput');
  const w = fresh();
  w.buildings.workshop.works = {to: {type: 'paperShop', level: 2}, left: 10, total: 90};
  assert.equal(buildingsOf(w, 'player').find(b => b.id === 'workshop').status, 'works');
});

test('marketView: 종로 시전·양주 장터 행이 시세판(marketBoard)과 같다', () => {
  const s = fresh();
  const board = marketBoard(s);
  for (const [i, market, town] of [[0, 'market', 'hanseong'], [1, 'yangju', 'yangju']]) {
    const v = marketView(s, market);
    assert.equal(v.market, market);
    assert.equal(v.town, town);
    assert.deepEqual(v.rows.map(r => r.item), board[i].rows.map(r => r.item));
    for (const [k, row] of v.rows.entries()) {
      const b = board[i].rows[k];
      assert.deepEqual({item: row.item, name: row.name, unit: row.unit, bid: row.bid, ask: row.ask, stock: row.stock, daily: row.daily, multiplier: row.multiplier}, b);
    }
  }
  assert.ok(marketView(s, 'market').rows.some(r => r.item === 'paper'));
  assert.equal(marketView(s, 'nowhere'), null);
});

test('marketView: 재고가 쌓이면 판 값이 내리고 price가 low, 부르는 것만으로 상태가 안 바뀐다', () => {
  const s = fresh();
  const before = JSON.stringify([s.ledger.entries(), s.time]);
  const paper = () => marketView(s, 'market').rows.find(r => r.item === 'paper');
  assert.ok(marketView(s, 'market').rows.every(r => r.price === (r.bid < markets.market[r.item].base ? 'low' : 'even')));
  assert.ok(marketView(s, 'market').rows.some(r => r.price === 'even'));
  assert.equal(JSON.stringify([s.ledger.entries(), s.time]), before);
  const bid = paper().bid;
  s.ledger.produce('market:market:seller:paper', 30);
  assert.ok(paper().bid < bid);
  assert.equal(paper().price, 'low');
  assert.ok(paper().multiplier >= 2);
});
