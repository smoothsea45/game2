// 0-8: 코드 수정 없이 데이터만으로 공방 1곳과 직원 2명을 더한다(docs/ENGINE.md 3절 완료 검사).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {scenario as hanji} from '../data/scenario-hanji.mjs';
import {fresh, loadGame, tick, workshopCommand} from '../simulation.mjs';

const quarterTurn = Math.PI / 2;
const two = structuredClone(hanji);
two.id = 'hanji-two-workshops';
two.places.workshop2 = {name:'둘째 한지 공방', type:'paperShop', owner:'player', trade:'market',
  door:[16,-5], model:[21.3,-5,6.2,4.5,-quarterTurn]};
two.people.push(
  {id:'apprentice2', name:'순덕', role:'도제', family:'player', start:'workshop2', look:'apprentice',
   job:{place:'workshop2', as:'crafter'}},
  {id:'porter2', name:'막쇠', role:'짐꾼', family:'player', start:'workshop2', look:'porter',
   job:{place:'workshop2', as:'hauler'}, carry:{paper:4, bark:3}});
two.stock.push(['player:workshop2:shelf:bark', 4]);

const shops = {workshop:'porter', workshop2:'porter2'};
const pickup = (s, shop) => s.ledger.get('player:market:pickup:bark:' + shop);
const carriedBark = (s, id) => s.ledger.get('player::' + id + ':bark');
const shelf = (s, shop, item) => s.ledger.get('player:' + shop + ':shelf:' + item);

test('two delegated workshops each buy, craft and sell from their own pickup tag', () => {
  const s = fresh(two);
  assert.deepEqual(Object.keys(s.mandates).sort(), ['herbShop', 'rival', 'tavern', 'weaver', 'workshop', 'workshop2']);
  for (const shop of Object.keys(shops)) {
    assert.equal(workshopCommand(s, 'fund', 9, shop).ok, true);
    assert.equal(workshopCommand(s, 'start', 0, shop).ok, true);
    s.mandates[shop].refill = false;
  }
  const crafted = {workshop:0, workshop2:0};
  for (let i = 0; i < 520 * 2; i++) {
    const before = {};
    for (const [shop, porter] of Object.entries(shops)) {
      before[shop] = {pickup:pickup(s, shop), carried:carriedBark(s, porter), spent:s.mandates[shop].spent, paper:shelf(s, shop, 'paper')};
    }
    tick(s, 0.5);
    for (const e of s.ledger.entries({role:'pickup'})) assert.ok(Object.hasOwn(shops, e.tag), 'untagged pickup ' + e.key);
    for (const [shop, porter] of Object.entries(shops)) {
      // 짐꾼이 닥을 집어 들면 그 수량은 자기 공방 몫 인수대에서만 나온다.
      const took = carriedBark(s, porter) - before[shop].carried;
      // 같은 tick 안에 자기 운영비로 산 닥(한 번에 3묶음)은 인수대를 거쳐 바로 집힐 수 있다.
      const bought = s.mandates[shop].spent > before[shop].spent ? 3 : 0;
      if (took > 0) assert.equal(before[shop].pickup + bought - pickup(s, shop), took, shop + ' hauler took bark from another tag');
      if (shelf(s, shop, 'paper') > before[shop].paper) crafted[shop]++;
    }
  }
  for (const shop of Object.keys(shops)) {
    assert.ok(s.mandates[shop].spent > 0, shop + ' bought bark');
    assert.ok(s.mandates[shop].sales > 0, shop + ' sold paper');
    assert.ok(crafted[shop] > 0, shop + ' crafted paper');
  }
  const again = loadGame(JSON.stringify(s));
  assert.ok(again, 'the two-workshop save loads');
  assert.equal(JSON.stringify(again), JSON.stringify(s));
});

test('a save names its scenario; an unknown scenario does not load', () => {
  const s = fresh();
  assert.equal(s.scenario, 'hanji');
  assert.equal(loadGame(JSON.stringify({...JSON.parse(JSON.stringify(s)), scenario:'nowhere'})), null);
});
