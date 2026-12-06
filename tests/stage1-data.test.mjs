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
    if (!r.core) assert.equal(Object.keys(r.inputs).length, 1, `${id} 재료 1종`);   // E-1 core 생산법은 재료 여럿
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
    const op = b.operation, products = Object.entries(op.products);
    assert.equal(op.recipe, undefined, `${id} operation.recipe는 생산품이 정한다`);
    assert.equal(op.sell, undefined, `${id} operation.sell은 생산품이 정한다`);
    assert.ok(products.length >= 1 && products[0][1].level === 1, `${id} 규모 1 생산품`);
    assert.equal(products.length, b.levels.length, `${id} 규모마다 생산품 하나`);
    products.forEach(([key, def], i) => {
      const r = recipes[key];
      assert.ok(r, `${id} ${key} 생산법`);
      assert.equal(def.level, i + 1, `${id} ${key} 규모 순서`);
      assert.deepEqual(Object.keys(r.inputs), [op.buy.item], `${id} ${key} 같은 재료`);
      assert.equal(def.sell.item, Object.keys(r.outputs)[0], `${id} ${key} sell.item`);
      assert.ok(posInt(op.carry[def.sell.item]) && posInt(def.sell.batch), `${id} ${key} carry·batch`);
      // 재료는 시장이 날마다 입고하거나(restockDaily·cap), 다른 운영 건물이 만드는 물품이다(서사의 한지는 한지 공방이 만든다).
      const madeElsewhere = operated.some(([other, ob]) => other !== id && Object.values(ob.operation.products).some(d => d.sell.item === op.buy.item));
      const ok = Object.values(markets).some(m => {
        const p = m[def.sell.item], q = m[op.buy.item];
        return p && ['base', 'perUnits', 'min', 'max'].every(k => k in p) && q && ('restockDaily' in q && 'cap' in q || madeElsewhere);
      });
      assert.ok(ok, `${id} ${key}: 시세·입고 규칙을 가진 시장 없음`);
    });
    assert.ok(posInt(op.carry[op.buy.item]), `${id} carry`);
    assert.ok(b.storage.includes('shelf') && b.storage.includes('reserved'), `${id} storage`);
    assert.equal(op.staff, undefined, `${id} operation.staff`);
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

// ---- words: 운영 유형마다 같은 키, 값은 비지 않은 문자열, 변수는 paperShop의 같은 키 변수 안에서만 ----
const varsOf = text => new Set([...text.matchAll(/\{(\w+)(?:\|[^}]+)?\}/g)].map(m => m[1]));

test('words: 모든 운영 유형이 paperShop과 같은 키를 가진다', () => {
  const keys = Object.keys(buildingTypes.paperShop.words).sort();
  assert.ok(keys.length > 0);
  for (const [id, b] of operated) assert.deepEqual(Object.keys(b.words ?? {}).sort(), keys, `${id} words 키`);
});

test('words: 값은 비어 있지 않은 문자열이고 변수는 paperShop 같은 키의 변수에 포함된다', () => {
  const base = buildingTypes.paperShop.words;
  for (const [id, b] of operated) {
    for (const [key, value] of Object.entries(b.words)) {
      assert.ok(typeof value === 'string' && value.trim().length > 0, `${id}.${key} 문자열`);
      const allowed = varsOf(base[key]);
      for (const name of varsOf(value)) assert.ok(allowed.has(name), `${id}.${key}: 변수 {${name}} 는 paperShop에 없다`);
    }
  }
});
