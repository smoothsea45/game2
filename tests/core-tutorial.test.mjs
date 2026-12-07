// E-9c 출신별 단계 튜토리얼(tutorial.mjs): 실제 상태를 명령·틱으로 굴려 단계가 사람이 한 일에 따라서만 넘어가는지 본다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, held, options} from '../simulation.mjs';
import {tutorialSteps, tutorialNow, tutorialAdvance, tutorialNext, tutorialStart, loadTutorial, saveTutorial, startTutorial, tutorialGameId} from '../tutorial.mjs';

const run = (s, sec) => { for (let i = 0; i < sec * 64; i++) tick(s, 1 / 64); };
const shelf = (s, item) => held(s, {owner: 'player', place: 'workshop', role: 'shelf', item});
const drain = (s, item) => s.ledger.consume('player:workshop:shelf:' + item, shelf(s, item));
const ids = s => tutorialSteps(s).map(d => d.id);
const idOf = (s, ui, t) => tutorialNow(s, ui, t)?.id;
const nextBtn = (s, ui, t) => { assert.ok(tutorialNow(s, ui, t).next); return tutorialNext(s, t); };
const until = (s, ui, t, id, sec = 600) => { for (let i = 0; i < sec / 2 && idOf(s, ui, t) !== id; i++) { run(s, 2); t = tutorialAdvance(s, ui, t); } return t; };

test('step ids per origin: workshop kinds share one list, trader has its own', () => {
  for (const o of ['artisan', 'tavern', 'cake']) assert.deepEqual(ids(fresh(undefined, 'core', {origin: o})),
    ['hello', 'enter', 'pickHauler', 'fetch', 'waitFetch', 'joinCrew', 'waitMake', 'sellRun', 'waitSell', 'paid', 'upgrade', 'done']);
  assert.deepEqual(ids(fresh(undefined, 'core', {origin: 'trader'})),
    ['hello', 'pickHead', 'goMarket', 'openMarket', 'buyCheap', 'goStall', 'putDown', 'waitCustomer', 'paid', 'grow', 'done']);
});

