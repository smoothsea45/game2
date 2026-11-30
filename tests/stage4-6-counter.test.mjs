// 4.6-5 건물 판매 칸·손님 직판: 데이터·상태, 열고 닫기, 채우기, 손님(수·값·헛걸음·평판), 위임, AI, 집기, 저장.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clock, command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {actions} from '../engine/actions.mjs';
import {finishWorks, newCounter, startWorks} from '../engine/buildings.mjs';
import {counterAddress, counterTurn, fillAmounts, visitsPerDay, wantedList} from '../engine/counter.mjs';
import {ask, stockOf} from '../engine/market.mjs';
import {runMandates} from '../engine/manager.mjs';
import {opinionOf, reputation} from '../engine/relations.mjs';
import {sources} from '../engine/pack.mjs';
import {counter as rules} from '../data/counter.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {neighbors} from '../data/neighbors.mjs';
import {ok, person} from './support/operating.mjs';

const find = (s, cmd, target, who = 'master') => options(s, who).filter(o => o.id === cmd).find(o => !target || JSON.stringify(o.target) === JSON.stringify(target));
const edit = (s, fn) => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
const roundTrip = s => { const text = JSON.stringify(s), back = loadGame(text); assert.ok(back, 'save accepted'); assert.equal(JSON.stringify(back), text); return back; };
const open = (s, id = 'workshop') => { s.buildings[id].counter.open = true; };
const shelve = (s, item, n, id = 'workshop') => s.ledger.produce('player:' + id + ':shelf:' + item, n);
const put = (s, item, n, id = 'workshop') => s.ledger.produce('player:' + id + ':counter:' + item, n);
// 날(2일째, 255초)이 막 시작된 시각에서 손님 번호를 하나씩 지나며 counterTurn만 돌린다. 반환: 지나간 손님 수.
function visits(s, seconds, start = 255) {
  s.time = start;
  const first = Math.floor(start * visitsPerDay('workshop') / 360);
  for (let t = 0; t < seconds; t += 0.5) { const old = s.time; s.time += 0.5; counterTurn(s, old); }
  return Math.floor(s.time * visitsPerDay('workshop') / 360) - first;
}
const workshopAt = level => {
  const s = fresh();
  s.families.player.purse = 500;
  for (let l = 2; l <= level; l++) { startWorks(s, 'workshop', {type: 'paperShop', level: l}, 1); finishWorks(s, 'workshop'); }
  return s;
};

// ---- 데이터·상태 ---------------------------------------------------------------------
test('data: operating types have a counter slot, home does not, and the ledger refuses a home counter row', () => {
  assert.deepEqual(rules, {cap: 6, visits: 1.5, refill: 0.5, seconds: 3, miss: 1});
  for (const type of ['paperShop', 'clothShop', 'brewery']) assert.deepEqual(buildingTypes[type].storage, ['shelf', 'reserved', 'counter'], type);
  assert.deepEqual(buildingTypes.home.storage, ['shelf']);
  const s = fresh();
  s.ledger.produce('player:workshop:counter:paper', 3);
  assert.ok(roundTrip(s));
  assert.equal(edit(fresh(), r => { r.ledger['player:home:counter:paper'] = 1; }), null);
});

test('fresh: operating buildings carry a closed counter, others null; a built building gets one', () => {
  const s = fresh();
  assert.deepEqual(s.buildings.workshop.counter, {open: false, day: 1, served: 0, missed: 0});
  assert.deepEqual(s.buildings.weaver.counter, newCounter());
  assert.equal(s.buildings.home.counter, null);
  assert.equal(s.buildings.market.counter, null);
  assert.equal(s.buildings.plot.counter, null);
  assert.deepEqual(Object.keys(s.buildings.workshop), ['type', 'level', 'invested', 'works', 'product', 'counter']);
  s.properties.plot.owner = 'player';
  startWorks(s, 'plot', {type: 'clothShop', level: 1}, 1); finishWorks(s, 'plot');
  assert.deepEqual(s.buildings.plot.counter, newCounter());
  startWorks(s, 'plot', {type: 'clothShop', level: 2}, 1); s.buildings.plot.counter.open = true; finishWorks(s, 'plot');
  assert.equal(s.buildings.plot.counter.open, true, '증축은 그대로');
});

