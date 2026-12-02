// 1-3 매입·신축·증축: 단계 construct·startWorks·transfer·invest, 행동 buyBuilding·commission·helpBuild·construct.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command, fresh, loadGame, options, tick} from '../simulation.mjs';
import {conservationErrors} from '../engine/ledger.mjs';
import {finishWorks, startWorks} from '../engine/buildings.mjs';
import {startAction} from '../engine/actions.mjs';
import {opportunityView} from '../opportunity.mjs';
import {buildingTypes} from '../data/buildings.mjs';

const person = (s, id) => s.people.find(p => p.id === id);
const ok = (s, id, cmd, target) => { const r = command(s, id, cmd, target); assert.ok(r.ok, r.message); return r; };
const choices = (s, cmd) => options(s, 'master').filter(o => o.id === cmd);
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

test('buying the for-sale weaver: needs the head on site and enough grain; the offer is gone afterwards', () => {
  const s = fresh();
  assert.deepEqual(choices(s, 'buyBuilding'), []);
  goTo(s, 'master', 'weaver');
  const [offer] = choices(s, 'buyBuilding');
  assert.equal(offer.enabled, false);
  assert.equal(command(s, 'master', 'buyBuilding').ok, false);
  assert.equal(s.properties.weaver.owner, null);
  s.families.player.purse = 75;
  assert.equal(choices(s, 'buyBuilding')[0].enabled, true);
  ok(s, 'master', 'buyBuilding');
  assert.equal(s.families.player.purse, 5);
  assert.equal(s.properties.weaver.owner, 'player');
  assert.equal(s.properties.weaver.acquiredAt, s.time);
  assert.equal(s.buildings.weaver.invested, 70);
  assert.match(s.log[0].text, /베 짜는 집/);
  assert.deepEqual(choices(s, 'buyBuilding'), []);
  assert.ok(loadGame(JSON.stringify(s)));
  // 빈터는 일반 매입 대상이 아니다.
  const t = fresh();
  goTo(t, 'master', 'plot');
  assert.deepEqual(choices(t, 'buyBuilding'), []);
  assert.deepEqual(choices(t, 'commission'), []);
});

test('commission needs an owned, idle lot; options are disabled without grain; a started work blocks a second one', () => {
  const s = ownedPlot();
  s.families.player.calling = 'victualer';   // 술도가는 숙수 계열만 짓는다
  const list = choices(s, 'commission');
  assert.deepEqual(list.map(o => o.target), ['paperShop', 'clothShop', 'brewery', 'riceCake', 'apothecary', 'scribe', 'guardHouse'].map(type => ({type})));
  assert.ok(list.every(o => /신축/.test(o.label)));
  s.families.player.purse = 49;
  assert.equal(choices(s, 'commission').find(o => o.target.type === 'brewery').enabled, false);
  assert.equal(command(s, 'master', 'commission', {type: 'brewery'}).ok, false);
  assert.equal(command(s, 'master', 'commission', {expand: true}).ok, false);
  assert.equal(s.buildings.plot.works, null);
  s.families.player.purse = 50;
  ok(s, 'master', 'commission', {type: 'brewery'});
  assert.equal(s.families.player.purse, 0);
  assert.deepEqual(s.buildings.plot.works, {to: {type: 'brewery', level: 1}, left: 120, total: 120});
  assert.equal(s.buildings.plot.invested, 50);
  assert.equal(s.buildings.plot.type, 'lot');
  assert.deepEqual(choices(s, 'commission'), []);
  assert.equal(choices(s, 'helpBuild')[0].enabled, true);
});

test('a commission is not offered away from the plot or on someone else\'s land', () => {
  const s = ownedPlot();
  goTo(s, 'master', 'home');
  assert.deepEqual(choices(s, 'commission'), []);
  const t = fresh();
  goTo(t, 'master', 'weaver');
  assert.deepEqual(choices(t, 'commission'), []);
  assert.deepEqual(choices(t, 'helpBuild'), []);
});