test('cake: one full lap, advancing only when the player does the thing', () => {
  const s = fresh(undefined, 'core', {origin: 'cake'});
  drain(s, 'rice');
  const ui = {selected: 'master', inside: null, sheet: null, worker: null};
  let t = tutorialStart(s);
  t = tutorialAdvance(s, ui, t);
  assert.equal(idOf(s, ui, t), 'hello');
  assert.match(tutorialNow(s, ui, t).text, /떡집의 주인/);
  t = nextBtn(s, ui, t);
  assert.equal(idOf(s, ui, t), 'enter');
  assert.equal(tutorialNow(s, ui, t).help.act, 'enter');
  assert.equal(tutorialAdvance(s, ui, t), t, 'nothing done -> same record');
  ui.inside = 'workshop'; t = tutorialAdvance(s, ui, t);
  assert.equal(idOf(s, ui, t), 'pickHauler');
  let n = tutorialNow(s, ui, t);
  assert.match(n.text, /돌석/); assert.deepEqual(n.target, {kind: 'workerChip', id: 'porter'});
  ui.worker = 'porter'; t = tutorialAdvance(s, ui, t);
  n = tutorialNow(s, ui, t);
  assert.equal(n.id, 'fetch'); assert.match(n.text, /'쌀 사 오기'/); assert.deepEqual(n.target, {kind: 'big', act: 'fetchSupply'});
  assert.ok(command(s, 'porter', 'fetchSupply').ok);
  t = tutorialAdvance(s, ui, t);
  n = tutorialNow(s, ui, t);
  assert.equal(n.id, 'waitFetch'); assert.equal(n.wait, true); assert.match(n.text, /돌석이 시전에서 쌀을 사 오는 중/);
  t = until(s, ui, t, 'joinCrew');
  assert.ok(shelf(s, 'rice') >= 1);
  n = tutorialNow(s, ui, t);
  assert.match(n.text, /순덕을 고르고 '시루떡 찌기에 넣기'/);
  assert.deepEqual(n.target, {kind: 'workerChip', id: 'apprentice'}, 'wrong worker chip is selected -> point at the chip first');
  ui.worker = 'apprentice';
  assert.deepEqual(tutorialNow(s, ui, t).target, {kind: 'big', act: 'produce'});
  assert.ok(command(s, 'apprentice', 'produce').ok);
  run(s, 1);
  t = tutorialAdvance(s, ui, t);
  n = tutorialNow(s, ui, t);
  assert.equal(n.id, 'waitMake'); assert.equal(n.wait, true); assert.match(n.text, /시루떡이 나옵니다/);
  t = until(s, ui, t, 'sellRun');
  assert.ok(shelf(s, 'riceCake') >= 1);
  n = tutorialNow(s, ui, t);
  assert.match(n.text, /돌석을 고르고 '시루떡 팔러 가기'/);
  assert.deepEqual(n.target, {kind: 'workerChip', id: 'porter'});
  ui.worker = 'porter';
  assert.deepEqual(tutorialNow(s, ui, t).target, {kind: 'big', act: 'sellRun'});
  assert.ok(command(s, 'porter', 'sellRun').ok);
  t = tutorialAdvance(s, ui, t);
  assert.equal(idOf(s, ui, t), 'waitSell');
  t = until(s, ui, t, 'paid');
  n = tutorialNow(s, ui, t);
  assert.match(n.text, /팔렸습니다! 돈 .*(푼|냥)(이|가) 들어왔고/);
  assert.equal(n.next, '다음');
  t = nextBtn(s, ui, t); assert.equal(idOf(s, ui, t), 'upgrade');
  assert.deepEqual(tutorialNow(s, ui, t).target, {kind: 'upgrade'});
  assert.match(tutorialNow(s, ui, t).text, /20%/);
  t = nextBtn(s, ui, t); assert.equal(tutorialNow(s, ui, t).next, '끝');
  assert.deepEqual(tutorialNow(s, ui, t).target, {kind: 'chip'});
  t = nextBtn(s, ui, t);
  assert.equal(tutorialNow(s, ui, t), null, 'finished');
});

test('trader: buy cheap, carry to the stall, put down, wait for a customer', () => {
  const s = fresh(undefined, 'core', {origin: 'trader'});
  const ui = {selected: 'master', inside: null, sheet: null};
  let t = tutorialAdvance(s, ui, tutorialStart(s));
  assert.equal(idOf(s, ui, t), 'hello');
  assert.match(tutorialNow(s, ui, t).text, /물건을 만들지 않습니다/);
  t = tutorialAdvance(s, ui, nextBtn(s, ui, t));
  assert.equal(idOf(s, ui, t), 'goMarket', 'the head is already selected -> pickHead is skipped');
  let n = tutorialNow(s, ui, t);
  assert.equal(n.help.act, 'move'); assert.equal(n.help.place, 'market'); assert.equal(n.wait, false);
  assert.ok(command(s, 'master', 'move', 'market').ok);
  run(s, 0.5);
  n = tutorialNow(s, ui, t);
  assert.equal(n.wait, true); assert.match(n.text, /시전으로 가는 중/); assert.equal(n.help, null);
  t = until(s, ui, t, 'openMarket');
  assert.deepEqual(tutorialNow(s, ui, t).target, {kind: 'shopButton'});
  ui.sheet = 'market'; t = tutorialAdvance(s, ui, t);
  n = tutorialNow(s, ui, t);
  assert.equal(n.id, 'buyCheap'); assert.equal(n.target.kind, 'marketItem'); assert.ok(n.target.item);
  const buy = options(s, 'master').find(o => o.id === 'buy' && o.enabled && o.target.item === n.target.item);
  assert.ok(buy && command(s, 'master', 'buy', buy.target).ok);
  t = tutorialAdvance(s, ui, t);
  n = tutorialNow(s, ui, t);
  assert.equal(n.id, 'goStall'); assert.equal(n.help.place, 'workshop');
  assert.ok(command(s, 'master', 'move', 'workshop').ok);
  t = until(s, ui, t, 'putDown');
  assert.equal(tutorialNow(s, ui, t).target.kind, 'putDown');
  const put = options(s, 'master').find(o => o.id === 'putDown' && o.enabled);
  assert.ok(put && command(s, 'master', 'putDown', put.target).ok);
  t = tutorialAdvance(s, ui, t);
  assert.equal(idOf(s, ui, t), 'waitCustomer'); assert.equal(tutorialNow(s, ui, t).wait, true);
  t = until(s, ui, t, 'paid', 1800);
  assert.match(tutorialNow(s, ui, t).text, /팔렸습니다! 돈 /);
  t = nextBtn(s, ui, t); assert.equal(idOf(s, ui, t), 'grow');
  t = nextBtn(s, ui, t); t = nextBtn(s, ui, t);
  assert.equal(tutorialNow(s, ui, t), null);
});

