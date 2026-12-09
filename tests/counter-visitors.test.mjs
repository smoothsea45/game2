// 판매 칸 손님 걸음(core 화면): 손님 번호가 판매 칸에 닿는 시각과 3D 손님이 앞에 서는 시각이 같다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick} from '../simulation.mjs';
import {counterFrame, counterVisitors, lastVisitor, VISIT} from '../counter-visitors.mjs';
import {visitsPerDay} from '../engine/counter.mjs';
import {openPerDay} from '../engine/time.mjs';
import {places} from '../world.mjs';

const trader = () => fresh(undefined, 'core', {origin: 'trader'});

test('stall customers stand in front of the stall exactly when a visit is served', () => {
  const s = trader(), per = openPerDay / visitsPerDay('workshop', s);
  assert.ok(s.buildings.workshop.counter.open);
  s.ledger.produce('player:workshop:counter:charcoal', 20);
  const before = JSON.stringify(s);
  s.time = 10 * per;   // 손님 10이 막 닿은 때
  const list = counterVisitors(s);
  assert.equal(JSON.stringify(s), before.replace(/"time":0/, '"time":' + 10 * per), 'reading does not change the game');
  const v = list.find(x => x.k === 10);
  assert.equal(v.stage, 'buy'); assert.equal(v.walking, false); assert.equal(v.place, 'workshop');
  assert.equal(lastVisitor(s, 'workshop'), 10);
  // 다음 손님은 아직 걸어오는 중이거나 안 보인다
  for (const x of list.filter(x => x.k > 10)) assert.equal(x.stage, 'in');
  // 서는 자리는 좌판 앞(모델과 문 사이)
  const f = counterFrame('workshop'), depth = (v.x - f.x) * f.front.x + (v.z - f.z) * f.front.z;
  assert.ok(depth > 3.6 / 2 && depth < f.doorDepth, 'stands between stall front and road: ' + depth);
  assert.ok(Math.hypot(v.x - places.workshop.x, v.z - places.workshop.z) < 6);
});

test('visitors walk in, stay, walk out; bought ones carry a parcel', () => {
  const s = trader(), per = openPerDay / visitsPerDay('workshop', s);
  s.time = 10 * per - VISIT.walk / 2;
  assert.equal(counterVisitors(s).find(x => x.k === 10).stage, 'in');
  s.time = 10 * per + VISIT.stay + VISIT.walk / 2;
  const out = counterVisitors(s, {bought: new Set(['workshop:10'])}).find(x => x.k === 10);
  assert.equal(out.stage, 'out'); assert.equal(out.bought, true); assert.equal(out.walking, true);
  s.time = 10 * per + VISIT.stay + VISIT.walk + .5;
  assert.equal(counterVisitors(s).find(x => x.k === 10), undefined);
});

test('engine serves the same visitor number the view shows', () => {
  const s = trader();
  s.ledger.produce('player:workshop:counter:charcoal', 20);
  while (s.buildings.workshop.counter.served === 0) tick(s, .5);
  const k = lastVisitor(s, 'workshop'), v = counterVisitors(s).find(x => x.k === k);
  assert.ok(v && v.stage === 'buy', 'served visitor is at the counter');
});

test('no visitors when the counter is closed, after hours, or in full mode', () => {
  const s = trader();
  s.buildings.workshop.counter.open = false; s.time = 100;
  assert.equal(counterVisitors(s).length, 0);
  s.buildings.workshop.counter.open = true;
  s.time = openPerDay + 60;   // 20:00, 닫힌 지 한 시간
  assert.equal(counterVisitors(s).length, 0);
  assert.equal(counterVisitors(fresh()).length, 0);
});
