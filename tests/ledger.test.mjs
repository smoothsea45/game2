import test from 'node:test';
import assert from 'node:assert/strict';
import {Ledger, address, parseAddress, conservationErrors, assertConserved} from '../engine/ledger.mjs';

const shelf = address('player', 'workshop', 'shelf', 'bark');
const reserved = address('player', 'workshop', 'reserved', 'bark');
const paperShelf = address('player', 'workshop', 'shelf', 'paper');
const pickupA = address('player', 'market', 'pickup', 'bark', 'workshop');
const pickupB = address('player', 'market', 'pickup', 'bark', 'workshop2');
const carried = address('player', '', 'porter', 'bark');

test('주소 만들기와 해석', () => {
  assert.equal(shelf, 'player:workshop:shelf:bark');
  assert.equal(pickupA, 'player:market:pickup:bark:workshop');
  assert.equal(carried, 'player::porter:bark');
  assert.deepEqual(parseAddress(pickupA), {owner:'player', place:'market', role:'pickup', item:'bark', tag:'workshop'});
  assert.equal(parseAddress(shelf).tag, '');
  assert.equal(parseAddress(carried).place, '');
  for (const bad of ['', 'a:b:c', 'a:b:c:d:', 'a:b:c:d:e:f', ':b:c:d', 'a:b::d'])
    assert.throws(() => parseAddress(bad), /Invalid address/, bad);
  assert.throws(() => address('player', 'a:b', 'shelf', 'bark'), /Invalid address part/);
});

test('생산·이동·소비', () => {
  const l = new Ledger();
  l.produce(shelf, 4);
  assert.equal(l.get(shelf), 4);
  l.move(shelf, reserved, 1);
  assert.equal(l.get(shelf), 3);
  assert.equal(l.get(reserved), 1);
  l.consume(reserved, 1);
  assert.equal(l.get(reserved), 0);
  assert.equal(l.rows.has(reserved), false, '0이 된 칸은 지운다');
  l.move(shelf, shelf, 2);
  assert.equal(l.get(shelf), 3);
  assert.equal(l.move(shelf, reserved, 0), 0);
});

test('moveUpTo는 가진 만큼만 옮긴다', () => {
  const l = new Ledger();
  l.produce(shelf, 2);
  assert.equal(l.moveUpTo(shelf, carried, 5), 2);
  assert.equal(l.get(carried), 2);
  assert.equal(l.moveUpTo(shelf, carried, 5), 0);
});

test('잘못된 연산은 거부하고 장부를 바꾸지 않는다', () => {
  const l = new Ledger();
  l.produce(shelf, 2);
  const snap = l.toObject();
  assert.throws(() => l.move(shelf, reserved, 3), /Insufficient/);
  assert.throws(() => l.consume(reserved, 1), /Insufficient/);
  assert.throws(() => l.move(shelf, reserved, -1), /Invalid stock quantity/);
  assert.throws(() => l.move(shelf, reserved, 1.5), /Invalid stock quantity/);
  assert.throws(() => l.move(shelf, reserved, NaN), /Invalid stock quantity/);
  assert.throws(() => l.move(null, null, 1), /Missing/);
  assert.throws(() => l.move(shelf, paperShelf, 1), /Cannot change item/);
  assert.throws(() => l.produce(shelf, Number.MAX_SAFE_INTEGER), /overflow/);
  assert.throws(() => l.move('bad', shelf, 1), /Invalid address/);
  assert.deepEqual(l.toObject(), snap);
});

test('validate로 모르는 주소 거부', () => {
  const l = new Ledger({validate: a => ['shelf', 'reserved'].includes(a.role) && a.place === 'workshop'});
  l.produce(shelf, 1);
  assert.throws(() => l.produce(pickupA, 1), /Unknown stock address/);
  assert.throws(() => l.move(shelf, pickupA, 1), /Unknown stock address/);
  assert.equal(l.get(shelf), 1);
});

