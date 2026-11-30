// 1-4 고용·임금: 고용, 목수 배정, 공사 완료, 밀린 품삯, 해고, 저장 왕복.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {startWorks} from '../engine/buildings.mjs';
import {labor} from '../data/labor.mjs';
import {opportunityView} from '../opportunity.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); return r; };
const goTo = (s, id, place) => {
  ok(s, id, 'move', place);
  for (let t = 0; t < 400 && person(s, id).at !== place; t += 0.25) tick(s, 0.25);
  assert.equal(person(s, id).at, place);
};
const run = (s, seconds) => { for (let t = 0; t < seconds; t += 0.5) tick(s, 0.5); };
// 양주 빈터를 약속 사건으로 산 상태.
function ownedPlot() {
  const s = fresh();
  ok(s, 'master', 'startOpportunity');
  goTo(s, 'master', 'plot');
  ok(s, 'master', 'claimPlot');
  tick(s, opportunityView(s).opensAt - s.time + 7);
  assert.equal(s.properties.plot.owner, 'player');
  return s;
}
const DAY = 1440 / 4; // 하루 = 360초
const withHire = (s = fresh()) => { goTo(s, 'master', labor.hireAt); ok(s, 'master', 'hire'); return s; };
const hiredOptions = (s, id, cmd) => options(s, id).filter(o => o.id === cmd);

test('hire: new person hire-N, wage prepaid, no job, at the hiring place, saved and loaded', () => {
  const s = fresh();
  assert.equal(hiredOptions(s, 'master', 'hire').length, 0);
  goTo(s, 'master', labor.hireAt);
  const before = s.families.player.purse;
  assert.equal(hiredOptions(s, 'master', 'hire')[0].enabled, true);
  ok(s, 'master', 'hire');
  const h = person(s, 'hire-0');
  assert.equal(s.counters.hired, 1);
  assert.deepEqual([h.name, h.role, h.look, h.at, h.wage, h.owed, h.job], [labor.names[0], '일꾼', labor.looks[0], labor.hireAt, labor.wage, 0, undefined]);
  assert.equal(s.families.player.purse, before - labor.wage);
  assert.equal(s.people.at(-1), h);
  ok(s, 'master', 'hire');
  assert.equal(person(s, 'hire-1').look, labor.looks[1]);
  const t = loadGame(JSON.stringify(s));
  assert.ok(t);
  assert.deepEqual(t.people.map(p => p.id), s.people.map(p => p.id));
  assert.deepEqual(t, s);
  s.families.player.purse = 0;
  assert.equal(command(s, 'master', 'hire').ok, false);
});

test('builder job: construction finishes with the manager giving construct to an idle builder', () => {
  const s = fresh();
  goTo(s, 'master', labor.hireAt);
  ok(s, 'master', 'hire');
  s.families.player.purse = 100;
  s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  startWorks(s, 'plot', {type: 'paperShop', level: 1}, 60);
  const offers = hiredOptions(s, 'hire-0', 'assignJob').filter(o => o.target.place === 'plot');
  assert.deepEqual(offers.map(o => o.target), [{place: 'plot', as: 'builder'}]);
  ok(s, 'hire-0', 'assignJob', {place: 'plot', as: 'builder'});
  assert.deepEqual([person(s, 'hire-0').job, person(s, 'hire-0').role], [{place: 'plot', as: 'builder'}, '목수']);
  run(s, 400);
  assert.equal(s.buildings.plot.type, 'paperShop');
  assert.equal(s.buildings.plot.works, null);
  assert.ok(s.mandates.plot);
});

test('builder slots: capped by labor.builderSlots; operating shop has its level staff vacancies; scenario staff can move', () => {
  const s = fresh();
  s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  startWorks(s, 'plot', {type: 'paperShop', level: 1}, 60);
  goTo(s, 'master', labor.hireAt);
  for (let i = 0; i < labor.builderSlots + 1; i++) ok(s, 'master', 'hire');
  for (let i = 0; i < labor.builderSlots; i++) ok(s, 'hire-' + i, 'assignJob', {place: 'plot', as: 'builder'});
  assert.equal(hiredOptions(s, 'hire-' + labor.builderSlots, 'assignJob').filter(o => o.target.place === 'plot').length, 0);
  assert.equal(command(s, 'hire-' + labor.builderSlots, 'assignJob', {place: 'plot', as: 'builder'}).ok, false);
  // 공방(규모 1): 장인·짐꾼 자리가 이미 찼다. 분이를 목수로 옮기면 장인 자리가 빈다.
  const free = hiredOptions(s, 'hire-' + labor.builderSlots, 'assignJob').filter(o => o.target.place === 'workshop');
  assert.deepEqual(free, []);
  s.buildings.plot.works = null; s.buildings.plot.type = 'lot';
  ok(s, 'apprentice', 'move', 'market');
  ok(s, 'apprentice', 'cancel');
  s.buildings.workshop.works = {to: {type: 'paperShop', level: 2}, left: 50, total: 90};
  ok(s, 'apprentice', 'assignJob', {place: 'workshop', as: 'builder'});
  assert.equal(person(s, 'apprentice').role, '목수');
  assert.deepEqual(hiredOptions(s, 'hire-' + labor.builderSlots, 'assignJob').filter(o => o.target.place === 'workshop').map(o => o.target.as).sort(), ['builder', 'crafter']);
});