test('skip-ahead: a shelf with enough input skips pick/fetch/wait; a made product skips making', () => {
  const s = fresh(undefined, 'core', {origin: 'tavern'});
  const ui = {selected: 'master', inside: 'workshop'};
  let t = tutorialNext(s, tutorialAdvance(s, ui, tutorialStart(s)));
  t = tutorialAdvance(s, ui, t);
  assert.equal(idOf(s, ui, t), 'joinCrew', 'stock on the shelf from the start');
  s.ledger.produce('player:workshop:shelf:liquor', 2);
  t = tutorialAdvance(s, ui, t);
  assert.equal(idOf(s, ui, t), 'sellRun');
});

test('tutorialNext moves only read-only steps; a doing step ignores it', () => {
  const s = fresh(undefined, 'core', {origin: 'cake'});
  drain(s, 'rice');
  const ui = {selected: 'master', inside: null};
  let t = tutorialNext(s, tutorialStart(s));
  assert.equal(idOf(s, ui, t), 'enter');
  assert.equal(tutorialNext(s, t), t, 'enter is a doing step');
  assert.equal(tutorialNext(s, {index: 99, mark: null}).index, 99);
});

test('each workshop origin speaks with its own goods', () => {
  const texts = o => {
    const s = fresh(undefined, 'core', {origin: o}); drain(s, o === 'artisan' ? 'bark' : 'rice');
    const ui = {selected: 'master', inside: 'workshop', worker: 'porter'};
    let all = '';
    for (let i = 0; i < 12; i++) { all += tutorialNow(s, ui, {index: i, mark: null}).text + '\n'; }
    return all;
  };
  assert.match(texts('artisan'), /닥 사 오기[\s\S]*한지/);
  const tavern = texts('tavern'), cake = texts('cake');
  assert.match(tavern, /쌀 사 오기[\s\S]*탁주/); assert.match(cake, /쌀 사 오기[\s\S]*시루떡/);
  for (const text of [tavern, cake]) assert.doesNotMatch(text, /한지|닥/);
  assert.doesNotMatch(cake, /탁주/);
});

test('progress record: new game writes index 0, other games and old saves read as off', () => {
  const store = new Map(), storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
  const a = fresh(undefined, 'core', {origin: 'cake', head: {name: '한소희'}}), b = fresh(undefined, 'core', {origin: 'tavern'});
  assert.equal(loadTutorial(storage, a), null, 'no record -> tutorial off for an old save');
  assert.ok(startTutorial(storage, a));
  assert.deepEqual(loadTutorial(storage, a), {index: 0, mark: null, off: false});
  assert.equal(loadTutorial(storage, b), null, 'record belongs to another game');
  assert.match(tutorialGameId(a), /^cake:/);
  saveTutorial(storage, a, {index: 4, mark: {purse: 1}, off: true});
  assert.deepEqual(loadTutorial(storage, a), {index: 4, mark: {purse: 1}, off: true});
  assert.equal(loadTutorial({getItem: () => '{oops'}, a), null);
});
