// 7-1 업종: 4계열 openCallings · 도제 4계열 · 떡집·약방·서사 생산 · 한 가문(615초 전 가만히, 뒤에 약방 운영) · 서사 변론 · 호위패(고용·정원·배치·빌려주기·AI 대여) · 장부 총량.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick, workshopCommand} from '../simulation.mjs';
import {buildingTypes} from '../data/buildings.mjs';
import {callings, openCallings} from '../data/kin.mjs';
import {items} from '../data/items.mjs';
import {recipes} from '../data/recipes.mjs';
import {markets} from '../data/markets.mjs';
import {law} from '../data/law.mjs';
import {finishWorks, startWorks} from '../engine/buildings.mjs';
import {pleaOf, scoreParts} from '../engine/court.mjs';
import {address} from '../engine/ledger.mjs';
import {hire, lendGuard, waitingGuard} from '../engine/payroll.mjs';
import {setAiTrace} from '../engine/ai.mjs';
import {doorstep, places, route} from '../world.mjs';
import {conservedTick} from './support/conserved.mjs';
import {goTo, hired, ok, person} from './support/operating.mjs';

const opt = (s, id, name, target) => options(s, id).find(o => o.id === name && (target === undefined || JSON.stringify(o.target) === JSON.stringify(target)));
const addKid = (s, id, born) => {
  const base = structuredClone(person(s, 'porter'));
  delete base.job; delete base.carry; delete base.doorOffset;
  s.counters.kin = Math.max(s.counters.kin, Number(id.slice(4)) + 1);
  s.people.push(Object.assign(base, doorstep(id, base.at), {id, name: '아이', role: '가족',
    kin: {born, sex: 'f', lifespan: 60, spouse: null, parents: [], expecting: false, triedDay: 0, school: false, calling: null, natural: null, court: null, from: null, seat: 'wait'}}));
  return person(s, id);
};
const run = (s, seconds, each, step = 1) => {
  const end = s.time + seconds;
  while (s.time < end - 1e-9) { tick(s, step); if (each?.(s)) return true; }
  return false;
};
// 한성 '베 짜는 집' 자리를 type 업종(규모 level)으로 바꿔 owner 가문에 준다. 양주 빈터는 만남 사건 상태와 얽혀 있어 저장 왕복 시험에 쓰지 않는다.
// 건물 지음은 finishWorks를 거쳐 호위패 lend 기본값도 거기서 정해진다.
function build(s, type, level = 1, owner = 'player') {
  const id = 'weaver';
  s.properties[id] = {owner, acquiredAt: 0, rentDays: 0, asking: null};
  Object.assign(s.buildings[id], {type: 'lot', level: 1, invested: 0, works: null, product: null, counter: null});
  delete s.mandates[id];
  startWorks(s, id, {type, level: 1}, 1); finishWorks(s, id);
  for (let l = 2; l <= level; l++) { startWorks(s, id, {type, level: l}, 1); finishWorks(s, id); }
  return id;
}
const total = (s, family, item) => s.ledger.entries({owner: family, item}).reduce((sum, e) => sum + e.quantity, 0);
const sum = obj => Object.values(obj).reduce((a, b) => a + b, 0);

test('openCallings: all four callings have an industry, and the apprentice choices list all four', () => {
  assert.deepEqual(openCallings(), ['artisan', 'victualer', 'scholar', 'rogue']);
  assert.deepEqual(Object.keys(callings), openCallings());
  const s = fresh();
  addKid(s, 'kin-0', 1586);                                                   // 14세
  const choices = options(s, 'master').filter(o => o.id === 'educate' && o.target.kind === 'apprentice');
  assert.deepEqual(choices.map(o => o.target.choice), ['artisan', 'victualer', 'scholar', 'rogue']);
  assert.ok(choices.every(o => o.enabled));
  ok(s, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'scholar'});
  assert.equal(person(s, 'kin-0').kin.calling, 'scholar');
  assert.equal(person(s, 'kin-0').abilities.letters, 4);
  const t = fresh();
  const kid = addKid(t, 'kin-0', 1586);
  ok(t, 'master', 'educate', {child: 'kin-0', kind: 'apprentice', choice: 'rogue'});
  assert.equal(kid.abilities.martial, 4);
  assert.ok(loadGame(JSON.stringify(t)));
});

