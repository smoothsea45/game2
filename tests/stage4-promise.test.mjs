// 4-2 부탁과 약속: 내기(결정성·615초·고을당 하나), 약속(한 가문·호감 조건), 납품(든 짐 먼저·매대·보상·총량), 어김, 만료, 잘못된 문서.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, relationsView, requestsAt, tick} from '../simulation.mjs';
import {actions} from '../engine/actions.mjs';
import {address, conservationErrors} from '../engine/ledger.mjs';
import {addOpinion, opinionOf} from '../engine/relations.mjs';
import {carryAddress} from '../engine/steps.mjs';
import {requestDay} from '../engine/requests.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {markets} from '../data/markets.mjs';
import {relations as rules} from '../data/relations.mjs';
import {towns} from '../data/towns.mjs';
import {doorstep} from '../world.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); return r; };
const clone = s => JSON.parse(JSON.stringify(s));
const advanceTo = (s, time) => { while (s.time < time - 1e-9) tick(s, Math.min(0.5, time - s.time)); };
const reqAt = (s, town) => s.requests.find(r => r.town === town);

// 3일째 아침(615) 직후, 가주는 한성 시장에 서 있다.
function dayThree() {
  const s = fresh();
  ok(s, 'master', 'move', 'market');
  advanceTo(s, 650);
  assert.equal(person(s, 'master').at, 'market');
  return s;
}

