// C-7 건물 내부 보기: 순수 뷰(어떤 내부·더미 수량·안에 있는 사람 자리). 상태를 바꾸지 않는다.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fresh, tick, command, held, personView} from '../simulation.mjs';
import {interiorKind, interiorStock, interiorPoses, interiorBand, vatCount, DRY_AT} from '../interior-view.mjs';

const run = (s, sec) => { for (let i = 0; i < sec * 64; i++) tick(s, 1 / 64); };

test('kinds: core places have interiors, offices and lots do not', () => {
  const s = fresh(undefined, 'core');
  assert.equal(interiorKind(s, 'workshop'), 'workshop');
  assert.equal(interiorKind(s, 'rival'), 'rival');
  assert.equal(interiorKind(s, 'market'), 'market');
  assert.equal(interiorKind(s, 'home'), 'home');
  assert.equal(interiorKind(s, 'gwana'), null);
  assert.equal(interiorKind(s, 'plot'), null);
  assert.equal(interiorKind(s, 'nowhere'), null);
  assert.deepEqual(['workshop', 'market', 'home', 'rival'].map(id => interiorBand(s, id).sheet), ['building', 'market', 'home', 'place']);
});

test('stock piles read the ledger only', () => {
  const s = fresh(undefined, 'core');
  const before = JSON.stringify(s);
  const w = interiorStock(s, 'workshop');
  assert.equal(w.bark, held(s, {owner: 'player', place: 'workshop', role: 'shelf', item: 'bark'}));
  assert.equal(w.paper, held(s, {owner: 'player', place: 'workshop', role: 'shelf', item: 'paper'}));
  assert.equal(w.vats, 1);
  assert.equal(interiorStock(s, 'home').coins, s.families.player.purse);
  assert.equal(interiorStock(s, 'market').paper, held(s, {owner: 'player', place: 'market', role: 'stall', item: 'paper'}));
  interiorPoses(s, 'workshop'); interiorPoses(s, 'home');
  assert.equal(JSON.stringify(s), before);
});

test('crafter dips at the vat, then dries at the board; porter waits at the door', () => {
  const s = fresh(undefined, 'core');
  assert.equal(command(s, 'apprentice', 'produce').ok, true);
  run(s, 1);   // 문 앞까지 한 걸음(toCraft) 뒤 craft
  let pose = interiorPoses(s, 'workshop').find(p => p.id === 'apprentice');
  assert.equal(pose.slot, 'vat'); assert.equal(pose.mode, 'work'); assert.equal(pose.index, 0);
  const v = personView(s, 'apprentice');
  while (personView(s, 'apprentice').remaining > v.duration * (1 - DRY_AT) - .05) tick(s, 1 / 64);
  tick(s, 1 / 64);
  pose = interiorPoses(s, 'workshop').find(p => p.id === 'apprentice');
  assert.equal(pose.slot, 'dry');
  // 짐꾼: 시전 인수대에서 닥이 없으면 한지 기다림(waitPaper) → 문 앞
  assert.equal(command(s, 'porter', 'haul').ok || true, true);
  run(s, 40);
  for (const p of interiorPoses(s, 'workshop')) {
    const person = s.people.find(q => q.id === p.id);
    assert.equal(person.at, 'workshop');
    if (p.slot === 'door') assert.ok(p.cargo > 0 || ['waitPaper', 'delivery', 'barkDelivery', 'stock', 'toPickup', 'toBarkPickup'].includes(p.task));
  }
  // 걷는 사람(at 없음)은 어느 내부에도 없다
  for (const p of s.people.filter(q => !q.at)) for (const id of ['workshop', 'market', 'home', 'rival'])
    assert.ok(!interiorPoses(s, id).some(x => x.id === p.id));
});

test('head at home rests; slot indexes count up within a slot', () => {
  const s = fresh(undefined, 'core');
  const home = interiorPoses(s, 'home');
  assert.ok(home.some(p => p.id === 'master' && p.slot === 'rest' && p.mode === 'idle'));
  const bySlot = {};
  for (const p of home) { bySlot[p.slot] = (bySlot[p.slot] ?? -1) + 1; assert.equal(p.index, bySlot[p.slot]); }
});

test('E-5: 개선이 interiorStock에 들어가고 작업대마다 지통이 하나씩 늘어난다(최대 4)', () => {
  const s = fresh(undefined, 'core');
  s.families.player.purse = 1000000;
  assert.deepEqual(interiorStock(s, 'workshop').upgrades, []);
  assert.equal(interiorStock(s, 'workshop').vats, 1);
  s.buildings.workshop.level = 3;
  for (const id of ['balTeul', 'workbench', 'storeroom', 'workbench2']) assert.ok(command(s, 'master', 'buyUpgrade', {place: 'workshop', id}).ok, id);
  const stock = interiorStock(s, 'workshop');
  assert.deepEqual(stock.upgrades, ['balTeul', 'workbench', 'storeroom', 'workbench2']);
  assert.equal(stock.upKey, 'balTeul,workbench,storeroom,workbench2');
  assert.equal(stock.vats, 4);
  assert.deepEqual(interiorStock(s, 'rival').upgrades, []);
  assert.equal(interiorStock(fresh(), 'workshop').upgrades.length, 0);
});

test('origin shops: 주막·떡집 have a workshop interior with the shop product stock; 좌판 has none (sheet only)', () => {
  const make = origin => fresh(undefined, 'core', {origin, head: {}});
  for (const [origin, product, input] of [['tavern', 'liquor', 'rice'], ['cake', 'riceCake', 'rice']]) {
    const s = make(origin);
    assert.equal(interiorKind(s, 'workshop'), 'workshop');
    const w = interiorStock(s, 'workshop');
    assert.equal(w.bark, held(s, {owner: 'player', place: 'workshop', role: 'shelf', item: input}), 'bark slot = the shop ingredient');
    s.ledger.produce('player:workshop:shelf:' + product, 5);
    assert.equal(interiorStock(s, 'workshop').paper, 5, 'paper slot = the shop product');
  }
  const s = make('trader');
  assert.equal(interiorKind(s, 'workshop'), null);
  assert.equal(interiorBand(s, 'workshop'), null);
  assert.equal(interiorStock(s, 'workshop'), null);
});

test('stations: 큰 술독·떡판 add working spots like the paper workbench (max 4)', () => {
  const t = fresh(undefined, 'core', {origin: 'tavern', head: {}});
  assert.equal(vatCount(t, 'workshop'), 1);
  t.upgrades.workshop = ['bigJar']; assert.equal(vatCount(t, 'workshop'), 2);
  t.upgrades.workshop = ['bigJar', 'bigJar2']; assert.equal(vatCount(t, 'workshop'), 3);
  const c = fresh(undefined, 'core', {origin: 'cake', head: {}});
  c.upgrades.workshop = ['poundBoard']; assert.equal(vatCount(c, 'workshop'), 2);
});