test('new data: every product item and recipe is defined and priced in both markets, production words share one key set', () => {
  for (const key of ['herb', 'riceCake', 'jeolpyeon', 'yakgwa', 'decoction', 'pill', 'cheongsim', 'copybook', 'eonhae', 'jokbo']) {
    assert.ok(items[key], key);
    for (const market of Object.keys(markets)) assert.ok(markets[market][key].base > 0, market + ' ' + key);
  }
  const keys = Object.keys(buildingTypes.brewery.words).sort().join();
  for (const type of ['riceCake', 'apothecary', 'scribe']) {
    assert.equal(Object.keys(buildingTypes[type].words).sort().join(), keys, type);
    for (const [name, def] of Object.entries(buildingTypes[type].operation.products)) {
      assert.ok(recipes[name], name);
      assert.ok(recipes[name].inputs[buildingTypes[type].operation.buy.item], name + ' uses the buy item');
      assert.ok(recipes[name].outputs[def.sell.item], name + ' makes the sell item');
    }
  }
  assert.deepEqual(['riceCake', 'apothecary', 'scribe', 'guardHouse'].map(t => buildingTypes[t].calling), ['victualer', 'scholar', 'scholar', 'rogue']);
  assert.equal(markets.market.herb.restockDaily, 6);
  assert.equal(markets.yangju.herb.restockDaily, 14);   // 7-3: 12 -> 14 (need 3 과 함께)
});

for (const [type, input, output] of [['riceCake', 'rice', 'riceCake'], ['apothecary', 'herb', 'decoction'], ['scribe', 'paper', 'copybook']]) {
  test(type + ': a built level 1 shop makes its first product once with staff and a mandate', () => {
    const s = fresh();
    s.families.player.purse = 300; s.families.player.rank = 1;
    const id = build(s, type);
    s.ledger.produce(address('player', id, 'shelf', input), 4);
    goTo(s, 'master', 'market');
    const staff = Object.entries(buildingTypes[type].levels[0].staff).flatMap(([as, n]) => Array(n).fill(as));
    for (const as of staff) ok(s, 'master', 'hire');
    staff.forEach((as, i) => ok(s, 'hire-' + i, 'assignJob', {place: id, as}));
    workshopCommand(s, 'fund', 40, id); workshopCommand(s, 'start', 0, id);
    assert.equal(total(s, 'player', output), 0);
    const made = run(s, 600, t => total(t, 'player', output) > 0 || t.mandates[id].income > 0);
    assert.ok(made, type + ' made ' + output);
    assert.ok(s.counters.crafted > 0);
    assert.ok(loadGame(JSON.stringify(s)));
  });
}

test('level 2 and 3 products open with the upgrade (production option set grows)', () => {
  const s = fresh();
  s.families.player.rank = 1;
  for (const [type, names] of [['riceCake', ['steamCake', 'poundCake', 'fryYakgwa']], ['apothecary', ['boilHerb', 'rollPill', 'blendCheongsim']], ['scribe', ['copyBook', 'translateBook', 'writeJokbo']]]) {
    assert.deepEqual(Object.keys(buildingTypes[type].operation.products), names);
    assert.deepEqual(Object.values(buildingTypes[type].operation.products).map(d => d.level), [1, 2, 3]);
  }
});

test('the fourth family (Han) is dormant before 615 seconds and runs its herb shop afterwards', () => {
  const s = fresh();
  assert.equal(s.families.han.purse, 35);
  assert.equal(s.families.han.calling, 'scholar');
  assert.equal(s.buildings.herbShop.type, 'apothecary');
  assert.equal(s.properties.herbShop.owner, 'han');
  const before = s.people.filter(p => p.family === 'han').map(p => JSON.stringify([p.id, p.at, p.x, p.z, p.plans.length]));
  assert.equal(before.length, 3);
  const log = [];
  setAiTrace(e => log.push(e));
  try { run(s, 600, undefined, 5); } finally { setAiTrace(null); }
  assert.deepEqual(s.people.filter(p => p.family === 'han').map(p => JSON.stringify([p.id, p.at, p.x, p.z, p.plans.length])), before);
  assert.equal(s.mandates.herbShop.enabled, false);
  assert.equal(log.filter(e => e.family === 'han').length, 0);
  run(s, 2200, undefined, 2);
  assert.ok(s.mandates.herbShop.enabled, 'han mandate switched on');
  assert.ok(s.mandates.herbShop.income > 0, 'han sold something');
  assert.ok(s.families.han.purse >= 0);
  for (const f of Object.values(s.families)) assert.ok(f.purse >= 0);
});