test('수탁 tag로 공방별 몫을 구분한다', () => {
  const l = new Ledger();
  l.produce(pickupA, 3);
  l.produce(pickupB, 2);
  assert.equal(l.get(pickupA), 3);
  assert.equal(l.get(pickupB), 2);
  assert.equal(l.get(address('player', 'market', 'pickup', 'bark')), 0, 'tag 없는 칸과 다르다');
  assert.throws(() => l.move(pickupB, carried, 3), /Insufficient/, 'B 몫을 A 몫만큼 가져갈 수 없다');
  l.move(pickupA, carried, 3);
  assert.equal(l.get(pickupA), 0);
  assert.equal(l.get(pickupB), 2);
  assert.deepEqual(l.entries({role: 'pickup'}).map(e => [e.tag, e.quantity]), [['workshop2', 2]]);
});

test('조회와 합계', () => {
  const l = new Ledger();
  l.produce(shelf, 3);
  l.produce(pickupA, 2);
  l.produce(paperShelf, 8);
  assert.deepEqual(l.totals(), {bark: 5, paper: 8});
  assert.equal(l.total('bark'), 5);
  assert.equal(l.total('none'), 0);
  assert.deepEqual(l.totals({place: 'market'}), {bark: 2});
  assert.equal(l.entries({place: 'workshop'}).length, 2);
});

test('총량 보존 검사', () => {
  const l = new Ledger();
  l.produce(shelf, 5);
  const before = l.totals();
  l.move(shelf, reserved, 2);
  l.move(reserved, carried, 1);
  assert.deepEqual(conservationErrors(before, l), []);
  assertConserved(before, l);
  // 생산·소비는 expected로만 허용된다
  l.consume(reserved, 1);
  l.produce(paperShelf, 4);
  assert.equal(conservationErrors(before, l).length, 2);
  assert.throws(() => assertConserved(before, l), /not conserved/);
  assertConserved(before, l, {bark: -1, paper: 4});
  // 장부를 몰래 고치면 걸린다
  l.rows.set(shelf, 99);
  assert.deepEqual(conservationErrors(before, l, {bark: -1, paper: 4}), [{item: 'bark', want: 4, got: 100}]);
});

test('직렬화 왕복과 복제', () => {
  const l = new Ledger();
  l.produce(shelf, 4);
  l.produce(pickupA, 1);
  const obj = JSON.parse(JSON.stringify(l.toObject()));
  const back = Ledger.fromObject(obj);
  assert.deepEqual(back.toObject(), l.toObject());
  const c = l.clone();
  c.move(shelf, reserved, 4);
  assert.equal(l.get(shelf), 4);
  assert.equal(c.get(shelf), 0);
  assert.throws(() => Ledger.fromObject({[shelf]: 0}), /Invalid stock quantity/);
  assert.throws(() => Ledger.fromObject({[shelf]: 1.5}), /Invalid stock quantity/);
  assert.throws(() => Ledger.fromObject({'player:workshop:shelf:bark:': 1}), /Invalid address/);
  assert.throws(() => Ledger.fromObject([]), /Invalid stock/);
});

test('heldBy indexes carried stock and follows every change, clone and load', () => {
  const l = new Ledger();
  l.produce('player::master:paper', 3);
  l.produce('player:workshop:shelf:paper', 5);
  l.move('player::master:paper', 'player::porter:paper', 1);
  assert.deepEqual([...l.heldBy('player', 'master')], [['paper', 2]]);
  assert.deepEqual([...l.heldBy('player', 'porter')], [['paper', 1]]);
  l.consume('player::porter:paper', 1);
  assert.equal(l.heldBy('player', 'porter'), undefined, '빈 짐은 색인에서 지운다');
  assert.equal(l.heldBy('player', 'workshop'), undefined, '장소 칸은 색인하지 않는다');
  assert.deepEqual([...l.clone().heldBy('player', 'master')], [['paper', 2]]);
  assert.deepEqual([...Ledger.fromObject(l.toObject()).heldBy('player', 'master')], [['paper', 2]]);
});