test('buy weaver -> build a brewery on the plot by hand -> rent stops -> mandate -> expand while running -> level 2', () => {
  const s = ownedPlot();
  s.families.player.purse = 200;
  s.families.player.rank = 1;   // 시험 준비: 건물 셋(5-1 건물 수 상한)
  goTo(s, 'master', 'weaver');
  let before = s.ledger.totals();
  ok(s, 'master', 'buyBuilding');
  assert.deepEqual(conservationErrors(before, s.ledger), []);
  assert.equal(s.families.player.purse, 130);
  goTo(s, 'master', 'plot');
  s.families.player.calling = 'victualer';   // 술도가는 숙수 계열만 짓는다
  assert.equal(s.mandates.plot, undefined);
  before = s.ledger.totals();
  ok(s, 'master', 'commission', {type: 'brewery'});
  assert.deepEqual(conservationErrors(before, s.ledger), []);
  assert.equal(s.families.player.purse, 80);
  ok(s, 'master', 'helpBuild');
  // 공사 도중 저장 왕복
  run(s, 40);
  const left = s.buildings.plot.works.left;
  assert.ok(left > 0 && left < 120 && Math.abs(left - 80) < 1e-6, String(left));
  const mid = loadGame(JSON.stringify(s));
  assert.ok(mid);
  assert.deepEqual(mid.buildings.plot, s.buildings.plot);
  assert.deepEqual(mid.people.find(p => p.id === 'master').plans, person(s, 'master').plans);
  run(s, 85);
  // 신축 완료
  assert.deepEqual(s.buildings.plot, {type: 'brewery', level: 1, invested: 50, works: null, product: 'brew', counter: {open: false, day: 1, served: 0, missed: 0}});
  assert.deepEqual(s.mandates.plot, {enabled: false, manualPause: false, budget: 0, refill: true, sales: 0, spent: 0, income: 0, wages: 0, lastSale: null});
  assert.match(s.log.map(l => l.text).find(t => /술도가/.test(t) && /지어졌다/.test(t)), /양주 빈터에 술도가가 지어졌다/);
  assert.equal(person(s, 'master').plans.length, 0);
  assert.equal(command(s, 'master', 'helpBuild').ok, false);
  // 사용료가 멈춘다: 며칠이 지나도 지갑이 늘지 않는다.
  const purse = s.families.player.purse;
  run(s, 800);
  assert.equal(s.families.player.purse, purse);
  assert.ok(loadGame(JSON.stringify(s)));
  // 증축: 공사 중에도 규모 1로 운영한다.
  const [expand] = choices(s, 'commission');
  assert.deepEqual(expand.target, {expand: true});
  assert.match(expand.label, /증축/);
  ok(s, 'master', 'commission', {expand: true});
  assert.equal(s.families.player.purse, purse - 35);
  assert.deepEqual(s.buildings.plot.works, {to: {type: 'brewery', level: 2}, left: 90, total: 90});
  assert.equal(s.buildings.plot.level, 1);
  assert.equal(s.buildings.plot.invested, 85);
  assert.ok(loadGame(JSON.stringify(s)));
  ok(s, 'master', 'helpBuild');
  run(s, 100);
  assert.deepEqual(s.buildings.plot, {type: 'brewery', level: 2, invested: 85, works: null, product: 'brew', counter: {open: false, day: 1, served: 0, missed: 0}});
  // 3등급 증축 선택지가 이어진다(새 생산품 소주).
  const [third] = choices(s, 'commission');
  assert.deepEqual(third.target, {expand: true});
  assert.match(third.detail, /규모 2 → 3 · 곡식 70말 · 공사 150초 · 새 생산품 소주/);
  assert.ok(loadGame(JSON.stringify(s)));
});

test('loadGame checks works.to against the new-build and expansion rules', () => {
  const s = ownedPlot();
  s.families.player.purse = 100;
  ok(s, 'master', 'commission', {type: 'clothShop'});
  const copy = fn => { const raw = JSON.parse(JSON.stringify(s)); fn(raw); return loadGame(JSON.stringify(raw)); };
  assert.ok(copy(() => {}));
  assert.equal(copy(r => { r.buildings.plot.works.to.level = 2; }), null);
  assert.equal(copy(r => { r.buildings.plot.works.to.type = 'lot'; }), null);
  assert.equal(copy(r => { r.buildings.plot.works.to.type = 'home'; }), null);
  assert.equal(copy(r => { r.buildings.plot.works.left = 0; }), null);
  assert.equal(copy(r => { r.buildings.plot.works.left = r.buildings.plot.works.total + 1; }), null);
});

test('construct step: works for anyone on site, deterministic with several workers, passes without works', () => {
  const s = ownedPlot();
  s.families.player.purse = 100;
  s.families.player.calling = 'victualer';   // 술도가는 숙수 계열만 짓는다
  ok(s, 'master', 'commission', {type: 'brewery'});
  // 시나리오 인물 둘을 목수로 쓴다(배정 행동은 1-4). 둘 다 현장에 보낸다.
  for (const id of ['apprentice', 'porter']) { person(s, id).job = {place: 'plot', as: 'builder'}; goTo(s, id, 'plot'); }
  startAction(s, person(s, 'apprentice'), 'construct');
  startAction(s, person(s, 'porter'), 'construct');
  const start = s.buildings.plot.works.left;
  tick(s, 10);
  assert.ok(Math.abs(start - s.buildings.plot.works.left - 20) < 1e-6, String(s.buildings.plot.works.left));
  run(s, 60);
  assert.equal(s.buildings.plot.type, 'brewery');
  assert.equal(s.buildings.plot.works, null);
  assert.ok(['apprentice', 'porter'].every(id => person(s, id).plans.length === 0));
  // 공사가 없으면 바로 통과
  startAction(s, person(s, 'apprentice'), 'construct');
  tick(s, 1);
  assert.equal(person(s, 'apprentice').plans.length, 0);
});

test('step functions: startWorks / finishWorks directly', () => {
  const s = fresh();
  startWorks(s, 'plot', {type: 'clothShop', level: 1}, 10);
  assert.throws(() => startWorks(s, 'plot', {type: 'brewery', level: 1}, 10));
  finishWorks(s, 'plot');
  assert.equal(s.buildings.plot.type, 'clothShop');
  assert.equal(buildingTypes[s.buildings.plot.type].name, '베 짜는 집');
  assert.ok(s.mandates.plot);
});