// ---- setCounter -----------------------------------------------------------------------
test('setCounter: one choice per own operating building, opens and closes with a log line, same value fails', () => {
  const s = fresh();
  const list = options(s, 'master').filter(o => o.id === 'setCounter');
  assert.deepEqual(list.map(o => o.target), [{place: 'workshop', open: true}, {place: 'weaver', open: true}].filter(t => s.properties[t.place].owner === 'player'));
  const o = list[0];
  assert.equal(o.label, '한지 공방 판매 칸 열기');
  assert.equal(o.detail, '지나가는 손님이 판매 칸 물건을 시전 값으로 사 갑니다. 찾는 물건이 없으면 이웃이 불평합니다.');
  assert.equal(o.enabled, true);
  ok(s, 'master', 'setCounter', {place: 'workshop', open: true});
  assert.equal(s.buildings.workshop.counter.open, true);
  assert.equal(s.log[0].text, '한지 공방 판매 칸을 열었다.');
  const close = find(s, 'setCounter', {place: 'workshop', open: false});
  assert.equal(close.label, '한지 공방 판매 칸 닫기');
  assert.equal(close.detail, '손님을 받지 않습니다. 판매 칸 물건은 그대로 둡니다.');
  assert.equal(command(s, 'master', 'setCounter', {place: 'workshop', open: true}).ok, false, '이미 열려 있다');
  assert.deepEqual(actions.setCounter.exec(s, person(s, 'master'), {place: 'workshop', open: true}), {ok: false, message: '이미 열려 있습니다.'});
  ok(s, 'master', 'setCounter', {place: 'workshop', open: false});
  assert.equal(s.log[0].text, '한지 공방 판매 칸을 닫았다.');
  assert.deepEqual(actions.setCounter.exec(s, person(s, 'master'), {place: 'workshop', open: false}), {ok: false, message: '이미 닫혀 있습니다.'});
  assert.equal(command(s, 'master', 'setCounter', {place: 'rival', open: true}).ok, false, '남의 건물');
  assert.equal(find(s, 'setCounter', {place: 'rival', open: true}), undefined);
});

// ---- stock ------------------------------------------------------------------------------
test('stock: amounts fill up to 6 x level, current product first; disabled reasons', () => {
  const s = workshopAt(2);
  assert.equal(find(s, 'stock', undefined, 'apprentice').enabled, false);
  assert.equal(find(s, 'stock', undefined, 'apprentice').detail, '선반에 생산품이 없습니다.');
  s.buildings.workshop.product = 'jangji';
  shelve(s, 'paper', 8); shelve(s, 'thickPaper', 7);
  assert.deepEqual(fillAmounts(s, 'workshop'), [['thickPaper', 7], ['paper', 5]], '한도 12, 지금 생산품 먼저');
  const o = find(s, 'stock', undefined, 'apprentice');
  assert.equal(o.enabled, true);
  assert.equal(o.detail, '선반의 장지 7장, 한지 5장을 판매 칸으로 · 작업 3초');
  put(s, 'paper', 12);
  assert.equal(find(s, 'stock', undefined, 'apprentice').detail, '판매 칸이 찼습니다.');
  assert.equal(find(s, 'stock', undefined, 'apprentice').enabled, false);
  assert.equal(find(s, 'stock', undefined, 'master'), undefined, '장인만');
  const one = fresh();
  assert.equal(fillAmounts(one, 'workshop').length, 0);
  shelve(one, 'paper', 9);
  assert.deepEqual(fillAmounts(one, 'workshop'), [['paper', 6]], '규모 1은 6');
});

test('stock exec: walks, works 3 seconds, moves shelf -> counter, notes once; works while closed', () => {
  const s = fresh();
  shelve(s, 'paper', 4);
  assert.equal(s.buildings.workshop.counter.open, false);
  ok(s, 'apprentice', 'stock');
  const plan = person(s, 'apprentice').plans[0];
  assert.equal(plan.action, 'stock');
  for (let t = 0; t < 30 && person(s, 'apprentice').plans.length; t += 0.5) tick(s, 0.5);
  assert.equal(s.ledger.get('player:workshop:shelf:paper'), 0);
  assert.equal(s.ledger.get('player:workshop:counter:paper'), 4);
  assert.ok(s.log.some(l => l.text === '분이가 판매 칸에 한지 4장을 늘어놓았다.'), s.log.slice(0, 3).map(l => l.text).join('|'));
  assert.equal(person(s, 'apprentice').status, '판매 칸 채움');
});