// ---- 부탁 내기 ----------------------------------------------------------------------
test('no request before 615 seconds; then one per town on the new day, deterministic for the same seed', () => {
  const s = fresh();
  advanceTo(s, 612);
  assert.equal(s.requests.length, 0);
  assert.equal(s.counters.requests, 0);
  advanceTo(s, 616);
  assert.equal(s.requests.length, 2);
  assert.equal(s.counters.requests, 2);
  const twin = fresh();
  advanceTo(twin, 616);
  assert.deepEqual(twin.requests, s.requests);
  for (const town of Object.keys(towns)) {
    const r = reqAt(s, town), market = towns[town].markets[0];
    assert.ok(r, town);
    assert.equal(neighbors.find(n => n.id === r.from).town, town);
    assert.ok(rules.request.goods[town].some(([item, qty]) => item === r.item && qty === r.qty));
    assert.equal(r.reward, markets[market][r.item].base * r.qty + rules.request.bonus);
    assert.equal(r.due, r.issued + rules.request.due);
    assert.ok(r.issued >= 615 && r.issued < 616);
    assert.equal(r.taker, null);
  }
  assert.deepEqual(s.requests.map(r => r.id), ['req-0', 'req-1']);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('the draw does not use the life dice: requestDay leaves s.rng alone', () => {
  const s = fresh();
  s.time = 700;
  const rng = s.rng;
  requestDay(s);
  assert.equal(s.requests.length, 2);
  assert.equal(s.rng, rng);
});

test('requestsAt: the open request of that market\'s town, with names and the time left', () => {
  const s = dayThree();
  const [r] = requestsAt(s, 'market');
  const stored = reqAt(s, 'hanseong');
  assert.equal(r.id, stored.id);
  assert.equal(r.itemName, stored.item === 'paper' ? '한지' : '무명');
  assert.equal(r.neighbor, neighbors.find(n => n.id === stored.from).name);
  assert.equal(r.left, stored.due - s.time);
  assert.equal(r.taker, null);
  assert.equal(requestsAt(s, 'yangju').length, 1);
  assert.deepEqual(requestsAt(s, 'workshop'), []);
});

// ---- 약속 ----------------------------------------------------------------------------
test('only the head promises, only at that market, and only one family can take a request', () => {
  const s = dayThree();
  const req = reqAt(s, 'hanseong');
  const choices = options(s, 'master').filter(o => o.id === 'promise');
  assert.equal(choices.length, 1);
  assert.deepEqual(choices[0].target, {request: req.id});
  assert.equal(choices[0].enabled, true);
  ok(s, 'master', 'promise', {request: req.id});
  assert.equal(req.taker, 'player');
  assert.equal(command(s, 'master', 'promise', {request: req.id}).ok, false);
  assert.equal(options(s, 'master').find(o => o.id === 'promise').detail, '이미 약속했습니다.');
  // 다른 가문은 받을 수 없다
  const rival = person(s, 'rival');
  Object.assign(rival, doorstep('rival', 'market'), {at: 'market', target: null, path: [], plans: [], status: '명령 대기'});
  const res = actions.promise.exec(s, rival, {request: req.id});
  assert.equal(res.ok, false);
  assert.equal(req.taker, 'player');
  assert.ok(s.log[0].text.includes('부탁을 받아들였다'));
  assert.ok(loadGame(JSON.stringify(s)));
});

test('a promise needs the head at that town\'s market; a family member (not head) cannot promise', () => {
  const s = fresh();
  advanceTo(s, 650);
  assert.equal(options(s, 'master').some(o => o.id === 'promise'), false, 'master is not at the market');
  assert.equal(actions.promise.who({head: false}), false);
  assert.equal(actions.promise.who({head: true}), true);
});

test('the neighbor must not hold the family in low regard: below -20 no promise, at -20 yes', () => {
  const s = dayThree();
  const req = reqAt(s, 'hanseong');
  addOpinion(s, req.from, 'player', -21);
  let o = options(s, 'master').find(x => x.id === 'promise');
  assert.equal(o.enabled, false);
  assert.ok(o.detail.includes('믿지 않습니다'));
  assert.equal(command(s, 'master', 'promise', {request: req.id}).ok, false);
  addOpinion(s, req.from, 'player', 1);
  assert.equal(opinionOf(s, req.from, 'player'), -20);
  assert.equal(options(s, 'master').find(x => x.id === 'promise').enabled, true);
  ok(s, 'master', 'promise', {request: req.id});
});

// ---- 납품 ----------------------------------------------------------------------------
test('delivery spends the carried goods first, then the market stall; pays grain; raises the neighbor 20; goods are conserved', () => {
  const s = dayThree();
  const req = reqAt(s, 'hanseong'), master = person(s, 'master');
  ok(s, 'master', 'promise', {request: req.id});
  let o = options(s, 'master').find(x => x.id === 'deliver');
  assert.equal(o.enabled, false, 'nothing to hand over');
  assert.ok(o.detail.includes('없습니다'));
  const carry = carryAddress(master, req.item), stall = address('player', 'market', 'stall', req.item);
  s.ledger.produce(carry, req.qty - 1);
  s.ledger.produce(stall, 5);
  const before = s.ledger.totals(), purse = s.families.player.purse;
  o = options(s, 'master').find(x => x.id === 'deliver');
  assert.equal(o.enabled, true);
  ok(s, 'master', 'deliver', {request: req.id});
  assert.equal(s.ledger.get(carry), 0);
  assert.equal(s.ledger.get(stall), 4, 'one came from the stall');
  assert.deepEqual(conservationErrors(before, s.ledger, {[req.item]: -req.qty}), []);
  assert.equal(s.families.player.purse, purse + req.reward);
  assert.equal(opinionOf(s, req.from, 'player'), rules.request.direct.kept);
  assert.equal(s.requests.includes(req), false);
  assert.equal(reqAt(s, 'hanseong'), undefined);
  const w = s.rumors.at(-1);
  assert.deepEqual([w.kind, w.actor, w.place, w.heard], ['promiseKept', 'player', 'market', rules.kinds.promiseKept.heard.actor]);
  assert.ok(s.log[0].text.includes('곡식 ' + req.reward + '말'));
  assert.ok(loadGame(JSON.stringify(s)));
});

test('delivery can come all from the stall, and a short stock is refused; others cannot deliver for a taker', () => {
  const s = dayThree();
  const req = reqAt(s, 'hanseong');
  ok(s, 'master', 'promise', {request: req.id});
  const stall = address('player', 'market', 'stall', req.item);
  s.ledger.produce(stall, req.qty - 1);
  assert.equal(command(s, 'master', 'deliver', {request: req.id}).ok, false);
  s.ledger.produce(stall, 1);
  ok(s, 'master', 'deliver', {request: req.id});
  assert.equal(s.ledger.get(stall), 0);
  // 약속하지 않은 가문은 납품 선택지가 없다
  const t = dayThree();
  assert.equal(options(t, 'master').some(o => o.id === 'deliver'), false);
});

test('a kept promise reaches farther in good opinion, a broken one hits harder: direct +20 vs -25, heard +5 vs -15', () => {
  const kept = dayThree(), broken = dayThree();
  const k = reqAt(kept, 'hanseong');
  ok(kept, 'master', 'promise', {request: k.id});
  kept.ledger.produce(address('player', 'market', 'stall', k.item), k.qty);
  ok(kept, 'master', 'deliver', {request: k.id});
  const b = reqAt(broken, 'hanseong');
  ok(broken, 'master', 'promise', {request: b.id});
  advanceTo(broken, b.due + 1);
  assert.equal(opinionOf(broken, b.from, 'player'), rules.request.direct.broken);
  const rk = kept.rumors.at(-1), rb = broken.rumors.at(-1);
  assert.deepEqual([rk.kind, rb.kind], ['promiseKept', 'promiseBroken']);
  assert.deepEqual([rk.heard, rb.heard], [5, -15]);
  assert.ok(Math.abs(rb.heard) > Math.abs(rk.heard));
  assert.ok(Math.abs(rules.request.direct.broken) > rules.request.direct.kept);
  // 들은 사람은 다른 고을 이웃: 240초 뒤 양주 이웃이 -15 / +5
  for (const [s, r, want] of [[kept, rk, 5], [broken, rb, -15]]) {
    s.time = r.at + 240; tick(s, 1 / 64);
    assert.equal(r.wave, 3);
    assert.equal(opinionOf(s, 'nb-4', 'player'), want);
  }
  assert.equal(relationsView(broken, 'player').rumors.at(0).kind, 'promiseBroken');
});

// ---- 만료 ----------------------------------------------------------------------------
test('an unanswered request closes quietly at its deadline; the next request comes the same morning', () => {
  const s = dayThree();
  const old = clone(s.requests);
  const log = s.log.length;
  advanceTo(s, old[0].due + 1);
  assert.equal(s.requests.length, 2);
  assert.ok(s.requests.every(r => !old.some(o => o.id === r.id)), 'new ids');
  assert.deepEqual(s.requests.map(r => r.id), ['req-2', 'req-3']);
  assert.equal(s.rumors.some(r => r.kind.startsWith('promise')), false, 'no promise rumor for an ignored request');
  assert.ok(s.requests.every(r => r.issued >= old[0].due && r.due === r.issued + 360));
  assert.ok(s.log.length >= log);
});

test('a promised request that passes its deadline is broken: neighbor -25, a promiseBroken rumor at the market, the request is gone', () => {
  const s = dayThree();
  const req = reqAt(s, 'hanseong');
  ok(s, 'master', 'promise', {request: req.id});
  advanceTo(s, req.due + 1);
  assert.equal(s.requests.some(r => r.id === req.id), false);
  assert.equal(opinionOf(s, req.from, 'player'), -25);
  const w = s.rumors.find(x => x.kind === 'promiseBroken');
  assert.ok(w);
  assert.deepEqual([w.actor, w.place, w.town, w.heard], ['player', 'market', 'hanseong', -15]);
  assert.ok(s.log.some(l => l.text.includes('부탁을 어겼다')));
  assert.ok(s.log.some(l => l.text.includes('우리 집안이 약속을 어기는 것을 보았다')));
  assert.equal(reqAt(s, 'hanseong').id, 'req-2', 'a new request opens at the same tick');
  assert.ok(loadGame(JSON.stringify(s)));
});

test('delivering on the last day works; once the deadline passes the delivery is gone', () => {
  const s = dayThree();
  const req = reqAt(s, 'hanseong');
  ok(s, 'master', 'promise', {request: req.id});
  s.ledger.produce(address('player', 'market', 'stall', req.item), req.qty);
  advanceTo(s, req.due - 5);
  assert.equal(options(s, 'master').find(o => o.id === 'deliver').enabled, true);
  advanceTo(s, req.due + 1);
  assert.equal(options(s, 'master').some(o => o.id === 'deliver'), false);
  assert.equal(command(s, 'master', 'deliver', {request: req.id}).ok, false);
});

// ---- 잘못된 requests 문서 ---------------------------------------------------------------
test('loadGame rejects broken request documents', () => {
  const s = dayThree();
  ok(s, 'master', 'promise', {request: reqAt(s, 'hanseong').id});
  assert.ok(loadGame(JSON.stringify(s)));
  const bad = {
    'not an array': r => { r.requests = {}; },
    'extra key': r => { r.requests[0].extra = 1; },
    'missing key': r => { delete r.requests[0].taker; },
    'id format': r => { r.requests[0].id = 'request-0'; },
    'id past the counter': r => { r.requests[0].id = 'req-9'; },
    'duplicate id': r => { r.requests[1].id = r.requests[0].id; },
    'unknown town': r => { r.requests[0].town = 'seoul'; },
    'two in one town': r => { r.requests[1].town = r.requests[0].town; },
    'neighbor of another town': r => { r.requests[0].from = r.requests[0].town === 'hanseong' ? 'nb-4' : 'nb-0'; },
    'not a neighbor': r => { r.requests[0].from = 'master'; },
    'item not on that town\'s list': r => { r.requests[0].item = 'rice'; },
    'quantity not on the list': r => { r.requests[0].qty = 99; },
    'reward fraction': r => { r.requests[0].reward = 1.5; },
    'reward negative': r => { r.requests[0].reward = -1; },
    'due not after issued': r => { r.requests[0].due = r.requests[0].issued; },
    'issued in the future': r => { r.requests[0].issued = r.time + 10; r.requests[0].due = r.time + 400; },
    'time not a number': r => { r.requests[0].due = 'soon'; },
    'taker unknown': r => { r.requests[0].taker = 'nobody'; },
    'taker not null or text': r => { r.requests[0].taker = 7 }
  };
  for (const [name, edit] of Object.entries(bad)) {
    const raw = clone(s);
    edit(raw);
    assert.equal(loadGame(JSON.stringify(raw)), null, name);
  }
});