test('unpaid wages: short purse accrues owed, refuses new work, pays next day with arrears', () => {
  const s = withHire();
  const h = person(s, 'hire-0');
  s.buildings.workshop.level = 2; // 장인 자리 하나가 빈다
  s.families.player.purse = labor.wage - 1;
  ok(s, 'hire-0', 'assignJob', {place: 'workshop', as: 'crafter'});
  tick(s, DAY);
  assert.equal(h.owed, labor.wage);
  assert.equal(s.families.player.purse, labor.wage - 1);
  const work = options(s, 'hire-0').filter(o => !['cancel', 'dismiss', 'assignJob'].includes(o.id));
  assert.ok(work.length > 0 && work.every(o => !o.enabled && /품삯이 밀려/.test(o.detail)));
  const r = command(s, 'hire-0', 'produce');
  assert.equal(r.ok, false);
  assert.match(r.message, /품삯이 밀려 일하지 않습니다/);
  s.families.player.purse = 100;
  tick(s, DAY);
  assert.equal(h.owed, 0);
  assert.equal(s.families.player.purse, 100 - 2 * labor.wage);
  assert.equal(s.mandates.workshop.wages, 2 * labor.wage);
});

test('manager skips a builder who is owed wages', () => {
  const s = withHire();
  s.properties.plot = {owner: 'player', acquiredAt: 0, rentDays: 0, asking: null};
  startWorks(s, 'plot', {type: 'paperShop', level: 1}, 60);
  ok(s, 'hire-0', 'assignJob', {place: 'plot', as: 'builder'});
  person(s, 'hire-0').owed = 3;
  run(s, 10);
  assert.equal(person(s, 'hire-0').plans.length, 0);
  assert.equal(s.buildings.plot.works.left, 60);
});

test('dismiss: settles owed wages, removes the person, refuses without grain; scenario staff cannot be dismissed', () => {
  const s = withHire();
  const before = s.ledger.totals();
  const h = person(s, 'hire-0');
  h.owed = 6;
  s.families.player.purse = 5;
  assert.equal(hiredOptions(s, 'hire-0', 'dismiss')[0].enabled, false);
  assert.equal(command(s, 'hire-0', 'dismiss').ok, false);
  s.families.player.purse = 10;
  ok(s, 'hire-0', 'dismiss');
  assert.equal(s.families.player.purse, 4);
  assert.equal(person(s, 'hire-0'), undefined);
  assert.equal(options(s, 'porter').some(o => o.id === 'dismiss'), false);
  assert.equal(command(s, 'porter', 'dismiss').ok, false);
  assert.ok(loadGame(JSON.stringify(s)));
  assert.equal(s.counters.hired, 1);
  assert.deepEqual(conservationErrors(before, s.ledger), []);
});

test('save round trip with hired staff mid-construction; ids keep counting after a dismissal', () => {
  const s = withHire(ownedPlot());
  startWorks(s, 'plot', {type: 'paperShop', level: 1}, 400);
  ok(s, 'hire-0', 'assignJob', {place: 'plot', as: 'builder'});
  run(s, 30);
  assert.ok(s.buildings.plot.works.left < 400);
  const text = JSON.stringify(s);
  const t = loadGame(text);
  assert.ok(t, text.slice(0, 0));
  assert.deepEqual(t, s);
  run(t, 20); run(s, 20);
  assert.deepEqual(t, s);
  goTo(s, 'master', labor.hireAt);
  const before = s.ledger.totals();
  assert.equal(command(s, 'hire-0', 'dismiss').ok, false);
  ok(s, 'hire-0', 'cancel');
  ok(s, 'hire-0', 'dismiss');
  ok(s, 'master', 'hire');
  assert.ok(person(s, 'hire-1'));
  assert.equal(person(s, 'hire-0'), undefined);
  assert.deepEqual(conservationErrors(before, s.ledger), []);
});

test('dismiss detail tells how to free a busy hire (finish or cancel the work first)', () => {
  const s = ownedPlot();
  s.families.player.purse += 120;
  s.families.player.calling = 'victualer';   // 술도가는 숙수 계열만 짓는다
  ok(s, 'master', 'commission', {type: 'brewery'});
  goTo(s, 'master', labor.hireAt);
  ok(s, 'master', 'hire');
  const dismiss = () => hiredOptions(s, 'hire-0', 'dismiss')[0];
  assert.equal(dismiss().enabled, true);
  ok(s, 'hire-0', 'assignJob', {place: 'plot', as: 'builder'});
  run(s, 5);
  assert.ok(person(s, 'hire-0').plans.length > 0);
  assert.equal(dismiss().enabled, false);
  assert.equal(dismiss().detail, '하던 일을 마치거나 취소한 뒤 내보낼 수 있습니다.');
  ok(s, 'hire-0', 'cancel');
  assert.equal(dismiss().enabled, true);
});