// ---- 손님 ----------------------------------------------------------------------------------
test('visitors per day: a Hanseong building gets 9 in 360 seconds, Yangju 4 to 5', () => {
  assert.equal(visitsPerDay('workshop'), 9);
  assert.equal(visitsPerDay('tavern'), 4.5);
  const s = fresh();
  open(s);
  assert.equal(visits(s, 360), 9);
  const c = s.buildings.workshop.counter;
  assert.equal(c.served + c.missed, 9, '그날 센 손님');
  assert.equal(c.day, 2);
  const y = fresh();
  y.buildings.tavern.counter.open = true;
  y.time = 255;
  let n = 0;
  for (let t = 0; t < 360; t += 0.5) { const old = y.time; y.time += 0.5; const before = y.buildings.tavern.counter.missed; counterTurn(y, old); n += y.buildings.tavern.counter.missed - before; }
  assert.ok(n >= 4 && n <= 5, String(n));
});

test('wanted list: level 3 paper shop in Hanseong asks for 6 paper, 2 thick paper, 1 pattern paper', () => {
  assert.deepEqual(wantedList('paperShop', 3, 'market'), [...Array(6).fill('paper'), 'thickPaper', 'thickPaper', 'patternPaper']);
  assert.deepEqual(wantedList('paperShop', 1, 'market'), Array(6).fill('paper'));
  assert.deepEqual(wantedList('paperShop', 2, 'market'), [...Array(6).fill('paper'), 'thickPaper', 'thickPaper']);
});

test('a sale: price = ask with the town reputation, market stock untouched, purse, income, served, counters.sold', () => {
  const s = fresh();
  open(s);
  put(s, 'paper', 6);
  const rep = 50;
  for (const nb of neighbors) if (nb.town === 'hanseong') s.opinions[nb.id] = {player: rep};
  for (const r of s.residents) if (r.town === 'hanseong') s.opinions[r.id] = {player: rep};
  const town = reputation(s, 'hanseong', 'player');
  assert.equal(town, rep);
  const base = ask(s, 'market', 'paper'), stock = stockOf(s, 'market', 'paper'), purse = s.families.player.purse, sold = s.counters.sold;
  s.time = 255;
  let guard = 0;
  while (s.buildings.workshop.counter.served === 0 && guard++ < 2000) { const old = s.time; s.time += 0.25; counterTurn(s, old); }
  const price = base + Math.trunc(base * town / 1000);
  assert.equal(s.buildings.workshop.counter.served, 1);
  assert.equal(s.families.player.purse, purse + price);
  assert.equal(s.mandates.workshop.income, price);
  assert.equal(s.ledger.get('player:workshop:counter:paper'), 5);
  assert.equal(stockOf(s, 'market', 'paper'), stock, '시장 재고로 가지 않는다');
  assert.equal(s.counters.sold, sold + 1);
  assert.equal(s.mandates.workshop.sales, 0, '위임 sales는 짐꾼 매대 판매만');
  assert.ok(!s.log.some(l => /손님/.test(l.text)));
});

test('a miss: -1 opinion from neighbors in turn, player log once a day, served and missed reset on a new day', () => {
  const s = fresh();
  open(s);
  const nbs = neighbors.filter(n => n.town === 'hanseong');
  s.time = 255;
  const seen = [];
  for (let t = 0; t < 360 && seen.length < 4; t += 0.25) {
    const old = s.time, before = s.buildings.workshop.counter.missed;
    s.time += 0.25; counterTurn(s, old);
    if (s.buildings.workshop.counter.missed > before) seen.push(Math.floor(s.time * 9 / 360));
  }
  assert.equal(seen.length, 4);
  nbs.forEach((n, i) => assert.equal(opinionOf(s, n.id, 'player'), -1, n.id + ' ' + i), '네 이웃이 한 번씩');
  const lines = s.log.filter(l => /찾는 손님이 빈손으로/.test(l.text));
  assert.equal(lines.length, 1, '하루 한 번');
  assert.equal(lines[0].text, '한지 공방에 한지를 찾는 손님이 빈손으로 돌아갔다.');
  assert.equal(s.buildings.workshop.counter.missed, 4);
  // 날이 바뀌면 센 수가 0에서 다시 시작하고 일지가 다시 한 번 난다
  s.time = 255 + 360;
  const before = s.log.length;
  for (let t = 0; t < 60; t += 0.25) { const old = s.time; s.time += 0.25; counterTurn(s, old); }
  assert.equal(s.buildings.workshop.counter.day, clock(s).day);
  assert.ok(s.buildings.workshop.counter.missed >= 1 && s.buildings.workshop.counter.missed < 4);
  assert.equal(s.log.filter(l => /찾는 손님이 빈손으로/.test(l.text)).length, lines.length + 1);
  assert.ok(s.log.length > before);
});