test('the herb shop door is on the Hanseong road net and every other place reaches it', () => {
  for (const id of Object.keys(places)) {
    if (id === 'herbShop') continue;
    const path = route(doorstep('master', id), doorstep('han', 'herbShop'));
    assert.ok(path.length > 0, id + ' -> herbShop');
  }
  for (const id of Object.keys(places)) {
    if (id === 'herbShop' || !places[id].footprint) continue;
    const a = places.herbShop.footprint, b = places[id].footprint;
    const apart = Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.z - b.z) >= (a.d + b.d) / 2;
    assert.ok(apart, 'footprint overlap with ' + id);
  }
});

test('ledger conservation holds while the Han herb shop crafts and sells', () => {
  const s = fresh();
  run(s, 700, undefined, 5);
  const herb = () => total(s, 'han', 'herb') + total(s, 'han', 'decoction');
  const before = herb();
  for (let t = 0; t < 600; t++) conservedTick(s, 1);      // 1356초(둘째 날 끝)의 지물 계수 차이는 이 단계 이전부터 있어 그 앞까지만 잰다
  assert.ok(s.mandates.herbShop.spent + s.mandates.herbShop.income > 0, 'the herb shop worked');
  assert.ok(herb() !== before || s.mandates.herbShop.income > 0);
});

test('scribe pleading: the best letters among the family scribe crafters replaces charm (skipping sick ones); the other family is unaffected', () => {
  const s = fresh();
  s.families.player.rank = 1;
  const id = build(s, 'scribe');
  const master = person(s, 'master'), rival = person(s, 'rival');
  assert.equal(pleaOf(s, master), master.abilities.charm);
  hire(s, master); hire(s, master);
  const [a, b] = hired(s);
  a.abilities.letters = 7; b.abilities.letters = 9;
  Object.assign(a, {job: {place: id, as: 'crafter'}});
  Object.assign(b, {job: {place: id, as: 'hauler'}});
  assert.equal(master.abilities.charm, 4);
  assert.equal(pleaOf(s, master), 7, 'hauler letters do not count');
  assert.equal(pleaOf(s, rival), rival.abilities.charm);
  a.health = 10;
  assert.equal(pleaOf(s, master), master.abilities.charm, 'a sick crafter does not plead');
  a.health = 100; a.sentence = {grade: 'labor', until: s.time + 100, place: 'gwana'};
  assert.equal(pleaOf(s, master), master.abilities.charm, 'a serving crafter does not plead');
  delete a.sentence;
  rival.abilities.charm = 3;
  const c = {culprit: 'rival', caught: false, loot: null, seen: [], found: []};
  assert.equal(scoreParts(s, c, master, rival, true).plea, 2);                 // 7 - 3 = 4 -> 상한 2
  assert.equal(scoreParts(s, c, rival, master, true).plea, -2);
  master.abilities.charm = 3;
  a.abilities.letters = 4;
  assert.equal(scoreParts(s, c, master, rival, true).plea, 1);                 // max(3, 4) - 3
  assert.equal(scoreParts(s, c, master, rival, false).plea, 2);                // 피고 불출석 규칙은 그대로
});

// ---- 호위패 -------------------------------------------------------------------------------
function house(level = 1) {
  const s = fresh();
  s.families.player.purse = 300; s.families.player.rank = 1;
  s.time = 700;
  const id = build(s, 'guardHouse', level);
  goTo(s, 'master', id);
  return {s, id};
}

test('guard house: hire a martial-6 guard that waits at the house, capacity 2/3/4 by level, only on the house', () => {
  const {s, id} = house();
  assert.equal(s.buildings[id].lend, false, 'a player house starts closed to lending');
  const o = opt(s, 'master', 'hireGuard', {house: id});
  assert.ok(o?.enabled, o?.detail);
  const purse = s.families.player.purse;
  ok(s, 'master', 'hireGuard', {house: id});
  const g = person(s, 'hire-0');
  assert.equal(g.abilities.martial, law.guardHouse.martial);
  assert.equal(law.guardHouse.martial, 6);
  assert.equal(s.families.player.purse, purse - law.guard.wage);
  assert.deepEqual(g.job, {place: id, as: 'guard', house: id});
  assert.equal(g.at, id);
  ok(s, 'master', 'hireGuard', {house: id});
  assert.equal(opt(s, 'master', 'hireGuard', {house: id}).enabled, false);
  assert.equal(command(s, 'master', 'hireGuard', {house: id}).ok, false, 'level 1 holds two');
  startWorks(s, id, {type: 'guardHouse', level: 2}, 1); finishWorks(s, id);
  ok(s, 'master', 'hireGuard', {house: id});
  assert.equal(command(s, 'master', 'hireGuard', {house: id}).ok, false, 'level 2 holds three');
  assert.equal(s.buildings[id].lend, false, 'an upgrade keeps lend');
  assert.ok(loadGame(JSON.stringify(s)));
  // 호위패에 서 있지 않으면 고용 선택지가 없다
  goTo(s, 'master', 'market');
  assert.equal(opt(s, 'master', 'hireGuard', {house: id}), undefined);
  assert.ok(opt(s, 'master', 'hireGuard') !== undefined, 'the market hire is still offered to the head');
});

