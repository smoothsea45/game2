// 3.6-2 읽기 함수: staffOf(건물 직원)·buildingsOf(가문 건물과 상태). 상태를 바꾸지 않는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildingsOf, command, fresh, staffOf} from '../simulation.mjs';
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
