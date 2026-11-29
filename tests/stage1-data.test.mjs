import test from 'node:test';
import assert from 'node:assert/strict';
import {items} from '../data/items.mjs';
import {recipes} from '../data/recipes.mjs';
import {markets} from '../data/markets.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {labor} from '../data/labor.mjs';
import {scenario} from '../data/scenario-hanji.mjs';

const posInt = n => Number.isInteger(n) && n > 0;
const operated = Object.entries(buildingTypes).filter(([, b]) => b.operation);

test('생산법: 물품이 items에 있고 수량은 양의 정수, 재료 1종', () => {
  for (const [id, r] of Object.entries(recipes)) {
    assert.equal(Object.keys(r.inputs).length, 1, `${id} 재료 1종`);
    for (const side of [r.inputs, r.outputs])
      for (const [item, q] of Object.entries(side)) {
        assert.ok(items[item], `${id}: ${item} 없음`);
        assert.ok(posInt(q), `${id}: ${item} 수량`);
      }
  }
});

test('운영 건물: 생산법·거래·시장 규칙 일관', () => {
  assert.ok(operated.length >= 3);
  for (const [id, b] of operated) {
    const op = b.operation, r = recipes[op.recipe];
    assert.ok(r, `${id} recipe`);
    assert.deepEqual(Object.keys(r.inputs), [op.buy.item], `${id} buy.item`);
    assert.equal(op.sell.item, Object.keys(r.outputs)[0], `${id} sell.item`);
    assert.ok(posInt(op.carry[op.buy.item]) && posInt(op.carry[op.sell.item]), `${id} carry`);
    assert.ok(b.storage.includes('shelf') && b.storage.includes('reserved'), `${id} storage`);
    assert.equal(op.staff, undefined, `${id} operation.staff`);
    const ok = Object.values(markets).some(m => {
      const p = m[op.sell.item], q = m[op.buy.item];
      return p && ['base', 'perUnits', 'min', 'max'].every(k => k in p) && q && 'restockDaily' in q && 'cap' in q;
    });
    assert.ok(ok, `${id}: 시세·입고 규칙을 가진 시장 없음`);
  }
});

test('levels·build', () => {
  for (const [id, b] of operated) {
    assert.ok(Array.isArray(b.levels) && b.levels.length > 0, `${id} levels`);
    assert.ok(!('cost' in b.levels[0]) && !('labor' in b.levels[0]), `${id} levels[0]`);
    b.levels.forEach((lv, i) => {
      if (i > 0) assert.ok(posInt(lv.cost) && posInt(lv.labor), `${id} level ${i}`);
      for (const [role, n] of Object.entries(lv.staff)) assert.ok(posInt(n), `${id} ${role}`);
      assert.equal(lv.staff.hauler, 1, `${id} hauler 정원`);
    });
    if (b.build) assert.ok(posInt(b.build.cost) && posInt(b.build.labor), `${id} build`);
  }
});

test('시장·시나리오', () => {
  assert.equal(Object.keys(markets)[0], 'market');
  for (const [mid, m] of Object.entries(markets)) {
    assert.ok(scenario.places[mid], `${mid} 장소`);
    for (const k of Object.keys(m)) if (k !== 'orders' && k !== 'labor') assert.ok(items[k], `${mid}.${k}`);
  }
  for (const [addr] of scenario.stock) assert.ok(items[addr.split(':').pop()], addr);
});

test('labor', () => {
  assert.ok(markets[labor.hireAt]);
  assert.ok(posInt(labor.wage));
  assert.ok(labor.names.length > 0 && labor.looks.length > 0);
  for (const r of ['crafter', 'hauler', 'builder']) assert.ok(labor.roles[r]);
  assert.ok(posInt(labor.builderSlots));
});