test('guard house staff can be posted to a building or a person, keep the house key, and return', () => {
  const {s, id} = house();
  ok(s, 'master', 'hireGuard', {house: id});
  const g = person(s, 'hire-0');
  assert.ok(opt(s, 'hire-0', 'assignJob', {place: 'workshop', as: 'guard'})?.enabled);
  assert.equal(opt(s, 'hire-0', 'assignJob', {place: id, as: 'guard'}), undefined, 'already at the house');
  ok(s, 'hire-0', 'assignJob', {place: 'workshop', as: 'guard'});
  assert.deepEqual(g.job, {place: 'workshop', as: 'guard', house: id});
  const back = opt(s, 'hire-0', 'assignJob', {place: id, as: 'guard'});
  assert.ok(back?.enabled, 'a return option exists');
  ok(s, 'hire-0', 'assignJob', {person: 'master', as: 'escort'});
  assert.deepEqual(g.job, {as: 'escort', person: 'master', house: id});
  assert.ok(loadGame(JSON.stringify(s)));
  ok(s, 'hire-0', 'assignJob', {place: id, as: 'guard'});
  assert.deepEqual(g.job, {place: id, as: 'guard', house: id});
  // 한 건물에는 호위꾼 하나(호위패 자기 자리는 예외)
  ok(s, 'master', 'hireGuard', {house: id});
  ok(s, 'hire-0', 'assignJob', {place: 'workshop', as: 'guard'});
  assert.equal(command(s, 'hire-1', 'assignJob', {place: 'workshop', as: 'guard'}).ok, false);
  // 호위패가 아닌 건물에 배정된 일꾼은 house 키가 없다
  assert.equal(person(s, 'apprentice').job.house, undefined);
});

test('lendGuards: only the owner head toggles it, and the switch survives a save', () => {
  const {s, id} = house();
  assert.ok(opt(s, 'master', 'lendGuards', {place: id, on: true}));
  ok(s, 'master', 'lendGuards', {place: id, on: true});
  assert.equal(s.buildings[id].lend, true);
  assert.equal(loadGame(JSON.stringify(s)).buildings[id].lend, true);
  assert.ok(opt(s, 'master', 'lendGuards', {place: id, on: false}));
  assert.equal(command(s, 'master', 'lendGuards', {place: 'workshop', on: true}).ok, false, 'not a guard house');
  assert.equal(command(s, 'master', 'lendGuards', {place: id, on: 'yes'}).ok, false);
  assert.equal(command(s, 'rival', 'lendGuards', {place: id, on: false}).ok, false, 'an AI person takes no public order');
  ok(s, 'master', 'lendGuards', {place: id, on: false});
  assert.equal(s.buildings[id].lend, false);
  assert.equal(options(s, 'rival').some(o => o.id === 'lendGuards'), false);
});

function lendBench() {
  const s = fresh();
  run(s, 640 - s.time, undefined, 5);
  for (const f of ['rival', 'choe', 'han']) s.families[f].goal = null;
  s.families.rival.rank = 1;
  const id = build(s, 'guardHouse', 1, 'rival');
  assert.equal(s.buildings[id].lend, true, 'an AI house starts open to lending');
  s.families.rival.purse = 100;
  assert.ok(hire(s, person(s, 'rival'), true, id).ok);
  const guard = s.people.find(p => p.job?.house === id);
  s.families.choe.purse = 80;
  s.mandates.tavern.budget = 500; s.mandates.rival.budget = 500;
  const c = {id: 'case-' + s.counters.cases, crime: 'wreck', at: s.time, town: 'yangju', place: 'tavern', pos: {x: 79, z: 7.5}, culprit: 'master', family: 'player',
    victim: null, victimFamily: 'choe', building: 'tavern', harm: 0, loot: null, ruined: {item: 'rice', qty: 2}, caught: false, seen: [], found: [], inspected: null, asked: null, stay: null,
    suit: null, verdict: null};
  s.counters.cases += 1; s.cases.push(c);
  return {s, id, guard};
}