test('an AI family miss costs opinion but writes no log line', () => {
  const s = fresh();
  assert.equal(s.buildings.rival.counter.open, true, '경쟁 상인은 시작할 때 연다');
  const lines = s.log.length;
  const opinion = () => neighbors.filter(n => n.town === 'hanseong').reduce((a, n) => a + opinionOf(s, n.id, 'rival'), 0);
  s.time = 255;
  for (let t = 0; t < 120; t += 0.25) { const old = s.time; s.time += 0.25; counterTurn(s, old); }
  assert.ok(s.buildings.rival.counter.missed > 0);
  assert.ok(opinion() < 0);
  assert.equal(s.log.length, lines);
});

test('closed counters and ownerless buildings get no customers', () => {
  const s = fresh();
  s.time = 255;
  for (let t = 0; t < 360; t += 0.5) { const old = s.time; s.time += 0.5; counterTurn(s, old); }
  assert.deepEqual(s.buildings.workshop.counter, {open: false, day: 1, served: 0, missed: 0});
  assert.equal(neighbors.filter(n => opinionOf(s, n.id, 'player') !== 0).length, 0);
  s.buildings.workshop.counter.open = true;
  s.properties.workshop.owner = null;
  s.time = 255;
  for (let t = 0; t < 360; t += 0.5) { const old = s.time; s.time += 0.5; counterTurn(s, old); }
  assert.equal(s.buildings.workshop.counter.missed, 0);
  assert.equal(s.buildings.workshop.counter.served, 0);
});

test('customers keep coming while the building is under construction', () => {
  const s = workshopAt(1);
  open(s);
  put(s, 'paper', 6);
  startWorks(s, 'workshop', {type: 'paperShop', level: 2}, 100);
  visits(s, 360);
  assert.ok(s.buildings.workshop.counter.served > 0);
});

// ---- 위임 ---------------------------------------------------------------------------------
test('mandate: an open counter at half or less is filled by one idle crafter, who does not craft meanwhile', () => {
  const s = workshopAt(2);
  s.mandates.workshop.enabled = true; s.mandates.workshop.budget = 40;
  open(s);
  shelve(s, 'paper', 5);
  const a = person(s, 'apprentice');
  assert.ok(s.ledger.get('player:workshop:shelf:bark') >= 2);
  runMandates(s);
  assert.equal(a.plans[0].action, 'stock');
  const other = s.people.filter(p => p.job?.place === 'workshop' && p.job.as === 'crafter');
  assert.equal(other.filter(p => p.plans[0]?.action === 'stock').length, 1, '둘이 동시에 채우지 않는다');
  assert.equal(s.ledger.get('player:workshop:reserved:bark'), 0, '채우는 동안 생산하지 않는다');
});

test('mandate: no fill when closed, above half, or when the shelf has no products', () => {
  const closed = workshopAt(1);
  closed.mandates.workshop.enabled = true; closed.mandates.workshop.budget = 40;
  shelve(closed, 'paper', 5);
  runMandates(closed);
  assert.equal(person(closed, 'apprentice').plans[0]?.action, 'produce', '닫혀 있으면 생산');
  const full = workshopAt(1);
  full.mandates.workshop.enabled = true; full.mandates.workshop.budget = 40; open(full);
  shelve(full, 'paper', 5); put(full, 'paper', 4);
  runMandates(full);
  assert.equal(person(full, 'apprentice').plans[0]?.action, 'produce', '한도 6의 반(3)을 넘으면 생산');
  const empty = workshopAt(1);
  empty.mandates.workshop.enabled = true; empty.mandates.workshop.budget = 40; open(empty);
  runMandates(empty);
  assert.equal(person(empty, 'apprentice').plans[0]?.action, 'produce', '선반이 비면 생산');
  const edge = workshopAt(1);
  edge.mandates.workshop.enabled = true; edge.mandates.workshop.budget = 40; open(edge);
  shelve(edge, 'paper', 5); put(edge, 'paper', 3);
  runMandates(edge);
  assert.equal(person(edge, 'apprentice').plans[0]?.action, 'stock', '3은 반 이하');
});

test('a mandated shop sells to customers and counts the money as income only', () => {
  const s = workshopAt(1);
  s.mandates.workshop.enabled = true; s.mandates.workshop.budget = 40; open(s);
  shelve(s, 'paper', 6);
  for (let t = 0; t < 200; t += 0.5) tick(s, 0.5);
  assert.ok(s.ledger.get('player:workshop:counter:paper') < 6 || s.buildings.workshop.counter.served > 0);
  assert.ok(s.buildings.workshop.counter.served > 0 || s.mandates.workshop.income > 0);
});

// ---- AI --------------------------------------------------------------------------------------
test('AI standing opens the counter of its buildings (no log line)', () => {
  const s = fresh();
  assert.equal(s.buildings.tavern.counter.open, false, '최 가문은 깨어나기 전');
  while (s.time < 700) tick(s, 1);
  assert.equal(s.buildings.tavern.counter.open, true);
  assert.equal(s.buildings.rival.counter.open, true);
  assert.ok(!s.log.some(l => /판매 칸을 열었다/.test(l.text)));
  assert.equal(s.buildings.workshop.counter.open, false, '플레이어 건물은 닫힌 채');
});

// ---- 집기 ------------------------------------------------------------------------------------
test('pickUp sources include the counter inside own operating building, after the shelf', () => {
  const s = fresh();
  put(s, 'paper', 3); shelve(s, 'paper', 2);
  const master = person(s, 'master');
  master.at = 'workshop'; master.path = []; master.plans = [];
  const list = sources(s, master).filter(o => o.item === 'paper');
  assert.deepEqual(list.map(o => [o.holder, o.count]), [['shelf', 2], ['counter', 3]]);
  const o = find(s, 'pickUp', {holder: 'counter', item: 'paper'});
  assert.ok(o);
  assert.match(o.detail, /판매 칸의 한지 3장 중/);
  ok(s, 'master', 'pickUp', {holder: 'counter', item: 'paper'});
  assert.equal(s.ledger.get('player:workshop:counter:paper'), 0);
});

// ---- 저장 ------------------------------------------------------------------------------------
test('save: counter round trips, wrong counters are refused', () => {
  const s = workshopAt(2);
  ok(s, 'master', 'setCounter', {place: 'workshop', open: true});
  put(s, 'paper', 3);
  const back = roundTrip(s);
  assert.equal(back.buildings.workshop.counter.open, true);
  assert.equal(edit(s, r => { delete r.buildings.workshop.counter.missed; }), null, '키 빠짐');
  assert.equal(edit(s, r => { r.buildings.workshop.counter.open = 'yes'; }), null, 'open 문자열');
  assert.equal(edit(s, r => { r.buildings.workshop.counter.day = 0; }), null);
  assert.equal(edit(s, r => { r.buildings.workshop.counter.served = -1; }), null);
  assert.equal(edit(s, r => { r.buildings.workshop.counter.missed = 1.5; }), null);
  assert.equal(edit(s, r => { r.buildings.workshop.counter = null; }), null, '운영 유형은 null 불가');
  assert.equal(edit(s, r => { delete r.buildings.workshop.counter; }), null, '필드 없음(옛 v11 저장)');
  assert.equal(edit(s, r => { r.buildings.home.counter = newCounter(); }), null, '본가에 객체');
  assert.equal(edit(s, r => { r.buildings.plot.counter = newCounter(); }), null, '빈터에 객체');
  assert.equal(edit(s, r => { r.buildings.workshop.counter.extra = 1; }), null);
  assert.ok(edit(s, r => { r.buildings.workshop.counter.served = 3; }));
});