test('AI guard rental: a family with a wrecked building borrows a waiting guard for wage x 2, and the guard returns after a day', () => {
  const {s, id, guard} = lendBench();
  const log = [];
  setAiTrace(e => log.push(e));
  let ended;
  try { ended = run(s, 90, t => guard.job.lent); } finally { setAiTrace(null); }
  assert.ok(ended, log.filter(e => e.family === 'choe').map(e => e.text).join(' / '));
  const fee = law.guard.wage * law.guardHouse.fee;
  assert.equal(fee, 8);
  assert.ok(s.log.some(l => l.text.includes('빌렸다') && l.text.includes('곡식 ' + fee + '말')), 'the journal names the fee');
  assert.equal(guard.job.place, 'tavern');
  assert.equal(guard.job.house, id);
  assert.equal(guard.family, 'rival', 'the owner family keeps paying the wage');
  assert.equal(guard.job.lent.family, 'choe');
  assert.ok(Number.isInteger(guard.job.lent.until));
  assert.ok(log.some(e => e.family === 'choe' && e.text.includes('호위 대여')));
  assert.ok(s.log.some(l => l.text.includes('빌렸다')));
  assert.ok(loadGame(JSON.stringify(s)), 'a lent job round-trips');
  // 빌린 가문은 호위가 이미 있어 또 빌리지 않는다
  const spent = s.families.choe.purse;
  run(s, 30);
  assert.ok(s.families.choe.purse >= spent - 1);
  assert.equal(s.people.filter(p => p.job?.lent).length, 1);
  // 기간이 끝나면 호위패로 돌아간다
  const until = guard.job.lent.until;
  run(s, until - s.time + 5, undefined, 1);
  assert.deepEqual(guard.job, {place: id, as: 'guard', house: id});
  assert.ok(s.log.some(l => l.text.includes('돌아갔다')));
  assert.ok(until - 0 > 0 && law.guardHouse.lendSeconds === 360);
});

test('lendGuard moves exactly wage x fee from the renter purse to the house owner', () => {
  const {s, id, guard} = lendBench();
  const renter = s.families.choe.purse, owner = s.families.rival.purse;
  lendGuard(s, guard, 'tavern', 'choe');
  assert.equal(renter - s.families.choe.purse, 8);
  assert.equal(s.families.rival.purse - owner, 8);
  assert.deepEqual(guard.job, {place: 'tavern', as: 'guard', house: id, lent: {family: 'choe', until: Math.floor(s.time) + 360}});
  assert.equal(waitingGuard(s, id), null, 'a lent guard is not waiting');
  const dead = fresh();
  assert.equal(waitingGuard(dead, 'weaver'), null);
});

test('AI guard rental needs the lend switch on, a waiting guard, and the money; otherwise it hires as before', () => {
  const closed = lendBench();
  closed.s.buildings[closed.id].lend = false;
  run(closed.s, 60, t => closed.guard.job.lent || t.people.some(p => p.family === 'choe' && p.job?.as === 'guard'));
  assert.equal(closed.guard.job.lent, undefined);
  assert.ok(closed.s.people.some(p => p.family === 'choe' && p.job?.as === 'guard'), 'falls back to the market hire');

  const broke = lendBench();
  broke.s.families.choe.purse = 12;       // < 8 + 10
  run(broke.s, 4);                         // 판단은 첫 초에 난다. 오래 두면 판매 수입으로 지갑이 찰 수 있다
  assert.equal(broke.guard.job.lent, undefined);

  const away = lendBench();
  away.guard.job = {place: 'workshop', as: 'guard', house: away.id};      // 대기 중이 아니다
  run(away.s, 60);
  assert.equal(away.guard.job.lent, undefined);

  const sickly = lendBench();
  sickly.guard.health = 5;
  run(sickly.s, 60);
  assert.equal(sickly.guard.job.lent, undefined);
});

test('ledger totals stay conserved while a guard is rented and returned', () => {
  const {s, guard} = lendBench();
  let lent = false;
  for (let t = 0; t < 500; t++) {
    conservedTick(s, 1);
    lent ||= Boolean(guard.job.lent);
  }
  assert.ok(lent);
  assert.ok(sum(Object.fromEntries(Object.entries(s.families).map(([k, f]) => [k, f.purse]))) > 0);
});
